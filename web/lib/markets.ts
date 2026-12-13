import { ASSETS } from "@/lib/constants";
import { coingeckoBase, coingeckoHeaders } from "@/lib/coingecko";
import { latestPrices } from "@/lib/prices";

export type MarketQuote = {
  id: string;
  symbol: string;
  name: string;
  color: string;
  priceCents: number;
  change24h: number;
  high24hCents: number;
  low24hCents: number;
  volume24h: number;
  marketCap: number;
  lastUpdated: number;
};

export type MarketResult = {
  quotes: MarketQuote[];
  stale: boolean;
  fetchedAt: number;
};

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

type Cache = { at: number; result: MarketResult };
const globalForMarkets = globalThis as unknown as {
  tradewarsMarkets?: Cache;
  tradewarsOhlc?: Record<string, { at: number; candles: Candle[] }>;
};

export const OHLC_DAYS = [1, 7, 30, 90, 365] as const;
export type OhlcDays = (typeof OHLC_DAYS)[number];

function headers(): Record<string, string> {
  return coingeckoHeaders();
}

export async function fetchMarkets(): Promise<MarketResult> {
  const cached = globalForMarkets.tradewarsMarkets;
  if (cached && Date.now() - cached.at < 20_000) return cached.result;

  const ids = ASSETS.map((asset) => asset.coingeckoId).join(",");
  try {
    const response = await fetch(
      `${coingeckoBase()}/coins/markets?vs_currency=usd&ids=${ids}&price_change_percentage=24h&sparkline=false`,
      { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(12_000) },
    );
    if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
    const rows = (await response.json()) as {
      id: string;
      current_price: number;
      price_change_percentage_24h: number | null;
      high_24h: number | null;
      low_24h: number | null;
      total_volume: number | null;
      market_cap: number | null;
      last_updated: string;
    }[];
    const fetchedAt = Date.now();
    const quotes: MarketQuote[] = [];
    for (const asset of ASSETS) {
      const row = rows.find((item) => item.id === asset.coingeckoId);
      if (!row || typeof row.current_price !== "number") continue;
      quotes.push({
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        color: asset.color,
        priceCents: Math.round(row.current_price * 100 * 100) / 100,
        change24h: row.price_change_percentage_24h ?? 0,
        high24hCents: Math.round((row.high_24h ?? row.current_price) * 100),
        low24hCents: Math.round((row.low_24h ?? row.current_price) * 100),
        volume24h: row.total_volume ?? 0,
        marketCap: row.market_cap ?? 0,
        lastUpdated: row.last_updated ? Date.parse(row.last_updated) : fetchedAt,
      });
    }
    if (quotes.length === 0) throw new Error("CoinGecko returned no markets");
    const result = { quotes, stale: false, fetchedAt };
    globalForMarkets.tradewarsMarkets = { at: Date.now(), result };
    return result;
  } catch {
    const latest = latestPrices();
    const quotes: MarketQuote[] = [];
    for (const asset of ASSETS) {
      const point = latest[asset.id];
      if (!point) continue;
      quotes.push({
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        color: asset.color,
        priceCents: point.priceCents,
        change24h: 0,
        high24hCents: point.priceCents,
        low24hCents: point.priceCents,
        volume24h: 0,
        marketCap: 0,
        lastUpdated: point.fetchedAt,
      });
    }
    if (quotes.length === 0) throw new Error("Market data is unavailable");
    const result = {
      quotes,
      stale: true,
      fetchedAt: Math.min(...quotes.map((quote) => quote.lastUpdated)),
    };
    globalForMarkets.tradewarsMarkets = { at: Date.now(), result };
    return result;
  }
}

export async function fetchOhlc(
  assetId: string,
  days: OhlcDays = 1,
): Promise<{ candles: Candle[]; cached: boolean }> {
  const asset = ASSETS.find((item) => item.id === assetId);
  if (!asset) throw new Error("Unknown asset");
  if (!OHLC_DAYS.includes(days)) throw new Error("Unsupported timeframe");

  const store = (globalForMarkets.tradewarsOhlc ??= {});
  const key = `${assetId}:${days}`;
  const cached = store[key];
  if (cached && Date.now() - cached.at < 60_000) {
    return { candles: cached.candles, cached: true };
  }

  try {
    const candles =
      days === 1
        ? await fetchIntradayCandles(asset.coingeckoId)
        : await fetchDailyCandles(asset.coingeckoId, days);
    if (candles.length === 0) throw new Error("No OHLC data");
    store[key] = { at: Date.now(), candles };
    return { candles, cached: false };
  } catch (error) {
    if (cached) return { candles: cached.candles, cached: true };
    throw error;
  }
}

/**
 * CoinGecko's OHLC endpoint returns 30-minute buckets for 1 day, so a 1D chart
 * looks frozen for half an hour. Build 5-minute candles from market_chart
 * instead, which is the finest granularity the API exposes for a day.
 */
async function fetchIntradayCandles(coingeckoId: string): Promise<Candle[]> {
  const response = await fetch(
    `${coingeckoBase()}/coins/${coingeckoId}/market_chart?vs_currency=usd&days=1`,
    { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(12_000) },
  );
  if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
  const json = (await response.json()) as { prices?: [number, number][] };
  const points = json.prices ?? [];
  const buckets = new Map<number, Candle>();
  const bucketMs = 5 * 60_000;
  for (const [ms, price] of points) {
    if (typeof price !== "number" || !Number.isFinite(price)) continue;
    const time = Math.floor(ms / bucketMs) * (bucketMs / 1000);
    const candle = buckets.get(time);
    if (!candle) {
      buckets.set(time, { time, open: price, high: price, low: price, close: price });
    } else {
      candle.high = Math.max(candle.high, price);
      candle.low = Math.min(candle.low, price);
      candle.close = price;
    }
  }
  return [...buckets.values()].sort((a, b) => a.time - b.time);
}

async function fetchDailyCandles(
  coingeckoId: string,
  days: OhlcDays,
): Promise<Candle[]> {
  const response = await fetch(
    `${coingeckoBase()}/coins/${coingeckoId}/ohlc?vs_currency=usd&days=${days}`,
    { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(12_000) },
  );
  if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
  const rows = (await response.json()) as [number, number, number, number, number][];
  return rows.map(([time, open, high, low, close]) => ({
    time: Math.floor(time / 1000),
    open,
    high,
    low,
    close,
  }));
}
