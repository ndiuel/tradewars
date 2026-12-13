import { BlockfrostProvider } from "@meshsdk/core";
import {
  TournamentContract,
  type TournamentSnapshot,
  type TournamentState,
} from "cardano-tournament-protocol-off-chain";

import { createBlockfrostProvider } from "@/lib/blockfrost";
import { db } from "@/lib/db";
import { getTournamentPrices } from "@/lib/prices";
import { computeLeaderboard } from "@/lib/portfolio";

export type TournamentRow = {
  id: string;
  seed_tx_hash: string;
  seed_output_index: number;
  script_address: string;
  name: string;
  description: string;
  visibility: "public" | "private";
  invite_code: string | null;
  organiser_address: string;
  organiser_pkh: string;
  settlement_authority_pkh: string;
  platform_receiver_pkh: string;
  entry_fee_lovelace: string;
  min_participants: number;
  max_participants: number;
  registration_deadline: number;
  start_time: number;
  end_time: number;
  initial_balance_cents: number;
  platform_fee_bps: number;
  payout_json: string;
  dispute_window: number;
  sponsor_name: string | null;
  sponsor_description: string | null;
  status: string;
  state_json: string | null;
  prize_pool_lovelace: string;
  created_at: number;
  updated_at: number;
};

export type TournamentCard = TournamentRow & {
  participant_count: number;
  payout_shares: number[];
};

export function payoutShares(row: Pick<TournamentRow, "payout_json">): number[] {
  try {
    return (JSON.parse(row.payout_json) as { shares: number[] }).shares;
  } catch {
    return [10_000];
  }
}

export function listTournaments(options: {
  search?: string;
  visibility?: string;
  status?: string;
  minEntry?: number;
  maxEntry?: number;
  limit?: number;
} = {}): TournamentCard[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (options.search) {
    clauses.push("(t.name LIKE ? OR t.description LIKE ?)");
    params.push(`%${options.search}%`, `%${options.search}%`);
  }
  if (options.visibility) {
    clauses.push("t.visibility = ?");
    params.push(options.visibility);
  }
  if (options.status) {
    clauses.push("t.status = ?");
    params.push(options.status);
  }
  if (options.minEntry !== undefined) {
    clauses.push("CAST(t.entry_fee_lovelace AS INTEGER) >= ?");
    params.push(options.minEntry);
  }
  if (options.maxEntry !== undefined) {
    clauses.push("CAST(t.entry_fee_lovelace AS INTEGER) <= ?");
    params.push(options.maxEntry);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM participants p WHERE p.tournament_id = t.id) AS participant_count
       FROM tournaments t ${where}
       ORDER BY
         CASE t.status
           WHEN 'registration_open' THEN 0
           WHEN 'active' THEN 1
           WHEN 'created' THEN 2
           WHEN 'results_submitted' THEN 3
           WHEN 'ended' THEN 4
           WHEN 'settled' THEN 5
           ELSE 6
         END,
         t.created_at DESC
       LIMIT ?`,
    )
    .all(...params, options.limit ?? 100) as (TournamentRow & {
    participant_count: number;
  })[];
  return rows.map((row) => ({
    ...row,
    payout_shares: payoutShares(row),
  }));
}

export function getTournament(id: string): TournamentCard | null {
  const row = db
    .prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM participants p WHERE p.tournament_id = t.id) AS participant_count
       FROM tournaments t WHERE t.id = ?`,
    )
    .get(id) as (TournamentRow & { participant_count: number }) | undefined;
  if (!row) return null;
  return { ...row, payout_shares: payoutShares(row) };
}

export type CreateTournamentInput = {
  id: string;
  seedTxHash: string;
  seedOutputIndex: number;
  scriptAddress: string;
  name: string;
  description: string;
  visibility: "public" | "private";
  inviteCode?: string;
  organiserAddress: string;
  organiserPkh: string;
  settlementAuthorityPkh: string;
  platformReceiverPkh: string;
  entryFeeLovelace: bigint;
  minParticipants: number;
  maxParticipants: number;
  registrationDeadline: number;
  startTime: number;
  endTime: number;
  initialBalanceCents: number;
  platformFeeBps: number;
  payoutShares: number[];
  disputeWindow: number;
  sponsorName?: string;
  sponsorDescription?: string;
};

export function createTournament(input: CreateTournamentInput): void {
  db.prepare(
    `INSERT INTO tournaments (
      id, seed_tx_hash, seed_output_index, script_address, name, description,
      visibility, invite_code, organiser_address, organiser_pkh,
      settlement_authority_pkh, platform_receiver_pkh, entry_fee_lovelace,
      min_participants, max_participants, registration_deadline, start_time,
      end_time, initial_balance_cents, platform_fee_bps, payout_json,
      dispute_window, sponsor_name, sponsor_description, status
    ) VALUES (
      @id, @seedTxHash, @seedOutputIndex, @scriptAddress, @name, @description,
      @visibility, @inviteCode, @organiserAddress, @organiserPkh,
      @settlementAuthorityPkh, @platformReceiverPkh, @entryFeeLovelace,
      @minParticipants, @maxParticipants, @registrationDeadline, @startTime,
      @endTime, @initialBalanceCents, @platformFeeBps, @payoutJson,
      @disputeWindow, @sponsorName, @sponsorDescription, 'created'
    )`,
  ).run({
    ...input,
    entryFeeLovelace: input.entryFeeLovelace.toString(),
    payoutJson: JSON.stringify({ shares: input.payoutShares }),
    inviteCode: input.visibility === "private" ? input.inviteCode : null,
    sponsorName: input.sponsorName ?? null,
    sponsorDescription: input.sponsorDescription ?? null,
  });
}

export function updateTournamentStatus(
  id: string,
  status: string,
  state?: TournamentState,
): void {
  const prize = state
    ? (state.totalEntries + state.sponsorTotal).toString()
    : undefined;
  db.prepare(
    `UPDATE tournaments SET
       status = ?,
       state_json = COALESCE(?, state_json),
       prize_pool_lovelace = COALESCE(?, prize_pool_lovelace),
       updated_at = unixepoch() * 1000
     WHERE id = ?`,
  ).run(
    status,
    state
      ? JSON.stringify(state, (_, value) =>
          typeof value === "bigint" ? value.toString() : value,
        )
      : null,
    prize ?? null,
    id,
  );
}

export function ensureParticipant(
  tournamentId: string,
  pkh: string,
  address: string,
  entryTxHash?: string,
): void {
  const tournament = getTournament(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  const write = db.transaction(() => {
    db.prepare(
      `INSERT INTO participants (tournament_id, pkh, wallet_address, entry_tx_hash, status)
       VALUES (?, ?, ?, ?, 'registered')
       ON CONFLICT(tournament_id, pkh) DO UPDATE SET
         wallet_address = excluded.wallet_address,
         entry_tx_hash = COALESCE(excluded.entry_tx_hash, participants.entry_tx_hash),
         status = 'registered'`,
    ).run(tournamentId, pkh, address, entryTxHash ?? null);
    db.prepare(
      `INSERT INTO portfolios (tournament_id, pkh, cash_cents, initial_cents)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(tournament_id, pkh) DO NOTHING`,
    ).run(
      tournamentId,
      pkh,
      tournament.initial_balance_cents,
      tournament.initial_balance_cents,
    );
  });
  write();
}

export function getParticipants(tournamentId: string) {
  return db
    .prepare(
      `SELECT p.*, pf.cash_cents, pf.initial_cents
       FROM participants p
       LEFT JOIN portfolios pf ON pf.tournament_id = p.tournament_id AND pf.pkh = p.pkh
       WHERE p.tournament_id = ?
       ORDER BY p.joined_at ASC`,
    )
    .all(tournamentId) as {
    tournament_id: string;
    pkh: string;
    wallet_address: string;
    entry_tx_hash: string | null;
    status: string;
    joined_at: number;
    cash_cents: number | null;
    initial_cents: number | null;
  }[];
}

export function recordTransaction(input: {
  tournamentId?: string;
  pkh?: string;
  kind: string;
  txHash: string;
  metadata?: unknown;
}): void {
  db.prepare(
    `INSERT INTO transactions (tournament_id, pkh, kind, tx_hash, metadata_json)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    input.tournamentId ?? null,
    input.pkh ?? null,
    input.kind,
    input.txHash,
    input.metadata ? JSON.stringify(input.metadata) : null,
  );
}

export function listTransactions(walletAddressOrPkh: string, limit = 30) {
  return db
    .prepare(
      `SELECT * FROM transactions
       WHERE pkh = ? OR tournament_id IN (
         SELECT id FROM tournaments WHERE organiser_pkh = ?
       )
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(walletAddressOrPkh, walletAddressOrPkh, limit) as {
    id: number;
    tournament_id: string | null;
    pkh: string | null;
    kind: string;
    tx_hash: string;
    metadata_json: string | null;
    created_at: number;
  }[];
}

export function getServerProvider(): BlockfrostProvider | null {
  const key =
    process.env.BLOCKFROST_API_KEY ??
    process.env.BLOCKFROST_PROJECT_ID ??
    process.env.NEXT_PUBLIC_BLOCKFROST_PROJECT_ID;
  if (!key) return null;
  return createBlockfrostProvider(key, process.env.BLOCKFROST_ENDPOINT);
}

export async function syncTournament(id: string): Promise<TournamentSnapshot | null> {
  const tournament = getTournament(id);
  if (!tournament) return null;
  const provider = getServerProvider();
  if (!provider) return null;

  const contract = new TournamentContract({
    provider,
    network: (process.env.CARDANO_NETWORK ?? "preprod") as
      | "preview"
      | "preprod"
      | "mainnet",
    wallet: undefined as never,
  });
  const scripts = contract.getScripts({
    txHash: tournament.seed_tx_hash,
    outputIndex: tournament.seed_output_index,
  });
  const snapshot = await contract.snapshot(scripts);
  updateTournamentStatus(id, snapshot.state.state.status, snapshot.state.state);
  for (const pkh of snapshot.state.state.participants) {
    const deposit = snapshot.deposits.find((d) => d.deposit.participant === pkh);
    ensureParticipant(id, pkh, deposit?.utxo.output.address ?? tournament.script_address);
  }
  return snapshot;
}

export function leaderboardFor(id: string) {
  const tournament = getTournament(id);
  if (!tournament) return [];
  const prices = getTournamentPrices(id);
  return computeLeaderboard(id, prices);
}

export function getTournamentByInvite(code: string): TournamentCard | null {
  const row = db
    .prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM participants p WHERE p.tournament_id = t.id) AS participant_count
       FROM tournaments t WHERE t.invite_code = ? LIMIT 1`,
    )
    .get(code) as (TournamentRow & { participant_count: number }) | undefined;
  if (!row) return null;
  return { ...row, payout_shares: payoutShares(row) };
}

export function getUserTournaments(pkh: string): TournamentCard[] {
  const rows = db
    .prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM participants p2 WHERE p2.tournament_id = t.id) AS participant_count
       FROM tournaments t
       JOIN participants p ON p.tournament_id = t.id
       WHERE p.pkh = ?
       ORDER BY t.start_time DESC`,
    )
    .all(pkh) as (TournamentRow & { participant_count: number })[];
  return rows.map((row) => ({ ...row, payout_shares: payoutShares(row) }));
}

export function recentWinners(limit = 6) {
  return db
    .prepare(
      `SELECT s.*, t.name AS tournament_name, t.id AS tournament_id
       FROM settlements s JOIN tournaments t ON t.id = s.tournament_id
       WHERE s.status IN ('settled','paid')
       ORDER BY s.created_at DESC LIMIT ?`,
    )
    .all(limit) as {
    tournament_name: string;
    tournament_id: string;
    winners_json: string;
    created_at: number;
  }[];
}
