import { createHash } from "node:crypto";

import { ASSETS, PRICE_FRESH_MS, PRICE_MAX_STALE_MS } from "@/lib/constants";
import { db } from "@/lib/db";

export type PricePoint = {
  assetId: string;
  priceCents: number;
  snapshotId: number;
  fetchedAt: number;
  source: string;
};

export type PriceResult = {
  prices: Record<string, PricePoint>;
  stale: boolean;
  fetchedAt: number;
};

type Cache = { at: number; result: PriceResult };
const globalForPrices = globalThis as unknown as { tradewarsPrices?: Cache };

export class PriceUnavailableError extends Error {}

function readLatestPrices(): Record<string, PricePoint> {
  const rows = db
    .prepare(
      `SELECT p.* FROM price_snapshots p
       JOIN (SELECT asset_id, MAX(id) AS id FROM price_snapshots GROUP BY asset_id) latest
         ON latest.id = p.id`,
    )
    .all() as {
    id: number;
    asset_id: string;
    price_cents: number;
    source: string;
    fetched_at: number;
  }[];
  const prices: Record<string, PricePoint> = {};
  for (const row of rows) {
    prices[row.asset_id] = {
      assetId: row.asset_id,
      priceCents: row.price_cents,
      snapshotId: row.id,
      fetchedAt: row.fetched_at,
      source: row.source,
    };
  }
  return prices;
}

function cacheResult(result: PriceResult): PriceResult {
  globalForPrices.tradewarsPrices = { at: Date.now(), result };
  return result;
}

export async function fetchPrices(): Promise<PriceResult> {
  const cached = globalForPrices.tradewarsPrices;
  if (cached && Date.now() - cached.at < 30_000) return cached.result;

  const ids = ASSETS.map((a) => a.coingeckoId).join(",");
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_last_updated_at=true`;
  const headers: Record<string, string> = { accept: "application/json" };
  const key = process.env.COINGECKO_API_KEY;
  if (key) {
    headers[key.startsWith("CG-") ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  }

  try {
    const response = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
    const json = (await response.json()) as Record<
      string,
      { usd?: number; last_updated_at?: number }
    >;
    const rawHash = createHash("sha256").update(JSON.stringify(json)).digest("hex");
    const fetchedAt = Date.now();
    const insert = db.prepare(
      `INSERT INTO price_snapshots (asset_id, price_cents, source, fetched_at, raw_hash)
       VALUES (?, ?, 'coingecko', ?, ?)`,
    );

    const prices: Record<string, PricePoint> = {};
    const insertAll = db.transaction(() => {
      for (const asset of ASSETS) {
        const usd = json[asset.coingeckoId]?.usd;
        if (typeof usd !== "number" || !Number.isFinite(usd)) continue;
        const priceCents = Math.round(usd * 100 * 100) / 100;
        const info = insert.run(asset.id, priceCents, fetchedAt, rawHash);
        prices[asset.id] = {
          assetId: asset.id,
          priceCents,
          snapshotId: Number(info.lastInsertRowid),
          fetchedAt,
          source: "coingecko",
        };
      }
    });
    insertAll();

    if (Object.keys(prices).length === 0) {
      throw new Error("CoinGecko returned no usable USD prices");
    }
    return cacheResult({ prices, stale: false, fetchedAt });
  } catch (error) {
    const latest = readLatestPrices();
    const oldest = Math.min(
      ...Object.values(latest).map((point) => point.fetchedAt),
    );
    if (
      Object.keys(latest).length > 0 &&
      Number.isFinite(oldest) &&
      Date.now() - oldest < PRICE_MAX_STALE_MS
    ) {
      return cacheResult({
        prices: latest,
        stale: true,
        fetchedAt: oldest,
      });
    }
    throw new PriceUnavailableError(
      `Market data unavailable${error instanceof Error ? `: ${error.message}` : ""}. Trades and settlement are blocked until a fresh CoinGecko snapshot is available.`,
    );
  }
}

export async function requireFreshPrices(): Promise<PriceResult> {
  const result = await fetchPrices();
  const fresh =
    !result.stale &&
    Object.values(result.prices).every(
      (point) => Date.now() - point.fetchedAt < PRICE_FRESH_MS,
    );
  if (!fresh) {
    throw new PriceUnavailableError(
      "Market data is stale. Refresh prices before trading or settling.",
    );
  }
  return result;
}

export function latestPrices(): Record<string, PricePoint> {
  return readLatestPrices();
}

export async function freezeTournamentPrices(
  tournamentId: string,
): Promise<Record<string, PricePoint>> {
  const fresh = await requireFreshPrices();
  const insert = db.prepare(
    `INSERT INTO tournament_prices (tournament_id, asset_id, price_cents, snapshot_id, frozen_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(tournament_id, asset_id) DO UPDATE SET
       price_cents = excluded.price_cents,
       snapshot_id = excluded.snapshot_id,
       frozen_at = excluded.frozen_at`,
  );
  const frozenAt = Date.now();
  const write = db.transaction(() => {
    for (const point of Object.values(fresh.prices)) {
      insert.run(
        tournamentId,
        point.assetId,
        point.priceCents,
        point.snapshotId,
        frozenAt,
      );
    }
  });
  write();
  return getTournamentPrices(tournamentId);
}

export function getTournamentPrices(
  tournamentId: string,
): Record<string, PricePoint> {
  const rows = db
    .prepare(
      `SELECT tp.*, ps.source FROM tournament_prices tp
       JOIN price_snapshots ps ON ps.id = tp.snapshot_id
       WHERE tp.tournament_id = ?`,
    )
    .all(tournamentId) as {
    asset_id: string;
    price_cents: number;
    snapshot_id: number;
    frozen_at: number;
    source: string;
  }[];
  if (rows.length === 0) return latestPrices();
  const prices: Record<string, PricePoint> = {};
  for (const row of rows) {
    prices[row.asset_id] = {
      assetId: row.asset_id,
      priceCents: row.price_cents,
      snapshotId: row.snapshot_id,
      fetchedAt: row.frozen_at,
      source: row.source,
    };
  }
  return prices;
}
