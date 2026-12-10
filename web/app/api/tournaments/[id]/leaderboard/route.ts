import { NextResponse } from "next/server";

import { computeLeaderboard } from "@/lib/portfolio";
import { getTournamentPrices } from "@/lib/prices";
import { getTournament } from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tournament = getTournament(id);
  if (!tournament) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const prices = getTournamentPrices(id);
  const entries = computeLeaderboard(id, prices);
  return NextResponse.json({
    tournament,
    prices,
    entries,
  });
}
