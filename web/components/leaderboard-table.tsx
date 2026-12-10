import Link from "next/link";

import { ASSET_BY_ID } from "@/lib/constants";
import type { LeaderboardEntry } from "@/lib/portfolio";
import { formatPct, formatUsd, shortAddress } from "@/lib/utils";

export function LeaderboardTable({
  entries,
  limit,
}: {
  entries: LeaderboardEntry[];
  limit?: number;
}) {
  const rows = limit ? entries.slice(0, limit) : entries;
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.06] bg-ink-950/30 p-6 text-sm text-white/40">
        No ranked portfolios yet. Rankings appear once participants register.
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>
            <th className="table-head py-3 pr-3">#</th>
            <th className="table-head py-3 pr-3">Trader</th>
            <th className="table-head py-3 pr-3 text-right">Portfolio</th>
            <th className="table-head py-3 pr-3 text-right">Return</th>
            <th className="table-head py-3 pr-3 text-right">Trades</th>
            <th className="table-head py-3 pl-3">Allocation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((entry) => (
            <tr key={entry.pkh} className={entry.rank <= 3 ? "bg-white/[0.015]" : undefined}>
              <td className="table-cell pr-3">
                <span
                  className={`mono inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-semibold ${
                    entry.rank === 1
                      ? "bg-lime-400 text-ink-950"
                      : entry.rank === 2
                        ? "bg-cyan-300/20 text-cyan-200"
                        : entry.rank === 3
                          ? "bg-white/10 text-white/70"
                          : "text-white/35"
                  }`}
                >
                  {entry.rank}
                </span>
              </td>
              <td className="table-cell pr-3">
                <Link
                  href={`/traders/${entry.pkh}`}
                  className="mono text-xs text-white/70 hover:text-lime-300"
                >
                  {shortAddress(entry.pkh, 6)}
                </Link>
                <p className="text-[10px] text-white/25">{shortAddress(entry.walletAddress, 8)}</p>
              </td>
              <td className="table-cell pr-3 text-right">
                <p className="mono text-sm text-white">{formatUsd(entry.portfolioCents)}</p>
                <p className="mono text-[10px] text-white/30">{formatUsd(entry.cashCents)} cash</p>
              </td>
              <td className="table-cell pr-3 text-right">
                <span
                  className={`mono text-sm font-semibold ${
                    entry.returnPct >= 0 ? "text-lime-300" : "text-coral-400"
                  }`}
                >
                  {formatPct(entry.returnPct)}
                </span>
              </td>
              <td className="table-cell pr-3 text-right">
                <span className="mono text-xs text-white/45">{entry.trades}</span>
              </td>
              <td className="table-cell pl-3">
                <div className="flex h-2 w-32 overflow-hidden rounded-full bg-white/[0.06]">
                  {entry.composition.map((item) => {
                    const asset = ASSET_BY_ID.get(item.assetId);
                    return (
                      <span
                        key={item.assetId}
                        title={`${asset?.symbol ?? item.assetId} ${Math.round(item.weight * 100)}%`}
                        style={{
                          width: `${Math.max(2, item.weight * 100)}%`,
                          backgroundColor: asset?.color ?? "#64748b",
                        }}
                      />
                    );
                  })}
                </div>
                <p className="mt-1 text-[10px] text-white/25">
                  {entry.composition.length === 0
                    ? "100% cash"
                    : entry.composition
                        .slice(0, 3)
                        .map((item) => ASSET_BY_ID.get(item.assetId)?.symbol ?? item.assetId)
                        .join(" · ")}
                </p>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {limit && entries.length > limit ? (
        <div className="mt-3 text-right">
          <Link href="#" className="text-xs text-white/35">
            {entries.length - limit} more participants
          </Link>
        </div>
      ) : null}
    </div>
  );
}
