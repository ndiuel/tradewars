export const APP_NAME = "TradeWars";
export const APP_TAGLINE = "Permissionless trading tournaments on Cardano";

export type Asset = {
  id: string;
  symbol: string;
  name: string;
  coingeckoId: string;
  color: string;
};

export const ASSETS: Asset[] = [
  { id: "btc", symbol: "BTC", name: "Bitcoin", coingeckoId: "bitcoin", color: "#f7931a" },
  { id: "eth", symbol: "ETH", name: "Ethereum", coingeckoId: "ethereum", color: "#8a92b2" },
  { id: "ada", symbol: "ADA", name: "Cardano", coingeckoId: "cardano", color: "#2f6df6" },
  { id: "sol", symbol: "SOL", name: "Solana", coingeckoId: "solana", color: "#14f195" },
  { id: "xrp", symbol: "XRP", name: "XRP", coingeckoId: "ripple", color: "#7dd3fc" },
  { id: "doge", symbol: "DOGE", name: "Dogecoin", coingeckoId: "dogecoin", color: "#c2a633" },
];

export const ASSET_BY_ID = new Map(ASSETS.map((asset) => [asset.id, asset]));
export const ASSET_BY_COINGECKO_ID = new Map(
  ASSETS.map((asset) => [asset.coingeckoId, asset]),
);

export const TRADE_FEE_BPS = 0; // virtual portfolios: no trading fee; revenue is the platform fee on the pool
export const PRICE_FRESH_MS = 60_000;
export const PRICE_MAX_STALE_MS = 10 * 60_000;

export const MIN_ENTRY_LOVELACE = 2_000_000n;
export const STATE_TOPUP_LOVELACE = 500_000n;
export const MIN_PAYOUT_LOVELACE = 1_000_000n;

export const STATUS_LABEL: Record<string, string> = {
  created: "Draft",
  registration_open: "Registration open",
  active: "Live",
  ended: "Awaiting results",
  results_submitted: "Dispute window",
  settled: "Settled",
  cancelled: "Cancelled",
};

export const STATUS_ORDER: Record<string, number> = {
  registration_open: 0,
  active: 1,
  created: 2,
  results_submitted: 3,
  ended: 4,
  settled: 5,
  cancelled: 6,
};
