import { NextResponse } from "next/server";
import { z } from "zod";

import { recordActivity } from "@/lib/social";
import {
  ensureParticipant,
  getTournament,
  recordTransaction,
  updateTournamentStatus,
} from "@/lib/tournaments";

const schema = z.object({
  pkh: z.string().regex(/^[0-9a-f]{56}$/i),
  address: z.string().min(1),
  txHash: z.string().regex(/^[0-9a-f]{64}$/i).optional(),
  action: z
    .enum(["register", "open", "sponsor", "activate", "end", "cancel", "settle", "refund"])
    .default("register"),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tournament = getTournament(id);
  if (!tournament) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const body = schema.parse(await request.json());
    if (body.action === "register") {
      ensureParticipant(id, body.pkh, body.address, body.txHash);
      recordActivity({
        pkh: body.pkh,
        tournamentId: id,
        kind: "joined",
        message: `joined ${tournament.name}`,
      });
    }
    if (body.action === "open") updateTournamentStatus(id, "registration_open");
    if (body.action === "activate") updateTournamentStatus(id, "active");
    if (body.action === "end") updateTournamentStatus(id, "ended");
    if (body.action === "cancel") updateTournamentStatus(id, "cancelled");
    if (body.action === "settle") updateTournamentStatus(id, "settled");
    if (body.action === "sponsor") {
      recordActivity({
        pkh: body.pkh,
        tournamentId: id,
        kind: "sponsored",
        message: `sponsored ${tournament.name}`,
      });
    }
    if (body.txHash) {
      recordTransaction({
        tournamentId: id,
        pkh: body.pkh,
        kind: body.action,
        txHash: body.txHash,
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid request" },
      { status: 400 },
    );
  }
}
