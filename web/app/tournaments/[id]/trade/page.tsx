import { notFound } from "next/navigation";

import { TradingTerminal } from "@/components/trading-terminal";
import { getTournament, leaderboardFor } from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export default async function TradePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tournament = getTournament(id);
  if (!tournament) notFound();
  const entries = leaderboardFor(id);
  return (
    <div className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
      <TradingTerminal
        tournament={tournament}
        initialPortfolio={null}
        initialEntries={entries}
      />
    </div>
  );
}
