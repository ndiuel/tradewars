use aiken/collection/list
use aiken/primitive/bytearray
use cardano/assets.{Lovelace}
use tournament/types.{
  Config, Payout, bps_denominator, max_dispute_window, max_participants_limit,
  max_platform_fee_bps, min_entry_fee, min_payout,
}

/// A payout configuration is either a single 100% share, or exactly three
/// positive shares summing to 100%.
pub fn valid_payout(payout: Payout) -> Bool {
  let shares = payout.shares
  let count = list.length(shares)
  let total = list.foldl(shares, 0, fn(share, acc) { share + acc })
  and {
    count == 1 || count == 3,
    list.all(shares, fn(share) { share > 0 }),
    total == bps_denominator,
  }
}

/// Split `gross` deterministically.
///
/// - The platform fee is `floor(gross * bps / 10_000)`.
/// - If that fee would be below the minimum output, it is waived (0) so a
///   small tournament can still settle; the dust stays in the prize pool.
/// - Each share is `floor(net * share / 10_000)`.
/// - Any division remainder goes to first place, so the payouts plus the
///   platform fee always equal `gross` exactly.
pub fn compute_payouts(
  gross: Lovelace,
  config: Config,
) -> (List<Lovelace>, Lovelace) {
  let raw_fee = (gross * config.platform_fee_bps) / bps_denominator
  let fee = if raw_fee >= min_payout { raw_fee } else { 0 }
  let net = gross - fee
  let raw = list.map(
    config.payout.shares,
    fn(share) { (net * share) / bps_denominator },
  )
  let allocated = list.foldl(raw, 0, fn(amount, acc) { amount + acc })
  let remainder = net - allocated
  let amounts = when raw is {
    [] -> []
    [first, ..rest] -> [first + remainder, ..rest]
  }
  (amounts, fee)
}

/// Is the tournament configuration admissible at creation time?
pub fn validate_config(config: Config, now: Int) -> Bool {
  let shares = config.payout.shares
  let gross_at_minimum = config.min_participants * config.entry_fee
  let (minimum_payouts, _) = compute_payouts(gross_at_minimum, config)
  and {
    bytearray.length(config.name) > 0,
    bytearray.length(config.name) <= 64,
    config.entry_fee >= min_entry_fee,
    config.min_participants >= 2,
    config.max_participants <= max_participants_limit,
    config.min_participants <= config.max_participants,
    now < config.registration_deadline,
    config.registration_deadline < config.start_time,
    config.start_time < config.end_time,
    config.initial_balance > 0,
    config.platform_fee_bps >= 0,
    config.platform_fee_bps <= max_platform_fee_bps,
    valid_payout(config.payout),
    // A top-three tournament needs at least three participants.
    if list.length(shares) == 3 {
      config.min_participants >= 3
    } else {
      True
    },
    config.dispute_window >= 0,
    config.dispute_window <= max_dispute_window,
    // Every configured prize must be a valid ledger output if the tournament
    // only reaches its minimum size.
    list.all(minimum_payouts, fn(amount) { amount >= min_payout }),
  }
}
