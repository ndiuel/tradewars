import { NextResponse } from "next/server";

import { getTrades } from "@/lib/portfolio";
import {
  getUserTournaments,
  listTransactions,
} from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ pkh: string }> },
) {
  const { pkh } = await params;
  const tournaments = getUserTournaments(pkh);
  const transactions = listTransactions(pkh, 30);
  const trades = tournaments.flatMap((tournament) =>
    getTrades(tournament.id, pkh, 5).map((trade) => ({
      ...trade,
      tournamentName: tournament.name,
    })),
  );
  return NextResponse.json({ tournaments, transactions, trades });
}
