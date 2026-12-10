"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, ExternalLink, Wallet } from "lucide-react";

import { useWallet } from "@/components/providers";
import { ProfileEditor } from "@/components/profile-editor";
import { explorerAddressUrl, explorerTxUrl } from "@/lib/client-chain";
import { formatAda, shortAddress, timeAgo } from "@/lib/utils";

type TxRow = {
  id: number;
  tournament_id: string | null;
  kind: string;
  tx_hash: string;
  created_at: number;
};

export function WalletClient() {
  const { wallet, address, pkh, connect, available, disconnect } = useWallet();
  const [transactions, setTransactions] = useState<TxRow[]>([]);
  const [balance, setBalance] = useState<string | null>(null);

  useEffect(() => {
    if (!pkh) return;
    fetch(`/api/wallet/${pkh}/transactions`)
      .then((response) => response.json())
      .then((json) => setTransactions(json.transactions ?? []))
      .catch(() => undefined);
  }, [pkh]);

  useEffect(() => {
    if (!wallet) return;
    wallet
      .getBalance()
      .then((value) => {
        const lovelace = value
          .filter((asset: { unit: string }) => asset.unit === "lovelace")
          .reduce((sum: number, asset: { quantity: string }) => sum + Number(asset.quantity), 0);
        setBalance(formatAda(BigInt(lovelace)));
      })
      .catch(() => undefined);
  }, [wallet]);

  if (!wallet || !address) {
    return (
      <div className="panel p-8 text-center">
        <Wallet className="mx-auto h-6 w-6 text-lime-300" />
        <h2 className="display mt-4 text-xl font-semibold">Connect your wallet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/45">
          TradeWars uses CIP-30 wallet connectors. Your keys never leave your
          wallet; the app only builds transactions for you to sign.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {available.length > 0 ? (
            available.map((item) => (
              <button key={item.id} onClick={() => connect(item.id)} className="btn-primary">
                {item.name}
              </button>
            ))
          ) : (
            <p className="text-sm text-white/45">Install Lace, Eternl or Vespr.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-4">
        <div className="panel p-5">
          <p className="label">Connected wallet</p>
          <p className="mono mt-2 break-all text-sm text-white">{address}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-white/[0.06] p-3">
              <p className="label">Balance</p>
              <p className="mono mt-1 text-lime-300">{balance ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-white/[0.06] p-3">
              <p className="label">Payment key</p>
              <p className="mono mt-1 text-white/70">{shortAddress(pkh ?? "", 8)}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={explorerAddressUrl(address)}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary !px-3 !py-1.5 text-xs"
            >
              Cardanoscan <ExternalLink className="h-3 w-3" />
            </a>
            <button onClick={disconnect} className="btn-ghost !px-3 !py-1.5 text-xs">
              Disconnect
            </button>
          </div>
        </div>

        <div className="panel p-5">
          <p className="label">How funds move</p>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-white/45">
            <li>Entry fees become separate deposit UTxOs at the tournament script.</li>
            <li>Sponsors add ADA-only UTxOs to the same prize pool.</li>
            <li>Settlement pays winners and the platform in one transaction.</li>
            <li>Refunds are available only after a valid cancellation.</li>
          </ul>
        </div>

        <ProfileEditor />
      </div>

      <div className="panel p-5">
        <div className="flex items-center justify-between">
          <p className="label">Transaction history</p>
          <span className="text-[10px] text-white/25">{transactions.length} records</span>
        </div>
        {transactions.length === 0 ? (
          <p className="mt-5 text-sm text-white/40">
            No TradeWars transactions recorded for this wallet yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-white/[0.05]">
            {transactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm capitalize text-white/75">{tx.kind}</p>
                  <p className="mono text-[10px] text-white/30">{tx.tx_hash}</p>
                </div>
                <div className="flex items-center gap-3 text-right">
                  <span className="text-[10px] text-white/30">{timeAgo(tx.created_at)}</span>
                  <Link
                    href={explorerTxUrl(tx.tx_hash)}
                    target="_blank"
                    className="text-lime-300"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
