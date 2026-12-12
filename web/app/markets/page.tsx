import { MarketsTerminal } from "@/components/markets-terminal";
import { SectionHeading } from "@/components/section-heading";
import { fetchMarkets } from "@/lib/markets";

export const dynamic = "force-dynamic";

export default async function MarketsPage() {
  const markets = await fetchMarkets().catch(() => null);
  return (
    <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
      <SectionHeading
        eyebrow="Live markets"
        title="The tape"
        description="CoinGecko spot prices and exchange OHLC candles across the six assets supported by TradeWars tournaments."
      />
      <div className="mt-7">
        {markets ? (
          <MarketsTerminal
            initialQuotes={markets.quotes}
            initialStale={markets.stale}
          />
        ) : (
          <div className="panel p-8 text-sm text-white/40">
            Market data is temporarily unavailable. Try again shortly.
          </div>
        )}
      </div>
    </div>
  );
}
