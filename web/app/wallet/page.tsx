import { SectionHeading } from "@/components/section-heading";
import { WalletClient } from "@/components/wallet-client";

export default function WalletPage() {
  return (
    <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
      <SectionHeading
        eyebrow="Wallet"
        title="Your keys, your entries"
        description="Connect a CIP-30 wallet to create tournaments, pay entry fees, sponsor prize pools, claim prizes and receive refunds."
      />
      <div className="mt-8">
        <WalletClient />
      </div>
    </div>
  );
}
