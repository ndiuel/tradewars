import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import {
  BlockfrostProvider,
  customNetwork,
  MeshWallet,
  NetworkInput,
  YaciProvider,
} from "@meshsdk/core";

import { TournamentContract } from "./contract.js";

// Node-only helpers: reading configuration from the environment and wiring up a
// provider + wallet. Importing this in a browser bundle would pull in `node:fs`
// (via dotenv); frontends import the package root (".") and build their own
// BrowserWallet.

const NETWORK_IDS = { preview: 0, preprod: 0, mainnet: 1 } as const;
export type Network = keyof typeof NETWORK_IDS;

// Blockfrost-compatible endpoint support:
// - standard Blockfrost: pass the project id only;
// - Demeter/custom: pass BLOCKFROST_ENDPOINT and the project id header.
export type ChainProvider = BlockfrostProvider | YaciProvider;

export type ProviderConfig =
  | { kind: "yaci"; url: string; adminUrl?: string }
  | { kind: "blockfrost"; url?: string; apiKey: string };

export type TournamentEnv = {
  network: Network;
  networkId: 0 | 1;
  provider: ProviderConfig;
  mnemonic: string[];
};

export type EnvResult =
  | { ok: true; env: TournamentEnv }
  | { ok: false; missing: string[] };

/**
 * Load configuration from the shared `../.env`, then `.env.local` and `.env`
 * without overriding anything already in `process.env`.
 *
 * Local devnet (`INDEXER_URL`) wins over Demeter. Public networks need
 * `DEMETER_API_KEY` (or a `BLOCKFROST_API_KEY` mapped into it).
 */
export function loadEnv(
  envFiles = [".env.local", ".env", "../.env"],
): EnvResult {
  for (const path of envFiles) {
    if (existsSync(path)) loadDotenv({ path, override: false });
  }

  const network = (process.env.CARDANO_NETWORK ?? "preview") as Network;
  const mnemonicRaw = process.env.MNEMONIC ?? "";
  const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
  const blockfrostKey =
    (process.env.DEMETER_API_KEY ?? process.env.BLOCKFROST_API_KEY ?? "").trim();
  const endpoint = (process.env.BLOCKFROST_ENDPOINT ?? "").trim();

  const missing: string[] = [];
  if (!(network in NETWORK_IDS))
    missing.push("CARDANO_NETWORK (one of preview|preprod|mainnet)");

  let provider: ProviderConfig;
  if (indexerUrl) {
    const adminUrl = (process.env.YACI_ADMIN_URL ?? "").trim();
    provider = { kind: "yaci", url: indexerUrl, adminUrl: adminUrl || undefined };
  } else {
    if (!blockfrostKey)
      missing.push("BLOCKFROST_API_KEY (or start a local devnet: INDEXER_URL)");
    provider = {
      kind: "blockfrost",
      url: endpoint || undefined,
      apiKey: blockfrostKey,
    };
  }

  if (!mnemonicRaw.trim()) missing.push("MNEMONIC");
  if (missing.length > 0) return { ok: false, missing };

  return {
    ok: true,
    env: {
      network,
      networkId: NETWORK_IDS[network],
      provider,
      mnemonic: mnemonicRaw.trim().split(/\s+/),
    },
  };
}

/** Construct the chain provider described by the resolved environment. */
export function createProvider(config: ProviderConfig): ChainProvider {
  if (config.kind === "yaci") {
    return config.adminUrl
      ? new YaciProvider(config.url, config.adminUrl)
      : new YaciProvider(config.url);
  }
  const provider = config.url
    ? new BlockfrostProvider(config.url)
    : new BlockfrostProvider(config.apiKey);
  if (config.url && config.apiKey) {
    // Mesh's URL constructor does not add the Blockfrost `project_id` header.
    // Demeter and custom Blockfrost-compatible endpoints still need it.
    (
      provider as unknown as {
        _axiosInstance: {
          defaults: { headers: { common: Record<string, string> } };
        };
      }
    )._axiosInstance.defaults.headers.common.project_id = config.apiKey;
  }
  return provider;
}

/**
 * Build a `NetworkInput` for public networks, or a `customNetwork` for a local
 * devnet whose slot clock is read from the indexer.
 */
export async function resolveNetwork(
  env: TournamentEnv,
  provider: ChainProvider,
): Promise<NetworkInput> {
  if (env.provider.kind !== "yaci") return env.network;

  let slotLengthMs = 1000;
  let epochLength = 432000;
  let magic: number | undefined;
  try {
    const genesis = await provider.get("genesis");
    if (Number(genesis?.slot_length) > 0)
      slotLengthMs = Number(genesis.slot_length) * 1000;
    if (Number(genesis?.epoch_length) > 0)
      epochLength = Number(genesis.epoch_length);
    if (Number.isSafeInteger(genesis?.network_magic))
      magic = genesis.network_magic;
  } catch {
    // No genesis endpoint (Yaci Store): keep the devnet default of 1 s slots.
  }
  const block = await provider.get("blocks/latest");
  const slot = Number(block?.slot);
  const time = Number(block?.time);
  if (!Number.isFinite(slot) || !Number.isFinite(time)) {
    throw new Error("The devnet returned no latest block to derive its timing");
  }
  return customNetwork({
    name: "devnet",
    magic,
    systemStart: time * 1000 - slot * slotLengthMs,
    slotLengthMs,
    epochLength,
  });
}

/** Wire up a provider, a mnemonic wallet and a TournamentContract. */
export async function createTournamentContractFromEnv(options: {
  env: TournamentEnv;
}): Promise<{
  contract: TournamentContract;
  wallet: MeshWallet;
  provider: ChainProvider;
}> {
  const { env } = options;
  const provider = createProvider(env.provider);
  const wallet = new MeshWallet({
    networkId: env.networkId,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: env.mnemonic },
  });
  await wallet.init();

  const contract = new TournamentContract({
    provider,
    network: await resolveNetwork(env, provider),
    wallet,
  });

  return { contract, wallet, provider };
}

/** Fund an address from Yaci's faucet. Amount is ADA, not lovelace. */
export async function topupOnDevnet(
  provider: ChainProvider,
  address: string,
  ada: string,
): Promise<boolean> {
  if (provider instanceof YaciProvider) {
    await provider.addressTopup(address, ada);
    return true;
  }
  return false;
}
