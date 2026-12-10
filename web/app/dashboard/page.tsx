import { CommunityPulse } from "@/components/community-pulse";
import { DashboardClient } from "@/components/dashboard-client";
import { SectionHeading } from "@/components/section-heading";
import { activityFeed } from "@/lib/social";
import { recentWinners } from "@/lib/tournaments";
import { formatAda, shortAddress, timeAgo } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  const winners = recentWinners();
  const activity = activityFeed({ limit: 12 });
  return (
    <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
      <SectionHeading
        eyebrow="Dashboard"
        title="Your trading desk"
        description="Virtual portfolios, competition status and every on-chain cash movement in one place."
      />
      <div className="mt-8">
        <DashboardClient />
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <CommunityPulse initialActivity={activity} />
        <div className="panel p-5">
          <p className="label text-lime-300/80">How to win</p>
          <h2 className="display mt-2 text-xl font-semibold">Social edge</h2>
          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-white/45">
            <li>Follow traders to see their entries and results in your feed.</li>
            <li>Fixtures show who is already in before you commit ADA.</li>
            <li>Tournament talk is public — call your picks and compare notes.</li>
            <li>Leaderboard ties break on the lower key hash, fixed up front.</li>
          </ul>
        </div>
      </div>

      <section className="mt-12">
        <div className="flex items-end justify-between">
          <div>
            <p className="label text-lime-300/80">Hall of fame</p>
            <h2 className="display mt-2 text-2xl font-semibold">Recent winners</h2>
          </div>
          <span className="text-xs text-white/30">Settled tournaments only</span>
        </div>
        {winners.length === 0 ? (
          <p className="panel mt-5 p-6 text-sm text-white/40">
            No tournament has settled yet. The first champion will appear here.
          </p>
        ) : (
          <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {winners.map((settlement) => {
              const parsed = JSON.parse(settlement.winners_json) as {
                participant: string;
                amount: string;
              }[];
              return (
                <div key={`${settlement.tournament_id}-${settlement.created_at}`} className="panel p-4">
                  <p className="label">{settlement.tournament_name}</p>
                  <div className="mt-3 space-y-2">
                    {parsed.map((winner, index) => (
                      <div key={winner.participant} className="flex items-center justify-between text-xs">
                        <span className="text-white/55">
                          #{index + 1} <span className="mono">{shortAddress(winner.participant)}</span>
                        </span>
                        <span className="mono text-lime-300">{formatAda(BigInt(winner.amount))}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[10px] text-white/25">{timeAgo(settlement.created_at)}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
