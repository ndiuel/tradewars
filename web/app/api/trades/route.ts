import { NextResponse } from "next/server";
import { z } from "zod";

import { executeTrade } from "@/lib/portfolio";
import { PriceUnavailableError } from "@/lib/prices";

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
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Trade failed";
    const status = error instanceof PriceUnavailableError ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
