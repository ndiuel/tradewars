import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { LeaderboardTable } from "@/components/leaderboard-table";
import { SectionHeading } from "@/components/section-heading";
import { getTournament, leaderboardFor } from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tournament = getTournament(id);
  if (!tournament) notFound();
  const entries = leaderboardFor(id);
  return (
    <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
      <Link
        href={`/tournaments/${id}`}
        className="inline-flex items-center gap-2 text-xs text-white/40 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to tournament
      </Link>
      <SectionHeading
        className="mt-5"
        eyebrow="Standings"
        title={`${tournament.name} leaderboard`}
        description="Percentage return on the virtual starting balance. Prices are the latest stored CoinGecko snapshots; after settlement the frozen end-of-tournament prices are used."
        action={
          tournament.status === "active" ? (
            <Link href={`/tournaments/${id}/trade`} className="btn-primary">
              Open trading terminal
            </Link>
          ) : null
        }
      />
      <div className="panel mt-6 p-5">
        <LeaderboardTable entries={entries} />
      </div>
      <div className="mt-4 grid gap-3 text-xs text-white/35 md:grid-cols-3">
        <div className="panel p-4">
          <p className="label">Tie rule</p>
          <p className="mt-2 leading-relaxed">
            Higher percentage return wins. Ties break on the lower participant
            key hash, lexicographically, fixed before the first trade.
          </p>
        </div>
        <div className="panel p-4">
          <p className="label">Valuation</p>
          <p className="mt-2 leading-relaxed">
            Portfolio value = virtual cash + quantity × latest price for every
            held asset.
          </p>
        </div>
        <div className="panel p-4">
          <p className="label">Audit trail</p>
          <p className="mt-2 leading-relaxed">
            Every trade references an immutable price snapshot with source,
            timestamp and response hash.
          </p>
        </div>
      </div>
    </div>
  );
}
