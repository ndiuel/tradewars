import { NextResponse } from "next/server";

import { fetchMarkets } from "@/lib/markets";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await fetchMarkets();
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Markets unavailable" },
      { status: 503 },
    );
  }
}
