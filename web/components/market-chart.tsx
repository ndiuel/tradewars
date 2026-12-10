"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ASSETS } from "@/lib/constants";
import { formatUsd } from "@/lib/utils";

type Point = { t: number; price: number };

export function MarketChart({ initialAssetId = "btc" }: { initialAssetId?: string }) {
  const [assetId, setAssetId] = useState(initialAssetId);
  const [points, setPoints] = useState<Point[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/market/${assetId}`)
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error ?? "No history");
        return json.points as Point[];
      })
      .then((data) => {
        if (!cancelled) setPoints(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "No history");
          setPoints([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [assetId]);

  const asset = ASSETS.find((item) => item.id === assetId);
  const data = useMemo(
    () =>
      points.map((point) => ({
        ...point,
        label: new Date(point.t).toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      })),
    [points],
  );
  const first = data[0]?.price ?? 0;
  const last = data[data.length - 1]?.price ?? 0;
  const change = first > 0 ? ((last - first) / first) * 100 : 0;
  const up = change >= 0;

  return (
    <div className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label">Market · 24h</p>
          <div className="mt-1 flex items-baseline gap-3">
            <h3 className="display text-xl font-semibold">{asset?.name ?? assetId}</h3>
            <span className={`mono text-xs ${up ? "text-lime-300" : "text-coral-400"}`}>
              {up ? "+" : ""}
              {change.toFixed(2)}%
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {ASSETS.map((item) => (
            <button
              key={item.id}
              onClick={() => setAssetId(item.id)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                item.id === assetId
                  ? "bg-white/10 text-white"
                  : "text-white/35 hover:text-white"
              }`}
            >
              {item.symbol}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 h-56">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-white/30">
            Loading market history…
          </div>
        ) : error ? (
          <div className="flex h-full items-center justify-center text-xs text-white/35">
            {error}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="marketFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={asset?.color ?? "#c2f23c"} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={asset?.color ?? "#c2f23c"} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="label" hide />
              <YAxis
                domain={["auto", "auto"]}
                hide
              />
              <Tooltip
                contentStyle={{
                  background: "#0b111b",
                  border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 12,
                  fontSize: 12,
                }}
                labelStyle={{ color: "rgba(255,255,255,0.45)" }}
                formatter={(value: number) => [formatUsd(value * 100), "Price"]}
              />
              <Area
                type="monotone"
                dataKey="price"
                stroke={asset?.color ?? "#c2f23c"}
                strokeWidth={2}
                fill="url(#marketFill)"
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="mt-2 text-[10px] text-white/25">
        CoinGecko hourly USD prices. Virtual trades execute at the latest
        snapshot, not at this chart&apos;s historical points.
      </p>
    </div>
  );
}
