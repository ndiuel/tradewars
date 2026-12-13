"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { useWallet } from "@/components/providers";
import { getBrowserContract } from "@/lib/client-chain";
import { describeTxError } from "@/lib/tx-error";
import { MIN_ENTRY_LOVELACE } from "@/lib/constants";
import { computePayouts, type TournamentConfig } from "cardano-tournament-protocol-off-chain";
import { formatAda, parseAdaInput } from "@/lib/utils";

type Preset = "winner" | "top3" | "custom";

function toDatetimeLocal(timestamp: number): string {
  const date = new Date(timestamp);
  const offset = date.getTimezoneOffset();
  return new Date(timestamp - offset * 60_000).toISOString().slice(0, 16);
}

export function CreateTournamentForm() {
  const router = useRouter();
  const { wallet, pkh, address, connect, available, ensureWallet } = useWallet();
  const [step, setStep] = useState<"form" | "review">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const now = Date.now();
  const [name, setName] = useState("Friday Night Markets");
  const [description, setDescription] = useState(
    "A one-week virtual trading sprint across BTC, ETH, ADA and SOL. Real prices, paper portfolios, real ADA prizes.",
  );
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [inviteCode, setInviteCode] = useState(() =>
    Math.random().toString(36).slice(2, 8).toUpperCase(),
  );
  const [entryFee, setEntryFee] = useState("10");
  const [minParticipants, setMinParticipants] = useState("3");
  const [maxParticipants, setMaxParticipants] = useState("20");
  const [registrationDeadline, setRegistrationDeadline] = useState(
    toDatetimeLocal(now + 24 * 60 * 60_000),
  );
  const [startTime, setStartTime] = useState(
    toDatetimeLocal(now + 25 * 60 * 60_000),
  );
  const [endTime, setEndTime] = useState(
    toDatetimeLocal(now + 7 * 24 * 60 * 60_000),
  );
  const [initialBalance, setInitialBalance] = useState("10000");
  const [preset, setPreset] = useState<Preset>("top3");
  const [customShares, setCustomShares] = useState(["60", "25", "15"]);
  const [platformFee, setPlatformFee] = useState("2");
  const [disputeMinutes, setDisputeMinutes] = useState("60");
  const [authorityPkh, setAuthorityPkh] = useState("");
  const [platformPkh, setPlatformPkh] = useState("");
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorDescription, setSponsorDescription] = useState("");

  const shares = useMemo(() => {
    if (preset === "winner") return [10_000];
    if (preset === "top3") return [6_000, 2_500, 1_500];
    return customShares.map((value) => Math.round(Number(value) * 100));
  }, [preset, customShares]);

  const validation = useMemo(() => {
    const errors: string[] = [];
    const entry = Number(entryFee);
    if (!name.trim()) errors.push("Name is required");
    if (name.length > 64) errors.push("Name must be 64 characters or fewer");
    if (!Number.isFinite(entry) || entry < 2)
      errors.push("Entry fee must be at least 2 ADA");
    const min = Number(minParticipants);
    const max = Number(maxParticipants);
    if (!Number.isInteger(min) || min < 2) errors.push("Minimum participants must be at least 2");
    if (!Number.isInteger(max) || max > 100) errors.push("Maximum participants must be 100 or fewer");
    if (min > max) errors.push("Minimum cannot exceed maximum");
    if (shares.length === 3 && min < 3)
      errors.push("A top-three payout needs at least 3 participants");
    if (shares.length !== 1 && shares.length !== 3)
      errors.push("Payout must be winner-takes-all or three places");
    if (shares.some((share) => share <= 0))
      errors.push("Every payout share must be positive");
    if (shares.reduce((a, b) => a + b, 0) !== 10_000)
      errors.push("Payout shares must sum to 100%");
    const deadline = new Date(registrationDeadline).getTime();
    const start = new Date(startTime).getTime();
    const end = new Date(endTime).getTime();
    if (!(deadline > Date.now())) errors.push("Registration deadline must be in the future");
    if (!(deadline < start)) errors.push("Registration must close before trading starts");
    if (!(start < end)) errors.push("Trading must start before it ends");
    if (!Number.isFinite(Number(initialBalance)) || Number(initialBalance) <= 0)
      errors.push("Starting balance must be positive");
    const feeBps = Math.round(Number(platformFee) * 100);
    if (!Number.isFinite(feeBps) || feeBps < 0 || feeBps > 1_000)
      errors.push("Platform fee must be between 0% and 10%");
    if (Number.isFinite(entry) && entry >= 2 && Number.isInteger(min)) {
      const config = {
        entryFee: BigInt(Math.round(entry * 1_000_000)),
        platformFeeBps: feeBps,
        payout: { shares },
      } as TournamentConfig;
      try {
        const { amounts } = computePayouts(config.entryFee * BigInt(min), config);
        if (amounts.some((amount) => amount < 1_000_000n))
          errors.push("At the minimum field size, a prize would be below 1 ADA. Raise the entry fee or minimum participants.");
      } catch {
        errors.push("Invalid payout configuration");
      }
    }
    if (!wallet) errors.push("Connect a wallet to create a tournament");
    return errors;
  }, [
    name,
    entryFee,
    minParticipants,
    maxParticipants,
    shares,
    registrationDeadline,
    startTime,
    endTime,
    initialBalance,
    platformFee,
    wallet,
  ]);

  async function create() {
    if (!wallet || !pkh || !address) {
      setError("Connect a wallet first");
      return;
    }
    if (validation.length > 0) {
      setError(validation[0]!);
      return;
    }
    setBusy(true);
    setError(null);
    setTxHash(null);
    try {
      const instance = getBrowserContract(await ensureWallet());
      const seed = await instance.pickSeedUtxo();
      const config: TournamentConfig = {
        organiser: { type: "vkey", hash: pkh },
        settlementAuthority: {
          type: "vkey",
          hash: (authorityPkh || pkh).toLowerCase(),
        },
        platformReceiver: {
          type: "vkey",
          hash: (platformPkh || pkh).toLowerCase(),
        },
        name: name.trim(),
        entryFee: parseAdaInput(entryFee),
        minParticipants: Number(minParticipants),
        maxParticipants: Number(maxParticipants),
        registrationDeadline: new Date(registrationDeadline).getTime(),
        startTime: new Date(startTime).getTime(),
        endTime: new Date(endTime).getTime(),
        initialBalance: Math.round(Number(initialBalance) * 100),
        platformFeeBps: Math.round(Number(platformFee) * 100),
        payout: { shares },
        disputeWindow: Math.round(Number(disputeMinutes) * 60_000),
      };

      const created = await instance.createTournament(config, seed, 8_000_000n);
      await created.built.sign();
      await created.built.submit();
      setTxHash(created.built.txHash);

      const metadata = await fetch("/api/tournaments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: created.scripts.policyId,
          seedTxHash: seed.txHash,
          seedOutputIndex: seed.outputIndex,
          scriptAddress: created.scripts.address,
          name: config.name,
          description,
          visibility,
          inviteCode,
          organiserAddress: address,
          organiserPkh: pkh,
          settlementAuthorityPkh: (authorityPkh || pkh).toLowerCase(),
          platformReceiverPkh: (platformPkh || pkh).toLowerCase(),
          entryFeeLovelace: config.entryFee.toString(),
          minParticipants: config.minParticipants,
          maxParticipants: config.maxParticipants,
          registrationDeadline: config.registrationDeadline,
          startTime: config.startTime,
          endTime: config.endTime,
          initialBalanceCents: config.initialBalance,
          platformFeeBps: config.platformFeeBps,
          payoutShares: shares,
          disputeWindow: config.disputeWindow,
          sponsorName: sponsorName || undefined,
          sponsorDescription: sponsorDescription || undefined,
        }),
      });
      if (!metadata.ok) {
        const json = await metadata.json();
        throw new Error(json.error ?? "Transaction sent but metadata save failed");
      }

      // Wait for the state UTxO to be indexed, then open registration in a
      // second transaction. The UI keeps the user informed throughout.
      let state = null;
      for (let attempt = 0; attempt < 45; attempt += 1) {
        try {
          state = await instance.fetchState(created.scripts);
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 2_000));
        }
      }
      if (!state) {
        throw new Error(
          `Tournament created in ${created.built.txHash}, but the state UTxO is not indexed yet. Open registration from the tournament page once confirmed.`,
        );
      }
      const opened = await instance.open(created.scripts, state);
      await opened.sign();
      await opened.submit();
      await fetch(`/api/tournaments/${created.scripts.policyId}/action`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pkh,
          address,
          action: "open",
          txHash: opened.txHash,
        }),
      });
      router.push(`/tournaments/${created.scripts.policyId}`);
    } catch (err) {
      setError(describeTxError(err) || "Could not create tournament");
    } finally {
      setBusy(false);
    }
  }

  if (!wallet || !pkh) {
    return (
      <div className="panel p-8 text-center">
        <Lock className="mx-auto h-6 w-6 text-lime-300" />
        <h2 className="display mt-4 text-xl font-semibold">Connect to create</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/45">
          The organiser signs the tournament creation and the one-shot mint.
          Connect a CIP-30 wallet to continue.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {available.slice(0, 3).map((item) => (
            <button key={item.id} onClick={() => connect(item.id)} className="btn-primary">
              {item.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error ? (
        <div className="rounded-xl border border-coral-400/20 bg-coral-400/[0.06] p-4 text-sm text-coral-400">
          {error}
        </div>
      ) : null}
      {txHash ? (
        <div className="rounded-xl border border-lime-400/20 bg-lime-400/[0.06] p-4 text-sm text-lime-200">
          Creation transaction submitted: <span className="mono">{txHash}</span>
        </div>
      ) : null}

      {step === "form" ? (
        <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
          <div className="panel p-5 md:p-6">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-lime-300" />
              <h2 className="display text-lg font-semibold">Tournament setup</h2>
            </div>

            <div className="mt-5 grid gap-4">
              <div>
                <label className="field-label">Name</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className="field" maxLength={64} />
              </div>
              <div>
                <label className="field-label">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="field min-h-[92px]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="field-label">Entry fee (ADA)</label>
                  <input value={entryFee} onChange={(e) => setEntryFee(e.target.value)} className="field" inputMode="decimal" />
                  <p className="mt-1 text-[10px] text-white/30">Minimum 2 ADA. Locked on-chain.</p>
                </div>
                <div>
                  <label className="field-label">Starting virtual balance (USD)</label>
                  <input value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)} className="field" inputMode="numeric" />
                </div>
                <div>
                  <label className="field-label">Minimum participants</label>
                  <input value={minParticipants} onChange={(e) => setMinParticipants(e.target.value)} className="field" inputMode="numeric" />
                </div>
                <div>
                  <label className="field-label">Maximum participants</label>
                  <input value={maxParticipants} onChange={(e) => setMaxParticipants(e.target.value)} className="field" inputMode="numeric" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="field-label">Registration closes</label>
                  <input type="datetime-local" value={registrationDeadline} onChange={(e) => setRegistrationDeadline(e.target.value)} className="field" />
                </div>
                <div>
                  <label className="field-label">Trading starts</label>
                  <input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="field" />
                </div>
                <div>
                  <label className="field-label">Trading ends</label>
                  <input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="field" />
                </div>
              </div>

              <div>
                <label className="field-label">Payout structure</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "winner", label: "Winner takes all" },
                    { id: "top3", label: "Top three · 60/25/15" },
                    { id: "custom", label: "Custom top three" },
                  ].map((option) => (
                    <button
                      key={option.id}
                      onClick={() => setPreset(option.id as Preset)}
                      className={`rounded-full border px-3 py-1.5 text-xs transition ${
                        preset === option.id
                          ? "border-lime-400/40 bg-lime-400/10 text-lime-300"
                          : "border-white/10 text-white/45 hover:text-white"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {preset === "custom" ? (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {customShares.map((share, index) => (
                      <input
                        key={index}
                        value={share}
                        onChange={(e) =>
                          setCustomShares((current) =>
                            current.map((value, i) => (i === index ? e.target.value : value)),
                          )
                        }
                        className="field"
                        inputMode="numeric"
                        placeholder={`${["1st", "2nd", "3rd"][index]} %`}
                      />
                    ))}
                  </div>
                ) : null}
                <p className="mt-2 text-[10px] text-white/30">
                  Shares: {shares.map((share) => `${share / 100}%`).join(" / ")} ·{" "}
                  {shares.reduce((a, b) => a + b, 0) / 100}% total
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="field-label">Platform fee (%)</label>
                  <input value={platformFee} onChange={(e) => setPlatformFee(e.target.value)} className="field" inputMode="decimal" />
                  <p className="mt-1 text-[10px] text-white/30">Capped at 10% by the validator.</p>
                </div>
                <div>
                  <label className="field-label">Dispute window (minutes)</label>
                  <input value={disputeMinutes} onChange={(e) => setDisputeMinutes(e.target.value)} className="field" inputMode="numeric" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="field-label">Settlement authority (optional)</label>
                  <input
                    value={authorityPkh}
                    onChange={(e) => setAuthorityPkh(e.target.value)}
                    placeholder={pkh}
                    className="field mono !text-xs"
                  />
                </div>
                <div>
                  <label className="field-label">Platform receiver (optional)</label>
                  <input
                    value={platformPkh}
                    onChange={(e) => setPlatformPkh(e.target.value)}
                    placeholder={pkh}
                    className="field mono !text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="field-label">Visibility</label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as "public" | "private")}
                    className="field"
                  >
                    <option value="public">Public</option>
                    <option value="private">Invite only</option>
                  </select>
                </div>
                {visibility === "private" ? (
                  <div>
                    <label className="field-label">Invite code</label>
                    <input value={inviteCode} onChange={(e) => setInviteCode(e.target.value.toUpperCase())} className="field mono" />
                  </div>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="field-label">Sponsor name (optional)</label>
                  <input value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} className="field" />
                </div>
                <div>
                  <label className="field-label">Sponsor description (optional)</label>
                  <input value={sponsorDescription} onChange={(e) => setSponsorDescription(e.target.value)} className="field" />
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between">
              <p className="text-[11px] text-white/30">
                {validation.length === 0 ? "Configuration valid" : validation[0]}
              </p>
              <button
                onClick={() => setStep("review")}
                disabled={validation.length > 0}
                className="btn-primary"
              >
                Review <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="panel p-5">
              <p className="label">What gets deployed</p>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-white/45">
                <li>One parameterised Aiken script instance</li>
                <li>A one-shot state NFT and state UTxO</li>
                <li>Per-participant deposit UTxOs on registration</li>
                <li>Optional sponsor UTxOs</li>
              </ul>
            </div>
            <div className="panel p-5">
              <p className="label">Prize preview · minimum field</p>
              <p className="mono mt-2 text-xl text-lime-300">
                {formatAda(BigInt(Math.round(Number(entryFee || "0") * 1_000_000)) * BigInt(Number(minParticipants || "0")))}
              </p>
              <p className="mt-1 text-[11px] text-white/35">
                before platform fee and sponsors
              </p>
            </div>
            <div className="panel border-cyan-300/15 bg-cyan-300/[0.04] p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-cyan-200" />
                <p className="text-xs font-semibold text-cyan-100">Fixed at creation</p>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                Entry fee, participant limits, payout split, platform fee and
                settlement authority cannot be changed after registration starts.
              </p>
            </div>
          </aside>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <button onClick={() => setStep("form")} className="btn-ghost !px-0 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" /> Edit configuration
          </button>
          <div className="panel-strong mt-4 p-6">
            <p className="label text-lime-300/80">Review & sign</p>
            <h2 className="display mt-2 text-2xl font-semibold">{name}</h2>
            <p className="mt-2 text-sm text-white/45">{description}</p>
            <dl className="mt-5 grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-white/[0.06] p-3">
                <dt className="label">Entry fee</dt>
                <dd className="mono mt-1 text-white">{formatAda(BigInt(Math.round(Number(entryFee) * 1_000_000)))}</dd>
              </div>
              <div className="rounded-lg border border-white/[0.06] p-3">
                <dt className="label">Participants</dt>
                <dd className="mono mt-1 text-white">{minParticipants}–{maxParticipants}</dd>
              </div>
              <div className="rounded-lg border border-white/[0.06] p-3">
                <dt className="label">Payout</dt>
                <dd className="mono mt-1 text-white">{shares.map((s) => `${s / 100}%`).join(" / ")}</dd>
              </div>
              <div className="rounded-lg border border-white/[0.06] p-3">
                <dt className="label">Platform fee</dt>
                <dd className="mono mt-1 text-white">{platformFee}%</dd>
              </div>
              <div className="rounded-lg border border-white/[0.06] p-3">
                <dt className="label">Trading window</dt>
                <dd className="mt-1 text-white">
                  {new Date(startTime).toLocaleString()} → {new Date(endTime).toLocaleString()}
                </dd>
              </div>
              <div className="rounded-lg border border-white/[0.06] p-3">
                <dt className="label">Settlement authority</dt>
                <dd className="mono mt-1 break-all text-white/70">{authorityPkh || pkh}</dd>
              </div>
            </dl>
            <div className="mt-5 rounded-xl border border-white/[0.06] bg-ink-950/50 p-4 text-[11px] leading-relaxed text-white/40">
              Signing sends two transactions: create (mint the state NFT and lock
              the initial state) and open registration. Your wallet pays network
              fees and the state UTxO deposit.
            </div>
            <button onClick={create} disabled={busy} className="btn-primary mt-5 w-full">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {busy ? "Creating on-chain…" : "Sign & create tournament"}
            </button>
            {error ? <p className="mt-3 text-xs text-coral-400">{error}</p> : null}
          </div>
        </div>
      )}
    </div>
  );
}
