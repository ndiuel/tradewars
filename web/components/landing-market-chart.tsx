"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";

import { CandlestickChart } from "@/components/candlestick-chart";
import type { MarketQuote } from "@/lib/markets";
import { cn, formatPct, formatUsd } from "@/lib/utils";

export function LandingMarketChart({ quotes }: { quotes: MarketQuote[] }) {
  const [assetId, setAssetId] = useState(quotes[0]?.id ?? "btc");
  const quote = quotes.find((item) => item.id === assetId) ?? quotes[0];
  if (!quote) return null;

  return (
    <div className="panel-strong overflow-hidden p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label text-lime-300/80">Live market</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-3">
            <h3 className="display text-xl font-semibold">{quote.name}</h3>
            <span className="mono text-lg">{formatUsd(quote.priceCents)}</span>
            <span
              className={cn(
                "mono text-xs",
                quote.change24h >= 0 ? "text-lime-300" : "text-coral-400",
              )}
            >
              {formatPct(quote.change24h)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {quotes.map((item) => (
              <button
                key={item.id}
                onClick={() => setAssetId(item.id)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[10px] font-semibold transition",
                  item.id === assetId
                    ? "bg-white/10 text-white"
                    : "text-white/35 hover:text-white",
                )}
              >
                {item.symbol}
              </button>
            ))}
          </div>
          <Link href="/markets" className="btn-secondary !px-3 !py-1.5 text-[11px]">
            Markets <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
      <div className="mt-3">
        <CandlestickChart assetId={quote.id} days={1} height={300} compact />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-[10px] text-white/30">
        <span>CoinGecko · exchange OHLC · 24h candles</span>
        <span className="mono">
          24h high {formatUsd(quote.high24hCents)} · low {formatUsd(quote.low24hCents)}
        </span>
      </div>
    </div>
  );
}
