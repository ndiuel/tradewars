import {
  applyParamsToScript,
  deserializeDatum,
  mConStr,
  mConStr0,
  mConStr1,
  mConStr2,
  mConStr3,
  mint,
  output,
  outputReference,
  guard,
  referenceInput,
  resolveScriptHash,
  spend,
  TxBuilder,
  TxWallet,
  UTxO,
  Utxo,
  validity,
} from "@meshsdk/core";
import { bech32 } from "bech32";

import { bundledBlueprint } from "./blueprint.generated.js";

// ---------------------------------------------------------------------------
// TradeWars — off-chain bindings for the tournament instance validator.
//
// One script instance is created per tournament. Its hash is the tournament
// id, the state-NFT policy id, and the address that holds the state UTxO,
// every participant deposit and every sponsor contribution.
// ---------------------------------------------------------------------------

export const LANGUAGE_VERSION = "V3" as const;
export const STATE_TOKEN_NAME_HEX = "5354415445"; // "STATE"
export const STATE_TOPUP = 500_000n; // extra ADA added as the participant list grows

export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

export type SeedUtxo = { txHash: string; outputIndex: number };

export type TournamentScripts = {
  script: string;
  policyId: string;
  address: string;
  /** policyId + "STATE" */
  stateUnit: string;
};

export type Credential =
  | { type: "vkey"; hash: string }
  | { type: "script"; hash: string };

export type PayoutConfig = { shares: number[] };

export type TournamentConfig = {
  organiser: Credential;
  settlementAuthority: Credential;
  platformReceiver: Credential;
  name: string;
  entryFee: bigint;
  minParticipants: number;
  maxParticipants: number;
  registrationDeadline: number;
  startTime: number;
  endTime: number;
  initialBalance: number;
  platformFeeBps: number;
  payout: PayoutConfig;
  disputeWindow: number;
};

export type Winner = { participant: string; amount: bigint };

export type TournamentStatus =
  | "created"
  | "registration_open"
  | "active"
  | "ended"
  | "results_submitted"
  | "settled"
  | "cancelled";

export type TournamentState = {
  config: TournamentConfig;
  status: TournamentStatus;
  participantCount: number;
  participants: string[];
  totalEntries: bigint;
  sponsorTotal: bigint;
  platformFee: bigint;
  winners: Winner[];
  disputeUntil: number;
  resultsHash: string;
};

export type TournamentUtxo = { utxo: UTxO; state: TournamentState };
export type DepositUtxo = {
  utxo: UTxO;
  deposit: { participant: string; amount: bigint };
};
export type SponsorUtxo = {
  utxo: UTxO;
  sponsor: { sponsor: string; amount: bigint };
};

export type TournamentSnapshot = {
  scripts: TournamentScripts;
  state: TournamentUtxo;
  deposits: DepositUtxo[];
  sponsors: SponsorUtxo[];
};

/** A tx-builder provider: reads chain state and submits. */
export type TournamentProvider = ConstructorParameters<typeof TxBuilder>[0] extends {
  provider?: infer P;
}
  ? P
  : never;

export type TournamentContractInput = {
  provider: ConstructorParameters<typeof TxBuilder>[0]["provider"];
  network: ConstructorParameters<typeof TxBuilder>[0]["network"];
  wallet: TxWallet;
};

// ---------------------------------------------------------------------------
// Blueprint access
// ---------------------------------------------------------------------------

export function findValidator(blueprint: Blueprint, suffix: string): string {
  const validator = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!validator) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(
      `Validator "${suffix}" not found in blueprint. Available: ${known}`,
    );
  }
  return validator.compiledCode;
}

export function getTournamentValidator(blueprint: Blueprint): string {
  return findValidator(blueprint, "tournament.mint");
}

export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

export function getBundledValidator(): string {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled. Build the on-chain component (writes " +
        "../blueprint/plutus.json), then rebuild the off-chain package.",
    );
  }
  return getTournamentValidator(bundledBlueprint);
}

// ---------------------------------------------------------------------------
// Plutus data encoding (must mirror on-chain/lib/tournament/types.ak)
// ---------------------------------------------------------------------------

type DataIn = any;

const STATUS_INDEX: Record<TournamentStatus, number> = {
  created: 0,
  registration_open: 1,
  active: 2,
  ended: 3,
  results_submitted: 4,
  settled: 5,
  cancelled: 6,
};

const STATUS_BY_INDEX: TournamentStatus[] = [
  "created",
  "registration_open",
  "active",
  "ended",
  "results_submitted",
  "settled",
  "cancelled",
];

export function credentialData(c: Credential): DataIn {
  return c.type === "vkey" ? mConStr0([c.hash]) : mConStr1([c.hash]);
}

export function outputReferenceData(ref: SeedUtxo): DataIn {
  return mConStr0([ref.txHash, BigInt(ref.outputIndex)]);
}

function payoutData(p: PayoutConfig): DataIn {
  return mConStr0([p.shares.map((s) => BigInt(s))]);
}

function configData(c: TournamentConfig): DataIn {
  return mConStr0([
    credentialData(c.organiser),
    credentialData(c.settlementAuthority),
    credentialData(c.platformReceiver),
    c.name,
    c.entryFee,
    BigInt(c.minParticipants),
    BigInt(c.maxParticipants),
    BigInt(c.registrationDeadline),
    BigInt(c.startTime),
    BigInt(c.endTime),
    BigInt(c.initialBalance),
    BigInt(c.platformFeeBps),
    payoutData(c.payout),
    BigInt(c.disputeWindow),
  ]);
}

function statusData(s: TournamentStatus): DataIn {
  return mConStr(STATUS_INDEX[s], []);
}

function winnerData(w: Winner): DataIn {
  return mConStr0([w.participant, w.amount]);
}

export function protocolDatumState(s: TournamentState): DataIn {
  return mConStr0([
    mConStr0([
      configData(s.config),
      statusData(s.status),
      BigInt(s.participantCount),
      s.participants,
      s.totalEntries,
      s.sponsorTotal,
      s.platformFee,
      s.winners.map(winnerData),
      BigInt(s.disputeUntil),
      s.resultsHash,
    ]),
  ]);
}

export function protocolDatumDeposit(d: {
  participant: string;
  amount: bigint;
}): DataIn {
  return mConStr1([mConStr0([d.participant, d.amount])]);
}

export function protocolDatumSponsor(d: {
  sponsor: string;
  amount: bigint;
}): DataIn {
  return mConStr2([mConStr0([d.sponsor, d.amount])]);
}

export function mintStateRedeemer(stateOutIx: number): DataIn {
  return mConStr0([BigInt(stateOutIx)]);
}

export function mintEntryRedeemer(
  participant: string,
  depositOutIx: number,
  stateOutIx: number,
): DataIn {
  return mConStr1([participant, BigInt(depositOutIx), BigInt(stateOutIx)]);
}

export const burnReceiptsRedeemer = (): DataIn => mConStr3([]);

export function mintSponsorRedeemer(
  sponsor: string,
  amount: bigint,
  receiptName: string,
  sponsorOutIx: number,
  stateOutIx: number,
): DataIn {
  return mConStr2([
    sponsor,
    amount,
    receiptName,
    BigInt(sponsorOutIx),
    BigInt(stateOutIx),
  ]);
}

export const openRedeemer = (stateOutIx: number): DataIn =>
  mConStr0([BigInt(stateOutIx)]);

export const registerRedeemer = (
  participant: string,
  depositOutIx: number,
  stateOutIx: number,
): DataIn => mConStr1([participant, BigInt(depositOutIx), BigInt(stateOutIx)]);

export const sponsorRedeemer = (
  sponsor: string,
  amount: bigint,
  sponsorOutIx: number,
  stateOutIx: number,
): DataIn =>
  mConStr2([sponsor, amount, BigInt(sponsorOutIx), BigInt(stateOutIx)]);

export const activateRedeemer = (stateOutIx: number): DataIn =>
  mConStr3([BigInt(stateOutIx)]);

export const endRedeemer = (stateOutIx: number): DataIn =>
  mConStr(4, [BigInt(stateOutIx)]);

export const submitResultsRedeemer = (
  winners: Winner[],
  resultsHash: string,
  disputeUntil: number,
  stateOutIx: number,
): DataIn =>
  mConStr(5, [
    winners.map(winnerData),
    resultsHash,
    BigInt(disputeUntil),
    BigInt(stateOutIx),
  ]);

export const settleRedeemer = (
  payoutOutIxs: number[],
  platformOutIx: number,
  stateOutIx: number,
): DataIn =>
  mConStr(6, [
    payoutOutIxs.map((i) => BigInt(i)),
    BigInt(platformOutIx),
    BigInt(stateOutIx),
  ]);

export const cancelRedeemer = (stateOutIx: number): DataIn =>
  mConStr(7, [BigInt(stateOutIx)]);

export const refundRedeemer = (refundOutIx: number): DataIn =>
  mConStr(8, [BigInt(refundOutIx)]);

export const refundSponsorRedeemer = (refundOutIx: number): DataIn =>
  mConStr(9, [BigInt(refundOutIx)]);

// ---------------------------------------------------------------------------
// Plutus data decoding
// ---------------------------------------------------------------------------

type PData = {
  constructor?: bigint;
  fields?: PData[];
  int?: bigint;
  bytes?: string;
  list?: PData[];
  map?: unknown;
};

function decode(raw: string): PData {
  return deserializeDatum<PData>(raw);
}

function asConstr(d: PData, index: number): PData[] | null {
  return Number(d.constructor) === index && Array.isArray(d.fields)
    ? d.fields
    : null;
}

function asInt(d: PData): bigint {
  if (typeof d.int !== "bigint") throw new Error("Expected Plutus Int");
  return d.int;
}

function asBytes(d: PData): string {
  if (typeof d.bytes !== "string") throw new Error("Expected Plutus Bytes");
  return d.bytes;
}

function asList(d: PData): PData[] {
  if (!Array.isArray(d.list)) throw new Error("Expected Plutus List");
  return d.list;
}

function parseCredential(d: PData): Credential {
  const vkey = asConstr(d, 0);
  if (vkey) return { type: "vkey", hash: asBytes(vkey[0]!) };
  const script = asConstr(d, 1);
  if (script) return { type: "script", hash: asBytes(script[0]!) };
  throw new Error("Invalid Credential");
}

function parsePayout(d: PData): PayoutConfig {
  const fields = asConstr(d, 0);
  if (!fields) throw new Error("Invalid Payout");
  return { shares: asList(fields[0]!).map((x) => Number(asInt(x))) };
}

function parseConfig(d: PData): TournamentConfig {
  const f = asConstr(d, 0);
  if (!f || f.length !== 14) throw new Error("Invalid Config");
  return {
    organiser: parseCredential(f[0]!),
    settlementAuthority: parseCredential(f[1]!),
    platformReceiver: parseCredential(f[2]!),
    name: utf8FromHex(asBytes(f[3]!)),
    entryFee: asInt(f[4]!),
    minParticipants: Number(asInt(f[5]!)),
    maxParticipants: Number(asInt(f[6]!)),
    registrationDeadline: Number(asInt(f[7]!)),
    startTime: Number(asInt(f[8]!)),
    endTime: Number(asInt(f[9]!)),
    initialBalance: Number(asInt(f[10]!)),
    platformFeeBps: Number(asInt(f[11]!)),
    payout: parsePayout(f[12]!),
    disputeWindow: Number(asInt(f[13]!)),
  };
}

function parseStatus(d: PData): TournamentStatus {
  const index = Number(d.constructor);
  const status = STATUS_BY_INDEX[index];
  if (!status) throw new Error(`Invalid Status ${index}`);
  return status;
}

function parseWinner(d: PData): Winner {
  const f = asConstr(d, 0);
  if (!f || f.length !== 2) throw new Error("Invalid Winner");
  return { participant: asBytes(f[0]!), amount: asInt(f[1]!) };
}

function parseState(d: PData): TournamentState {
  const f = asConstr(d, 0);
  if (!f || f.length !== 10) throw new Error("Invalid StateDatum");
  return {
    config: parseConfig(f[0]!),
    status: parseStatus(f[1]!),
    participantCount: Number(asInt(f[2]!)),
    participants: asList(f[3]!).map(asBytes),
    totalEntries: asInt(f[4]!),
    sponsorTotal: asInt(f[5]!),
    platformFee: asInt(f[6]!),
    winners: asList(f[7]!).map(parseWinner),
    disputeUntil: Number(asInt(f[8]!)),
    resultsHash: asBytes(f[9]!),
  };
}

export type DecodedProtocolDatum =
  | { kind: "state"; state: TournamentState }
  | { kind: "deposit"; deposit: { participant: string; amount: bigint } }
  | { kind: "sponsor"; sponsor: { sponsor: string; amount: bigint } }
  | null;

export function decodeProtocolDatum(raw: string): DecodedProtocolDatum {
  try {
    const d = decode(raw);
    const state = asConstr(d, 0);
    if (state && state.length === 1) {
      return { kind: "state", state: parseState(state[0]!) };
    }
    const deposit = asConstr(d, 1);
    if (deposit && deposit.length === 1) {
      const f = asConstr(deposit[0]!, 0);
      if (f && f.length === 2) {
        return {
          kind: "deposit",
          deposit: { participant: asBytes(f[0]!), amount: asInt(f[1]!) },
        };
      }
    }
    const sponsor = asConstr(d, 2);
    if (sponsor && sponsor.length === 1) {
      const f = asConstr(sponsor[0]!, 0);
      if (f && f.length === 2) {
        return {
          kind: "sponsor",
          sponsor: { sponsor: asBytes(f[0]!), amount: asInt(f[1]!) },
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function lovelaceOf(utxo: UTxO): bigint {
  const amount = utxo.output.amount ?? [];
  const lovelace = amount.find((a) => a.unit === "lovelace");
  return BigInt(lovelace?.quantity ?? "0");
}

function hexBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error("Invalid hex");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) throw new Error("Invalid hex");
    bytes[i] = byte;
  }
  return bytes;
}

function utf8FromHex(hex: string): string {
  return new TextDecoder().decode(hexBytes(hex));
}

function randomHex(byteCount = 8): string {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The single non-ADA asset name under `policyId`, or null. */
export function assetNameOf(utxo: UTxO, policyId: string): string | null {
  const amount = utxo.output.amount ?? [];
  for (const item of amount) {
    if (
      item.unit !== "lovelace" &&
      item.unit.startsWith(policyId) &&
      item.unit.length > policyId.length
    ) {
      return item.unit.slice(policyId.length);
    }
  }
  return null;
}

export function initialCreatedState(config: TournamentConfig): TournamentState {
  return {
    config,
    status: "created",
    participantCount: 0,
    participants: [],
    totalEntries: 0n,
    sponsorTotal: 0n,
    platformFee: 0n,
    winners: [],
    disputeUntil: 0,
    resultsHash: "",
  };
}

export function withStatus(
  state: TournamentState,
  status: TournamentStatus,
): TournamentState {
  return { ...state, status };
}

export function withParticipant(
  state: TournamentState,
  participant: string,
): TournamentState {
  return {
    ...state,
    participantCount: state.participantCount + 1,
    participants: [participant, ...state.participants],
    totalEntries: state.totalEntries + state.config.entryFee,
  };
}

export function withSponsor(
  state: TournamentState,
  amount: bigint,
): TournamentState {
  return { ...state, sponsorTotal: state.sponsorTotal + amount };
}

/** Same deterministic split as on-chain tournament/math.ak. */
export function computePayouts(
  gross: bigint,
  config: TournamentConfig,
): { amounts: bigint[]; platformFee: bigint } {
  const rawFee = (gross * BigInt(config.platformFeeBps)) / 10_000n;
  const platformFee = rawFee >= 1_000_000n ? rawFee : 0n;
  const net = gross - platformFee;
  const raw = config.payout.shares.map(
    (share) => (net * BigInt(share)) / 10_000n,
  );
  const allocated = raw.reduce((a, b) => a + b, 0n);
  const remainder = net - allocated;
  const amounts = raw.map((amount, index) =>
    index === 0 ? amount + remainder : amount,
  );
  return { amounts, platformFee };
}

export function shortHash(hash: string, size = 8): string {
  return hash.length > size * 2
    ? `${hash.slice(0, size)}…${hash.slice(-size)}`
    : hash;
}

/** A required-signer guard so local script evaluation sees the signer. */
function authGuard(credential: Credential) {
  return credential.type === "vkey"
    ? guard.pubKey({ keyHash: credential.hash, label: "auth" })
    : null;
}

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

export class TournamentContract {
  private readonly provider: TournamentContractInput["provider"];
  private readonly wallet: TxWallet;
  private readonly builder: TxBuilder;

  constructor(input: TournamentContractInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.builder = new TxBuilder({
      network: input.network,
      provider: input.provider,
    });
  }

  /** Derive the parameterised script, policy id and address for a seed UTxO. */
  getScripts(seedUtxo: SeedUtxo): TournamentScripts {
    const compiled = getBundledValidator();
    const script = applyParamsToScript(
      compiled,
      [outputReference(seedUtxo.txHash, seedUtxo.outputIndex)],
      "JSON",
    );
    const policyId = resolveScriptHash(script, LANGUAGE_VERSION);
    return {
      script,
      policyId,
      address: this.builder.scriptAddress({
        code: script,
        version: LANGUAGE_VERSION,
      }),
      stateUnit: policyId + STATE_TOKEN_NAME_HEX,
    };
  }

  /** Read the single state UTxO for a tournament. */
  async fetchState(scripts: TournamentScripts): Promise<TournamentUtxo> {
    const utxos = await this.provider!.fetchAddressUTxOs(
      scripts.address,
      scripts.stateUnit,
    );
    for (const utxo of utxos) {
      const raw = utxo.output.plutusData;
      if (!raw) continue;
      const decoded = decodeProtocolDatum(raw);
      if (decoded?.kind === "state") return { utxo, state: decoded.state };
    }
    throw new Error("Tournament state UTxO not found");
  }

  async fetchDeposits(scripts: TournamentScripts): Promise<DepositUtxo[]> {
    const utxos = await this.provider!.fetchAddressUTxOs(scripts.address);
    const deposits: DepositUtxo[] = [];
    for (const utxo of utxos) {
      const raw = utxo.output.plutusData;
      if (!raw) continue;
      const decoded = decodeProtocolDatum(raw);
      if (decoded?.kind === "deposit") {
        deposits.push({ utxo, deposit: decoded.deposit });
      }
    }
    return deposits;
  }

  async fetchSponsors(scripts: TournamentScripts): Promise<SponsorUtxo[]> {
    const utxos = await this.provider!.fetchAddressUTxOs(scripts.address);
    const sponsors: SponsorUtxo[] = [];
    for (const utxo of utxos) {
      const raw = utxo.output.plutusData;
      if (!raw) continue;
      const decoded = decodeProtocolDatum(raw);
      if (decoded?.kind === "sponsor") {
        sponsors.push({ utxo, sponsor: decoded.sponsor });
      }
    }
    return sponsors;
  }

  async snapshot(scripts: TournamentScripts): Promise<TournamentSnapshot> {
    const [state, deposits, sponsors] = await Promise.all([
      this.fetchState(scripts),
      this.fetchDeposits(scripts),
      this.fetchSponsors(scripts),
    ]);
    return { scripts, state, deposits, sponsors };
  }

  /** Pick a wallet UTxO to use as the one-shot tournament seed. */
  async pickSeedUtxo(): Promise<Utxo> {
    const { utxos } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0] as Utxo | undefined;
    if (!seed) throw new Error("No wallet UTxOs available");
    return seed;
  }

  async createTournament(
    config: TournamentConfig,
    seedUtxo: Utxo,
    stateLovelace = 5_000_000n,
  ): Promise<{
    built: Awaited<ReturnType<TxBuilder["build"]>>;
    scripts: TournamentScripts;
    state: TournamentState;
  }> {
    const scripts = this.getScripts({
      txHash: seedUtxo.txHash,
      outputIndex: seedUtxo.outputIndex,
    });
    const state = initialCreatedState(config);
    const organiserGuard = authGuard(config.organiser);
    const built = await this.builder.build(
      [
        ...(organiserGuard ? [organiserGuard] : []),
        spend.pubKey({ utxo: seedUtxo, label: "seed" }),
        mint.plutus({
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) => mintStateRedeemer(ctx.output("state")),
          },
          assets: { [STATE_TOKEN_NAME_HEX]: 1n },
          label: "mint-state",
        }),
        output({
          address: scripts.address,
          value: {
            lovelace: stateLovelace,
            [scripts.stateUnit]: 1n,
          },
          datum: { type: "inline", data: protocolDatumState(state) },
          label: "state",
        }),
        validity({ from: (await this.chainTimeMs()) - 2 * 60_000, until: (await this.chainTimeMs()) + 15 * 60_000 }),
      ],
      { payer: this.wallet },
    );
    return { built, scripts, state };
  }

  async open(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const next = withStatus(stateUtxo.state, "registration_open");
    return this.buildStateTransition(
      scripts,
      stateUtxo,
      "state",
      (ctx: any) => openRedeemer(ctx.output("state")),
      next,
      0n,
      {
        from: (await this.chainTimeMs()) - 30_000,
        until: Math.min(
          stateUtxo.state.config.registrationDeadline,
          (await this.chainTimeMs()) + 15 * 60_000,
        ),
      },
      stateUtxo.state.config.organiser,
    );
  }

  async register(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
    participant: string,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const state = stateUtxo.state;
    const entryUnit = scripts.policyId + participant;
    const next = withParticipant(state, participant);
    const participantGuard = authGuard({ type: "vkey", hash: participant });
    return this.builder.build(
      [
        ...(participantGuard ? [participantGuard] : []),
        spend.plutus({
          utxo: stateUtxo.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) =>
              registerRedeemer(
                participant,
                ctx.output("deposit"),
                ctx.output("state"),
              ),
          },
          label: "state-in",
        }),
        mint.plutus({
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) =>
              mintEntryRedeemer(
                participant,
                ctx.output("deposit"),
                ctx.output("state"),
              ),
          },
          assets: { [participant]: 1n },
          label: "mint-entry",
        }),
        output({
          address: scripts.address,
          value: { lovelace: state.config.entryFee, [entryUnit]: 1n },
          datum: {
            type: "inline",
            data: protocolDatumDeposit({
              participant,
              amount: state.config.entryFee,
            }),
          },
          label: "deposit",
        }),
        output({
          address: scripts.address,
          value: {
            lovelace: lovelaceOf(stateUtxo.utxo) + STATE_TOPUP,
            [scripts.stateUnit]: 1n,
          },
          datum: { type: "inline", data: protocolDatumState(next) },
          label: "state",
        }),
        validity({
          from: (await this.chainTimeMs()) - 30_000,
          until: Math.min(
            state.config.registrationDeadline,
            (await this.chainTimeMs()) + 15 * 60_000,
          ),
        }),
      ],
      { payer: this.wallet },
    );
  }

  async sponsor(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
    sponsor: string,
    amount: bigint,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const state = stateUtxo.state;
    const next = withSponsor(state, amount);
    const receiptName =
      "53504f4e534f52" + sponsor + randomHex(8); // "SPONSOR" + key + nonce
    const sponsorGuard = authGuard({ type: "vkey", hash: sponsor });
    return this.builder.build(
      [
        ...(sponsorGuard ? [sponsorGuard] : []),
        spend.plutus({
          utxo: stateUtxo.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) =>
              sponsorRedeemer(
                sponsor,
                amount,
                ctx.output("sponsor"),
                ctx.output("state"),
              ),
          },
          label: "state-in",
        }),
        mint.plutus({
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) =>
              mintSponsorRedeemer(
                sponsor,
                amount,
                receiptName,
                ctx.output("sponsor"),
                ctx.output("state"),
              ),
          },
          assets: { [receiptName]: 1n },
          label: "mint-sponsor",
        }),
        output({
          address: scripts.address,
          value: {
            lovelace: amount,
            [scripts.policyId + receiptName]: 1n,
          },
          datum: {
            type: "inline",
            data: protocolDatumSponsor({ sponsor, amount }),
          },
          label: "sponsor",
        }),
        output({
          address: scripts.address,
          value: {
            lovelace: lovelaceOf(stateUtxo.utxo) + STATE_TOPUP,
            [scripts.stateUnit]: 1n,
          },
          datum: { type: "inline", data: protocolDatumState(next) },
          label: "state",
        }),
        validity({
          from: (await this.chainTimeMs()) - 30_000,
          until: Math.min(state.config.endTime, (await this.chainTimeMs()) + 15 * 60_000),
        }),
      ],
      { payer: this.wallet },
    );
  }

  async activate(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const state = stateUtxo.state;
    await this.requireTime(state.config.startTime, "activation has not started");
    if ((await this.chainTimeMs()) >= state.config.endTime) {
      throw new Error("trading window has ended; end the tournament instead");
    }
    return this.buildStateTransition(
      scripts,
      stateUtxo,
      "state",
      (ctx) => activateRedeemer(ctx.output("state")),
      withStatus(state, "active"),
      0n,
      { from: Math.max(state.config.startTime, (await this.chainTimeMs()) - 30_000), until: state.config.endTime - 1 },
    );
  }

  async end(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const state = stateUtxo.state;
    await this.requireTime(state.config.endTime, "tournament has not ended");
    return this.buildStateTransition(
      scripts,
      stateUtxo,
      "state",
      (ctx) => endRedeemer(ctx.output("state")),
      withStatus(state, "ended"),
      0n,
      { from: Math.max(state.config.endTime, (await this.chainTimeMs()) - 30_000), until: (await this.chainTimeMs()) + 15 * 60_000 },
    );
  }

  async submitResults(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
    winners: Winner[],
    resultsHash: string,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const state = stateUtxo.state;
    await this.requireTime(state.config.endTime, "tournament has not ended");
    const total = state.totalEntries + state.sponsorTotal;
    const { amounts, platformFee } = computePayouts(total, state.config);
    if (amounts.length !== winners.length) {
      throw new Error("Winner count does not match payout configuration");
    }
    winners.forEach((winner, index) => {
      if (winner.amount !== amounts[index]) {
        throw new Error(`Winner ${index + 1} amount does not match payout math`);
      }
    });
    const disputeUntil =
      state.status === "results_submitted"
        ? state.disputeUntil
        : (await this.chainTimeMs()) + state.config.disputeWindow;
    const next: TournamentState = {
      ...state,
      status: "results_submitted",
      winners,
      platformFee,
      disputeUntil,
      resultsHash,
    };
    return this.buildStateTransition(
      scripts,
      stateUtxo,
      "state",
      (ctx) =>
        submitResultsRedeemer(
          winners,
          resultsHash,
          disputeUntil,
          ctx.output("state"),
        ),
      next,
      0n,
      { from: Math.max(state.config.endTime, (await this.chainTimeMs()) - 30_000), until: (await this.chainTimeMs()) + 15 * 60_000 },
      state.config.settlementAuthority,
    );
  }

  async settle(
    snapshot: TournamentSnapshot,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const { scripts, state: stateUtxo, deposits, sponsors } = snapshot;
    const state = stateUtxo.state;
    if (state.status !== "results_submitted") {
      throw new Error("Tournament results have not been submitted");
    }
    await this.requireTime(state.disputeUntil, "dispute window is still open");

    const burnAssets: Record<string, bigint> = {};
    for (const deposit of deposits) {
      burnAssets[deposit.deposit.participant] = -1n;
    }
    for (const sponsor of sponsors) {
      const name = assetNameOf(sponsor.utxo, scripts.policyId);
      if (name) burnAssets[name] = -1n;
    }

    const parts: any[] = [
      spend.plutus({
        utxo: stateUtxo.utxo,
        script: { code: scripts.script, version: LANGUAGE_VERSION },
        redeemer: {
          data: (ctx: any) =>
            settleRedeemer(
              state.winners.map((_, index) => ctx.output(`win-${index}`)),
              state.platformFee > 0n ? ctx.output("platform") : -1,
              ctx.output("state"),
            ),
        },
        label: "state-in",
      }),
      ...deposits.map((deposit, index) =>
        spend.plutus({
          utxo: deposit.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) =>
              settleRedeemer(
                state.winners.map((_, winnerIndex) =>
                  ctx.output(`win-${winnerIndex}`),
                ),
                state.platformFee > 0n ? ctx.output("platform") : -1,
                ctx.output("state"),
              ),
          },
          label: `deposit-${index}`,
        }),
      ),
      ...sponsors.map((sponsor, index) =>
        spend.plutus({
          utxo: sponsor.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) =>
              settleRedeemer(
                state.winners.map((_, winnerIndex) =>
                  ctx.output(`win-${winnerIndex}`),
                ),
                state.platformFee > 0n ? ctx.output("platform") : -1,
                ctx.output("state"),
              ),
          },
          label: `sponsor-${index}`,
        }),
      ),
      mint.plutus({
        script: { code: scripts.script, version: LANGUAGE_VERSION },
        redeemer: { data: burnReceiptsRedeemer() },
        assets: burnAssets,
        label: "burn-receipts",
      }),
      output({
        address: scripts.address,
        value: {
          lovelace: lovelaceOf(stateUtxo.utxo),
          [scripts.stateUnit]: 1n,
        },
        datum: {
          type: "inline",
          data: protocolDatumState(withStatus(state, "settled")),
        },
        label: "state",
      }),
      ...state.winners.map((winner, index) =>
        output({
          address: this.addressFromPkh(winner.participant),
          value: { lovelace: winner.amount },
          label: `win-${index}`,
        }),
      ),
      ...(state.platformFee > 0n
        ? [
            output({
              address: this.addressFromCredential(
                state.config.platformReceiver,
              ),
              value: { lovelace: state.platformFee },
              label: "platform",
            }),
          ]
        : []),
      validity({
        from: Math.max(state.disputeUntil, (await this.chainTimeMs()) - 30_000),
        until: (await this.chainTimeMs()) + 15 * 60_000,
      }),
    ];

    return this.builder.build(parts, { payer: this.wallet });
  }

  async cancel(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const state = stateUtxo.state;
    const needsOrganiser =
      state.status === "created" ||
      (state.status === "registration_open" &&
        state.participantCount === 0 &&
        (await this.chainTimeMs()) < state.config.startTime);
    return this.buildStateTransition(
      scripts,
      stateUtxo,
      "state",
      (ctx) => cancelRedeemer(ctx.output("state")),
      withStatus(state, "cancelled"),
      0n,
      { from: (await this.chainTimeMs()) - 30_000, until: (await this.chainTimeMs()) + 15 * 60_000 },
      needsOrganiser ? state.config.organiser : undefined,
    );
  }

  async refund(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
    depositUtxo: DepositUtxo,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const { participant, amount } = depositUtxo.deposit;
    const participantGuard = authGuard({ type: "vkey", hash: participant });
    return this.builder.build(
      [
        ...(participantGuard ? [participantGuard] : []),
        referenceInput({ utxo: stateUtxo.utxo, label: "state-ref" }),
        spend.plutus({
          utxo: depositUtxo.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) => refundRedeemer(ctx.output("refund")),
          },
          label: "deposit-in",
        }),
        mint.plutus({
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: { data: burnReceiptsRedeemer() },
          assets: { [participant]: -1n },
          label: "burn-entry",
        }),
        output({
          address: this.addressFromPkh(participant),
          value: { lovelace: amount },
          label: "refund",
        }),
        validity({ from: (await this.chainTimeMs()) - 2 * 60_000, until: (await this.chainTimeMs()) + 15 * 60_000 }),
      ],
      { payer: this.wallet },
    );
  }

  async refundSponsor(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
    sponsorUtxo: SponsorUtxo,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const { sponsor, amount } = sponsorUtxo.sponsor;
    const tokenName = assetNameOf(sponsorUtxo.utxo, scripts.policyId);
    if (!tokenName) throw new Error("Sponsor UTxO has no receipt token");
    const sponsorGuard = authGuard({ type: "vkey", hash: sponsor });
    return this.builder.build(
      [
        ...(sponsorGuard ? [sponsorGuard] : []),
        referenceInput({ utxo: stateUtxo.utxo, label: "state-ref" }),
        spend.plutus({
          utxo: sponsorUtxo.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: {
            data: (ctx: any) => refundSponsorRedeemer(ctx.output("refund")),
          },
          label: "sponsor-in",
        }),
        mint.plutus({
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: { data: burnReceiptsRedeemer() },
          assets: { [tokenName]: -1n },
          label: "burn-sponsor",
        }),
        output({
          address: this.addressFromPkh(sponsor),
          value: { lovelace: amount },
          label: "refund",
        }),
        validity({ from: (await this.chainTimeMs()) - 2 * 60_000, until: (await this.chainTimeMs()) + 15 * 60_000 }),
      ],
      { payer: this.wallet },
    );
  }

  // -- internal -------------------------------------------------------------

  private tipCache: { at: number; timeMs: number } | null = null;

  /**
   * The chain's own clock in milliseconds. Preprod blocks trail wall clock, so
   * validity ranges anchored to wall clock can start in the future for the
   * ledger and get rejected as not yet valid. Anchor them to the chain tip.
   */
  private async chainTimeMs(): Promise<number> {
    const now = Date.now();
    if (this.tipCache && now - this.tipCache.at < 5_000) {
      return this.tipCache.timeMs;
    }
    const block = await this.provider?.fetchLatestBlock?.();
    const timeMs = block ? Number(block.time) * 1000 : now;
    this.tipCache = { at: now, timeMs };
    return timeMs;
  }

  private async buildStateTransition(
    scripts: TournamentScripts,
    stateUtxo: TournamentUtxo,
    _label: string,
    redeemer: (ctx: any) => any,
    next: TournamentState,
    topUp: bigint,
    range: { from: number; until: number },
    guardCredential?: Credential,
  ): Promise<Awaited<ReturnType<TxBuilder["build"]>>> {
    const requiredGuard = guardCredential ? authGuard(guardCredential) : null;
    return this.builder.build(
      [
        ...(requiredGuard ? [requiredGuard] : []),
        spend.plutus({
          utxo: stateUtxo.utxo,
          script: { code: scripts.script, version: LANGUAGE_VERSION },
          redeemer: { data: redeemer },
          label: "state-in",
        }),
        output({
          address: scripts.address,
          value: {
            lovelace: lovelaceOf(stateUtxo.utxo) + topUp,
            [scripts.stateUnit]: 1n,
          },
          datum: { type: "inline", data: protocolDatumState(next) },
          label: "state",
        }),
        validity(range),
      ],
      { payer: this.wallet },
    );
  }

  private addressFromPkh(pkh: string): string {
    return this.encodeAddress(0x60, 0x61, pkh);
  }

  private addressFromCredential(credential: Credential): string {
    return credential.type === "vkey"
      ? this.encodeAddress(0x60, 0x61, credential.hash)
      : this.encodeAddress(0x70, 0x71, credential.hash);
  }

  /** Enterprise address (no staking part) from a payment credential hash. */
  private encodeAddress(
    testnetHeader: number,
    mainnetHeader: number,
    hash: string,
  ): string {
    const networkId = this.builder.network.networkId;
    const header = networkId === 1 ? mainnetHeader : testnetHeader;
    const credential = hexBytes(hash);
    const bytes = new Uint8Array(1 + credential.length);
    bytes[0] = header;
    bytes.set(credential, 1);
    return bech32.encode(
      networkId === 1 ? "addr" : "addr_test",
      bech32.toWords(bytes),
    );
  }

  private async requireTime(threshold: number, message: string): Promise<void> {
    if ((await this.chainTimeMs()) < threshold) throw new Error(message);
  }
}
