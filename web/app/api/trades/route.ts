import { NextResponse } from "next/server";
import { z } from "zod";

import { ASSET_BY_ID } from "@/lib/constants";
import { executeTrade } from "@/lib/portfolio";
import { PriceUnavailableError } from "@/lib/prices";
import { recordActivity } from "@/lib/social";
import { getTournament } from "@/lib/tournaments";

const schema = z.object({
  tournamentId: z.string().min(1),
  pkh: z.string().regex(/^[0-9a-f]{56}$/i),
  assetId: z.string().min(1),
  side: z.enum(["buy", "sell"]),
  amountCents: z.number().positive().optional(),
  quantity: z.number().positive().optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const result = await executeTrade(body);
    const tournament = getTournament(body.tournamentId);
    const asset = ASSET_BY_ID.get(body.assetId);
    recordActivity({
      pkh: body.pkh,
      tournamentId: body.tournamentId,
      kind: "trade",
      message: `${result.side === "buy" ? "Bought" : "Sold"} ${result.quantity.toFixed(4)} ${asset?.symbol ?? body.assetId} in ${tournament?.name ?? "a tournament"}`,
      metadata: { tradeId: result.tradeId, assetId: body.assetId, side: result.side },
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Trade failed";
    const status = error instanceof PriceUnavailableError ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
