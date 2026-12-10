import Link from "next/link";
import { ArrowUpRight, Users } from "lucide-react";

import { Countdown } from "@/components/countdown";
import { StatusPill } from "@/components/status-pill";
import { STATUS_LABEL } from "@/lib/constants";
import type { TournamentCard as TournamentCardType } from "@/lib/tournaments";
import { cn, formatAda, formatDate, splitBpsToPercent } from "@/lib/utils";

export function TournamentCard({
  tournament,
  featured = false,
}: {
  tournament: TournamentCardType;
  featured?: boolean;
}) {
  const entry = BigInt(tournament.entry_fee_lovelace);
  const pool =
    BigInt(tournament.prize_pool_lovelace) > 0n
      ? BigInt(tournament.prize_pool_lovelace)
      : entry * BigInt(tournament.participant_count);
  const target =
    tournament.status === "registration_open"
      ? tournament.registration_deadline
      : tournament.status === "active"
        ? tournament.end_time
        : null;

  return (
    <Link
      href={`/tournaments/${tournament.id}`}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 transition hover:border-lime-400/30 hover:bg-white/[0.04]",
        featured && "md:p-6",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <StatusPill
            status={tournament.status}
            label={STATUS_LABEL[tournament.status] ?? tournament.status}
          />
          <h3 className="display mt-3 text-xl font-semibold leading-tight text-white">
            {tournament.name}
          </h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/40">
            {tournament.description || "A TradeWars virtual trading competition."}
          </p>
        </div>
        <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-white/25 transition group-hover:text-lime-300" />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
          <p className="label">Prize pool</p>
          <p className="mono mt-1 text-lg font-semibold text-lime-300">
            {formatAda(pool)}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
          <p className="label">Entry</p>
          <p className="mono mt-1 text-lg font-semibold text-white">
            {formatAda(entry)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/45">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" />
          {tournament.participant_count}/{tournament.max_participants}
        </span>
        <span>{splitBpsToPercent(tournament.payout_shares)} payout</span>
        <span>{formatDate(tournament.start_time)}</span>
        {target ? (
          <span className="text-lime-300/80">
            <Countdown
              target={target}
              prefix={tournament.status === "active" ? "Ends in" : "Closes in"}
            />
          </span>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-white/35">
        <span className="mono">{tournament.id.slice(0, 10)}…</span>
        <span>
          {tournament.status === "settled"
            ? "Final standings"
            : `$${(tournament.initial_balance_cents / 100).toLocaleString()} start`}
        </span>
      </div>
    </Link>
  );
}
