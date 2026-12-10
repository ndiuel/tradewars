import { NextResponse } from "next/server";

import { fetchPrices, PriceUnavailableError } from "@/lib/prices";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await fetchPrices();
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof PriceUnavailableError
        ? error.message
        : "Market data is unavailable";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
