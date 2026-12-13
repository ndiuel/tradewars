"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { Loader2 } from "lucide-react";

import type { Candle } from "@/lib/markets";
import { formatUsd } from "@/lib/utils";

export function CandlestickChart({
  assetId,
  days = 1,
  height = 340,
  compact = false,
  livePrice,
}: {
  assetId: string;
  days?: number;
  height?: number;
  compact?: boolean;
  /** Latest spot price in USD; wiggles the right edge between candle fetches. */
  livePrice?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "rgba(233,238,247,0.45)",
        fontFamily: "Overpass Mono, ui-monospace, monospace",
        fontSize: compact ? 9 : 10,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.035)" },
        horzLines: { color: "rgba(255,255,255,0.035)" },
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.07)",
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.07)",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 2,
        barSpacing: compact ? 4 : 6,
      },
      crosshair: {
        vertLine: { color: "rgba(194,242,60,0.35)", labelBackgroundColor: "#1b2a40" },
        horzLine: { color: "rgba(194,242,60,0.35)", labelBackgroundColor: "#1b2a40" },
      },
      handleScroll: !compact,
      handleScale: !compact,
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#c2f23c",
      downColor: "#ff7a6e",
      borderVisible: false,
      wickUpColor: "#c2f23c",
      wickDownColor: "#ff7a6e",
      priceLineVisible: false,
      lastValueVisible: true,
    });
    chartRef.current = chart;
    seriesRef.current = series;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [compact]);

  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    const load = () => {
      if (!loaded) setLoading(true);
      setError(null);
      fetch(`/api/market/${assetId}/ohlc?days=${days}`, { cache: "no-store" })
        .then(async (response) => {
          const json = await response.json();
          if (!response.ok) throw new Error(json.error ?? "Chart unavailable");
          return json.candles as Candle[];
        })
        .then((data) => {
          if (cancelled) return;
          loaded = true;
          setCandles(data);
          const series = seriesRef.current;
          if (series && data.length > 0) {
            const last = data[data.length - 1]!;
            const precision = last.close < 0.01 ? 6 : last.close < 1 ? 4 : 2;
            series.applyOptions({
              priceFormat: {
                type: "price",
                precision,
                minMove: 1 / 10 ** precision,
              },
            });
            series.setData(
              data.map((candle) => ({
                time: candle.time as UTCTimestamp,
                open: candle.open,
                high: candle.high,
                low: candle.low,
                close: candle.close,
              })),
            );
            chartRef.current?.timeScale().fitContent();
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Chart unavailable");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    };
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [assetId, days]);

  const last = candles[candles.length - 1];

  useEffect(() => {
    const series = seriesRef.current;
    if (!series || !livePrice || !Number.isFinite(livePrice) || !last) return;
    series.update({
      time: last.time as UTCTimestamp,
      open: last.open,
      high: Math.max(last.high, livePrice),
      low: Math.min(last.low, livePrice),
      close: livePrice,
    });
  }, [livePrice, last]);
  return (
    <div className="relative w-full" style={{ height }}>
      <div ref={containerRef} className="h-full w-full" />
      {loading ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-ink-950/20 text-xs text-white/35">
          <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Loading candles…
        </div>
      ) : null}
      {error ? (
        <div className="absolute inset-0 flex items-center justify-center bg-ink-950/70 px-4 text-center text-xs text-white/40">
          {error}
        </div>
      ) : null}
      {!loading && !error && last ? (
        <div className="pointer-events-none absolute left-2 top-2 rounded-md border border-white/[0.06] bg-ink-950/70 px-2 py-1 text-[9px] text-white/40">
          OHLC · {days === 1 ? "24H" : `${days}D`} · {formatUsd(last.close * 100)}
        </div>
      ) : null}
    </div>
  );
}
