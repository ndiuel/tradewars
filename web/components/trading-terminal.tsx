"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Loader2,
  RefreshCw,
  Wallet,
} from "lucide-react";

import { useWallet } from "@/components/providers";
import { CandlestickChart } from "@/components/candlestick-chart";
import { StatusPill } from "@/components/status-pill";
import { ASSETS, ASSET_BY_ID, STATUS_LABEL, TRADE_FEE_BPS } from "@/lib/constants";
import type { LeaderboardEntry, PortfolioView } from "@/lib/portfolio";
import type { TournamentCard } from "@/lib/tournaments";
import {
  formatPct,
  formatUsd,
  shortAddress,
  timeAgo,
} from "@/lib/utils";

type PriceMap = Record<string, { priceCents: number; fetchedAt: number; source: string }>;
type TradeRow = {
  id: number;
  asset_id: string;
  side: string;
  quantity: number;
  price_cents: number;
  value_cents: number;
  fee_cents: number;
  created_at: number;
  source: string;
  fetched_at: number;
};

export function TradingTerminal({
  tournament,
  initialPortfolio,
  initialEntries,
}: {
  tournament: TournamentCard;
  initialPortfolio: PortfolioView | null;
  initialEntries: LeaderboardEntry[];
}) {
  const { wallet, pkh, connect, available } = useWallet();
  const [prices, setPrices] = useState<PriceMap>({});
  const [stale, setStale] = useState(false);
  const [portfolio, setPortfolio] = useState<PortfolioView | null>(initialPortfolio);
  const [entries, setEntries] = useState<LeaderboardEntry[]>(initialEntries);
  const [trades, setTrades] = useState<TradeRow[]>([]);
  const [assetId, setAssetId] = useState("btc");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("500");
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [priceRes, boardRes] = await Promise.all([
        fetch("/api/prices", { cache: "no-store" }),
        fetch(`/api/tournaments/${tournament.id}/leaderboard`, { cache: "no-store" }),
      ]);
      if (priceRes.ok) {
        const json = await priceRes.json();
        setPrices(json.prices);
        setStale(Boolean(json.stale));
      }
      if (boardRes.ok) {
        const json = await boardRes.json();
        setEntries(json.entries ?? []);
        if (pkh) {
          const mine = (json.entries as LeaderboardEntry[]).find(
            (entry) => entry.pkh === pkh,
          );
          if (mine) setPortfolio(mine);
        }
      }
      if (pkh) {
        const tradeRes = await fetch(
          `/api/tournaments/${tournament.id}/trades?pkh=${pkh}`,
          { cache: "no-store" },
        );
        if (tradeRes.ok) {
          const json = await tradeRes.json();
          setTrades(json.trades ?? []);
        }
      }
    } catch {
      // price endpoint errors are surfaced on order submit
    }
  }, [pkh, tournament.id]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const asset = ASSET_BY_ID.get(assetId)!;
  const price = prices[assetId]?.priceCents ?? 0;
  const holding = portfolio?.holdings.find((item) => item.asset_id === assetId);
  const buyCents = Math.max(0, Math.round(Number(amount || "0") * 100));
  const feeCents = (buyCents * TRADE_FEE_BPS) / 10_000;
  const estimatedQty = price > 0 ? (buyCents - feeCents) / price : 0;
  const sellQty = Number(quantity || "0");
  const sellGross = sellQty * price;
  const sellFee = (sellGross * TRADE_FEE_BPS) / 10_000;
  const sellProceeds = sellGross - sellFee;

  const myEntry = useMemo(
    () => entries.find((entry) => entry.pkh === pkh),
    [entries, pkh],
  );

  async function submitTrade() {
    if (!pkh) {
      setError("Connect your wallet to trade");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body =
        side === "buy"
          ? {
              tournamentId: tournament.id,
              pkh,
              assetId,
              side: "buy",
              amountCents: buyCents,
            }
          : {
              tournamentId: tournament.id,
              pkh,
              assetId,
              side: "sell",
              quantity: sellQty,
            };
      const response = await fetch("/api/trades", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Trade failed");
      setNotice(
        `${side === "buy" ? "Bought" : "Sold"} ${json.quantity.toFixed(6)} ${asset.symbol} at ${formatUsd(json.priceCents)}`,
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trade failed");
    } finally {
      setBusy(false);
    }
  }

  if (!wallet || !pkh) {
    return (
      <div className="panel p-8 text-center">
        <Wallet className="mx-auto h-6 w-6 text-lime-300" />
        <h2 className="display mt-4 text-xl font-semibold">Connect to trade</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/45">
          Your virtual portfolio is keyed to your Cardano wallet. Connect the
          wallet you registered with to place trades.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {available.slice(0, 3).map((item) => (
            <button key={item.id} onClick={() => connect(item.id)} className="btn-primary">
              {item.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (!portfolio) {
    return (
      <div className="panel p-8 text-center">
        <h2 className="display text-xl font-semibold">You are not registered</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/45">
          Join this tournament first. Your entry fee creates the on-chain deposit
          and your virtual portfolio.
        </p>
        <Link href={`/tournaments/${tournament.id}`} className="btn-primary mt-5">
          Go to tournament
        </Link>
      </div>
    );
  }

  const livePortfolio = myEntry ?? {
    ...portfolio,
    portfolioCents:
      portfolio.cashCents +
      portfolio.holdings.reduce(
        (sum, item) => sum + item.quantity * (prices[item.asset_id]?.priceCents ?? 0),
        0,
      ),
    returnPct:
      portfolio.initialCents > 0
        ? (((portfolio.cashCents +
            portfolio.holdings.reduce(
              (sum, item) =>
                sum + item.quantity * (prices[item.asset_id]?.priceCents ?? 0),
              0,
            )) -
            portfolio.initialCents) /
            portfolio.initialCents) *
          100
        : 0,
  };

  const canTrade = tournament.status === "active";

  return (
    <div className="grid gap-5 lg:grid-cols-[1.55fr_0.85fr]">
      <div className="space-y-5">
        <div className="panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <StatusPill
                  status={tournament.status}
                  label={STATUS_LABEL[tournament.status] ?? tournament.status}
                />
                {stale ? (
                  <span className="chip border-amber-300/20 bg-amber-300/[0.06] text-amber-200">
                    stale prices
                  </span>
                ) : null}
              </div>
              <h1 className="display mt-3 text-3xl font-semibold">{tournament.name}</h1>
              <p className="mt-1 text-xs text-white/35">
                Virtual portfolio · real CoinGecko prices · {TRADE_FEE_BPS / 100}% fee
              </p>
            </div>
            <button onClick={refresh} className="btn-ghost !px-2 !py-1 text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Portfolio value</p>
              <p className="mono mt-1 text-2xl font-semibold text-white">
                {formatUsd(livePortfolio.portfolioCents)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Return</p>
              <p
                className={`mono mt-1 text-2xl font-semibold ${
                  livePortfolio.returnPct >= 0 ? "text-lime-300" : "text-coral-400"
                }`}
              >
                {formatPct(livePortfolio.returnPct)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
              <p className="label">Virtual cash</p>
              <p className="mono mt-1 text-2xl font-semibold text-white">
                {formatUsd(portfolio.cashCents)}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white/35">
            <span>
              Rank{" "}
              <span className="mono text-white">{myEntry?.rank ?? "—"}</span> of{" "}
              {entries.length} · {myEntry?.trades ?? trades.length} trades
            </span>
            <Link href={`/tournaments/${tournament.id}/leaderboard`} className="text-lime-300 hover:underline">
              Full leaderboard
            </Link>
          </div>
        </div>

        {!canTrade ? (
          <div className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-200">
            Trading is closed. The terminal becomes read-only after the end time.
          </div>
        ) : null}

        <div className="panel p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="label">Market chart</p>
              <p className="mt-1 text-sm font-semibold">
                {asset.symbol}/USD · 24h candles
              </p>
            </div>
            <span className="chip">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> CoinGecko
            </span>
          </div>
          <div className="mt-3">
            <CandlestickChart
              assetId={assetId}
              days={1}
              height={300}
              compact
              livePrice={
                prices[assetId]?.priceCents
                  ? prices[assetId]!.priceCents / 100
                  : undefined
              }
            />
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <p className="label">Markets</p>
            <span className="text-[10px] text-white/25">Click a row to select</span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px]">
              <thead>
                <tr>
                  <th className="table-head py-2 pr-3">Asset</th>
                  <th className="table-head py-2 pr-3 text-right">Price</th>
                  <th className="table-head py-2 pr-3 text-right">Holding</th>
                  <th className="table-head py-2 pr-3 text-right">Value</th>
                  <th className="table-head py-2 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {ASSETS.map((item) => {
                  const point = prices[item.id];
                  const own = portfolio.holdings.find((h) => h.asset_id === item.id);
                  const value = (own?.quantity ?? 0) * (point?.priceCents ?? 0);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setAssetId(item.id)}
                      className={`cursor-pointer transition hover:bg-white/[0.03] ${
                        assetId === item.id ? "bg-white/[0.03]" : ""
                      }`}
                    >
                      <td className="table-cell pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-ink-950"
                            style={{ backgroundColor: item.color }}
                          >
                            {item.symbol.slice(0, 1)}
                          </span>
                          <div>
                            <p className="text-sm font-semibold">{item.symbol}</p>
                            <p className="text-[10px] text-white/30">{item.name}</p>
                          </div>
                        </div>
                      </td>
                      <td className="table-cell pr-3 text-right">
                        <span className="mono text-sm">
                          {point ? formatUsd(point.priceCents) : "—"}
                        </span>
                      </td>
                      <td className="table-cell pr-3 text-right">
                        <span className="mono text-xs text-white/55">
                          {own ? own.quantity.toFixed(6) : "—"}
                        </span>
                      </td>
                      <td className="table-cell pr-3 text-right">
                        <span className="mono text-xs text-white/55">
                          {value > 0 ? formatUsd(value) : "—"}
                        </span>
                      </td>
                      <td className="table-cell pl-3 text-right">
                        <span className="text-[10px] text-lime-300">
                          {assetId === item.id ? "selected" : "select"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <p className="label">Trade history</p>
            <span className="text-[10px] text-white/25">{trades.length} fills</span>
          </div>
          {trades.length === 0 ? (
            <p className="mt-4 text-sm text-white/40">No trades yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px]">
                <thead>
                  <tr>
                    <th className="table-head py-2 pr-3">Side</th>
                    <th className="table-head py-2 pr-3">Asset</th>
                    <th className="table-head py-2 pr-3 text-right">Quantity</th>
                    <th className="table-head py-2 pr-3 text-right">Price</th>
                    <th className="table-head py-2 pr-3 text-right">Value</th>
                    <th className="table-head py-2 pr-3 text-right">Fee</th>
                    <th className="table-head py-2 pl-3 text-right">When</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.map((trade) => {
                    const item = ASSET_BY_ID.get(trade.asset_id);
                    return (
                      <tr key={trade.id}>
                        <td className="table-cell pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              trade.side === "buy"
                                ? "bg-lime-400/10 text-lime-300"
                                : "bg-coral-400/10 text-coral-400"
                            }`}
                          >
                            {trade.side}
                          </span>
                        </td>
                        <td className="table-cell pr-3 text-xs font-semibold">
                          {item?.symbol ?? trade.asset_id}
                        </td>
                        <td className="table-cell pr-3 text-right mono text-xs">
                          {trade.quantity.toFixed(6)}
                        </td>
                        <td className="table-cell pr-3 text-right mono text-xs">
                          {formatUsd(trade.price_cents)}
                        </td>
                        <td className="table-cell pr-3 text-right mono text-xs">
                          {formatUsd(trade.value_cents)}
                        </td>
                        <td className="table-cell pr-3 text-right mono text-xs text-white/40">
                          {formatUsd(trade.fee_cents)}
                        </td>
                        <td className="table-cell pl-3 text-right text-[10px] text-white/30">
                          {timeAgo(trade.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <aside className="space-y-5">
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <p className="label">Order ticket</p>
            <div className="flex rounded-full border border-white/10 p-0.5">
              <button
                onClick={() => setSide("buy")}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                  side === "buy" ? "bg-lime-400 text-ink-950" : "text-white/45"
                }`}
              >
                Buy
              </button>
              <button
                onClick={() => setSide("sell")}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                  side === "sell" ? "bg-coral-500 text-white" : "text-white/45"
                }`}
              >
                Sell
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/40">Selected</span>
              <span className="font-semibold">{asset.symbol}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span className="text-white/40">Price</span>
              <span className="mono">{price ? formatUsd(price) : "—"}</span>
            </div>
          </div>

          {side === "buy" ? (
            <div className="mt-4">
              <label className="field-label">Spend (virtual USD)</label>
              <input
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                inputMode="decimal"
                className="field"
              />
              <div className="mt-2 flex gap-1.5">
                {[100, 500, 1000, 2500].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => setAmount(String(preset))}
                    className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-white/45 hover:text-white"
                  >
                    ${preset}
                  </button>
                ))}
              </div>
              <dl className="mt-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between"><dt className="text-white/40">Fee ({TRADE_FEE_BPS / 100}%)</dt><dd className="mono">{formatUsd(feeCents)}</dd></div>
                <div className="flex justify-between"><dt className="text-white/40">Estimated quantity</dt><dd className="mono">{estimatedQty.toFixed(6)} {asset.symbol}</dd></div>
                <div className="flex justify-between"><dt className="text-white/40">Cash after</dt><dd className="mono">{formatUsd(portfolio.cashCents - buyCents)}</dd></div>
              </dl>
            </div>
          ) : (
            <div className="mt-4">
              <label className="field-label">Sell quantity</label>
              <input
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder={holding ? holding.quantity.toFixed(6) : "0"}
                inputMode="decimal"
                className="field"
              />
              <div className="mt-2 flex gap-1.5">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    onClick={() =>
                      setQuantity(
                        String(((holding?.quantity ?? 0) * pct) / 100),
                      )
                    }
                    className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-white/45 hover:text-white"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <dl className="mt-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between"><dt className="text-white/40">Gross</dt><dd className="mono">{formatUsd(sellGross)}</dd></div>
                <div className="flex justify-between"><dt className="text-white/40">Fee ({TRADE_FEE_BPS / 100}%)</dt><dd className="mono">{formatUsd(sellFee)}</dd></div>
                <div className="flex justify-between"><dt className="text-white/40">Proceeds</dt><dd className="mono text-lime-300">{formatUsd(sellProceeds)}</dd></div>
              </dl>
            </div>
          )}

          <button
            onClick={submitTrade}
            disabled={busy || !canTrade || price === 0}
            className={`mt-4 w-full ${side === "buy" ? "btn-primary" : "btn-danger"}`}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {side === "buy" ? "Buy" : "Sell"} {asset.symbol}
          </button>
          {notice ? <p className="mt-3 text-[11px] text-lime-300">{notice}</p> : null}
          {error ? <p className="mt-3 text-[11px] text-coral-400">{error}</p> : null}
          <p className="mt-3 text-[10px] leading-relaxed text-white/25">
            Virtual trades only. Prices come from CoinGecko and are stored with a
            snapshot id, source and timestamp.
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <p className="label">Holdings</p>
            <span className="text-[10px] text-white/25">
              {formatUsd(livePortfolio.holdingsValueCents)} invested
            </span>
          </div>
          {portfolio.holdings.length === 0 ? (
            <p className="mt-4 text-sm text-white/40">All cash. Make your first trade.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {portfolio.holdings.map((holdingItem) => {
                const item = ASSET_BY_ID.get(holdingItem.asset_id);
                const value =
                  holdingItem.quantity * (prices[holdingItem.asset_id]?.priceCents ?? 0);
                const cost = holdingItem.quantity * holdingItem.avg_cost_cents;
                const pnl = cost > 0 ? ((value - cost) / cost) * 100 : 0;
                return (
                  <div key={holdingItem.asset_id} className="rounded-lg border border-white/[0.05] bg-ink-950/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{item?.symbol ?? holdingItem.asset_id}</span>
                      <span className="mono text-xs">{formatUsd(value)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-white/35">{holdingItem.quantity.toFixed(6)} units</span>
                      <span className={pnl >= 0 ? "text-lime-300" : "text-coral-400"}>
                        {formatPct(pnl)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <p className="label">Top traders</p>
            <Link href={`/tournaments/${tournament.id}/leaderboard`} className="text-[10px] text-lime-300">
              All
            </Link>
          </div>
          <div className="mt-3 space-y-2">
            {entries.slice(0, 5).map((entry) => (
              <div key={entry.pkh} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`mono w-5 ${entry.rank === 1 ? "text-lime-300" : "text-white/30"}`}>
                    {entry.rank}
                  </span>
                  <span className="mono text-white/55">{shortAddress(entry.pkh, 4)}</span>
                </div>
                <span className={entry.returnPct >= 0 ? "mono text-lime-300" : "mono text-coral-400"}>
                  {formatPct(entry.returnPct)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
