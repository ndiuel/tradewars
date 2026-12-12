"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";

import { CandlestickChart } from "@/components/candlestick-chart";
import type { MarketQuote } from "@/lib/markets";
import { cn, formatCompactUsd, formatPct, formatUsd } from "@/lib/utils";

const TIMEFRAMES = [
  { label: "24H", days: 1 },
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
  { label: "1Y", days: 365 },
];

export function MarketsTerminal({
  initialQuotes,
  initialStale,
}: {
  initialQuotes: MarketQuote[];
  initialStale: boolean;
}) {
  const [quotes, setQuotes] = useState(initialQuotes);
  const [stale, setStale] = useState(initialStale);
  const [assetId, setAssetId] = useState(initialQuotes[0]?.id ?? "btc");
  const [days, setDays] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quote = quotes.find((item) => item.id === assetId) ?? quotes[0];

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/markets", { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Markets unavailable");
      setQuotes(json.quotes);
      setStale(Boolean(json.stale));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Markets unavailable");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  }, []);

  if (!quote) {
    return (
      <div className="panel p-8 text-sm text-white/40">
        Market data is unavailable. Try again shortly.
      </div>
    );
  }

  const up = quote.change24h >= 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
      <aside className="panel p-3">
        <div className="flex items-center justify-between px-2 pb-2">
          <p className="label">Markets</p>
          <button
            onClick={refresh}
            disabled={loading}
            className="btn-ghost !px-1.5 !py-1"
            title="Refresh prices"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
        <div className="space-y-1">
          {quotes.map((item) => {
            const itemUp = item.change24h >= 0;
            return (
              <button
                key={item.id}
                onClick={() => setAssetId(item.id)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-left transition",
                  item.id === assetId
                    ? "bg-white/[0.07]"
                    : "hover:bg-white/[0.035]",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-ink-950"
                    style={{ backgroundColor: item.color }}
                  >
                    {item.symbol.slice(0, 1)}
                  </span>
                  <div>
                    <p className="text-xs font-semibold">{item.symbol}</p>
                    <p className="text-[9px] text-white/30">{item.name}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="mono text-[11px]">{formatUsd(item.priceCents)}</p>
                  <p
                    className={cn(
                      "mono text-[9px]",
                      itemUp ? "text-lime-300/80" : "text-coral-400/80",
                    )}
                  >
                    {formatPct(item.change24h)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 border-t border-white/[0.06] px-2 pt-3">
          <p className="text-[10px] leading-relaxed text-white/25">
            CoinGecko spot data. Refreshed every 60 seconds. Candles use the
            exchange OHLC feed.
          </p>
          <Link
            href="/tournaments"
            className="mt-3 inline-flex items-center gap-1 text-[10px] text-lime-300 hover:underline"
          >
            Trade in a tournament <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </aside>

      <div className="space-y-4">
        <div className="panel p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold text-ink-950"
                style={{ backgroundColor: quote.color }}
              >
                {quote.symbol.slice(0, 1)}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="display text-2xl font-semibold">{quote.name}</h2>
                  <span className="chip">{quote.symbol}/USD</span>
                  {stale ? (
                    <span className="chip border-amber-300/20 text-amber-200">cached</span>
                  ) : (
                    <span className="chip border-lime-400/20 text-lime-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> live
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="mono text-3xl font-semibold">
                    {formatUsd(quote.priceCents)}
                  </span>
                  <span
                    className={cn(
                      "mono inline-flex items-center gap-1 text-sm",
                      up ? "text-lime-300" : "text-coral-400",
                    )}
                  >
                    {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    {formatPct(quote.change24h)}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex rounded-full border border-white/10 p-0.5">
              {TIMEFRAMES.map((frame) => (
                <button
                  key={frame.label}
                  onClick={() => setDays(frame.days)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[10px] font-semibold transition",
                    days === frame.days
                      ? "bg-white/10 text-white"
                      : "text-white/35 hover:text-white",
                  )}
                >
                  {frame.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <CandlestickChart assetId={quote.id} days={days} height={430} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-4 sm:grid-cols-4">
            <div>
              <p className="label">24h high</p>
              <p className="mono mt-1 text-sm">{formatUsd(quote.high24hCents)}</p>
            </div>
            <div>
              <p className="label">24h low</p>
              <p className="mono mt-1 text-sm">{formatUsd(quote.low24hCents)}</p>
            </div>
            <div>
              <p className="label">24h volume</p>
              <p className="mono mt-1 text-sm">{formatCompactUsd(quote.volume24h)}</p>
            </div>
            <div>
              <p className="label">Market cap</p>
              <p className="mono mt-1 text-sm">{formatCompactUsd(quote.marketCap)}</p>
            </div>
          </div>
        </div>

        <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-[11px] leading-relaxed text-white/35">
            Charts are informational. Tournament trades execute at the latest
            stored CoinGecko spot snapshot, not at a candle&apos;s historical price.
          </p>
          <Link href="/create" className="btn-secondary !px-3 !py-1.5 text-xs">
            Create a tournament
          </Link>
        </div>
        {error ? <p className="text-xs text-coral-400">{error}</p> : null}
      </div>
    </div>
  );
}
