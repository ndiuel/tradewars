import { readFileSync, writeFileSync, existsSync } from "node:fs";

import { MeshWallet, resolvePaymentKeyHash } from "@meshsdk/core";
import { TournamentContract } from "cardano-tournament-protocol-off-chain";
import {
  createProvider,
  loadEnv,
  resolveNetwork,
  type ChainProvider,
  type TournamentEnv,
} from "cardano-tournament-protocol-off-chain/node";

export const DEMO_FILE = "data/preprod-demo.json";

export type DemoWallet = {
  name: "organiser" | "player2" | "player3";
  mnemonic: string;
  address: string;
};

export type DemoContext = {
  env: TournamentEnv;
  provider: ChainProvider;
  network: Awaited<ReturnType<typeof resolveNetwork>>;
  wallets: DemoWallet[];
};

export async function loadDemoContext(): Promise<DemoContext> {
  const envResult = loadEnv([
    "../off-chain/.env.local",
    "../.env",
    "../off-chain/.env",
  ]);
  if (!envResult.ok) {
    throw new Error(`Missing environment: ${envResult.missing.join(", ")}`);
  }
  const provider = createProvider(envResult.env.provider);
  const network = await resolveNetwork(envResult.env, provider);
  const wallets = JSON.parse(
    readFileSync("../off-chain/.wallets.local.json", "utf8"),
  ) as DemoWallet[];
  return { env: envResult.env, provider, network, wallets };
}

export async function walletFor(
  context: DemoContext,
  name: DemoWallet["name"],
) {
  const entry = context.wallets.find((wallet) => wallet.name === name);
  if (!entry) throw new Error(`Wallet ${name} not found`);
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: context.provider,
    submitter: context.provider,
    key: { type: "mnemonic", words: entry.mnemonic.split(/\s+/) },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  const pkh = resolvePaymentKeyHash(address);
  const contract = new TournamentContract({
    provider: context.provider,
    network: context.network,
    wallet,
  });
  return { ...entry, wallet, contract, pkh, changeAddress: address };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitForTx(
  context: DemoContext,
  txHash: string,
  tries = 90,
): Promise<void> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      const utxos = await context.provider.fetchUTxOs(txHash);
      if (utxos.length > 0) return;
    } catch {
      // not indexed yet
    }
    await wait(2000);
  }
  throw new Error(`Timed out waiting for ${txHash}`);
}

export async function waitUntil(timestamp: number, label: string): Promise<void> {
  const remaining = timestamp - Date.now();
  if (remaining <= 0) return;
  console.log(`Waiting ${Math.ceil(remaining / 60_000)} min for ${label}…`);
  await wait(remaining + 3_000);
}

export function readDemo<T>(): T {
  if (!existsSync(DEMO_FILE)) throw new Error("Run the create step first");
  return JSON.parse(readFileSync(DEMO_FILE, "utf8")) as T;
}

export function writeDemo(value: unknown): void {
  writeFileSync(
    DEMO_FILE,
    JSON.stringify(
      value,
      (_, item) => (typeof item === "bigint" ? item.toString() : item),
      2,
    ),
  );
}
