"use client";

import { BlockfrostProvider, type TxWallet } from "@meshsdk/core";
import { TournamentContract } from "cardano-tournament-protocol-off-chain";
import type { BrowserWallet } from "@meshsdk/core";

import { createBlockfrostProvider } from "@/lib/blockfrost";

export const CLIENT_NETWORK = (process.env.NEXT_PUBLIC_CARDANO_NETWORK ??
  "preprod") as "preview" | "preprod" | "mainnet";

let provider: BlockfrostProvider | null = null;

export function getBrowserProvider(): BlockfrostProvider {
  const key =
    process.env.NEXT_PUBLIC_BLOCKFROST_PROJECT_ID ??
    process.env.NEXT_PUBLIC_BLOCKFROST_API_KEY;
  if (!key) {
    throw new Error(
      "Set NEXT_PUBLIC_BLOCKFROST_PROJECT_ID to a Blockfrost preprod project id so the wallet can read protocol parameters and UTxOs.",
    );
  }
  if (!provider) {
    provider = createBlockfrostProvider(
      key,
      process.env.NEXT_PUBLIC_BLOCKFROST_ENDPOINT,
    );
  }
  return provider;
}

export function getBrowserContract(wallet: BrowserWallet): TournamentContract {
  return new TournamentContract({
    provider: getBrowserProvider(),
    network: CLIENT_NETWORK,
    wallet: wallet as unknown as TxWallet,
  });
}

export function explorerTxUrl(hash: string): string {
  const base =
    CLIENT_NETWORK === "mainnet"
      ? "https://cardanoscan.io/transaction/"
      : `https://${CLIENT_NETWORK}.cardanoscan.io/transaction/`;
  return base + hash;
}

export function explorerAddressUrl(address: string): string {
  const base =
    CLIENT_NETWORK === "mainnet"
      ? "https://cardanoscan.io/address/"
      : `https://${CLIENT_NETWORK}.cardanoscan.io/address/`;
  return base + address;
}
