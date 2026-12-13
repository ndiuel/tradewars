import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Coins,
  LineChart,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { LandingMarketChart } from "@/components/landing-market-chart";
import { ProfileAvatar } from "@/components/profile-avatar";
import { SectionHeading } from "@/components/section-heading";
import { Stat } from "@/components/stat";
import { StatusPill } from "@/components/status-pill";
import { TournamentCard } from "@/components/tournament-card";
import { ASSETS, STATUS_LABEL } from "@/lib/constants";
import { db } from "@/lib/db";
import { fetchMarkets } from "@/lib/markets";
import { profileFor, upcomingFixtures } from "@/lib/social";
import { getParticipants, listTournaments } from "@/lib/tournaments";
import { formatAda, formatPct, formatUsd } from "@/lib/utils";

export const dynamic = "force-dynamic";

function protocolStats() {
  const row = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM tournaments) AS tournaments,
        (SELECT COUNT(*) FROM tournaments WHERE status IN ('active','registration_open')) AS live,
        (SELECT COUNT(*) FROM participants) AS participants,
        (SELECT COALESCE(SUM(CAST(prize_pool_lovelace AS INTEGER)), 0) FROM tournaments) AS prize_pool`,
    )
    .get() as {
    tournaments: number;
    live: number;
    participants: number;
    prize_pool: number;
  };
  return row;
}

export default async function LandingPage() {
  const stats = protocolStats();
  const live = listTournaments({ status: "registration_open", visibility: "public", limit: 3 });
  const active = listTournaments({ status: "active", visibility: "public", limit: 3 });
  const featured = [...live, ...active].slice(0, 3);
  const fixtures = upcomingFixtures(3);
  let markets: Awaited<ReturnType<typeof fetchMarkets>> | null = null;
  try {
    markets = await fetchMarkets();
  } catch {
    markets = null;
  }

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 grid-bg opacity-40" />
        <div className="absolute left-1/2 top-0 h-[420px] w-[900px] -translate-x-1/2 rounded-full bg-lime-400/[0.06] blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 pb-16 pt-16 md:pt-24 lg:grid-cols-[1.15fr_0.85fr] lg:px-8 lg:pb-24">
          <div>
            <div className="chip border-lime-400/20 bg-lime-400/[0.06] text-lime-300">
              <Sparkles className="h-3.5 w-3.5" />
              AlwaysTrue Cardano Hackathon · Preprod
            </div>
            <h1 className="display mt-6 max-w-3xl text-5xl font-semibold leading-[0.95] text-white sm:text-6xl lg:text-7xl">
              Trade the market.
              <br />
              <span className="text-lime-300">Win the pool.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/55">
              TradeWars turns virtual trading into a spectator sport. Create a
              tournament, invite traders, and let everyone compete with the same
              starting balance and live CoinGecko prices. Entry fees are escrowed
              by Cardano smart contracts and paid out by rules fixed before the
              first trade.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/tournaments" className="btn-primary">
                Explore tournaments <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/create" className="btn-secondary">
                Create a tournament
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-white/40">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-lime-300/70" /> Aiken escrow
              </span>
              <span className="inline-flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-cyan-300/70" /> Contract-library authorization
              </span>
              <span className="inline-flex items-center gap-2">
                <Coins className="h-4 w-4 text-white/50" /> ADA prizes
              </span>
            </div>
          </div>

          <div className="relative">
            <div className="panel-strong noise relative overflow-hidden p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="label">Market tape</p>
                  <p className="mt-1 text-xs text-white/40">
                    {markets
                      ? markets.stale
                        ? "Last cached CoinGecko snapshot"
                        : "Live CoinGecko USD prices"
                      : "Market data unavailable"}
                  </p>
                </div>
                <span className="chip">
                  <span className="h-1.5 w-1.5 rounded-full bg-lime-400" />
                  {markets ? (markets.stale ? "cached" : "live") : "offline"}
                </span>
              </div>
              <div className="mt-5 space-y-2">
                {ASSETS.map((asset) => {
                  const point = markets?.quotes.find((quote) => quote.id === asset.id);
                  return (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-ink-950/40 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-bold text-ink-950"
                          style={{ backgroundColor: asset.color }}
                        >
                          {asset.symbol.slice(0, 1)}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-white">{asset.symbol}</p>
                          <p className="text-[10px] text-white/35">{asset.name}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="mono text-sm text-white">
                          {point ? formatUsd(point.priceCents) : "—"}
                        </p>
                        <p
                          className={`mono text-[10px] ${
                            point && point.change24h >= 0
                              ? "text-lime-300/80"
                              : "text-coral-400/80"
                          }`}
                        >
                          {point ? formatPct(point.change24h) : "—"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 rounded-xl border border-lime-400/15 bg-lime-400/[0.05] p-4">
                <p className="label text-lime-300/80">Tournament payout</p>
                <p className="mono mt-2 text-2xl font-semibold text-white">
                  {formatAda(300_000_000n)}
                </p>
                <p className="mt-1 text-xs text-white/40">
                  Top three split the pool 60 / 25 / 15; preprod entry is 10 tADA per player.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Ticker */}
      <section className="border-y border-white/[0.07] bg-white/[0.015]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs lg:px-8">
          <div className="flex items-center gap-2 text-white/40">
            <LineChart className="h-4 w-4 text-lime-300/70" />
            <span>Market data by CoinGecko</span>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-white/45">
            {ASSETS.slice(0, 5).map((asset) => {
              const point = markets?.quotes.find((quote) => quote.id === asset.id);
              return (
                <span key={asset.id} className="inline-flex items-center gap-2">
                  <span className="text-white/25">{asset.symbol}</span>
                  <span className="mono">{point ? formatUsd(point.priceCents) : "—"}</span>
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* Live chart */}
      {markets ? (
        <section className="mx-auto max-w-7xl px-5 pt-8 lg:px-8">
          <SectionHeading
            eyebrow="Market terminal"
            title="The tape, in candles"
            description="Live CoinGecko spot prices and exchange OHLC candles. Open the full markets terminal for 7D, 30D, 90D and 1Y timeframes."
            action={
              <Link href="/markets" className="btn-secondary">
                Open markets <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
          <div className="mt-5">
            <LandingMarketChart quotes={markets.quotes} />
          </div>
        </section>
      ) : null}

      {/* Stats */}
      <section className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Tournaments created" value={String(stats.tournaments)} />
          <Stat label="Live now" value={String(stats.live)} tone="lime" />
          <Stat label="Registered traders" value={String(stats.participants)} tone="cyan" />
          <Stat
            label="Prize pools"
            value={formatAda(BigInt(stats.prize_pool))}
            tone="lime"
            hint="escrowed in tournament scripts"
          />
        </div>
      </section>

      {/* Tournaments */}
      <section className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
        <SectionHeading
          eyebrow="Open arenas"
          title="Pick your next competition"
          description="Every tournament is a separate Cardano script instance with its own prize pool, rules and settlement authority."
          action={
            <Link href="/tournaments" className="btn-secondary">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          }
        />
        {featured.length === 0 ? (
          <EmptyState
            className="mt-8"
            title="No tournaments yet"
            description="Be the first organiser. Create a tournament, open registration and invite traders to join with ADA."
            action={
              <Link href="/create" className="btn-primary">
                Create the first tournament
              </Link>
            }
          />
        ) : (
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {featured.map((tournament) => (
              <TournamentCard key={tournament.id} tournament={tournament} featured />
            ))}
          </div>
        )}
      </section>

      {/* Fixtures */}
      {fixtures.length > 0 ? (
        <section className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
          <SectionHeading
            eyebrow="Social fixtures"
            title="Next on the schedule"
            description="See who is already in before you commit. Follow traders to keep their fixtures in your feed."
            action={
              <Link href="/fixtures" className="btn-secondary">
                Full schedule <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
          <div className="mt-6 divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-white/[0.02]">
            {fixtures.map((fixture) => {
              const participants = getParticipants(fixture.id).slice(0, 5);
              return (
                <Link
                  key={fixture.id}
                  href={`/tournaments/${fixture.id}`}
                  className="flex flex-wrap items-center gap-4 px-5 py-4 transition hover:bg-white/[0.03]"
                >
                  <div className="w-24 shrink-0">
                    <p className="mono text-lg font-semibold">
                      {new Date(fixture.start_time).toLocaleTimeString("en-US", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                    <p className="text-[10px] text-white/30">
                      {new Date(fixture.start_time).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <StatusPill
                        status={fixture.status}
                        label={STATUS_LABEL[fixture.status] ?? fixture.status}
                      />
                      <span className="text-[10px] text-white/25">{fixture.visibility}</span>
                    </div>
                    <p className="display mt-1.5 text-base font-semibold">{fixture.name}</p>
                  </div>
                  <div className="hidden items-center gap-3 sm:flex">
                    <div className="flex -space-x-2">
                      {participants.map((participant) => {
                        const profile = profileFor(participant.pkh);
                        return (
                          <ProfileAvatar
                            key={participant.pkh}
                            username={profile.username}
                            color={profile.avatarColor}
                            size="sm"
                            className="ring-2 ring-ink-900"
                          />
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-white/30">
                      {fixture.participant_count} in
                    </span>
                  </div>
                  <div className="text-right">
                    <p className="label">Prize</p>
                    <p className="mono mt-1 text-sm text-lime-300">
                      {formatAda(BigInt(fixture.prize_pool_lovelace))}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* How it works */}
      <section className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
        <SectionHeading
          eyebrow="The loop"
          title="From entry fee to prize payout"
          description="Rules are frozen at creation. The settlement authority attests to results; the validator enforces the money."
        />
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Trophy,
              step: "01",
              title: "Create",
              body: "Choose entry fee, participant limits, virtual starting balance and a payout split. The script is parameterised by a one-shot seed UTxO.",
            },
            {
              icon: Users,
              step: "02",
              title: "Join",
              body: "Each participant pays ADA into their own deposit UTxO and receives a participation token. No shared pool UTxO to contend on.",
            },
            {
              icon: LineChart,
              step: "03",
              title: "Trade",
              body: "Buy and sell supported crypto with virtual cash at live CoinGecko prices. Every trade stores its price snapshot and source.",
            },
            {
              icon: LockKeyhole,
              step: "04",
              title: "Settle",
              body: "After the end time and dispute window, anyone can settle. The validator pays winners and the platform exactly once.",
            },
          ].map((item) => (
            <div key={item.step} className="panel p-5">
              <div className="flex items-center justify-between">
                <item.icon className="h-5 w-5 text-lime-300" />
                <span className="mono text-xs text-white/25">{item.step}</span>
              </div>
              <h3 className="display mt-5 text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/45">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Trust */}
      <section className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
        <div className="panel-strong grid gap-8 overflow-hidden p-6 md:grid-cols-2 md:p-8">
          <div>
            <p className="label text-cyan-300/80">Why the money is safe</p>
            <h2 className="display mt-3 text-3xl font-semibold leading-tight">
              The contract enforces the payout. The database never holds the keys.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-white/50">
              Deposits sit in Aiken-guarded UTxOs. Settlement requires the
              configured authority signature, a valid tournament state, and a
              payout whose total exactly equals the accounted prize pool. The
              organiser cannot change the split after registration.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-white/60">
              {[
                "Entry amounts, participant limits and deadlines checked on-chain",
                "Duplicate registration and late registration rejected",
                "No arbitrary withdrawal by the organiser",
                "Refunds only after a valid cancellation or failed minimum",
                "Platform fee capped at 10% and fixed at creation",
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-lime-300" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-ink-950/50 p-5">
            <div>
              <p className="label">Example · top three</p>
              <div className="mt-4 space-y-3">
                {[
                  { place: "1st", share: "60%", amount: "176.4 ADA", width: "60%" },
                  { place: "2nd", share: "25%", amount: "73.5 ADA", width: "25%" },
                  { place: "3rd", share: "15%", amount: "44.1 ADA", width: "15%" },
                ].map((row) => (
                  <div key={row.place}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/50">{row.place} · {row.share}</span>
                      <span className="mono text-white">{row.amount}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-lime-400 to-cyan-300"
                        style={{ width: row.width }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.03] p-4">
              <p className="text-xs leading-relaxed text-white/40">
                Pool: 20 × 10 ADA = 200 ADA. Platform fee 2% = 4 ADA. Net pool
                196 ADA. Fractions are rounded down; dust goes to first place.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-5 pb-10 pt-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-lime-400/20 bg-lime-400/[0.06] px-6 py-10 md:px-10">
          <div className="absolute right-0 top-0 h-64 w-64 rounded-full bg-lime-400/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <div>
              <p className="label text-lime-300/80">Your league, your rules</p>
              <h2 className="display mt-2 max-w-2xl text-3xl font-semibold leading-tight">
                Create a tournament for your community, DAO or trading desk.
              </h2>
              <p className="mt-2 max-w-xl text-sm text-white/50">
                Public or invite-only, sponsored or fully player-funded. The
                protocol handles escrow, accounting and payout.
              </p>
            </div>
            <Link href="/create" className="btn-primary">
              Launch a tournament <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
