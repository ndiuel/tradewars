import { TRADE_FEE_BPS } from "@/lib/constants";
import { db } from "@/lib/db";
import {
  PriceUnavailableError,
  requireFreshPrices,
  type PricePoint,
} from "@/lib/prices";

export type HoldingRow = {
  asset_id: string;
  quantity: number;
  avg_cost_cents: number;
};

export type PortfolioView = {
  pkh: string;
  cashCents: number;
  initialCents: number;
  holdings: HoldingRow[];
  holdingsValueCents: number;
  portfolioCents: number;
  returnPct: number;
  composition: {
    assetId: string;
    quantity: number;
    valueCents: number;
    weight: number;
  }[];
};

export type LeaderboardEntry = PortfolioView & {
  rank: number;
  walletAddress: string;
  trades: number;
};

export function getPortfolio(
  tournamentId: string,
  pkh: string,
  prices: Record<string, PricePoint>,
): PortfolioView | null {
  const portfolio = db
    .prepare(
      `SELECT cash_cents, initial_cents FROM portfolios
       WHERE tournament_id = ? AND pkh = ?`,
    )
    .get(tournamentId, pkh) as
    | { cash_cents: number; initial_cents: number }
    | undefined;
  if (!portfolio) return null;
  const holdings = db
    .prepare(
      `SELECT asset_id, quantity, avg_cost_cents FROM holdings
       WHERE tournament_id = ? AND pkh = ? AND quantity > 0`,
    )
    .all(tournamentId, pkh) as HoldingRow[];

  const composition = holdings.map((holding) => {
    const price = prices[holding.asset_id]?.priceCents ?? 0;
    const valueCents = holding.quantity * price;
    return {
      assetId: holding.asset_id,
      quantity: holding.quantity,
      valueCents,
      weight: 0,
    };
  });
  const holdingsValueCents = composition.reduce((sum, c) => sum + c.valueCents, 0);
  const portfolioCents = portfolio.cash_cents + holdingsValueCents;
  const returnPct =
    portfolio.initial_cents > 0
      ? ((portfolioCents - portfolio.initial_cents) / portfolio.initial_cents) * 100
      : 0;
  for (const item of composition) {
    item.weight = portfolioCents > 0 ? item.valueCents / portfolioCents : 0;
  }
  return {
    pkh,
    cashCents: portfolio.cash_cents,
    initialCents: portfolio.initial_cents,
    holdings,
    holdingsValueCents,
    portfolioCents,
    returnPct,
    composition,
  };
}

export function computeLeaderboard(
  tournamentId: string,
  prices: Record<string, PricePoint>,
): LeaderboardEntry[] {
  const rows = db
    .prepare(
      `SELECT p.pkh, p.wallet_address,
              (SELECT COUNT(*) FROM trades t WHERE t.tournament_id = p.tournament_id AND t.pkh = p.pkh) AS trades
       FROM participants p WHERE p.tournament_id = ?`,
    )
    .all(tournamentId) as {
    pkh: string;
    wallet_address: string;
    trades: number;
  }[];

  const entries: LeaderboardEntry[] = [];
  for (const row of rows) {
    const portfolio = getPortfolio(tournamentId, row.pkh, prices);
    if (!portfolio) continue;
    entries.push({
      ...portfolio,
      rank: 0,
      walletAddress: row.wallet_address,
      trades: row.trades,
    });
  }
  // Deterministic tie-break, fixed before the competition: higher return,
  // then lower participant key hash lexicographically.
  entries.sort((a, b) => {
    if (b.returnPct !== a.returnPct) return b.returnPct - a.returnPct;
    return a.pkh.localeCompare(b.pkh);
  });
  entries.forEach((entry, index) => {
    entry.rank = index + 1;
  });
  return entries;
}

export type TradeInput = {
  tournamentId: string;
  pkh: string;
  assetId: string;
  side: "buy" | "sell";
  amountCents?: number;
  quantity?: number;
};

export type TradeResult = {
  tradeId: number;
  side: "buy" | "sell";
  assetId: string;
  quantity: number;
  priceCents: number;
  valueCents: number;
  feeCents: number;
  cashCents: number;
};

export async function executeTrade(input: TradeInput): Promise<TradeResult> {
  const tournament = db
    .prepare(
      `SELECT status, start_time, end_time FROM tournaments WHERE id = ?`,
    )
    .get(input.tournamentId) as
    | { status: string; start_time: number; end_time: number }
    | undefined;
  if (!tournament) throw new Error("Tournament not found");
  if (tournament.status !== "active") {
    throw new Error("Trading is only open while the tournament is live");
  }
  const now = Date.now();
  if (now < tournament.start_time || now > tournament.end_time) {
    throw new Error("Trading window is closed");
  }
  const participant = db
    .prepare(
      `SELECT 1 FROM participants WHERE tournament_id = ? AND pkh = ?`,
    )
    .get(input.tournamentId, input.pkh);
  if (!participant) throw new Error("Join the tournament before trading");

  const market = await requireFreshPrices();
  const price = market.prices[input.assetId];
  if (!price) throw new PriceUnavailableError("No price for that asset");

  const portfolio = db
    .prepare(
      `SELECT cash_cents FROM portfolios WHERE tournament_id = ? AND pkh = ?`,
    )
    .get(input.tournamentId, input.pkh) as { cash_cents: number } | undefined;
  if (!portfolio) throw new Error("Portfolio not found");

  const holding = db
    .prepare(
      `SELECT quantity, avg_cost_cents FROM holdings
       WHERE tournament_id = ? AND pkh = ? AND asset_id = ?`,
    )
    .get(input.tournamentId, input.pkh, input.assetId) as
    | { quantity: number; avg_cost_cents: number }
    | undefined;

  const insertTrade = db.prepare(
    `INSERT INTO trades (
      tournament_id, pkh, asset_id, side, quantity, price_cents,
      value_cents, fee_cents, price_snapshot_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const upsertHolding = db.prepare(
    `INSERT INTO holdings (tournament_id, pkh, asset_id, quantity, avg_cost_cents)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(tournament_id, pkh, asset_id) DO UPDATE SET
       quantity = excluded.quantity,
       avg_cost_cents = excluded.avg_cost_cents`,
  );
  const updateCash = db.prepare(
    `UPDATE portfolios SET cash_cents = ?, updated_at = unixepoch() * 1000
     WHERE tournament_id = ? AND pkh = ?`,
  );

  let result: TradeResult | null = null;
  const run = db.transaction(() => {
    if (input.side === "buy") {
      const amountCents = Math.floor(input.amountCents ?? 0);
      if (amountCents <= 0) throw new Error("Enter a positive amount");
      if (amountCents > portfolio.cash_cents) throw new Error("Insufficient virtual cash");
      const feeCents = (amountCents * TRADE_FEE_BPS) / 10_000;
      const investCents = amountCents - feeCents;
      const quantity = investCents / price.priceCents;
      const previousQty = holding?.quantity ?? 0;
      const previousCost = (holding?.avg_cost_cents ?? 0) * previousQty;
      const avgCost = (previousCost + investCents) / (previousQty + quantity);
      const cash = portfolio.cash_cents - amountCents;

      upsertHolding.run(
        input.tournamentId,
        input.pkh,
        input.assetId,
        previousQty + quantity,
        avgCost,
      );
      updateCash.run(cash, input.tournamentId, input.pkh);
      const info = insertTrade.run(
        input.tournamentId,
        input.pkh,
        input.assetId,
        "buy",
        quantity,
        price.priceCents,
        amountCents,
        feeCents,
        price.snapshotId,
      );
      result = {
        tradeId: Number(info.lastInsertRowid),
        side: "buy",
        assetId: input.assetId,
        quantity,
        priceCents: price.priceCents,
        valueCents: amountCents,
        feeCents,
        cashCents: cash,
      };
    } else {
      const quantity = input.quantity ?? 0;
      if (quantity <= 0) throw new Error("Enter a positive quantity");
      if (!holding || quantity > holding.quantity + 1e-9) {
        throw new Error("Insufficient asset balance");
      }
      const gross = quantity * price.priceCents;
      const feeCents = (gross * TRADE_FEE_BPS) / 10_000;
      const proceeds = gross - feeCents;
      const cash = portfolio.cash_cents + proceeds;
      const remaining = Math.max(0, holding.quantity - quantity);

      upsertHolding.run(
        input.tournamentId,
        input.pkh,
        input.assetId,
        remaining,
        holding.avg_cost_cents,
      );
      updateCash.run(cash, input.tournamentId, input.pkh);
      const info = insertTrade.run(
        input.tournamentId,
        input.pkh,
        input.assetId,
        "sell",
        quantity,
        price.priceCents,
        gross,
        feeCents,
        price.snapshotId,
      );
      result = {
        tradeId: Number(info.lastInsertRowid),
        side: "sell",
        assetId: input.assetId,
        quantity,
        priceCents: price.priceCents,
        valueCents: gross,
        feeCents,
        cashCents: cash,
      };
    }
  });
  run();
  if (!result) throw new Error("Trade failed");
  return result;
}

export function getTrades(tournamentId: string, pkh: string, limit = 50) {
  return db
    .prepare(
      `SELECT t.*, ps.source, ps.fetched_at
       FROM trades t JOIN price_snapshots ps ON ps.id = t.price_snapshot_id
       WHERE t.tournament_id = ? AND t.pkh = ?
       ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
    )
    .all(tournamentId, pkh, limit) as {
    id: number;
    tournament_id: string;
    pkh: string;
    asset_id: string;
    side: string;
    quantity: number;
    price_cents: number;
    value_cents: number;
    fee_cents: number;
    price_snapshot_id: number;
    created_at: number;
    source: string;
    fetched_at: number;
  }[];
}
