//// cardano-tournament-protocol — tournament instance validator.
////
//// One parameterised script instance per tournament. The instance's hash is
//// the tournament id, the state-NFT policy id and the address holding:
////   - exactly one state UTxO (state NFT + StateDatum),
////   - one deposit UTxO per participant (entry fee + participation token),
////   - zero or more sponsor UTxOs (ADA only).
////
//// Tournament creation is one-shot: the script is parameterised by a seed
//// UTxO that must be spent when the state NFT is minted.
////
//// Authorization for the organiser and the settlement authority is delegated
//// to Input Output's ContractsLibrary `authorization` module, so either role
//// can be a verification key or a script (authorized via the withdraw-0
//// convention).

use aiken/collection/dict
use aiken/collection/list
use aiken/interval.{Finite, Interval, IntervalBound, after}
use aiken/primitive/bytearray
use cardano/address.{
  Address, Credential, Script, VerificationKey, from_script,
  from_verification_key,
}
use cardano/assets.{
  Assets, Lovelace, PolicyId, flatten, from_asset, from_lovelace, lovelace_of,
  merge, quantity_of, tokens, without_lovelace, zero,
}
use aiken/crypto.{VerificationKeyHash}
use cardano/transaction.{
  Datum, InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
  placeholder,
}
use contracts_library/authorization
use tournament/math.{compute_payouts, validate_config}
use tournament/types.{
  Active, Activate, BurnReceipts, Cancel, Cancelled, Config, Created,
  DepositDatum, Ended, End, MintEntry, MintRedeemer, MintSponsor, MintState,
  Open, ParticipantDeposit, Payout, ProtocolDatum, Refund, RefundSponsor,
  Register, RegistrationOpen, ResultsSubmitted, Settle, Settled,
  SpendRedeemer, SponsorContribution, SponsorDeposit, SponsorDatum,
  StateDatum, Status, SubmitResults, TournamentState, Winner, min_entry_fee,
  min_payout, settlement_grace, sponsor_token_prefix, state_token_name,
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

fn now(tx: Transaction) -> Int {
  expect Interval {
    lower_bound: IntervalBound { bound_type: Finite(now), .. },
    ..
  } = tx.validity_range
  now
}

fn signed(authorizer: Credential, tx: Transaction) -> Bool {
  authorization.is_authorized(authorizer, tx.extra_signatories, tx.withdrawals)
}

fn find_input(inputs: List<Input>, ref: OutputReference) -> Option<Input> {
  list.find(inputs, fn(input) { input.output_reference == ref })
}

fn inline_datum(output: Output) -> Option<Data> {
  when output.datum is {
    InlineDatum(data) -> Some(data)
    _ -> None
  }
}

fn decode_datum(raw: Data) -> ProtocolDatum {
  expect protocol_datum: ProtocolDatum = raw
  protocol_datum
}

fn state_of_input(input: Input) -> StateDatum {
  expect Some(raw) = inline_datum(input.output)
  when decode_datum(raw) is {
    TournamentState(state) -> state
    _ -> fail
  }
}

fn has_only_state_nft(value: Assets, policy_id: PolicyId) -> Bool {
  when flatten(without_lovelace(value)) is {
    [(policy, name, quantity)] ->
      policy == policy_id && name == state_token_name && quantity == 1
    _ -> False
  }
}

fn has_only_entry_token(
  value: Assets,
  policy_id: PolicyId,
  participant: VerificationKeyHash,
) -> Bool {
  when flatten(without_lovelace(value)) is {
    [(policy, name, quantity)] ->
      policy == policy_id && name == participant && quantity == 1
    _ -> False
  }
}

fn is_sponsor_name(name: ByteArray) -> Bool {
  bytearray.starts_with(name, sponsor_token_prefix)
    && bytearray.length(name) > 35
}

fn has_only_sponsor_token(value: Assets, policy_id: PolicyId) -> Bool {
  when flatten(without_lovelace(value)) is {
    [(policy, name, quantity)] ->
      policy == policy_id && is_sponsor_name(name) && quantity == 1
    _ -> False
  }
}

fn has_exact_sponsor_token(
  value: Assets,
  policy_id: PolicyId,
  receipt_name: ByteArray,
) -> Bool {
  when flatten(without_lovelace(value)) is {
    [(policy, name, quantity)] ->
      policy == policy_id
        && name == receipt_name
        && is_sponsor_name(name)
        && quantity == 1
    _ -> False
  }
}

fn sponsor_token_name(value: Assets, policy_id: PolicyId) -> Option<ByteArray> {
  when flatten(without_lovelace(value)) is {
    [(policy, name, quantity)] ->
      if policy == policy_id && is_sponsor_name(name) && quantity == 1 {
        Some(name)
      } else {
        None
      }
    _ -> None
  }
}

fn find_state_input(tx: Transaction, policy_id: PolicyId) -> Option<Input> {
  list.find(
    tx.inputs,
    fn(input) {
      input.output.address == from_script(policy_id)
        && has_only_state_nft(input.output.value, policy_id)
    },
  )
}

fn find_state_reference(tx: Transaction, policy_id: PolicyId) -> Option<Input> {
  list.find(
    tx.reference_inputs,
    fn(input) {
      input.output.address == from_script(policy_id)
        && has_only_state_nft(input.output.value, policy_id)
    },
  )
}

fn mint_pairs(tx: Transaction, policy_id: PolicyId) {
  dict.to_pairs(tokens(tx.mint, policy_id))
}

fn minted_exactly(
  tx: Transaction,
  policy_id: PolicyId,
  name: ByteArray,
  quantity: Int,
) -> Bool {
  when mint_pairs(tx, policy_id) is {
    [Pair(minted_name, minted_quantity)] ->
      minted_name == name && minted_quantity == quantity
    _ -> False
  }
}

fn no_mints(tx: Transaction, policy_id: PolicyId) -> Bool {
  list.is_empty(mint_pairs(tx, policy_id))
}

fn minted_sponsor_token(tx: Transaction, policy_id: PolicyId) -> Bool {
  when mint_pairs(tx, policy_id) is {
    [Pair(name, 1)] -> is_sponsor_name(name)
    _ -> False
  }
}

fn is_deposit_input(input: Input, policy_id: PolicyId) -> Bool {
  input.output.address == from_script(policy_id)
    && when inline_datum(input.output) is {
      Some(raw) ->
        when decode_datum(raw) is {
          ParticipantDeposit(deposit) ->
            has_only_entry_token(
              input.output.value,
              policy_id,
              deposit.participant,
            )
          _ -> False
        }
      None -> False
    }
}

fn is_sponsor_input(input: Input, policy_id: PolicyId) -> Bool {
  input.output.address == from_script(policy_id)
    && when inline_datum(input.output) is {
      Some(raw) ->
        when decode_datum(raw) is {
          SponsorDeposit(_) -> has_only_sponsor_token(input.output.value, policy_id)
          _ -> False
        }
      None -> False
    }
}

fn deposit_count(tx: Transaction, policy_id: PolicyId) -> Int {
  list.count(tx.inputs, fn(input) { is_deposit_input(input, policy_id) })
}

fn sponsor_input_count(tx: Transaction, policy_id: PolicyId) -> Int {
  list.count(tx.inputs, fn(input) { is_sponsor_input(input, policy_id) })
}

fn deposit_total(tx: Transaction, policy_id: PolicyId) -> Lovelace {
  list.foldl(
    tx.inputs,
    0,
    fn(input, total) {
      if is_deposit_input(input, policy_id) {
        total + lovelace_of(input.output.value)
      } else {
        total
      }
    },
  )
}

fn sponsor_total_from_inputs(tx: Transaction, policy_id: PolicyId) -> Lovelace {
  list.foldl(
    tx.inputs,
    0,
    fn(input, total) {
      if is_sponsor_input(input, policy_id) {
        total + lovelace_of(input.output.value)
      } else {
        total
      }
    },
  )
}

fn deposits_for(
  tx: Transaction,
  policy_id: PolicyId,
  participant: VerificationKeyHash,
) -> Int {
  list.count(
    tx.inputs,
    fn(input) {
      is_deposit_input(input, policy_id)
        && when inline_datum(input.output) is {
          Some(raw) ->
            when decode_datum(raw) is {
              ParticipantDeposit(deposit) -> deposit.participant == participant
              _ -> False
            }
          None -> False
        }
    },
  )
}

fn pool_total(tx: Transaction, policy_id: PolicyId) -> Lovelace {
  deposit_total(tx, policy_id) + sponsor_total_from_inputs(tx, policy_id)
}

fn credential_address(credential: Credential) -> Address {
  Address { payment_credential: credential, stake_credential: None }
}

fn output_at(tx: Transaction, index: Int) -> Option<Output> {
  list.at(tx.outputs, index)
}

fn valid_state_output(
  tx: Transaction,
  index: Int,
  policy_id: PolicyId,
  expected: StateDatum,
  min_lovelace: Lovelace,
) -> Bool {
  when output_at(tx, index) is {
    Some(output) ->
      and {
        output.address == from_script(policy_id),
        output.reference_script == None,
        has_only_state_nft(output.value, policy_id),
        lovelace_of(output.value) >= min_lovelace,
        when output.datum is {
          InlineDatum(raw) ->
            when decode_datum(raw) is {
              TournamentState(actual) -> actual == expected
              _ -> False
            }
          _ -> False
        },
      }
    None -> False
  }
}

fn valid_deposit_output(
  tx: Transaction,
  index: Int,
  policy_id: PolicyId,
  participant: VerificationKeyHash,
  amount: Lovelace,
) -> Bool {
  when output_at(tx, index) is {
    Some(output) ->
      and {
        output.address == from_script(policy_id),
        output.reference_script == None,
        lovelace_of(output.value) == amount,
        has_only_entry_token(output.value, policy_id, participant),
        when output.datum is {
          InlineDatum(raw) ->
            when decode_datum(raw) is {
              ParticipantDeposit(deposit) ->
                deposit.participant == participant && deposit.amount == amount
              _ -> False
            }
          _ -> False
        },
      }
    None -> False
  }
}

fn valid_sponsor_output(
  tx: Transaction,
  index: Int,
  policy_id: PolicyId,
  sponsor: VerificationKeyHash,
  amount: Lovelace,
) -> Bool {
  when output_at(tx, index) is {
    Some(output) ->
      and {
        output.address == from_script(policy_id),
        output.reference_script == None,
        lovelace_of(output.value) == amount,
        has_only_sponsor_token(output.value, policy_id),
        when output.datum is {
          InlineDatum(raw) ->
            when decode_datum(raw) is {
              SponsorDeposit(actual) ->
                actual.sponsor == sponsor && actual.amount == amount
              _ -> False
            }
          _ -> False
        },
      }
    None -> False
  }
}

fn valid_payout_output(
  tx: Transaction,
  index: Int,
  recipient: Address,
  amount: Lovelace,
) -> Bool {
  when output_at(tx, index) is {
    Some(output) -> output.address == recipient && lovelace_of(output.value) == amount
    None -> False
  }
}

fn valid_refund_output(
  tx: Transaction,
  index: Int,
  recipient: Address,
  amount: Lovelace,
) -> Bool {
  valid_payout_output(tx, index, recipient, amount)
}

fn payouts_ok(
  tx: Transaction,
  state: StateDatum,
  policy_id: PolicyId,
  payout_out_ixs: List<Int>,
  platform_out_ix: Int,
) -> Bool {
  let winners = state.winners
  let prize_total =
    list.foldl(winners, 0, fn(winner, total) { winner.amount + total })
  let expected_pool = prize_total + state.platform_fee
  and {
    list.length(payout_out_ixs) == list.length(winners),
    list.all(
      list.map2(
        winners,
        payout_out_ixs,
        fn(winner, index) {
          valid_payout_output(
            tx,
            index,
            from_verification_key(winner.participant),
            winner.amount,
          )
        },
      ),
      fn(ok) { ok },
    ),
    if state.platform_fee == 0 {
      platform_out_ix == -1
    } else {
      and {
        platform_out_ix >= 0,
        valid_payout_output(
          tx,
          platform_out_ix,
          credential_address(state.config.platform_receiver),
          state.platform_fee,
        ),
      }
    },
    pool_total(tx, policy_id) == expected_pool,
  }
}

fn has_deposit_input(
  tx: Transaction,
  policy_id: PolicyId,
  participant: VerificationKeyHash,
) -> Bool {
  list.any(
    tx.inputs,
    fn(input) {
      input.output.address == from_script(policy_id)
        && when inline_datum(input.output) is {
          Some(raw) ->
            when decode_datum(raw) is {
              ParticipantDeposit(deposit) ->
                deposit.participant == participant
                  && has_only_entry_token(
                    input.output.value,
                    policy_id,
                    participant,
                  )
              _ -> False
            }
          None -> False
        }
    },
  )
}

// ---------------------------------------------------------------------------
// State transitions
// ---------------------------------------------------------------------------

fn with_status(state: StateDatum, status: Status) -> StateDatum {
  StateDatum {
    config: state.config,
    status,
    participant_count: state.participant_count,
    participants: state.participants,
    total_entries: state.total_entries,
    sponsor_total: state.sponsor_total,
    platform_fee: state.platform_fee,
    winners: state.winners,
    dispute_until: state.dispute_until,
    results_hash: state.results_hash,
  }
}

fn with_registration(
  state: StateDatum,
  participant: VerificationKeyHash,
) -> StateDatum {
  StateDatum {
    config: state.config,
    status: state.status,
    participant_count: state.participant_count + 1,
    participants: [participant, ..state.participants],
    total_entries: state.total_entries + state.config.entry_fee,
    sponsor_total: state.sponsor_total,
    platform_fee: state.platform_fee,
    winners: state.winners,
    dispute_until: state.dispute_until,
    results_hash: state.results_hash,
  }
}

fn with_sponsor(
  state: StateDatum,
  amount: Lovelace,
) -> StateDatum {
  StateDatum {
    config: state.config,
    status: state.status,
    participant_count: state.participant_count,
    participants: state.participants,
    total_entries: state.total_entries,
    sponsor_total: state.sponsor_total + amount,
    platform_fee: state.platform_fee,
    winners: state.winners,
    dispute_until: state.dispute_until,
    results_hash: state.results_hash,
  }
}

fn with_results(
  state: StateDatum,
  winners: List<Winner>,
  platform_fee: Lovelace,
  dispute_until: Int,
  results_hash: ByteArray,
) -> StateDatum {
  StateDatum {
    config: state.config,
    status: ResultsSubmitted,
    participant_count: state.participant_count,
    participants: state.participants,
    total_entries: state.total_entries,
    sponsor_total: state.sponsor_total,
    platform_fee,
    winners,
    dispute_until,
    results_hash,
  }
}

fn can_cancel(state: StateDatum, tx: Transaction, time: Int) -> Bool {
  when state.status is {
    Created -> signed(state.config.organiser, tx)
    RegistrationOpen ->
      or {
        and {
          state.participant_count == 0,
          signed(state.config.organiser, tx),
          time < state.config.start_time,
        },
        and {
          time >= state.config.registration_deadline,
          state.participant_count < state.config.min_participants,
        },
        time > state.config.end_time + settlement_grace,
      }
    Active -> time > state.config.end_time + settlement_grace
    Ended -> time > state.config.end_time + settlement_grace
    _ -> False
  }
}

fn spend_state(
  policy_id: PolicyId,
  state: StateDatum,
  redeemer: SpendRedeemer,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  expect Some(input) = find_input(tx.inputs, own_ref)
  let input_lovelace = lovelace_of(input.output.value)
  let time = now(tx)
  and {
    has_only_state_nft(input.output.value, policy_id),
    state.participant_count == list.length(state.participants),
    when redeemer is {
      Open { state_out_ix } ->
        and {
          state.status == Created,
          signed(state.config.organiser, tx),
          time < state.config.registration_deadline,
          no_mints(tx, policy_id),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_status(state, RegistrationOpen),
            input_lovelace,
          ),
        }
      Register { participant, deposit_out_ix, state_out_ix } ->
        and {
          state.status == RegistrationOpen,
          time < state.config.registration_deadline,
          state.participant_count < state.config.max_participants,
          !list.has(state.participants, participant),
          signed(VerificationKey(participant), tx),
          minted_exactly(tx, policy_id, participant, 1),
          valid_deposit_output(
            tx,
            deposit_out_ix,
            policy_id,
            participant,
            state.config.entry_fee,
          ),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_registration(state, participant),
            input_lovelace,
          ),
        }
      SponsorContribution { sponsor, amount, sponsor_out_ix, state_out_ix } ->
        and {
          or {
            state.status == Created,
            state.status == RegistrationOpen,
            state.status == Active,
          },
          time < state.config.end_time,
          amount >= min_entry_fee,
          signed(VerificationKey(sponsor), tx),
          minted_sponsor_token(tx, policy_id),
          valid_sponsor_output(
            tx,
            sponsor_out_ix,
            policy_id,
            sponsor,
            amount,
          ),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_sponsor(state, amount),
            input_lovelace,
          ),
        }
      Activate { state_out_ix } ->
        and {
          state.status == RegistrationOpen,
          time >= state.config.start_time,
          time < state.config.end_time,
          state.participant_count >= state.config.min_participants,
          no_mints(tx, policy_id),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_status(state, Active),
            input_lovelace,
          ),
        }
      End { state_out_ix } ->
        and {
          or {
            state.status == Active,
            state.status == RegistrationOpen,
          },
          time >= state.config.end_time,
          state.participant_count >= state.config.min_participants,
          no_mints(tx, policy_id),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_status(state, Ended),
            input_lovelace,
          ),
        }
      SubmitResults { winners, results_hash, dispute_until, state_out_ix } -> {
        let total_pool = state.total_entries + state.sponsor_total
        let (amounts, platform_fee) = compute_payouts(total_pool, state.config)
        let winner_amounts = list.map(winners, fn(winner) { winner.amount })
        let unique_winners =
          list.unique(list.map(winners, fn(winner) { winner.participant }))
        let min_dispute_until = time + state.config.dispute_window
        let final_dispute_until = if state.status == Ended {
          dispute_until
        } else {
          state.dispute_until
        }
        and {
          or {
            state.status == Ended,
            state.status == ResultsSubmitted,
          },
          time >= state.config.end_time,
          signed(state.config.settlement_authority, tx),
          bytearray.length(results_hash) == 32,
          state.participant_count >= state.config.min_participants,
          list.length(winners) == list.length(state.config.payout.shares),
          list.length(unique_winners) == list.length(winners),
          list.all(
            winners,
            fn(winner) { list.has(state.participants, winner.participant) },
          ),
          winner_amounts == amounts,
          list.all(amounts, fn(amount) { amount >= min_payout }),
          if state.status == ResultsSubmitted {
            and {
              dispute_until == state.dispute_until,
              time < state.dispute_until,
            }
          } else {
            and {
              dispute_until >= min_dispute_until,
              dispute_until <= min_dispute_until + 3_600_000,
            }
          },
          no_mints(tx, policy_id),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_results(
              state,
              winners,
              platform_fee,
              final_dispute_until,
              results_hash,
            ),
            input_lovelace,
          ),
        }
      }
      Settle { payout_out_ixs, platform_out_ix, state_out_ix } -> {
        let burns = mint_pairs(tx, policy_id)
        let entry_burns =
          list.count(burns, fn(Pair(name, _)) { !is_sponsor_name(name) })
        let sponsor_burns =
          list.count(burns, fn(Pair(name, _)) { is_sponsor_name(name) })
        and {
          state.status == ResultsSubmitted,
          time >= state.dispute_until,
          list.length(state.winners) == list.length(state.config.payout.shares),
          deposit_count(tx, policy_id) == state.participant_count,
          deposit_total(tx, policy_id) == state.total_entries,
          sponsor_total_from_inputs(tx, policy_id) == state.sponsor_total,
          sponsor_input_count(tx, policy_id) == sponsor_burns,
          list.all(
            state.participants,
            fn(participant) { deposits_for(tx, policy_id, participant) == 1 },
          ),
          entry_burns == state.participant_count,
          list.all(burns, fn(Pair(_, quantity)) { quantity == -1 }),
          payouts_ok(tx, state, policy_id, payout_out_ixs, platform_out_ix),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_status(state, Settled),
            input_lovelace,
          ),
        }
      }
      Cancel { state_out_ix } ->
        and {
          can_cancel(state, tx, time),
          no_mints(tx, policy_id),
          valid_state_output(
            tx,
            state_out_ix,
            policy_id,
            with_status(state, Cancelled),
            input_lovelace,
          ),
        }
      _ -> False
    },
  }
}

fn spend_deposit(
  policy_id: PolicyId,
  deposit: DepositDatum,
  redeemer: SpendRedeemer,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  expect Some(input) = find_input(tx.inputs, own_ref)
  and {
    lovelace_of(input.output.value) == deposit.amount,
    has_only_entry_token(input.output.value, policy_id, deposit.participant),
    when redeemer is {
      Refund { refund_out_ix } ->
        when find_state_reference(tx, policy_id) is {
          Some(state_input) -> {
            let state = state_of_input(state_input)
            and {
              state.status == Cancelled,
              list.has(state.participants, deposit.participant),
              state.config.entry_fee == deposit.amount,
              signed(VerificationKey(deposit.participant), tx),
              quantity_of(tx.mint, policy_id, deposit.participant) == -1,
              valid_refund_output(
                tx,
                refund_out_ix,
                from_verification_key(deposit.participant),
                deposit.amount,
              ),
            }
          }
          None -> False
        }
      Settle { .. } ->
        when find_state_input(tx, policy_id) is {
          Some(state_input) -> {
            let state = state_of_input(state_input)
            and {
              state.status == ResultsSubmitted,
              now(tx) >= state.dispute_until,
              list.has(state.participants, deposit.participant),
              state.config.entry_fee == deposit.amount,
              quantity_of(tx.mint, policy_id, deposit.participant) == -1,
            }
          }
          None -> False
        }
      _ -> False
    },
  }
}

fn spend_sponsor(
  policy_id: PolicyId,
  sponsor: SponsorDatum,
  redeemer: SpendRedeemer,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  expect Some(input) = find_input(tx.inputs, own_ref)
  expect Some(token_name) = sponsor_token_name(input.output.value, policy_id)
  and {
    lovelace_of(input.output.value) == sponsor.amount,
    has_only_sponsor_token(input.output.value, policy_id),
    when redeemer is {
      RefundSponsor { refund_out_ix } ->
        when find_state_reference(tx, policy_id) is {
          Some(state_input) -> {
            let state = state_of_input(state_input)
            and {
              state.status == Cancelled,
              signed(VerificationKey(sponsor.sponsor), tx),
              quantity_of(tx.mint, policy_id, token_name) == -1,
              valid_refund_output(
                tx,
                refund_out_ix,
                from_verification_key(sponsor.sponsor),
                sponsor.amount,
              ),
            }
          }
          None -> False
        }
      Settle { .. } ->
        when find_state_input(tx, policy_id) is {
          Some(state_input) -> {
            let state = state_of_input(state_input)
            and {
              state.status == ResultsSubmitted,
              now(tx) >= state.dispute_until,
              state.sponsor_total >= sponsor.amount,
              quantity_of(tx.mint, policy_id, token_name) == -1,
            }
          }
          None -> False
        }
      _ -> False
    },
  }
}

// ---------------------------------------------------------------------------
// Minting policy
// ---------------------------------------------------------------------------

fn mint_state(
  policy_id: PolicyId,
  state_out_ix: Int,
  seed_utxo: OutputReference,
  tx: Transaction,
) -> Bool {
  when output_at(tx, state_out_ix) is {
    Some(output) ->
      when output.datum is {
        InlineDatum(raw) ->
          when decode_datum(raw) is {
            TournamentState(state) ->
              and {
                minted_exactly(tx, policy_id, state_token_name, 1),
                when find_input(tx.inputs, seed_utxo) is {
                  Some(_) -> True
                  None -> False
                },
                output.address == from_script(policy_id),
                output.reference_script == None,
                has_only_state_nft(output.value, policy_id),
                lovelace_of(output.value) >= 2_000_000,
                state.status == Created,
                state.participant_count == 0,
                state.participants == [],
                state.total_entries == 0,
                state.sponsor_total == 0,
                state.platform_fee == 0,
                state.winners == [],
                state.dispute_until == 0,
                state.results_hash == "",
                validate_config(state.config, now(tx)),
                signed(state.config.organiser, tx),
              }
            _ -> False
          }
        _ -> False
      }
    None -> False
  }
}

fn mint_entry(
  policy_id: PolicyId,
  participant: VerificationKeyHash,
  deposit_out_ix: Int,
  state_out_ix: Int,
  tx: Transaction,
) -> Bool {
  when find_state_input(tx, policy_id) is {
    Some(state_input) -> {
      let state = state_of_input(state_input)
      and {
        minted_exactly(tx, policy_id, participant, 1),
        state.status == RegistrationOpen,
        now(tx) < state.config.registration_deadline,
        state.participant_count < state.config.max_participants,
        !list.has(state.participants, participant),
        signed(VerificationKey(participant), tx),
        valid_deposit_output(
          tx,
          deposit_out_ix,
          policy_id,
          participant,
          state.config.entry_fee,
        ),
        valid_state_output(
          tx,
          state_out_ix,
          policy_id,
          with_registration(state, participant),
          lovelace_of(state_input.output.value),
        ),
      }
    }
    None -> False
  }
}

fn mint_sponsor(
  policy_id: PolicyId,
  sponsor: VerificationKeyHash,
  amount: Lovelace,
  receipt_name: ByteArray,
  sponsor_out_ix: Int,
  state_out_ix: Int,
  tx: Transaction,
) -> Bool {
  when find_state_input(tx, policy_id) is {
    Some(state_input) -> {
      let state = state_of_input(state_input)
      and {
        minted_exactly(tx, policy_id, receipt_name, 1),
        is_sponsor_name(receipt_name),
        or {
          state.status == Created,
          state.status == RegistrationOpen,
          state.status == Active,
        },
        now(tx) < state.config.end_time,
        amount >= min_entry_fee,
        signed(VerificationKey(sponsor), tx),
        valid_sponsor_output(
          tx,
          sponsor_out_ix,
          policy_id,
          sponsor,
          amount,
        ),
        when output_at(tx, sponsor_out_ix) is {
          Some(output) ->
            has_exact_sponsor_token(output.value, policy_id, receipt_name)
          None -> False
        },
        valid_state_output(
          tx,
          state_out_ix,
          policy_id,
          with_sponsor(state, amount),
          lovelace_of(state_input.output.value),
        ),
      }
    }
    None -> False
  }
}

fn has_sponsor_input_with_token(
  tx: Transaction,
  policy_id: PolicyId,
  token_name: ByteArray,
) -> Bool {
  list.any(
    tx.inputs,
    fn(input) {
      input.output.address == from_script(policy_id)
        && when sponsor_token_name(input.output.value, policy_id) is {
          Some(name) -> name == token_name
          None -> False
        }
    },
  )
}

fn burn_receipts(policy_id: PolicyId, tx: Transaction) -> Bool {
  let burns = mint_pairs(tx, policy_id)
  and {
    !list.is_empty(burns),
    list.all(
      burns,
      fn(Pair(name, quantity)) {
        quantity == -1
          && if is_sponsor_name(name) {
            has_sponsor_input_with_token(tx, policy_id, name)
          } else {
            has_deposit_input(tx, policy_id, name)
          }
      },
    ),
  }
}

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

validator tournament(seed_utxo: OutputReference) {
  mint(redeemer: MintRedeemer, policy_id: PolicyId, tx: Transaction) {
    when redeemer is {
      MintState { state_out_ix } -> mint_state(policy_id, state_out_ix, seed_utxo, tx)
      MintEntry { participant, deposit_out_ix, state_out_ix } ->
        mint_entry(policy_id, participant, deposit_out_ix, state_out_ix, tx)
      MintSponsor {
        sponsor,
        amount,
        receipt_name,
        sponsor_out_ix,
        state_out_ix,
      } ->
        mint_sponsor(
          policy_id,
          sponsor,
          amount,
          receipt_name,
          sponsor_out_ix,
          state_out_ix,
          tx,
        )
      BurnReceipts -> burn_receipts(policy_id, tx)
    }
  }

  spend(
    datum: Option<Data>,
    redeemer: SpendRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(raw_datum) = datum
    let protocol_datum = decode_datum(raw_datum)
    expect Some(input) = find_input(tx.inputs, own_ref)
    let policy_id = when input.output.address.payment_credential is {
      Script(policy_id) -> policy_id
      _ -> fail
    }
    when protocol_datum is {
      TournamentState(state) -> spend_state(policy_id, state, redeemer, own_ref, tx)
      ParticipantDeposit(deposit) -> spend_deposit(policy_id, deposit, redeemer, own_ref, tx)
      SponsorDeposit(sponsor) -> spend_sponsor(policy_id, sponsor, redeemer, own_ref, tx)
    }
  }

  else(_) {
    fail
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const admin_pkh =
  #"01010101010101010101010101010101010101010101010101010101"
const alice_pkh =
  #"02020202020202020202020202020202020202020202020202020202"
const bob_pkh =
  #"03030303030303030303030303030303030303030303030303030303"
const carol_pkh =
  #"04040404040404040404040404040404040404040404040404040404"
const platform_pkh =
  #"05050505050505050505050505050505050505050505050505050505"
const outsider_pkh =
  #"06060606060606060606060606060606060606060606060606060606"
const test_policy_id =
  #"0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a"
const test_tx_id =
  #"0000000000000000000000000000000000000000000000000000000000000002"
const seed_utxo =
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000001",
    output_index: 0,
  }
const state_ref =
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000003",
    output_index: 0,
  }
const results_hash =
  #"1111111111111111111111111111111111111111111111111111111111111111"
const authority_script_hash =
  #"07070707070707070707070707070707070707070707070707070707"

fn test_config() -> Config {
  Config {
    organiser: VerificationKey(admin_pkh),
    settlement_authority: VerificationKey(admin_pkh),
    platform_receiver: VerificationKey(platform_pkh),
    name: "Test Cup",
    entry_fee: 100_000_000,
    min_participants: 3,
    max_participants: 10,
    registration_deadline: 1_000_000,
    start_time: 2_000_000,
    end_time: 3_000_000,
    initial_balance: 1_000_000,
    platform_fee_bps: 200,
    payout: Payout { shares: [10_000] },
    dispute_window: 100_000,
  }
}

fn base_state(status: Status) -> StateDatum {
  StateDatum {
    config: test_config(),
    status,
    participant_count: 0,
    participants: [],
    total_entries: 0,
    sponsor_total: 0,
    platform_fee: 0,
    winners: [],
    dispute_until: 0,
    results_hash: "",
  }
}

fn deposit_ref(index: Int) -> OutputReference {
  OutputReference { transaction_id: test_tx_id, output_index: index }
}

fn state_with(count: Int, status: Status) -> StateDatum {
  StateDatum {
    config: test_config(),
    status,
    participant_count: count,
    participants: list.take([alice_pkh, bob_pkh, carol_pkh], count),
    total_entries: count * 100_000_000,
    sponsor_total: 0,
    platform_fee: 0,
    winners: [],
    dispute_until: 0,
    results_hash: "",
  }
}

fn state_value(lovelace: Lovelace) -> Assets {
  merge(
    from_lovelace(lovelace),
    from_asset(test_policy_id, state_token_name, 1),
  )
}

fn deposit_value(participant: VerificationKeyHash, amount: Lovelace) -> Assets {
  merge(from_lovelace(amount), from_asset(test_policy_id, participant, 1))
}

fn simple_output(
  address: Address,
  value: Assets,
  datum: Datum,
) -> Output {
  Output {
    address,
    value,
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

fn state_output(_index: Int, state: StateDatum, lovelace: Lovelace) -> Output {
  Output {
    address: from_script(test_policy_id),
    value: state_value(lovelace),
    datum: InlineDatum(TournamentState(state)),
    reference_script: None,
  }
}

fn deposit_output(
  index: Int,
  participant: VerificationKeyHash,
  amount: Lovelace,
) -> Output {
  Output {
    address: from_script(test_policy_id),
    value: deposit_value(participant, amount),
    datum: InlineDatum(
      ParticipantDeposit(DepositDatum { participant, amount }),
    ),
    reference_script: None,
  }
}

fn mock_input(ref: OutputReference, output: Output) -> Input {
  Input { output_reference: ref, output }
}

fn mock_tx(
  inputs: List<Input>,
  outputs: List<Output>,
  mint: Assets,
  time: Int,
  signers: List<VerificationKeyHash>,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs,
    outputs,
    mint,
    validity_range: after(time),
    extra_signatories: signers,
    id: test_tx_id,
  }
}

fn wallet_input(ref: OutputReference) -> Input {
  Input {
    output_reference: ref,
    output: Output {
      address: from_verification_key(admin_pkh),
      value: from_lovelace(10_000_000),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

test create_success() {
  let state = base_state(Created)
  let tx =
    mock_tx(
      [wallet_input(seed_utxo)],
      [state_output(0, state, 5_000_000)],
      from_asset(test_policy_id, state_token_name, 1),
      500_000,
      [admin_pkh],
    )
  mint_state(test_policy_id, 0, seed_utxo, tx)
}

test create_fails_without_seed() fail {
  let state = base_state(Created)
  let tx =
    mock_tx(
      [wallet_input(state_ref)],
      [state_output(0, state, 5_000_000)],
      from_asset(test_policy_id, state_token_name, 1),
      500_000,
      [admin_pkh],
    )
  mint_state(test_policy_id, 0, seed_utxo, tx)
}

test create_fails_with_invalid_config() fail {
  let state =
    StateDatum {
      ..base_state(Created),
      config: Config {
        ..test_config(),
        registration_deadline: 100_000,
      },
    }
  let tx =
    mock_tx(
      [wallet_input(seed_utxo)],
      [state_output(0, state, 5_000_000)],
      from_asset(test_policy_id, state_token_name, 1),
      500_000,
      [admin_pkh],
    )
  mint_state(test_policy_id, 0, seed_utxo, tx)
}

test open_success() {
  let state = base_state(Created)
  let next = with_status(state, RegistrationOpen)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      500_000,
      [admin_pkh],
    )
  spend_state(test_policy_id, state, Open { state_out_ix: 0 }, state_ref, tx)
}

test open_fails_without_organiser() fail {
  let state = base_state(Created)
  let next = with_status(state, RegistrationOpen)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      500_000,
      [outsider_pkh],
    )
  spend_state(test_policy_id, state, Open { state_out_ix: 0 }, state_ref, tx)
}

test register_success() {
  let state = base_state(RegistrationOpen)
  let next =
    with_registration(state, alice_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, alice_pkh, 100_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, alice_pkh, 1),
      600_000,
      [alice_pkh],
    )
  and {
    spend_state(
      test_policy_id,
      state,
      Register { participant: alice_pkh, deposit_out_ix: 0, state_out_ix: 1 },
      state_ref,
      tx,
    ),
    mint_entry(test_policy_id, alice_pkh, 0, 1, tx),
  }
}

test register_fails_after_deadline() fail {
  let state = base_state(RegistrationOpen)
  let next =
    with_registration(state, alice_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, alice_pkh, 100_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, alice_pkh, 1),
      1_000_001,
      [alice_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    Register { participant: alice_pkh, deposit_out_ix: 0, state_out_ix: 1 },
    state_ref,
    tx,
  )
}

test register_fails_duplicate() fail {
  let state = state_with(1, RegistrationOpen)
  let next =
    with_registration(state, alice_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, alice_pkh, 100_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, alice_pkh, 1),
      600_000,
      [alice_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    Register { participant: alice_pkh, deposit_out_ix: 0, state_out_ix: 1 },
    state_ref,
    tx,
  )
}

test register_fails_wrong_fee() fail {
  let state = base_state(RegistrationOpen)
  let next =
    with_registration(state, alice_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, alice_pkh, 99_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, alice_pkh, 1),
      600_000,
      [alice_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    Register { participant: alice_pkh, deposit_out_ix: 0, state_out_ix: 1 },
    state_ref,
    tx,
  )
}

test register_fails_without_participant_signature() fail {
  let state = base_state(RegistrationOpen)
  let next =
    with_registration(state, alice_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, alice_pkh, 100_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, alice_pkh, 1),
      600_000,
      [bob_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    Register { participant: alice_pkh, deposit_out_ix: 0, state_out_ix: 1 },
    state_ref,
    tx,
  )
}

test register_fails_when_not_open() fail {
  let state = base_state(Created)
  let next =
    with_registration(state, alice_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, alice_pkh, 100_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, alice_pkh, 1),
      600_000,
      [alice_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    Register { participant: alice_pkh, deposit_out_ix: 0, state_out_ix: 1 },
    state_ref,
    tx,
  )
}

test activate_success() {
  let state = state_with(3, RegistrationOpen)
  let next = with_status(state, Active)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      2_100_000,
      [],
    )
  spend_state(test_policy_id, state, Activate { state_out_ix: 0 }, state_ref, tx)
}

test activate_fails_too_early() fail {
  let state = state_with(3, RegistrationOpen)
  let next = with_status(state, Active)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      1_900_000,
      [],
    )
  spend_state(test_policy_id, state, Activate { state_out_ix: 0 }, state_ref, tx)
}

test activate_fails_below_minimum() fail {
  let state = state_with(2, RegistrationOpen)
  let next = with_status(state, Active)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      2_100_000,
      [],
    )
  spend_state(test_policy_id, state, Activate { state_out_ix: 0 }, state_ref, tx)
}

test end_success() {
  let state = state_with(3, Active)
  let next = with_status(state, Ended)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      3_100_000,
      [],
    )
  spend_state(test_policy_id, state, End { state_out_ix: 0 }, state_ref, tx)
}

test end_fails_before_end_time() fail {
  let state = state_with(3, Active)
  let next = with_status(state, Ended)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      2_900_000,
      [],
    )
  spend_state(test_policy_id, state, End { state_out_ix: 0 }, state_ref, tx)
}

fn submit_tx(
  state: StateDatum,
  winners: List<Winner>,
  signers: List<VerificationKeyHash>,
) -> Transaction {
  let (_, fee) = compute_payouts(state.total_entries + state.sponsor_total, state.config)
  let next =
    with_results(
      state,
      winners,
      fee,
      3_300_000,
      results_hash,
    )
  mock_tx(
    [mock_input(state_ref, state_output(0, state, 5_000_000))],
    [state_output(0, next, 5_000_000)],
    zero,
    3_200_000,
    signers,
  )
}

test submit_winner_takes_all_success() {
  let state = state_with(3, Ended)
  let winners = [Winner { participant: alice_pkh, amount: 294_000_000 }]
  let tx = submit_tx(state, winners, [admin_pkh])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_top_three_success() {
  let state =
    StateDatum {
      ..state_with(3, Ended),
      config: Config { ..test_config(), payout: Payout { shares: [6_000, 2_500, 1_500] } },
    }
  let winners = [
    Winner { participant: alice_pkh, amount: 176_400_000 },
    Winner { participant: bob_pkh, amount: 73_500_000 },
    Winner { participant: carol_pkh, amount: 44_100_000 },
  ]
  let tx = submit_tx(state, winners, [admin_pkh])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_fails_unauthorized_signer() fail {
  let state = state_with(3, Ended)
  let winners = [Winner { participant: alice_pkh, amount: 294_000_000 }]
  let tx = submit_tx(state, winners, [outsider_pkh])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_accepts_script_credential_authority() {
  // The settlement authority is a script, not a key: authorization comes from
  // the withdraw-0 convention (ContractsLibrary `is_authorized`), not a
  // signature. This is the pluggable-authorization path the protocol promises.
  let state =
    StateDatum {
      ..state_with(3, Ended),
      config: Config {
        ..test_config(),
        settlement_authority: Script(authority_script_hash),
      },
    }
  let winners = [Winner { participant: alice_pkh, amount: 294_000_000 }]
  let tx =
    Transaction {
      ..submit_tx(state, winners, []),
      withdrawals: [Pair(Script(authority_script_hash), 0)],
    }
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_rejects_script_authority_without_withdrawal() fail {
  let state =
    StateDatum {
      ..state_with(3, Ended),
      config: Config {
        ..test_config(),
        settlement_authority: Script(authority_script_hash),
      },
    }
  let winners = [Winner { participant: alice_pkh, amount: 294_000_000 }]
  let tx = submit_tx(state, winners, [])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_rejects_withdrawal_for_another_script() fail {
  let state =
    StateDatum {
      ..state_with(3, Ended),
      config: Config {
        ..test_config(),
        settlement_authority: Script(authority_script_hash),
      },
    }
  let winners = [Winner { participant: alice_pkh, amount: 294_000_000 }]
  let tx =
    Transaction {
      ..submit_tx(state, winners, []),
      withdrawals: [Pair(Script(test_policy_id), 0)],
    }
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_fails_before_end() fail {
  let state = state_with(3, Active)
  let winners = [Winner { participant: alice_pkh, amount: 294_000_000 }]
  let tx = submit_tx(state, winners, [admin_pkh])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_fails_non_participant() fail {
  let state = state_with(3, Ended)
  let winners = [Winner { participant: outsider_pkh, amount: 294_000_000 }]
  let tx = submit_tx(state, winners, [admin_pkh])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test submit_fails_wrong_payout_amount() fail {
  let state = state_with(3, Ended)
  let winners = [Winner { participant: alice_pkh, amount: 293_000_000 }]
  let tx = submit_tx(state, winners, [admin_pkh])
  spend_state(
    test_policy_id,
    state,
    SubmitResults { winners, results_hash, dispute_until: 3_300_000, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

fn results_state() -> StateDatum {
  StateDatum {
    config: test_config(),
    status: ResultsSubmitted,
    participant_count: 3,
    participants: [alice_pkh, bob_pkh, carol_pkh],
    total_entries: 300_000_000,
    sponsor_total: 0,
    platform_fee: 6_000_000,
    winners: [Winner { participant: alice_pkh, amount: 294_000_000 }],
    dispute_until: 3_300_000,
    results_hash,
  }
}

fn settlement_tx() -> Transaction {
  let state = results_state()
  mock_tx(
    [
      mock_input(state_ref, state_output(0, state, 5_000_000)),
      mock_input(deposit_ref(0), deposit_output(0, alice_pkh, 100_000_000)),
      mock_input(deposit_ref(1), deposit_output(1, bob_pkh, 100_000_000)),
      mock_input(deposit_ref(2), deposit_output(2, carol_pkh, 100_000_000)),
    ],
    [
      state_output(0, with_status(state, Settled), 5_000_000),
      simple_output(
        from_verification_key(alice_pkh),
        from_lovelace(294_000_000),
        NoDatum,
      ),
      simple_output(
        from_verification_key(platform_pkh),
        from_lovelace(6_000_000),
        NoDatum,
      ),
    ],
    from_asset(test_policy_id, alice_pkh, -1)
      |> merge(from_asset(test_policy_id, bob_pkh, -1))
      |> merge(from_asset(test_policy_id, carol_pkh, -1)),
    3_300_000,
    [],
  )
}

test settle_deposit_success() {
  let state = results_state()
  let tx = settlement_tx()
  spend_deposit(
    test_policy_id,
    DepositDatum { participant: alice_pkh, amount: 100_000_000 },
    Settle { payout_out_ixs: [1], platform_out_ix: 2, state_out_ix: 0 },
    deposit_ref(0),
    tx,
  )
}

test settle_state_success() {
  let state = results_state()
  let tx = settlement_tx()
  spend_state(
    test_policy_id,
    state,
    Settle { payout_out_ixs: [1], platform_out_ix: 2, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test settle_fails_before_dispute_window() fail {
  let state = results_state()
  let tx = settlement_tx()
  let early =
    Transaction {
      ..tx,
      validity_range: after(3_200_000),
    }
  spend_state(
    test_policy_id,
    state,
    Settle { payout_out_ixs: [1], platform_out_ix: 2, state_out_ix: 0 },
    state_ref,
    early,
  )
}

test settle_fails_missing_deposit() fail {
  let state = results_state()
  let tx =
    Transaction {
      ..settlement_tx(),
      inputs: [
        mock_input(state_ref, state_output(0, state, 5_000_000)),
        mock_input(deposit_ref(0), deposit_output(0, alice_pkh, 100_000_000)),
      ],
    }
  spend_state(
    test_policy_id,
    state,
    Settle { payout_out_ixs: [1], platform_out_ix: 2, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test cancel_below_minimum_success() {
  let state = state_with(2, RegistrationOpen)
  let next = with_status(state, Cancelled)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      1_100_000,
      [],
    )
  spend_state(test_policy_id, state, Cancel { state_out_ix: 0 }, state_ref, tx)
}

test cancel_above_minimum_fails() fail {
  let state = state_with(3, RegistrationOpen)
  let next = with_status(state, Cancelled)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      1_100_000,
      [],
    )
  spend_state(test_policy_id, state, Cancel { state_out_ix: 0 }, state_ref, tx)
}

fn refund_tx() -> Transaction {
  let state = state_with(3, Cancelled)
  Transaction {
    ..mock_tx(
      [mock_input(deposit_ref(0), deposit_output(0, alice_pkh, 100_000_000))],
      [
        simple_output(
          from_verification_key(alice_pkh),
          from_lovelace(100_000_000),
          NoDatum,
        ),
      ],
      from_asset(test_policy_id, alice_pkh, -1),
      1_200_000,
      [alice_pkh],
    ),
    reference_inputs: [mock_input(state_ref, state_output(0, state, 5_000_000))],
  }
}

test refund_success() {
  let tx = refund_tx()
  spend_deposit(
    test_policy_id,
    DepositDatum { participant: alice_pkh, amount: 100_000_000 },
    Refund { refund_out_ix: 0 },
    deposit_ref(0),
    tx,
  )
}

test refund_fails_when_not_cancelled() fail {
  let state = state_with(3, Active)
  let tx =
    Transaction {
      ..refund_tx(),
      reference_inputs: [mock_input(state_ref, state_output(0, state, 5_000_000))],
    }
  spend_deposit(
    test_policy_id,
    DepositDatum { participant: alice_pkh, amount: 100_000_000 },
    Refund { refund_out_ix: 0 },
    deposit_ref(0),
    tx,
  )
}

test refund_fails_wrong_signer() fail {
  let tx =
    Transaction {
      ..refund_tx(),
      extra_signatories: [bob_pkh],
    }
  spend_deposit(
    test_policy_id,
    DepositDatum { participant: alice_pkh, amount: 100_000_000 },
    Refund { refund_out_ix: 0 },
    deposit_ref(0),
    tx,
  )
}

fn sponsor_receipt() -> ByteArray {
  bytearray.concat(sponsor_token_prefix, bytearray.concat(bob_pkh, #"aabbccdd"))
}

fn sponsor_test_tx(time: Int) -> Transaction {
  let state = base_state(RegistrationOpen)
  let next = with_sponsor(state, 50_000_000)
  let receipt = sponsor_receipt()
  mock_tx(
    [mock_input(state_ref, state_output(0, state, 5_000_000))],
    [
      Output {
        address: from_script(test_policy_id),
        value: merge(
          from_lovelace(50_000_000),
          from_asset(test_policy_id, receipt, 1),
        ),
        datum: InlineDatum(
          SponsorDeposit(SponsorDatum { sponsor: bob_pkh, amount: 50_000_000 }),
        ),
        reference_script: None,
      },
      state_output(1, next, 5_000_000),
    ],
    from_asset(test_policy_id, receipt, 1),
    time,
    [bob_pkh],
  )
}

test sponsor_success() {
  let state = base_state(RegistrationOpen)
  let tx = sponsor_test_tx(600_000)
  let receipt = sponsor_receipt()
  and {
    spend_state(
      test_policy_id,
      state,
      SponsorContribution {
        sponsor: bob_pkh,
        amount: 50_000_000,
        sponsor_out_ix: 0,
        state_out_ix: 1,
      },
      state_ref,
      tx,
    ),
    mint_sponsor(test_policy_id, bob_pkh, 50_000_000, receipt, 0, 1, tx),
  }
}

test sponsor_fails_after_end() fail {
  let state = base_state(RegistrationOpen)
  let tx = sponsor_test_tx(3_100_000)
  spend_state(
    test_policy_id,
    state,
    SponsorContribution {
      sponsor: bob_pkh,
      amount: 50_000_000,
      sponsor_out_ix: 0,
      state_out_ix: 1,
    },
    state_ref,
    tx,
  )
}

test sponsor_fails_without_receipt() fail {
  let state = base_state(RegistrationOpen)
  let next = with_sponsor(state, 50_000_000)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [
        Output {
          address: from_script(test_policy_id),
          value: from_lovelace(50_000_000),
          datum: InlineDatum(
            SponsorDeposit(SponsorDatum { sponsor: bob_pkh, amount: 50_000_000 }),
          ),
          reference_script: None,
        },
        state_output(1, next, 5_000_000),
      ],
      zero,
      600_000,
      [bob_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    SponsorContribution {
      sponsor: bob_pkh,
      amount: 50_000_000,
      sponsor_out_ix: 0,
      state_out_ix: 1,
    },
    state_ref,
    tx,
  )
}

test payout_math_winner_takes_all() {
  let (amounts, fee) = compute_payouts(300_000_000, test_config())
  amounts == [294_000_000] && fee == 6_000_000
}

test payout_math_top_three() {
  let config =
    Config { ..test_config(), payout: Payout { shares: [6_000, 2_500, 1_500] } }
  let (amounts, fee) = compute_payouts(300_000_000, config)
  amounts == [176_400_000, 73_500_000, 44_100_000] && fee == 6_000_000
}

test register_fails_at_max_capacity() fail {
  let state =
    StateDatum {
      ..state_with(3, RegistrationOpen),
      config: Config { ..test_config(), max_participants: 3 },
    }
  let next =
    with_registration(state, outsider_pkh)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [deposit_output(0, outsider_pkh, 100_000_000), state_output(1, next, 5_000_000)],
      from_asset(test_policy_id, outsider_pkh, 1),
      600_000,
      [outsider_pkh],
    )
  spend_state(
    test_policy_id,
    state,
    Register { participant: outsider_pkh, deposit_out_ix: 0, state_out_ix: 1 },
    state_ref,
    tx,
  )
}

test create_fails_with_payout_not_summing_to_100() fail {
  let state =
    StateDatum {
      ..base_state(Created),
      config: Config {
        ..test_config(),
        payout: Payout { shares: [5_000, 4_000] },
      },
    }
  let tx =
    mock_tx(
      [wallet_input(seed_utxo)],
      [state_output(0, state, 5_000_000)],
      from_asset(test_policy_id, state_token_name, 1),
      500_000,
      [admin_pkh],
    )
  mint_state(test_policy_id, 0, seed_utxo, tx)
}

test settle_fails_when_already_settled() fail {
  let state = with_status(results_state(), Settled)
  let tx = settlement_tx()
  spend_state(
    test_policy_id,
    state,
    Settle { payout_out_ixs: [1], platform_out_ix: 2, state_out_ix: 0 },
    state_ref,
    tx,
  )
}

test refund_fails_without_burning_receipt() fail {
  let tx =
    Transaction {
      ..refund_tx(),
      mint: zero,
    }
  spend_deposit(
    test_policy_id,
    DepositDatum { participant: alice_pkh, amount: 100_000_000 },
    Refund { refund_out_ix: 0 },
    deposit_ref(0),
    tx,
  )
}

test cancel_created_requires_organiser() fail {
  let state = base_state(Created)
  let next = with_status(state, Cancelled)
  let tx =
    mock_tx(
      [mock_input(state_ref, state_output(0, state, 5_000_000))],
      [state_output(0, next, 5_000_000)],
      zero,
      500_000,
      [outsider_pkh],
    )
  spend_state(test_policy_id, state, Cancel { state_out_ix: 0 }, state_ref, tx)
}
