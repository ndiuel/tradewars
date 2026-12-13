//// Shared types for the tournament protocol.
////
//// The protocol uses one parameterised validator instance per tournament.
//// The instance's script hash is both:
////   - the tournament id (the state-NFT policy id), and
////   - the address that holds the tournament state UTxO and every
////     participant deposit / sponsor contribution UTxO.
////
//// Keeping the state and the deposits at the same script address lets the
//// state validator verify deposit outputs without a circular dependency
//// between two scripts.

use cardano/address.{Credential}
use cardano/assets.{AssetName, Lovelace}
use aiken/crypto.{VerificationKeyHash}

/// Name of the one-and-only tournament state token minted by the instance.
pub const state_token_name: AssetName = "STATE"

/// Smallest entry fee accepted. Keeps every deposit above the ledger's
/// minimum-UTxO requirement, including its inline datum and receipt token.
pub const min_entry_fee: Lovelace = 2_000_000

/// Smallest prize / platform-fee output we will create. Outputs below this
/// would be rejected by the ledger; the protocol folds such dust into first
/// place instead (see `compute_payouts`).
pub const min_payout: Lovelace = 1_000_000

/// Upper bound on participants. The participant registry and deposit-reference
/// lists live in the state datum, so this also bounds the datum size.
pub const max_participants_limit: Int = 100

/// Platform fee is capped at 10% (1,000 basis points).
pub const max_platform_fee_bps: Int = 1_000

/// Dispute window is capped at seven days.
pub const max_dispute_window: Int = 604_800_000

/// If the settlement authority never submits results, anyone may cancel and
/// refund participants after this grace period past the tournament end.
pub const settlement_grace: Int = 2_592_000_000

pub const bps_denominator: Int = 10_000

/// Prefix of a sponsor receipt asset name: "SPONSOR" + sponsor key hash +
/// a per-contribution nonce. Sponsor UTxOs carry exactly one such token so
/// settlement accounting can ignore forged ADA-only UTxOs with a sponsor datum.
pub const sponsor_token_prefix: ByteArray = "SPONSOR"

pub type Status {
  Created
  RegistrationOpen
  Active
  Ended
  ResultsSubmitted
  Settled
  Cancelled
}

/// Payout shares in basis points. The list is either:
///   - `[10_000]` for winner-takes-all, or
///   - three positive shares summing to `10_000` for a top-three payout.
pub type Payout {
  shares: List<Int>,
}

pub type Config {
  organiser: Credential,
  settlement_authority: Credential,
  platform_receiver: Credential,
  name: ByteArray,
  entry_fee: Lovelace,
  min_participants: Int,
  max_participants: Int,
  registration_deadline: Int,
  start_time: Int,
  end_time: Int,
  initial_balance: Int,
  platform_fee_bps: Int,
  payout: Payout,
  dispute_window: Int,
}

pub type Winner {
  participant: VerificationKeyHash,
  amount: Lovelace,
}

pub type StateDatum {
  config: Config,
  status: Status,
  participant_count: Int,
  participants: List<VerificationKeyHash>,
  total_entries: Lovelace,
  sponsor_total: Lovelace,
  platform_fee: Lovelace,
  winners: List<Winner>,
  dispute_until: Int,
  results_hash: ByteArray,
}

pub type DepositDatum {
  participant: VerificationKeyHash,
  amount: Lovelace,
}

pub type SponsorDatum {
  sponsor: VerificationKeyHash,
  amount: Lovelace,
}

/// The three UTxO shapes that can sit at the tournament script address.
/// Distinct constructors make the datum unambiguous on-chain.
pub type ProtocolDatum {
  TournamentState(StateDatum)
  ParticipantDeposit(DepositDatum)
  SponsorDeposit(SponsorDatum)
}

pub type MintRedeemer {
  MintState { state_out_ix: Int }
  MintEntry {
    participant: VerificationKeyHash,
    deposit_out_ix: Int,
    state_out_ix: Int,
  }
  MintSponsor {
    sponsor: VerificationKeyHash,
    amount: Lovelace,
    receipt_name: AssetName,
    sponsor_out_ix: Int,
    state_out_ix: Int,
  }
  /// Burns one or more participation or sponsor receipts. Each burned token
  /// must correspond to a deposit or sponsor input.
  BurnReceipts
}

pub type SpendRedeemer {
  Open { state_out_ix: Int }
  Register {
    participant: VerificationKeyHash,
    deposit_out_ix: Int,
    state_out_ix: Int,
  }
  SponsorContribution {
    sponsor: VerificationKeyHash,
    amount: Lovelace,
    sponsor_out_ix: Int,
    state_out_ix: Int,
  }
  Activate { state_out_ix: Int }
  End { state_out_ix: Int }
  SubmitResults {
    winners: List<Winner>,
    results_hash: ByteArray,
    dispute_until: Int,
    state_out_ix: Int,
  }
  Settle {
    payout_out_ixs: List<Int>,
    /// -1 when the platform fee is zero / waived as dust.
    platform_out_ix: Int,
    state_out_ix: Int,
  }
  Cancel { state_out_ix: Int }
  Refund { refund_out_ix: Int }
  RefundSponsor { refund_out_ix: Int }
}
