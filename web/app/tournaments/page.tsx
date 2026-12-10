import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { JoinByCode } from "@/components/join-by-code";
import { SectionHeading } from "@/components/section-heading";
import { TournamentCard } from "@/components/tournament-card";
import { listTournaments } from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search : "";
  const status = typeof params.status === "string" ? params.status : "";
  const maxEntry = typeof params.maxEntry === "string" ? Number(params.maxEntry) : undefined;
  const tournaments = listTournaments({
    search: search || undefined,
    status: status || undefined,
    visibility: "public",
    maxEntry: Number.isFinite(maxEntry) ? maxEntry : undefined,
  });

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
      <SectionHeading
        eyebrow="Tournament explorer"
        title="Find your arena"
        description="Browse public Cardano tournaments. Private tournaments are visible only with an invite link."
        action={
          <Link href="/create" className="btn-primary">
            Create tournament
          </Link>
        }
      />

      <form className="panel mt-8 grid gap-3 p-4 md:grid-cols-[1.4fr_0.8fr_0.8fr_auto]">
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <input
            name="search"
            defaultValue={search}
            placeholder="Search tournaments"
            className="field !pl-10"
          />
        </label>
        <select name="status" defaultValue={status} className="field">
          <option value="">All statuses</option>
          <option value="registration_open">Registration open</option>
          <option value="active">Live</option>
          <option value="results_submitted">Dispute window</option>
          <option value="settled">Settled</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select name="maxEntry" defaultValue={params.maxEntry as string | undefined} className="field">
          <option value="">Any entry fee</option>
          <option value="5000000">Up to 5 ADA</option>
          <option value="10000000">Up to 10 ADA</option>
          <option value="50000000">Up to 50 ADA</option>
          <option value="100000000">Up to 100 ADA</option>
        </select>
        <button className="btn-primary" type="submit">
          <SlidersHorizontal className="h-4 w-4" /> Filter
        </button>
      </form>

      <div className="mt-3">
        <JoinByCode />
      </div>

      <div className="mt-6 flex items-center justify-between text-xs text-white/35">
        <span>{tournaments.length} tournaments</span>
        <span>Prize pools shown in ADA · virtual portfolios in USD</span>
      </div>

      {tournaments.length === 0 ? (
        <EmptyState
          className="mt-6"
          title="Nothing matches that filter"
          description="Try a wider search, or create a tournament and open registration in a few transactions."
          action={
            <Link href="/create" className="btn-primary">
              Create a tournament
            </Link>
          }
        />
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tournaments.map((tournament) => (
            <TournamentCard key={tournament.id} tournament={tournament} />
          ))}
        </div>
      )}
    </div>
  );
}
