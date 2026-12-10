"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, ArrowRight, Coins, Trophy, Users } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { Stat } from "@/components/stat";
import { StatusPill } from "@/components/status-pill";
import { useWallet } from "@/components/providers";
import { STATUS_LABEL } from "@/lib/constants";
import type { TournamentCard } from "@/lib/tournaments";
import { formatAda, formatDate, formatUsd, shortAddress, timeAgo } from "@/lib/utils";

type DashboardData = {
  tournaments: TournamentCard[];
  transactions: {
    id: number;
    tournament_id: string | null;
    kind: string;
    tx_hash: string;
    created_at: number;
  }[];
  trades: {
    id: number;
    tournament_id: string;
    tournamentName: string;
    asset_id: string;
    side: string;
    quantity: number;
    price_cents: number;
    value_cents: number;
    created_at: number;
  }[];
};

export function DashboardClient() {
  const { wallet, address, pkh, connect, available } = useWallet();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pkh) return;
    setLoading(true);
    fetch(`/api/dashboard/${pkh}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load dashboard");
        return response.json();
      })
      .then((json) => setData(json))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed"))
      .finally(() => setLoading(false));
  }, [pkh]);

  if (!wallet || !address) {
    return (
      <EmptyState
        title="Connect a wallet to see your desk"
        description="Your dashboard shows the tournaments you joined, your virtual portfolios and every on-chain entry, prize and refund."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {available.length > 0 ? (
              available.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  onClick={() => connect(item.id)}
                  className="btn-primary"
                >
                  Connect {item.name}
                </button>
              ))
            ) : (
              <span className="text-sm text-white/45">
                Install Lace, Eternl or Vespr to continue.
              </span>
            )}
          </div>
        }
      />
    );
  }

  const active = data?.tournaments.filter((t) =>
    ["registration_open", "active"].includes(t.status),
  ) ?? [];
  const prizeTotal = (data?.tournaments ?? []).reduce(
    (sum, t) => sum + BigInt(t.prize_pool_lovelace),
    0n,
  );

  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Your competitions" value={String(data?.tournaments.length ?? 0)} />
        <Stat label="Active" value={String(active.length)} tone="lime" />
        <Stat label="Escrowed prizes" value={formatAda(prizeTotal)} tone="cyan" />
        <Stat
          label="Wallet"
          value={shortAddress(address, 5)}
          hint={pkh ? `pkh ${pkh.slice(0, 12)}…` : undefined}
        />
      </div>

      <section>
        <div className="flex items-end justify-between">
          <div>
            <p className="label text-lime-300/80">Your desk</p>
            <h2 className="display mt-2 text-2xl font-semibold">Current competitions</h2>
          </div>
          <Link href="/tournaments" className="btn-secondary">
            Find more <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {loading ? (
          <div className="panel mt-5 p-8 text-sm text-white/40">Loading…</div>
        ) : !data || data.tournaments.length === 0 ? (
          <EmptyState
            className="mt-5"
            title="You haven't joined a tournament yet"
            description="Join an open competition with ADA, receive a virtual trading balance, and start building a track record."
            action={
              <Link href="/tournaments" className="btn-primary">
                Explore open tournaments
              </Link>
            }
          />
        ) : (
          <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {data.tournaments.map((tournament) => (
              <Link
                key={tournament.id}
                href={`/tournaments/${tournament.id}`}
                className="panel p-4 transition hover:border-lime-400/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <StatusPill
                    status={tournament.status}
                    label={STATUS_LABEL[tournament.status] ?? tournament.status}
                  />
                  <Trophy className="h-4 w-4 text-white/25" />
                </div>
                <h3 className="display mt-3 text-lg font-semibold">{tournament.name}</h3>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="label">Prize pool</p>
                    <p className="mono mt-1 text-lime-300">
                      {formatAda(BigInt(tournament.prize_pool_lovelace))}
                    </p>
                  </div>
                  <div>
                    <p className="label">Entry</p>
                    <p className="mono mt-1">{formatAda(BigInt(tournament.entry_fee_lovelace))}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3 text-[11px] text-white/35">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" /> {tournament.participant_count}
                  </span>
                  <span>{formatDate(tournament.start_time)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-300" />
            <h3 className="display text-lg font-semibold">Recent trades</h3>
          </div>
          {!data || data.trades.length === 0 ? (
            <p className="mt-4 text-sm text-white/40">
              No virtual trades yet. Open a live tournament to start trading.
            </p>
          ) : (
            <div className="mt-4 space-y-2">
              {data.trades.slice(0, 8).map((trade) => (
                <div
                  key={trade.id}
                  className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-ink-950/40 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        trade.side === "buy"
                          ? "bg-lime-400/10 text-lime-300"
                          : "bg-coral-400/10 text-coral-400"
                      }`}
                    >
                      {trade.side}
                    </span>
                    <span className="font-semibold uppercase">{trade.asset_id}</span>
                    <span className="text-white/30">{trade.tournamentName}</span>
                  </div>
                  <div className="text-right">
                    <p className="mono">{formatUsd(trade.value_cents)}</p>
                    <p className="text-[10px] text-white/30">{timeAgo(trade.created_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel p-5">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-lime-300" />
            <h3 className="display text-lg font-semibold">On-chain activity</h3>
          </div>
          {!data || data.transactions.length === 0 ? (
            <p className="mt-4 text-sm text-white/40">
              Entry transactions, prizes and refunds will appear here.
            </p>
          ) : (
            <div className="mt-4 space-y-2">
              {data.transactions.slice(0, 8).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-ink-950/40 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="capitalize text-white/70">{tx.kind}</p>
                    <p className="mono text-[10px] text-white/30">{tx.tx_hash.slice(0, 16)}…</p>
                  </div>
                  <span className="text-[10px] text-white/30">{timeAgo(tx.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {error ? <p className="text-sm text-coral-400">{error}</p> : null}
    </div>
  );
}
