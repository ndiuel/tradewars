"use client";

import { BrowserWallet } from "@meshsdk/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { resolvePaymentKeyHash } from "@meshsdk/core";

type WalletContextValue = {
  wallet: BrowserWallet | null;
  walletName: string | null;
  address: string | null;
  pkh: string | null;
  networkId: number | null;
  available: { id: string; name: string; icon?: string }[];
  connecting: boolean;
  error: string | null;
  connect: (id: string) => Promise<void>;
  disconnect: () => void;
  /**
   * The live wallet handle. A CIP-30 handle can die when the extension reloads
   * or the dev server hot-reloads the module that wrapped it; this re-enables
   * the wallet from its id when that happens.
   */
  ensureWallet: () => Promise<BrowserWallet>;
};

const WalletContext = createContext<WalletContextValue | null>(null);

const TARGET_NETWORK = process.env.NEXT_PUBLIC_CARDANO_NETWORK ?? "preprod";
const NETWORK_LABEL = TARGET_NETWORK === "mainnet" ? "mainnet" : TARGET_NETWORK;
const EXPECTED_NETWORK_ID = TARGET_NETWORK === "mainnet" ? 1 : 0;

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallet, setWallet] = useState<BrowserWallet | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [pkh, setPkh] = useState<string | null>(null);
  const [networkId, setNetworkId] = useState<number | null>(null);
  const [available, setAvailable] = useState<
    { id: string; name: string; icon?: string }[]
  >([]);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cardano = (window as unknown as { cardano?: Record<string, any> }).cardano;
    if (!cardano) return;
    setAvailable(
      Object.keys(cardano)
        .map((id) => ({
          id,
          name: cardano[id]?.name ?? id,
          icon: cardano[id]?.icon,
        }))
        .filter((w) => w.id !== "undefined"),
    );
  }, []);

  const enable = useCallback(async (id: string): Promise<BrowserWallet> => {
    const enabled = await BrowserWallet.enable(id);
    const network = await enabled.getNetworkId();
    if (network !== EXPECTED_NETWORK_ID) {
      throw new Error(
        `This wallet is not on ${NETWORK_LABEL}. Switch it to ${NETWORK_LABEL} and connect again.`,
      );
    }
    const changeAddress = await enabled.getChangeAddress();
    setWallet(enabled);
    setWalletName(id);
    setAddress(changeAddress);
    setPkh(resolvePaymentKeyHash(changeAddress));
    setNetworkId(network);
    window.localStorage.setItem("tradewars.wallet", id);
    return enabled;
  }, []);

  const connect = useCallback(
    async (id: string) => {
      setConnecting(true);
      setError(null);
      try {
        await enable(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not connect wallet");
      } finally {
        setConnecting(false);
      }
    },
    [enable],
  );

  const ensureWallet = useCallback(async (): Promise<BrowserWallet> => {
    const id = walletName ?? window.localStorage.getItem("tradewars.wallet");
    if (!id) throw new Error("Connect a CIP-30 wallet first.");
    if (wallet) {
      try {
        // Cheap liveness check: a shutdown channel throws here.
        await wallet.getChangeAddress();
        return wallet;
      } catch {
        // Stale handle (extension or hot-reload); re-enable below.
      }
    }
    return enable(id);
  }, [wallet, walletName, enable]);

  useEffect(() => {
    const stored = window.localStorage.getItem("tradewars.wallet");
    if (!stored) return;
    const cardano = (window as unknown as { cardano?: Record<string, any> }).cardano;
    if (!cardano?.[stored]) return;
    enable(stored).catch(() => {
      // Extension not ready or wrong network; the user can connect manually.
    });
  }, [enable]);

  const disconnect = useCallback(() => {
    setWallet(null);
    setWalletName(null);
    setAddress(null);
    setPkh(null);
    setNetworkId(null);
    window.localStorage.removeItem("tradewars.wallet");
  }, []);

  const value = useMemo(
    () => ({
      wallet,
      walletName,
      address,
      pkh,
      networkId,
      available,
      connecting,
      error,
      connect,
      disconnect,
      ensureWallet,
    }),
    [
      wallet,
      walletName,
      address,
      pkh,
      networkId,
      available,
      connecting,
      error,
      connect,
      disconnect,
      ensureWallet,
    ],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const context = useContext(WalletContext);
  if (!context) throw new Error("useWallet must be used inside WalletProvider");
  return context;
}
