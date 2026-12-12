import { NextResponse } from "next/server";

import { fetchOhlc, OHLC_DAYS, type OhlcDays } from "@/lib/markets";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await params;
  const raw = new URL(request.url).searchParams.get("days") ?? "1";
  const days = Number(raw) as OhlcDays;
  if (!OHLC_DAYS.includes(days)) {
    return NextResponse.json(
      { error: `days must be one of ${OHLC_DAYS.join(", ")}` },
      { status: 400 },
    );
  }
  try {
    const result = await fetchOhlc(assetId, days);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "OHLC unavailable" },
      { status: 503 },
    );
  }
}
