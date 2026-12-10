import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Award, CalendarDays, ExternalLink, Trophy, Users } from "lucide-react";

import { FollowButton } from "@/components/follow-button";
import { ProfileAvatar } from "@/components/profile-avatar";
import { StatusPill } from "@/components/status-pill";
import { STATUS_LABEL } from "@/lib/constants";
import { profileView } from "@/lib/social";
import { formatAda, formatDate, shortAddress, timeAgo } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function TraderPage({
  params,
}: {
  params: Promise<{ pkh: string }>;
}) {
  const { pkh } = await params;
  if (!/^[0-9a-f]{56}$/i.test(pkh)) notFound();
  const view = profileView(pkh);
  const { profile, stats } = view;

  return (
    <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
      <Link href="/fixtures" className="inline-flex items-center gap-2 text-xs text-white/40 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> Fixtures
      </Link>

      <div className="panel-strong mt-5 overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-lime-400/[0.12] via-cyan-300/[0.06] to-transparent" />
        <div className="px-5 pb-5 md:px-7">
          <div className="-mt-8 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <ProfileAvatar
                username={profile.username}
                color={profile.avatarColor}
                size="lg"
                className="h-20 w-20 text-xl ring-4 ring-ink-900"
              />
              <div className="pb-1">
                <h1 className="display text-3xl font-semibold">{profile.username}</h1>
                <p className="mono mt-1 text-[11px] text-white/35">{shortAddress(pkh, 10)}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pb-1">
              <FollowButton
                targetPkh={pkh}
                initialFollowing={false}
                initialFollowers={stats.followers}
              />
              {profile.twitter ? (
                <a
                  href={`https://x.com/${profile.twitter}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost !px-2 !py-1 text-xs"
                >
                  @{profile.twitter} <ExternalLink className="h-3 w-3" />
                </a>
              ) : null}
            </div>
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/50">
            {profile.bio || "This trader has not written a bio yet."}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Tournaments</p>
              <p className="mono mt-1 text-xl font-semibold">{stats.joined}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Wins</p>
              <p className="mono mt-1 text-xl font-semibold text-lime-300">{stats.wins}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Followers</p>
              <p className="mono mt-1 text-xl font-semibold">{stats.followers}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Following</p>
              <p className="mono mt-1 text-xl font-semibold">{stats.following}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
        <section>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-cyan-300" />
            <h2 className="display text-xl font-semibold">Fixtures</h2>
          </div>
          {view.tournaments.length === 0 ? (
            <p className="panel mt-4 p-5 text-sm text-white/40">
              No tournaments joined yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {view.tournaments.map((tournament) => (
                <Link
                  key={tournament.id}
                  href={`/tournaments/${tournament.id}`}
                  className="panel flex items-center justify-between gap-4 p-4 transition hover:border-lime-400/30"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusPill
                        status={tournament.status}
                        label={STATUS_LABEL[tournament.status] ?? tournament.status}
                      />
                      <span className="text-[10px] text-white/25">{formatDate(tournament.start_time)}</span>
                    </div>
                    <p className="display mt-2 truncate text-base font-semibold">{tournament.name}</p>
                  </div>
                  <div className="text-right">
                    <p className="label">Prize</p>
                    <p className="mono mt-1 text-sm text-lime-300">
                      {formatAda(BigInt(tournament.prize_pool_lovelace))}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-lime-300" />
            <h2 className="display text-xl font-semibold">Recent activity</h2>
          </div>
          {view.activity.length === 0 ? (
            <p className="panel mt-4 p-5 text-sm text-white/40">
              No public activity yet.
            </p>
          ) : (
            <div className="panel mt-4 divide-y divide-white/[0.05]">
              {view.activity.map((item) => (
                <div key={item.id} className="px-4 py-3">
                  <p className="text-xs leading-relaxed text-white/55">{item.message}</p>
                  <p className="mt-1 text-[10px] text-white/25">
                    {item.kind} · {timeAgo(item.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="panel mt-4 p-5">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-lime-300" />
              <p className="text-sm font-semibold">Badges</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip">
                <Trophy className="h-3 w-3" /> {stats.wins > 0 ? `${stats.wins}× champion` : "Contender"}
              </span>
              <span className="chip">
                <CalendarDays className="h-3 w-3" /> {stats.joined} fixtures
              </span>
              {stats.followers > 0 ? (
                <span className="chip">
                  <Users className="h-3 w-3" /> {stats.followers} followers
                </span>
              ) : null}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
