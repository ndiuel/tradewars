import Link from "next/link";
import { CalendarDays, Clock3, Users } from "lucide-react";

import { ProfileAvatar } from "@/components/profile-avatar";
import { SectionHeading } from "@/components/section-heading";
import { StatusPill } from "@/components/status-pill";
import { STATUS_LABEL } from "@/lib/constants";
import { profileFor, upcomingFixtures } from "@/lib/social";
import { getParticipants, listTournaments } from "@/lib/tournaments";
import { formatAda, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function dayKey(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

export default function FixturesPage() {
  const fixtures = upcomingFixtures(24);
  const live = listTournaments({ status: "active", limit: 6 });
  const groups = new Map<string, typeof fixtures>();
  for (const fixture of fixtures) {
    const key = dayKey(fixture.start_time);
    groups.set(key, [...(groups.get(key) ?? []), fixture]);
  }

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
      <SectionHeading
        eyebrow="Social fixtures"
        title="The schedule"
        description="Upcoming tournaments, who is already in, and the next start times. Follow traders to see their fixtures first."
        action={
          <Link href="/create" className="btn-primary">
            Add a fixture
          </Link>
        }
      />

      {live.length > 0 ? (
        <section className="mt-8">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-300" />
            <h2 className="label text-cyan-300/80">Live now</h2>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {live.map((tournament) => {
              const participants = getParticipants(tournament.id).slice(0, 5);
              return (
                <Link
                  key={tournament.id}
                  href={`/tournaments/${tournament.id}`}
                  className="panel p-4 transition hover:border-cyan-300/30"
                >
                  <div className="flex items-center justify-between">
                    <StatusPill
                      status={tournament.status}
                      label={STATUS_LABEL[tournament.status] ?? tournament.status}
                    />
                    <Clock3 className="h-4 w-4 text-white/25" />
                  </div>
                  <h3 className="display mt-3 text-lg font-semibold">{tournament.name}</h3>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-white/40">Prize</span>
                    <span className="mono text-lime-300">
                      {formatAda(BigInt(tournament.prize_pool_lovelace))}
                    </span>
                  </div>
                  <div className="mt-3 flex -space-x-2">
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
                    {tournament.participant_count > 5 ? (
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-[9px] text-white/50 ring-2 ring-ink-900">
                        +{tournament.participant_count - 5}
                      </span>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {fixtures.length === 0 ? (
        <div className="panel mt-8 p-10 text-center">
          <CalendarDays className="mx-auto h-6 w-6 text-white/30" />
          <h2 className="display mt-3 text-xl font-semibold">No fixtures scheduled</h2>
          <p className="mt-2 text-sm text-white/40">
            Create the next tournament and it will appear on this schedule.
          </p>
          <Link href="/create" className="btn-primary mt-5">
            Create a tournament
          </Link>
        </div>
      ) : (
        <div className="mt-10 space-y-10">
          {[...groups.entries()].map(([day, items]) => (
            <section key={day}>
              <div className="flex items-center gap-3">
                <h2 className="display text-xl font-semibold">{day}</h2>
                <div className="h-px flex-1 bg-white/[0.07]" />
                <span className="text-[10px] text-white/25">{items.length} fixture{items.length === 1 ? "" : "s"}</span>
              </div>
              <div className="mt-4 space-y-3">
                {items.map((tournament) => {
                  const participants = getParticipants(tournament.id).slice(0, 6);
                  return (
                    <Link
                      key={tournament.id}
                      href={`/tournaments/${tournament.id}`}
                      className="panel flex flex-col gap-4 p-4 transition hover:border-lime-400/30 md:flex-row md:items-center"
                    >
                      <div className="flex w-28 shrink-0 items-baseline gap-2 whitespace-nowrap md:block">
                        <p className="mono text-2xl font-semibold text-white">
                          {new Date(tournament.start_time).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        <p className="text-[10px] text-white/30">
                          {new Date(tournament.start_time).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                        </p>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill
                            status={tournament.status}
                            label={STATUS_LABEL[tournament.status] ?? tournament.status}
                          />
                          <span className="chip">{tournament.visibility}</span>
                        </div>
                        <h3 className="display mt-2 text-lg font-semibold">{tournament.name}</h3>
                        <p className="mt-1 line-clamp-1 text-xs text-white/40">
                          {tournament.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-5 md:justify-end">
                        <div>
                          <p className="label">Prize</p>
                          <p className="mono mt-1 text-sm text-lime-300">
                            {formatAda(BigInt(tournament.prize_pool_lovelace))}
                          </p>
                        </div>
                        <div>
                          <p className="label">Entry</p>
                          <p className="mono mt-1 text-sm">
                            {formatAda(BigInt(tournament.entry_fee_lovelace))}
                          </p>
                        </div>
                        <div className="hidden sm:block">
                          <p className="label">Field</p>
                          <div className="mt-1 flex -space-x-2">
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
                            <span className="flex h-7 items-center gap-1 rounded-full bg-white/[0.06] px-2 text-[9px] text-white/45 ring-2 ring-ink-900">
                              <Users className="h-2.5 w-2.5" />
                              {tournament.participant_count}
                            </span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="mt-8 text-[10px] text-white/25">
        Times shown in your local timezone · {formatDate(Date.now())}
      </p>
    </div>
  );
}
