import { createHash } from "node:crypto";

import { NextResponse } from "next/server";
import { computePayouts } from "cardano-tournament-protocol-off-chain";

import { db } from "@/lib/db";
import { computeLeaderboard } from "@/lib/portfolio";
import { freezeTournamentPrices, PriceUnavailableError } from "@/lib/prices";
import { recordActivity } from "@/lib/social";
import {
  getTournament,
  syncTournament,
  updateTournamentStatus,
} from "@/lib/tournaments";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tournament = getTournament(id);
  if (!tournament) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (tournament.status !== "ended" && tournament.status !== "active") {
    return NextResponse.json(
      { error: "End the tournament before freezing results" },
      { status: 400 },
    );
  }
  try {
    // Pull the latest chain state first so the prize pool and participant list
    // are authoritative, not the cached SQLite copy.
    const synced = await syncTournament(id);
    const chainState = synced?.state.state;
    const prices = await freezeTournamentPrices(id);
    const entries = computeLeaderboard(id, prices);
    const shares = tournament.payout_shares;
    if (entries.length < shares.length) {
      return NextResponse.json(
        { error: "Not enough participants for the configured payout" },
        { status: 400 },
      );
    }
    const prizePool = chainState
      ? chainState.totalEntries + chainState.sponsorTotal
      : BigInt(tournament.prize_pool_lovelace);
    const config = {
      entryFee: BigInt(tournament.entry_fee_lovelace),
      platformFeeBps: tournament.platform_fee_bps,
      payout: { shares },
    };
    const { amounts, platformFee } = computePayouts(prizePool, {
      ...config,
      // computePayouts only reads these fields
      organiser: { type: "vkey", hash: tournament.organiser_pkh },
      settlementAuthority: { type: "vkey", hash: tournament.settlement_authority_pkh },
      platformReceiver: { type: "vkey", hash: tournament.platform_receiver_pkh },
      name: tournament.name,
      minParticipants: tournament.min_participants,
      maxParticipants: tournament.max_participants,
      registrationDeadline: tournament.registration_deadline,
      startTime: tournament.start_time,
      endTime: tournament.end_time,
      initialBalance: tournament.initial_balance_cents,
      disputeWindow: tournament.dispute_window,
    });
    const winners = entries.slice(0, shares.length).map((entry, index) => ({
      participant: entry.pkh,
      amount: amounts[index]!.toString(),
      rank: entry.rank,
      returnPct: entry.returnPct,
    }));
    const resultsHash = createHash("sha256")
      .update(
        JSON.stringify({
          tournamentId: id,
          prices,
          entries: entries.map((e) => ({
            pkh: e.pkh,
            returnPct: e.returnPct,
            portfolioCents: e.portfolioCents,
          })),
        }),
      )
      .digest("hex");
    db.prepare(
      `INSERT INTO settlements (tournament_id, winners_json, results_hash, status)
       VALUES (?, ?, ?, 'pending')`,
    ).run(id, JSON.stringify(winners), resultsHash);
    for (const winner of winners) {
      recordActivity({
        pkh: winner.participant,
        tournamentId: id,
        kind: "won",
        message: `finished #${winner.rank} in ${tournament.name}`,
        metadata: { rank: winner.rank, amount: winner.amount },
      });
    }
    updateTournamentStatus(id, "ended");
    return NextResponse.json({
      winners,
      resultsHash,
      platformFee: platformFee.toString(),
      platformFeeBps: tournament.platform_fee_bps,
      prizePool: prizePool.toString(),
      prices,
      entries,
    });
  } catch (error) {
    const status = error instanceof PriceUnavailableError ? 503 : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not freeze results" },
      { status },
    );
  }
}
