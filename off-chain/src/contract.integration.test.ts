import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { MeshWallet, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  getBundledValidator,
  hasBundledBlueprint,
  TournamentContract,
  type TournamentConfig,
} from "./contract.js";
import { resolveNetwork } from "./node.js";

// End-to-end tournament lifecycle against a local Yaci DevKit devnet. It is
// gated so it runs only when a devnet is available and the blueprint has been
// built. Otherwise it skips and `just test` stays green.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const requireDevnet =
  (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("TradeWars round-trip on a Yaci devnet", () => {
    it("must run under CARDANO_INIT_REQUIRE_DEVNET", () => {
      throw new Error(
        "Devnet is live but no bundled blueprint — build the on-chain component first.",
      );
    });
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function poll<T>(
  fn: () => Promise<T>,
  ok: (value: T) => boolean,
  tries = 90,
  ms = 1000,
): Promise<T> {
  let last!: T;
  for (let index = 0; index < tries; index += 1) {
    last = await fn();
    if (ok(last)) return last;
    await wait(ms);
  }
  throw new Error("timed out waiting for the devnet");
}

async function confirmed(provider: YaciProvider, txHash: string): Promise<void> {
  for (let index = 0; index < 90; index += 1) {
    try {
      const utxos = await provider.fetchUTxOs(txHash);
      if (utxos.length > 0) return;
    } catch {
      // not indexed yet
    }
    await wait(1000);
  }
  throw new Error(`tx ${txHash} was not confirmed in time`);
}

async function freshWallet(provider: YaciProvider) {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  await provider.addressTopup(address, "10000");
  await poll(
    () => provider.fetchAddressUTxOs(address),
    (utxos) => utxos.length >= 2,
  );
  return { wallet, address };
}

(canRun ? describe : describe.skip)(
  "TradeWars tournament round-trip on a Yaci devnet",
  () => {
    it("creates, opens and registers three players", async () => {
      expect(getBundledValidator().length).toBeGreaterThan(0);
      const provider = new YaciProvider(indexerUrl, adminUrl);
      const { wallet: organiser, address: organiserAddress } =
        await freshWallet(provider);
      const network = await resolveNetwork(
        {
          network: "preview",
          networkId: 0,
          provider: { kind: "yaci", url: indexerUrl, adminUrl },
          mnemonic: [],
        },
        provider,
      );
      const contract = new TournamentContract({
        provider,
        network,
        wallet: organiser,
      });

      const now = Date.now();
      const config: TournamentConfig = {
        organiser: {
          type: "vkey",
          hash: await pkhOf(organiser),
        },
        settlementAuthority: {
          type: "vkey",
          hash: await pkhOf(organiser),
        },
        platformReceiver: {
          type: "vkey",
          hash: await pkhOf(organiser),
        },
        name: "Integration Cup",
        entryFee: 10_000_000n,
        minParticipants: 3,
        maxParticipants: 10,
        registrationDeadline: now + 10 * 60_000,
        startTime: now + 11 * 60_000,
        endTime: now + 30 * 60_000,
        initialBalance: 1_000_000,
        platformFeeBps: 200,
        payout: { shares: [6_000, 2_500, 1_500] },
        disputeWindow: 60_000,
      };

      const seed = await contract.pickSeedUtxo();
      const created = await contract.createTournament(config, seed, 8_000_000n);
      await created.built.sign();
      await created.built.submit();
      await confirmed(provider, created.built.txHash);

      const createdState = await poll(
        () => contract.fetchState(created.scripts),
        () => true,
      );
      expect(createdState.state.status).toBe("created");

      const opened = await contract.open(created.scripts, createdState);
      await opened.sign();
      await opened.submit();
      await confirmed(provider, opened.txHash);

      for (let index = 0; index < 3; index += 1) {
        const { wallet } = await freshWallet(provider);
        const player = new TournamentContract({
          provider,
          network,
          wallet,
        });
        const state = await player.fetchState(created.scripts);
        const registered = await player.register(
          created.scripts,
          state,
          await pkhOf(wallet),
        );
        await registered.sign();
        await registered.submit();
        await confirmed(provider, registered.txHash);
      }

      const final = await poll(
        () => contract.snapshot(created.scripts),
        (snapshot) => snapshot.state.state.participantCount === 3,
      );
      expect(final.deposits).toHaveLength(3);
      expect(final.state.state.status).toBe("registration_open");
      expect(final.state.state.totalEntries).toBe(30_000_000n);
      expect(organiserAddress.startsWith("addr_test")).toBe(true);
    }, 300_000);
  },
);

async function pkhOf(wallet: MeshWallet): Promise<string> {
  const address = await wallet.getChangeAddress();
  const { resolvePaymentKeyHash } = await import("@meshsdk/core");
  return resolvePaymentKeyHash(address);
}
