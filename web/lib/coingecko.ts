/**
 * CoinGecko endpoint + auth headers.
 *
 * Demo keys use `https://api.coingecko.com/api/v3` and
 * `x-cg-demo-api-key`. Pro keys use `https://pro-api.coingecko.com/api/v3`
 * and `x-cg-pro-api-key`.
 */
export function coingeckoBase(): string {
  return (
    process.env.COINGECKO_API_BASE?.replace(/\/+$/, "") ??
    "https://api.coingecko.com/api/v3"
  );
}

export function coingeckoHeaders(): Record<string, string> {
  const headers: Record<string, string> = { accept: "application/json" };
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) return headers;
  const pro =
    coingeckoBase().includes("pro-api.coingecko.com") ||
    process.env.COINGECKO_PLAN === "pro";
  headers[pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  return headers;
}
