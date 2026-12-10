"use client";

import { ChevronDown, LogOut, Wallet } from "lucide-react";
import { useState } from "react";

import { useWallet } from "@/components/providers";
import { shortAddress } from "@/lib/utils";

export function ConnectButton() {
  const {
    wallet,
    address,
    available,
    connect,
    connecting,
    disconnect,
    error,
  } = useWallet();
  const [open, setOpen] = useState(false);

  if (wallet && address) {
    return (
      <div className="relative">
        <button
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-2 rounded-full border border-lime-400/25 bg-lime-400/10 px-3 py-2 text-xs font-semibold text-lime-300 transition hover:bg-lime-400/15"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-lime-400" />
          <span className="mono">{shortAddress(address)}</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        {open ? (
          <div className="absolute right-0 top-12 z-50 w-56 rounded-xl border border-white/10 bg-ink-900 p-2 shadow-panel">
            <div className="px-3 py-2">
              <p className="label">Connected</p>
              <p className="mono mt-1 break-all text-[11px] text-white/60">{address}</p>
            </div>
            <button
              onClick={() => {
                disconnect();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-white/70 hover:bg-white/[0.06]"
            >
              <LogOut className="h-4 w-4" /> Disconnect
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((value) => !value)}
        className="btn-primary !px-4 !py-2 text-xs"
        disabled={connecting}
      >
        <Wallet className="h-4 w-4" />
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
      {open ? (
        <div className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-white/10 bg-ink-900 p-2 shadow-panel">
          {available.length === 0 ? (
            <div className="px-3 py-3 text-xs text-white/55">
              No CIP-30 wallet detected. Install Lace, Eternl or Vespr.
            </div>
          ) : (
            available.map((walletItem) => (
              <button
                key={walletItem.id}
                onClick={async () => {
                  await connect(walletItem.id);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-white/80 hover:bg-white/[0.06]"
              >
                {walletItem.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={walletItem.icon} alt="" className="h-5 w-5 rounded" />
                ) : (
                  <Wallet className="h-4 w-4" />
                )}
                {walletItem.name}
              </button>
            ))
          )}
          {error ? <p className="px-3 py-2 text-xs text-coral-400">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
