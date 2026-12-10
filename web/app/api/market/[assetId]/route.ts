import { NextResponse } from "next/server";

import { ASSET_BY_ID } from "@/lib/constants";

type CacheEntry = { at: number; points: { t: number; price: number }[] };
const globalForMarket = globalThis as unknown as {
  tradewarsMarket?: Record<string, CacheEntry>;
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await params;
  const asset = ASSET_BY_ID.get(assetId);
  if (!asset) return NextResponse.json({ error: "Unknown asset" }, { status: 404 });
  const cache = (globalForMarket.tradewarsMarket ??= {});
  const hit = cache[assetId];
  if (hit && Date.now() - hit.at < 5 * 60_000) {
    return NextResponse.json({ points: hit.points, source: "coingecko", cached: true });
  }
  const headers: Record<string, string> = { accept: "application/json" };
  const key = process.env.COINGECKO_API_KEY;
  if (key) {
    headers[key.startsWith("CG-") ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  }
  try {
    const response = await fetch(
      `https://api.coingecko.com/api/v3/coins/${asset.coingeckoId}/market_chart?vs_currency=usd&days=1&interval=hourly`,
      { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) },
    );
    if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
    const json = (await response.json()) as { prices?: [number, number][] };
    const points = (json.prices ?? []).map(([t, price]) => ({ t, price }));
    if (points.length === 0) throw new Error("No market history");
    cache[assetId] = { at: Date.now(), points };
    return NextResponse.json({ points, source: "coingecko", cached: false });
  } catch (error) {
    if (hit) return NextResponse.json({ points: hit.points, source: "coingecko", cached: true });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Market history unavailable" },
      { status: 503 },
    );
  }
}
