"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react";

import { useWallet } from "@/components/providers";
import { getBrowserContract, explorerTxUrl } from "@/lib/client-chain";
import { describeTxError } from "@/lib/tx-error";
import { formatAda, parseAdaInput } from "@/lib/utils";
import type { TournamentCard } from "@/lib/tournaments";

type Action =
  | "join"
  | "open"
  | "sponsor"
  | "activate"
  | "end"
  | "submit"
  | "settle"
  | "cancel"
  | "refund"
  | "sync";

export function TournamentActions({
  tournament,
  participantPkhs = [],
}: {
  tournament: TournamentCard;
  participantPkhs?: string[];
}) {
  const router = useRouter();
  const { wallet, pkh, address, connect, available, ensureWallet } = useWallet();
  const [busy, setBusy] = useState<Action | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [sponsorAmount, setSponsorAmount] = useState("50");
  const [confirmJoin, setConfirmJoin] = useState(false);

  const isOrganiser = pkh === tournament.organiser_pkh;
  const isAuthority = pkh === tournament.settlement_authority_pkh;
  const hasJoined = Boolean(pkh && participantPkhs.includes(pkh));
  const now = Date.now();
  const entry = BigInt(tournament.entry_fee_lovelace);

  async function withWallet(action: Action, fn: () => Promise<string>) {
    if (!wallet || !pkh) {
      setError("Connect a CIP-30 wallet first.");
      return;
    }
    setBusy(action);
    setError(null);
    setMessage(null);
    setTxHash(null);
    try {
      const hash = await fn();
      setTxHash(hash);
      setMessage("Transaction submitted to the network.");
      router.refresh();
    } catch (err) {
      setError(describeTxError(err));
    } finally {
      setBusy(null);
    }
  }

  async function contract() {
    return getBrowserContract(await ensureWallet());
  }

  async function scriptsFor() {
    const instance = await contract();
    return instance.getScripts({
      txHash: tournament.seed_tx_hash,
      outputIndex: tournament.seed_output_index,
    });
  }

  async function record(action: string, hash: string) {
    await fetch(`/api/tournaments/${tournament.id}/action`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        pkh,
        address,
        action,
        txHash: hash,
      }),
    });
  }

  const join = () =>
    withWallet("join", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.register(scripts, state, pkh!);
      await built.sign();
      await built.submit();
      await record("register", built.txHash);
      setConfirmJoin(false);
      return built.txHash;
    });

  const open = () =>
    withWallet("open", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.open(scripts, state);
      await built.sign();
      await built.submit();
      await record("open", built.txHash);
      return built.txHash;
    });

  const sponsor = () =>
    withWallet("sponsor", async () => {
      const amount = parseAdaInput(sponsorAmount);
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.sponsor(scripts, state, pkh!, amount);
      await built.sign();
      await built.submit();
      await record("sponsor", built.txHash);
      return built.txHash;
    });

  const activate = () =>
    withWallet("activate", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.activate(scripts, state);
      await built.sign();
      await built.submit();
      await record("activate", built.txHash);
      return built.txHash;
    });

  const end = () =>
    withWallet("end", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.end(scripts, state);
      await built.sign();
      await built.submit();
      await record("end", built.txHash);
      return built.txHash;
    });

  const submitResults = () =>
    withWallet("submit", async () => {
      const response = await fetch(`/api/tournaments/${tournament.id}/results`, {
        method: "POST",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not freeze results");
      const winners = (payload.winners as { participant: string; amount: string }[]).map(
        (winner) => ({
          participant: winner.participant,
          amount: BigInt(winner.amount),
        }),
      );
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.submitResults(
        scripts,
        state,
        winners,
        payload.resultsHash,
      );
      await built.sign();
      await built.submit();
      await record("submit", built.txHash);
      return built.txHash;
    });

  const settle = () =>
    withWallet("settle", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const snapshot = await instance.snapshot(scripts);
      const built = await instance.settle(snapshot);
      await built.sign();
      await built.submit();
      await record("settle", built.txHash);
      return built.txHash;
    });

  const cancel = () =>
    withWallet("cancel", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const state = await instance.fetchState(scripts);
      const built = await instance.cancel(scripts, state);
      await built.sign();
      await built.submit();
      await record("cancel", built.txHash);
      return built.txHash;
    });

  const refund = () =>
    withWallet("refund", async () => {
      const instance = await contract();
      const scripts = await scriptsFor();
      const snapshot = await instance.snapshot(scripts);
      const deposit = snapshot.deposits.find(
        (item) => item.deposit.participant === pkh,
      );
      if (!deposit) throw new Error("No deposit found for this wallet");
      const built = await instance.refund(scripts, snapshot.state, deposit);
      await built.sign();
      await built.submit();
      await record("refund", built.txHash);
      return built.txHash;
    });

  const sync = () =>
    withWallet("sync", async () => {
      const response = await fetch(`/api/tournaments/${tournament.id}/sync`, {
        method: "POST",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.reason ?? payload.error ?? "Sync failed");
      router.refresh();
      return "sync";
    });

  if (!wallet || !pkh) {
    return (
      <div className="panel p-5">
        <p className="label">Take part</p>
        <h3 className="display mt-2 text-lg font-semibold">Connect to join</h3>
        <p className="mt-2 text-sm text-white/45">
          Entry fees, sponsorships and prize claims are signed by your own
          wallet. TradeWars never sees your keys.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {available.length > 0 ? (
            available.slice(0, 3).map((item) => (
              <button key={item.id} onClick={() => connect(item.id)} className="btn-primary">
                {item.name}
              </button>
            ))
          ) : (
            <span className="text-xs text-white/40">Install a CIP-30 wallet.</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="panel p-5">
      <div className="flex items-center justify-between">
        <p className="label">Tournament actions</p>
        <button
          onClick={sync}
          disabled={busy !== null}
          className="btn-ghost !px-2 !py-1 text-[11px]"
          title="Refresh chain state"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy === "sync" ? "animate-spin" : ""}`} />
          Sync
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {tournament.status === "created" && isOrganiser ? (
          <button onClick={open} disabled={busy !== null} className="btn-primary w-full">
            {busy === "open" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            Open registration
          </button>
        ) : null}

        {tournament.status === "registration_open" && hasJoined ? (
          <div className="rounded-xl border border-lime-400/20 bg-lime-400/[0.05] p-4">
            <p className="text-sm font-semibold text-white">You are in</p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/45">
              Your entry is registered on-chain. Trading opens when the
              tournament starts.
            </p>
          </div>
        ) : null}

        {tournament.status === "registration_open" && !hasJoined ? (
          <>
            {confirmJoin ? (
              <div className="rounded-xl border border-lime-400/20 bg-lime-400/[0.05] p-4">
                <p className="text-sm font-semibold text-white">Confirm entry</p>
                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between"><dt className="text-white/45">Entry fee</dt><dd className="mono text-white">{formatAda(entry)}</dd></div>
                  <div className="flex justify-between"><dt className="text-white/45">Virtual starting balance</dt><dd className="mono text-white">${(tournament.initial_balance_cents / 100).toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-white/45">Payout</dt><dd className="mono text-white">{tournament.payout_shares.map((s) => `${s / 100}%`).join(" / ")}</dd></div>
                </dl>
                <p className="mt-3 text-[11px] leading-relaxed text-white/40">
                  The fee is locked in a script deposit. It is refundable only if
                  the tournament is cancelled or fails its minimum.
                </p>
                <div className="mt-4 flex gap-2">
                  <button onClick={join} disabled={busy !== null} className="btn-primary flex-1">
                    {busy === "join" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Sign & join
                  </button>
                  <button onClick={() => setConfirmJoin(false)} className="btn-secondary">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirmJoin(true)} className="btn-primary w-full">
                <Users className="h-4 w-4" /> Join for {formatAda(entry)}
              </button>
            )}
            <p className="text-[11px] text-white/35">
              {tournament.participant_count}/{tournament.max_participants} joined ·{" "}
              {tournament.participant_count < tournament.min_participants
                ? `${tournament.min_participants - tournament.participant_count} more needed to launch`
                : "minimum reached"}
            </p>
          </>
        ) : null}

        {tournament.status === "registration_open" &&
        now >= tournament.start_time &&
        now < tournament.end_time ? (
          <button onClick={activate} disabled={busy !== null} className="btn-secondary w-full">
            {busy === "activate" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Activate trading
          </button>
        ) : null}

        {["registration_open", "active"].includes(tournament.status) && now >= tournament.end_time ? (
          <button onClick={end} disabled={busy !== null} className="btn-secondary w-full">
            {busy === "end" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            End tournament
          </button>
        ) : null}

        {tournament.status === "ended" && isAuthority ? (
          <button onClick={submitResults} disabled={busy !== null} className="btn-primary w-full">
            {busy === "submit" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}
            Freeze & submit results
          </button>
        ) : null}

        {tournament.status === "results_submitted" ? (
          <button onClick={settle} disabled={busy !== null} className="btn-primary w-full">
            {busy === "settle" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Settle prize pool
          </button>
        ) : null}

        {["registration_open", "active"].includes(tournament.status) ? (
          <div className="rounded-xl border border-white/[0.07] bg-ink-950/40 p-3">
            <p className="text-xs font-medium text-white/60">Sponsor this prize pool</p>
            <div className="mt-2 flex gap-2">
              <input
                value={sponsorAmount}
                onChange={(event) => setSponsorAmount(event.target.value)}
                className="field !py-2 !text-xs"
                inputMode="decimal"
              />
              <button onClick={sponsor} disabled={busy !== null} className="btn-secondary !px-3">
                {busy === "sponsor" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
              </button>
            </div>
          </div>
        ) : null}

        {tournament.status === "cancelled" ? (
          <button onClick={refund} disabled={busy !== null} className="btn-secondary w-full">
            {busy === "refund" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Refund my entry
          </button>
        ) : null}

        {["created", "registration_open", "active", "ended"].includes(tournament.status) ? (
          <button onClick={cancel} disabled={busy !== null} className="btn-danger w-full">
            {busy === "cancel" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Cancel tournament
          </button>
        ) : null}
      </div>

      {message ? (
        <div className="mt-4 rounded-xl border border-lime-400/20 bg-lime-400/[0.06] p-3 text-xs text-lime-200">
          <p>{message}</p>
          {txHash && txHash !== "sync" ? (
            <a
              href={explorerTxUrl(txHash)}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 underline underline-offset-4"
            >
              View transaction <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <div className="mt-4 rounded-xl border border-coral-400/20 bg-coral-400/[0.06] p-3 text-xs text-coral-400">
          <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}</p>
        </div>
      ) : null}
      <p className="mt-4 text-[10px] leading-relaxed text-white/25">
        Signed by {address?.slice(0, 10)}… · network fees are paid by your wallet.
      </p>
    </div>
  );
}
