import { NextResponse } from "next/server";
import { z } from "zod";

import { recordActivity } from "@/lib/social";
import { createTournament, listTournaments } from "@/lib/tournaments";

const createSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{56}$/i),
  seedTxHash: z.string().regex(/^[0-9a-f]{64}$/i),
  seedOutputIndex: z.number().int().min(0),
  scriptAddress: z.string().min(1),
  name: z.string().min(1).max(64),
  description: z.string().max(2000).default(""),
  visibility: z.enum(["public", "private"]).default("public"),
  inviteCode: z.string().max(64).optional(),
  organiserAddress: z.string().min(1),
  organiserPkh: z.string().regex(/^[0-9a-f]{56}$/i),
  settlementAuthorityPkh: z.string().regex(/^[0-9a-f]{56}$/i),
  platformReceiverPkh: z.string().regex(/^[0-9a-f]{56}$/i),
  entryFeeLovelace: z.string().regex(/^\d+$/),
  minParticipants: z.number().int().min(2).max(100),
  maxParticipants: z.number().int().min(2).max(100),
  registrationDeadline: z.number().int(),
  startTime: z.number().int(),
  endTime: z.number().int(),
  initialBalanceCents: z.number().int().positive(),
  platformFeeBps: z.number().int().min(0).max(1000),
  payoutShares: z.array(z.number().int().positive()).min(1).max(3),
  disputeWindow: z.number().int().min(0),
  sponsorName: z.string().max(80).optional(),
  sponsorDescription: z.string().max(500).optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tournaments = listTournaments({
    search: searchParams.get("search") ?? undefined,
    visibility: searchParams.get("visibility") ?? "public",
    status: searchParams.get("status") ?? undefined,
    minEntry: searchParams.get("minEntry")
      ? Number(searchParams.get("minEntry"))
      : undefined,
    maxEntry: searchParams.get("maxEntry")
      ? Number(searchParams.get("maxEntry"))
      : undefined,
  });
  return NextResponse.json({ tournaments });
}

export async function POST(request: Request) {
  try {
    const input = createSchema.parse(await request.json());
    createTournament({
      ...input,
      entryFeeLovelace: BigInt(input.entryFeeLovelace),
    });
    recordActivity({
      pkh: input.organiserPkh,
      tournamentId: input.id,
      kind: "created",
      message: `created ${input.name}`,
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid tournament";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
