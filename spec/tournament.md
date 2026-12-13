# TradeWars — Tournament Protocol Specification

Status: MVP for the AlwaysTrue Cardano Hackathon. Contracts are unaudited.

## 1. Summary

TradeWars is a permissionless protocol for virtual trading competitions on
Cardano. A tournament is a parameterised Aiken script instance. Participants
pay an ADA entry fee into their own deposit UTxO, trade a virtual USD portfolio
against CoinGecko prices off-chain, and are ranked by percentage return. After
the tournament ends and a dispute window passes, a settlement transaction pays
the winners and the platform from the escrowed deposits and sponsor
contributions.

The protocol separates two truths:

- **Money and state transitions are on-chain.** Entry amounts, participant
  limits, registration deadlines, payout configuration and payouts are
  enforced by the validator.
- **Rankings are computed off-chain.** The settlement authority submits the
  final winners and a 32-byte results hash. The contract verifies the winners
  are registered and that the payout split is exactly the configured one, but
  it does not re-run the trading strategy.

## 2. Actors

| Actor | Capability |
|---|---|
| Organiser | Creates the tournament, opens registration, may cancel an empty tournament. Cannot withdraw the prize pool or change rules after creation. |
| Participant | Joins during registration by paying the entry fee, receives a virtual portfolio, trades, and receives a prize or refund. |
| Sponsor | Adds ADA to the prize pool before the end time. Receives a sponsor receipt token. |
| Settlement authority | Submits or corrects the ranked winners during the dispute window. |
| Anyone | Activates trading after the start time, ends the tournament after the end time, settles after the dispute window, cancels a failed or timed-out tournament, and triggers refunds. |
| Platform receiver | Receives the platform fee at settlement. |

The organiser, settlement authority and platform receiver are `Credential`s:
either a verification key hash or a script hash. Authorization is delegated to
Input Output's ContractsLibrary `authorization` module, so a script authority
can use the withdraw-0 convention. The reference UI and CLI use verification
keys.

## 3. On-chain components

### 3.1 One script instance per tournament

`validator tournament(seed_utxo: OutputReference)` is parameterised by a
one-shot seed UTxO chosen by the organiser. The resulting script hash is:

- the tournament id,
- the state-NFT minting policy id,
- the address of the state UTxO and of every deposit and sponsor UTxO.

The seed UTxO must be spent when the state NFT is minted, so a script instance
can only be created once.

This single-instance design avoids a circular dependency between a state
validator and a separate pool validator. The spend handler dispatches on the
datum:

```
TournamentState(StateDatum)     -> state transition logic
ParticipantDeposit(DepositDatum) -> refund / settlement logic
SponsorDeposit(SponsorDatum)     -> sponsor refund / settlement logic
```

### 3.2 Assets

| Asset | Policy | Name | Purpose |
|---|---|---|---|
| State NFT | tournament script | `STATE` | Unique state thread. Exactly one exists. |
| Participation receipt | tournament script | participant key hash (28 bytes) | One per participant deposit. Prevents forged deposit accounting and marks the deposit. |
| Sponsor receipt | tournament script | `SPONSOR` + sponsor key hash + 8-byte nonce | One per sponsor UTxO. Prevents forged sponsor accounting and makes sponsor refunds unambiguous. |

All three are minted by the same parameterised policy. The mint handler checks
the corresponding state transition and output. Receipts are burned on refund
or settlement.

### 3.3 Datum

```
StateDatum {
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

Config {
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
  payout: Payout { shares: List<Int> },
  dispute_window: Int,
}

DepositDatum { participant: VerificationKeyHash, amount: Lovelace }
SponsorDatum { sponsor: VerificationKeyHash, amount: Lovelace }
Winner { participant: VerificationKeyHash, amount: Lovelace }
```

`initial_balance` is the virtual starting balance in **USD cents**. Time values
are POSIX milliseconds. `Payout.shares` is either `[10_000]` or three positive
basis-point shares summing to `10_000`.

### 3.4 Redeemers

Minting policy:

| Redeemer | Meaning |
|---|---|
| `MintState { state_out_ix }` | Create the state UTxO and mint the state NFT. |
| `MintEntry { participant, deposit_out_ix, state_out_ix }` | Register a participant and mint their receipt. |
| `MintSponsor { sponsor, amount, receipt_name, sponsor_out_ix, state_out_ix }` | Add a sponsor UTxO and mint its receipt. |
| `BurnReceipts` | Burn participation/sponsor receipts on refund or settlement. |

Spending:

| Redeemer | Valid on | Meaning |
|---|---|---|
| `Open { state_out_ix }` | state | `Created -> RegistrationOpen`; organiser signature. |
| `Register { participant, deposit_out_ix, state_out_ix }` | state | Add one participant and deposit. |
| `SponsorContribution { sponsor, amount, sponsor_out_ix, state_out_ix }` | state | Add a sponsor contribution. |
| `Activate { state_out_ix }` | state | `RegistrationOpen -> Active` after `start_time`. |
| `End { state_out_ix }` | state | `Active`/`RegistrationOpen -> Ended` after `end_time`. |
| `SubmitResults { winners, results_hash, dispute_until, state_out_ix }` | state | `Ended -> ResultsSubmitted`, or correct during the dispute window. On the first submission `dispute_until` is at least `time + dispute_window` and at most one hour beyond that; a correction must keep the existing deadline. |
| `Settle { payout_out_ixs, platform_out_ix, state_out_ix }` | state, deposits, sponsors | `ResultsSubmitted -> Settled`; pays winners and platform once. |
| `Cancel { state_out_ix }` | state | `-> Cancelled` under the rules in §5. |
| `Refund { refund_out_ix }` | deposit | Return one entry fee after cancellation. |
| `RefundSponsor { refund_out_ix }` | sponsor | Return one sponsor contribution after cancellation. |

## 4. State machine

```
                 Open (organiser)
Created ─────────────────────────────► RegistrationOpen
   │                                        │        │
   │ Cancel (organiser)                     │        │ Activate (anyone, t >= start)
   ▼                                        │        ▼
Cancelled ◄─────────────────────────────────┘      Active
   ▲        Cancel (min not met / timeout)            │
   │                                                  │ End (anyone, t >= end)
   │                                                  ▼
   │                                                Ended
   │                                                  │ SubmitResults (authority)
   │                                                  ▼
   │                                            ResultsSubmitted
   │                                                  │ Settle (anyone, t >= dispute_until)
   │                                                  ▼
   └────────────────────────────────────────────── Settled
```

Allowed transitions:

| From | To | Who | Conditions |
|---|---|---|---|
| Created | RegistrationOpen | Organiser | Before registration deadline. |
| Created | Cancelled | Organiser | No funds at risk. |
| RegistrationOpen | Active | Anyone | `t >= start_time`, `t < end_time`, `participant_count >= min`. |
| RegistrationOpen | Ended | Anyone | `t >= end_time`, `participant_count >= min` (recovery if activation was missed). |
| RegistrationOpen | Cancelled | Anyone | After deadline with fewer than `min` participants; or more than 30 days past end time. |
| RegistrationOpen | Cancelled | Organiser | No participants and before `start_time`. |
| Active | Ended | Anyone | `t >= end_time`, minimum met. |
| Active | Cancelled | Anyone | More than 30 days past end time (settlement-authority timeout). |
| Ended | Cancelled | Anyone | More than 30 days past end time and no results submitted. |
| Ended | ResultsSubmitted | Authority | `t >= end_time`; winners valid; results hash 32 bytes. |
| ResultsSubmitted | ResultsSubmitted | Authority | Correction only while `t < dispute_until`; the deadline cannot be extended. |
| ResultsSubmitted | Settled | Anyone | `t >= dispute_until`; all accounted deposits and sponsors spent; payouts exact. |
| Settled | — | — | Terminal. |
| Cancelled | — | — | Terminal. |

## 5. Transactions

### 5.1 Create

- Inputs: the one-shot seed UTxO (plus fee inputs).
- Mint: exactly `1` `STATE`.
- Output: state UTxO at the script address with `status = Created`, zero
  counters and the complete configuration.
- Checks: seed spent, configuration valid at the transaction's lower time
  bound, organiser authorized, state NFT only in the state output, minimum
  state ADA.

### 5.2 Open registration

- Spend the state UTxO and recreate it with `status = RegistrationOpen`.
- Organiser signature; before registration deadline; no mint.

### 5.3 Register

- Spend the state UTxO and recreate it.
- Mint exactly one participation receipt whose asset name is the participant's
  verification key hash.
- Create a deposit UTxO at the script address:
  - value: exactly `entry_fee` lovelace + `1` receipt,
  - datum: `ParticipantDeposit { participant, amount: entry_fee }`.
- Checks: status `RegistrationOpen`, before deadline, below maximum,
  participant not already registered, participant signature, exact fee,
  state count/list/total updated consistently.
- Registration is serialized by the single state UTxO. This is the main
  throughput trade-off (see §9).

### 5.4 Sponsor

- Spend/recreate the state UTxO, adding `amount` to `sponsor_total`.
- Mint exactly one sponsor receipt.
- Create a sponsor UTxO at the script address:
  - value: exactly `amount` lovelace + `1` sponsor receipt,
  - datum: `SponsorDeposit { sponsor, amount }`.
- Checks: status `Created`, `RegistrationOpen` or `Active`; before `end_time`;
  sponsor signature; amount at least 2 ADA; receipt name has the `SPONSOR`
  prefix and a nonce.

### 5.5 Activate / End

- `Activate`: after `start_time`, before `end_time`, minimum participants met.
- `End`: after `end_time`, minimum participants met; allowed from `Active` or
  directly from `RegistrationOpen`.

### 5.6 Submit results

- Input: state UTxO in `Ended` (or `ResultsSubmitted` for a correction).
- Checks:
  - `t >= end_time`;
  - settlement authority authorized;
  - `results_hash` is exactly 32 bytes;
  - participant count still meets the minimum;
  - winner count equals the payout share count;
  - winners are unique registered participants;
  - each winner amount equals the deterministic payout calculation over
    `total_entries + sponsor_total`;
  - every payout is at least 1 ADA;
  - on a correction, `t < dispute_until` and the original dispute deadline is
    preserved.
- Output: state with `status = ResultsSubmitted`, `winners`, `platform_fee`,
  `dispute_until = now + config.dispute_window`, and the results hash.

### 5.7 Settle

Settlement is permissionless after the dispute window. A single transaction
spends the state UTxO, every accounted deposit and every accounted sponsor UTxO,
burns all receipts, and pays:

- each winner exactly their stored amount;
- the platform receiver exactly the stored platform fee (if non-zero);
- the state UTxO back to the script with `status = Settled`.

Checks:

- state is `ResultsSubmitted` and `t >= dispute_until`;
- deposit count equals the participant count;
- deposit total equals `total_entries`;
- every registered participant has exactly one deposit input;
- sponsor input total equals `sponsor_total`;
- sponsor input count equals the number of burned sponsor receipts;
- every input at the script address that participates in accounting carries
  the correct receipt token, so forged datums are ignored;
- the sum of winner + platform outputs equals the pool total;
- the state output preserves the state NFT and state ADA;
- payout output indices point to the exact winner/platform addresses and
  amounts.

The settlement transaction consolidates the pool once. Registration deposits
are separate, so they do not contend with each other; settlement is the only
transaction that touches all of them.

### 5.8 Cancel and refund

Cancellation is allowed only when:

- the organiser cancels a `Created` tournament; or
- an empty `RegistrationOpen` tournament is cancelled by the organiser before
  `start_time`; or
- registration closed with fewer than `min_participants`; or
- more than 30 days have passed since `end_time` without results, for
  `RegistrationOpen`, `Active` or `Ended`.

A cancelled tournament cannot be reactivated or settled.

A participant refund spends one deposit UTxO, references the cancelled state
UTxO, burns the participation receipt, and pays exactly the entry fee to the
participant's key. The participant must sign. A sponsor refund does the same
with the sponsor's receipt token; the sponsor must sign.

Refunds are impossible while the tournament is `RegistrationOpen` (with enough
participants), `Active`, `Ended`, `ResultsSubmitted` or `Settled`.

## 6. Payout calculation

Let:

- `gross = total_entries + sponsor_total`
- `raw_fee = floor(gross * platform_fee_bps / 10_000)`
- `platform_fee = raw_fee` if `raw_fee >= 1 ADA`, else `0` (dust waiver)
- `net = gross - platform_fee`
- for each share `s`: `raw_i = floor(net * s / 10_000)`
- `remainder = net - sum(raw_i)`
- first place receives `raw_0 + remainder`.

This guarantees `sum(winner_amounts) + platform_fee == gross` exactly. The
minimum payout and platform-fee waiver keep every produced output above the
ledger's minimum UTxO size. The creation validator checks that, at the minimum
participant count, every configured prize is at least 1 ADA.

The contract caps the platform fee at 10% and requires the payout shares to be
either one 100% share or three positive shares summing to 100%. A top-three
configuration requires at least three participants.

## 7. Trust model

### 7.1 What is trustless

- Entry fees are locked in script-guarded UTxOs; the organiser cannot withdraw
  them.
- Entry amount, duplicate registration, registration deadline, participant
  limits, sponsor accounting, payout configuration and the total payout are
  checked on-chain.
- Settlement cannot pay more than the accounted pool, cannot pay an
  unregistered winner, cannot run twice, and cannot run before the dispute
  window.
- Refunds cannot drain a successfully started tournament.
- The platform fee and payout split are fixed at creation.

### 7.2 What is trusted

- **Rankings are off-chain.** The settlement authority attests to the final
  order and a results hash. The contract does not verify the trading strategy
  or recompute portfolio values. A malicious authority could submit a
  different ranking among the registered participants; it cannot redirect
  funds outside the configured split or pay a non-participant.
- **Market data is off-chain.** CoinGecko prices are stored with source,
  timestamp, response hash and snapshot id. The UI blocks trading and
  settlement when data is stale rather than substituting a price.
- **Dispute resolution is off-chain.** The dispute window lets the authority
  correct a result, but there is no on-chain arbitration. The timeout
  cancellation is the safety valve if the authority disappears.
- **Private tournaments are app-level.** The invite code controls discovery in
  the UI; the script address is public on-chain. This is documented as an MVP
  limitation.

## 8. Security invariants

1. Exactly one state NFT exists per script instance; the seed UTxO is spent
   once.
2. The state UTxO carries exactly the state NFT and no other tokens.
3. A registration adds exactly one participant, one deposit and one receipt.
4. A participant cannot register twice; the participant list is checked.
5. A deposit cannot be refunded unless the state is `Cancelled`.
6. A deposit/sponsor receipt cannot be burned without spending the matching
   UTxO.
7. Settlement requires every accounted deposit and sponsor, and exactly the
   configured payout.
8. Winner amounts are recomputed from the on-chain totals, not trusted from
   the redeemer.
9. The dispute deadline cannot be extended by a correction.
10. A settled or cancelled tournament cannot transition again.
11. Forged ADA-only UTxOs with deposit/sponsor datums are ignored because
    accounting requires the receipt token.

## 9. UTxO architecture and scaling

### Why not one shared pool UTxO?

A single pool UTxO spent on every registration would serialize all joins and
make each join compete for the same input. Instead:

- one state UTxO (the only serialization point, touched by registration,
  sponsorship and state transitions);
- one deposit UTxO per participant;
- one sponsor UTxO per contribution.

Deposits and sponsors are independent. Settlement is a single one-time
transaction that consumes them all; it is the only point of contention, and it
happens once after the competition.

### Registration contention

Registration still spends the state UTxO because the protocol needs an
authoritative participant registry and count. This is acceptable for the MVP
(max 100 participants). A production version could shard registration by seat
tokens or store a Merkle root of participants updated in batches, at the cost
of more complex proofs and a different duplicate-prevention design.

### State datum size

The state datum stores the participant key hashes and configuration. Each
registration adds 28 bytes plus CBOR overhead, and the off-chain builder adds
0.5 ADA to the state output to cover the growing minimum UTxO. The maximum of
100 participants bounds the datum. Settlement does not add participants, so the
state output can preserve its ADA.

## 10. ContractsLibrary usage

The project depends on `input-output-hk/contracts-library-aiken` v0.2.0 and
uses `contracts_library/authorization.is_authorized` for the organiser and
settlement-authority checks. This is the library's pluggable authorization
primitive, which supports both verification keys and script credentials
(withdraw-0). The library is a pre-release and has not been audited; that is
documented here and in the README.

The library's Settings and Smart Wallet contracts were investigated but are
not used: Settings manages a single configuration UTxO with a propose/apply
delay, and Smart Wallet is a treasury/withdrawal policy. Neither solves the
tournament escrow problem, and forcing them in would add a second trust surface.
The Cardano Foundation escrow/payment-splitter examples informed the payout
patterns but were not reused as-is; the tournament-specific state machine and
receipt accounting are custom validators.

## 11. Off-chain components

- **MeshJS 2.0** transaction builders in `off-chain/src/contract.ts`:
  create/open/register/sponsor/activate/end/submit/settle/cancel/refund.
- **Next.js app** in `web/`: tournaments, wallet actions, virtual trading,
  leaderboard, create flow and transaction history.
- **SQLite** for metadata, portfolios, trades and price snapshots. The database
  is not the source of truth for locked funds; chain state is read through the
  provider and settlement uses the on-chain snapshot.
- **CoinGecko** `simple/price` for spot prices and `market_chart` for the 24h
  chart. Trades store the exact snapshot id used.

## 12. Out of scope / limitations

- No multi-currency entries (ADA only).
- No on-chain trading engine or trustless oracle.
- No on-chain dispute arbitration.
- No partial settlement; settlement is all-or-nothing.
- No upgradeability; a new tournament is a new script instance.
- The UI is preprod-oriented and needs a Blockfrost project id for chain reads.
- Contracts are unaudited and should not hold mainnet value.
