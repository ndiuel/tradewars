import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  Coins,
  ExternalLink,
  ShieldCheck,
  Timer,
  Trophy,
  Users,
} from "lucide-react";

import { Countdown } from "@/components/countdown";
import { FollowButton } from "@/components/follow-button";
import { LeaderboardTable } from "@/components/leaderboard-table";
import { ProfileAvatar } from "@/components/profile-avatar";
import { SectionHeading } from "@/components/section-heading";
import { ShareButtons } from "@/components/share-buttons";
import { StatusPill } from "@/components/status-pill";
import { TournamentActions } from "@/components/tournament-actions";
import { TournamentTalk } from "@/components/tournament-talk";
import { getComments, profileFor } from "@/lib/social";
import { STATUS_LABEL } from "@/lib/constants";
import {
  getParticipants,
  getTournament,
  leaderboardFor,
} from "@/lib/tournaments";
import {
  formatAda,
  formatDate,
  formatDuration,
  splitBpsToPercent,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tournament = getTournament(id);
  if (!tournament) notFound();
  const entries = leaderboardFor(id);
  const participants = getParticipants(id);
  const comments = getComments(id);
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
    <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
      <Link
        href="/tournaments"
        className="inline-flex items-center gap-2 text-xs text-white/40 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All tournaments
      </Link>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill
              status={tournament.status}
              label={STATUS_LABEL[tournament.status] ?? tournament.status}
            />
            <span className="chip">{tournament.visibility === "public" ? "Public" : "Invite only"}</span>
            {tournament.sponsor_name ? (
              <span className="chip border-cyan-300/20 bg-cyan-300/[0.06] text-cyan-200">
                Sponsored by {tournament.sponsor_name}
              </span>
            ) : null}
          </div>
          <h1 className="display mt-3 max-w-3xl text-4xl font-semibold leading-tight md:text-5xl">
            {tournament.name}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/50">
            {tournament.description || "A TradeWars virtual trading competition."}
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <ShareButtons
            title={tournament.name}
            path={`/tournaments/${id}`}
            inviteCode={tournament.invite_code}
          />
          <div className="flex flex-wrap gap-2">
          {tournament.status === "active" ? (
            <Link href={`/tournaments/${id}/trade`} className="btn-primary">
              Trade now <ArrowUpRight className="h-4 w-4" />
            </Link>
          ) : null}
          <Link href={`/tournaments/${id}/leaderboard`} className="btn-secondary">
            Full leaderboard
          </Link>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-4">
          <p className="label">Prize pool</p>
          <p className="mono mt-2 text-2xl font-semibold text-lime-300">{formatAda(pool)}</p>
          <p className="mt-1 text-[11px] text-white/35">{participants.length} entries + sponsors</p>
        </div>
        <div className="panel p-4">
          <p className="label">Entry fee</p>
          <p className="mono mt-2 text-2xl font-semibold">{formatAda(entry)}</p>
          <p className="mt-1 text-[11px] text-white/35">ADA · locked until settlement</p>
        </div>
        <div className="panel p-4">
          <p className="label">Participants</p>
          <p className="mono mt-2 text-2xl font-semibold">
            {participants.length}
            <span className="text-sm text-white/30"> / {tournament.max_participants}</span>
          </p>
          <p className="mt-1 text-[11px] text-white/35">minimum {tournament.min_participants}</p>
        </div>
        <div className="panel p-4">
          <p className="label">{tournament.status === "active" ? "Ends in" : "Starts"}</p>
          <p className="mono mt-2 text-2xl font-semibold">
            {target ? <Countdown target={target} /> : formatDate(tournament.start_time)}
          </p>
          <p className="mt-1 text-[11px] text-white/35">
            {formatDuration(tournament.start_time, tournament.end_time)} competition
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.6fr_0.9fr]">
        <div className="space-y-8">
          <section>
            <SectionHeading
              eyebrow="Live standings"
              title="Leaderboard"
              description="Ranked by percentage return on the virtual starting balance. Ties break on the lower participant key hash, fixed before the first trade."
              action={
                entries.length > 0 ? (
                  <Link href={`/tournaments/${id}/leaderboard`} className="btn-ghost !px-2 text-xs">
                    View all <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                ) : null
              }
            />
            <div className="panel mt-4 p-4">
              <LeaderboardTable entries={entries} limit={8} />
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <div className="panel p-5">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-lime-300" />
                <h3 className="display text-lg font-semibold">Payout structure</h3>
              </div>
              <div className="mt-4 space-y-3">
                {tournament.payout_shares.map((share, index) => (
                  <div key={share}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/50">
                        {["1st", "2nd", "3rd"][index] ?? `#${index + 1}`} place
                      </span>
                      <span className="mono text-white">{share / 100}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-lime-400 to-cyan-300"
                        style={{ width: `${share / 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-white/35">
                {splitBpsToPercent(tournament.payout_shares)} · platform fee{" "}
                {(tournament.platform_fee_bps / 100).toFixed(2)}% · dispute window{" "}
                {Math.round(tournament.dispute_window / 60_000)} min
              </p>
            </div>

            <div className="panel p-5">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-cyan-300" />
                <h3 className="display text-lg font-semibold">Schedule</h3>
              </div>
              <dl className="mt-4 space-y-3 text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-white/40">Registration closes</dt>
                  <dd className="text-right text-white">{formatDate(tournament.registration_deadline)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/40">Trading starts</dt>
                  <dd className="text-right text-white">{formatDate(tournament.start_time)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/40">Trading ends</dt>
                  <dd className="text-right text-white">{formatDate(tournament.end_time)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/40">Starting balance</dt>
                  <dd className="mono text-right text-white">
                    ${(tournament.initial_balance_cents / 100).toLocaleString()}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <section>
            <SectionHeading eyebrow="Rules" title="How this tournament settles" />
            <div className="panel mt-4 space-y-3 p-5 text-sm leading-relaxed text-white/50">
              <p>
                Portfolios start at{" "}
                <span className="text-white">
                  ${(tournament.initial_balance_cents / 100).toLocaleString()}
                </span>{" "}
                of virtual USD. Trades execute at CoinGecko spot prices with a
                0.10% simulated fee.
              </p>
              <p>
                At the end time the leaderboard is frozen with a price snapshot.
                The settlement authority ({tournament.settlement_authority_pkh.slice(0, 12)}…)
                submits the ranked winners and a 32-byte results hash. The
                on-chain validator verifies the winners are registered
                participants and that the payout split matches the configuration.
              </p>
              <p>
                After the dispute window ({Math.round(tournament.dispute_window / 60_000)} minutes),
                anyone can settle. The transaction pays winners and the platform
                exactly once; remaining state is retained on-chain for audit.
              </p>
              <p className="text-white/35">
                Trust assumption: the final ranking is computed off-chain and
                attested by the authority. Trade records, price snapshots and the
                results hash are public so the calculation is reproducible. The
                contract does not independently re-run the strategy.
              </p>
            </div>
          </section>

          <section>
            <SectionHeading eyebrow="Field" title={`Participants (${participants.length})`} />
            <div className="panel mt-4 divide-y divide-white/[0.05]">
              {participants.length === 0 ? (
                <p className="p-5 text-sm text-white/40">No one has joined yet.</p>
              ) : (
                participants.map((participant) => {
                  const profile = profileFor(participant.pkh);
                  return (
                  <div key={participant.pkh} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ProfileAvatar
                        username={profile.username}
                        color={profile.avatarColor}
                      />
                      <div>
                        <Link
                          href={`/traders/${participant.pkh}`}
                          className="text-xs font-semibold text-white/80 hover:text-lime-300"
                        >
                          {profile.username}
                        </Link>
                        <p className="mono text-[10px] text-white/25">
                          {participant.pkh.slice(0, 16)}…
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <FollowButton
                        targetPkh={participant.pkh}
                        initialFollowing={false}
                        initialFollowers={0}
                        compact
                      />
                      <span className="chip">{participant.status}</span>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </section>

          <TournamentTalk tournamentId={id} initialComments={comments} />
        </div>

        <aside className="space-y-4">
          <TournamentActions
            tournament={tournament}
            participantPkhs={participants.map((participant) => participant.pkh)}
          />

          <div className="panel p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-lime-300" />
              <h3 className="display text-lg font-semibold">On-chain instance</h3>
            </div>
            <dl className="mt-4 space-y-3 text-[11px]">
              <div>
                <dt className="label">Tournament id / policy</dt>
                <dd className="mono mt-1 break-all text-white/55">{tournament.id}</dd>
              </div>
              <div>
                <dt className="label">Script address</dt>
                <dd className="mono mt-1 break-all text-white/55">{tournament.script_address}</dd>
              </div>
              <div>
                <dt className="label">Seed UTxO</dt>
                <dd className="mono mt-1 break-all text-white/55">
                  {tournament.seed_tx_hash}#{tournament.seed_output_index}
                </dd>
              </div>
              <div>
                <dt className="label">Organiser</dt>
                <dd className="mono mt-1 break-all text-white/55">
                  {tournament.organiser_pkh}
                </dd>
              </div>
            </dl>
            <a
              href={`https://${process.env.NEXT_PUBLIC_CARDANO_NETWORK === "mainnet" ? "cardanoscan.io" : `${process.env.NEXT_PUBLIC_CARDANO_NETWORK ?? "preprod"}.cardanoscan.io`}/address/${tournament.script_address}`}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-1 text-xs text-lime-300 hover:underline"
            >
              Inspect on Cardanoscan <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {tournament.sponsor_name ? (
            <div className="panel border-cyan-300/15 bg-cyan-300/[0.04] p-5">
              <p className="label text-cyan-200/80">Sponsor</p>
              <h3 className="display mt-2 text-lg font-semibold">{tournament.sponsor_name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/45">
                {tournament.sponsor_description}
              </p>
            </div>
          ) : null}

          <div className="panel p-5">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-white/50" />
              <h3 className="display text-lg font-semibold">Prize accounting</h3>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-white/40">Entries</span><span className="mono">{formatAda(entry * BigInt(participants.length))}</span></div>
              <div className="flex justify-between"><span className="text-white/40">Sponsors</span><span className="mono">{formatAda(BigInt(tournament.prize_pool_lovelace) - entry * BigInt(participants.length) > 0n ? BigInt(tournament.prize_pool_lovelace) - entry * BigInt(participants.length) : 0n)}</span></div>
              <div className="flex justify-between border-t border-white/[0.06] pt-2"><span className="text-white/40">Total pool</span><span className="mono text-lime-300">{formatAda(pool)}</span></div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-white/25">
              Platform fee is deducted at settlement. Dust below the minimum
              output is folded into first place.
            </p>
          </div>

          {tournament.visibility === "private" && tournament.invite_code ? (
            <div className="panel p-5">
              <p className="label">Invite code</p>
              <p className="mono mt-2 text-lg text-lime-300">{tournament.invite_code}</p>
              <p className="mt-1 text-[11px] text-white/35">
                Share this code with your community. Privacy is enforced by the
                app; the script address is still public on-chain.
              </p>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
