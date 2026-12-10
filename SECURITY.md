# Security

TradeWars is an unaudited hackathon MVP. Do not use mainnet value.

## Scope

- On-chain: `on-chain/validators/tournament.ak` and
  `on-chain/lib/tournament/{types,math}.ak`.
- Off-chain: `off-chain/src/contract.ts` transaction builders.
- Web: `web/lib/*` trading, pricing, leaderboard and settlement preparation.

The generated gift-card example has been removed.

## Security model

### On-chain invariants

1. One state NFT per parameterised script instance; the seed UTxO is spent
   exactly once.
2. The state UTxO carries exactly the state NFT and no other token.
3. Registration adds exactly one participant, one deposit and one participation
   receipt; duplicate registration is rejected by the participant list.
4. A deposit or sponsor receipt cannot be burned without spending the matching
   UTxO.
5. A deposit can only be refunded when the state is `Cancelled`.
6. Settlement requires every accounted deposit and sponsor, burns all receipts,
   and pays exactly the configured winners + platform fee.
7. Winner amounts are recomputed by the validator from on-chain totals, not
   trusted from the redeemer.
8. A correction cannot extend the dispute deadline.
9. A settled or cancelled tournament cannot transition again.
10. Forged ADA-only UTxOs with a copied deposit/sponsor datum are ignored
    because accounting requires the receipt token.

### Trusted components

- The settlement authority attests to the ranking and results hash. The
  contract verifies the winner set and payout math, not the trading strategy.
- CoinGecko is the market-data source. The app stores source, timestamp,
  response hash and snapshot id, and blocks trading/settlement on stale data.
- Disputes are resolved off-chain by authority correction inside the dispute
  window. A 30-day timeout allows cancellation and refunds if the authority
  disappears.
- Private tournaments are an app-level invite code. The script address remains
  public on-chain.

## Threat model

| Threat | Mitigation | Test |
|---|---|---|
| Wrong entry amount | Deposit value and datum must equal `entry_fee` | `register_fails_wrong_fee` |
| Duplicate registration | Participant list check | `register_fails_duplicate` |
| Registration after deadline | Lower time bound checked | `register_fails_after_deadline` |
| Exceeding participant cap | Count < max checked | `register_fails_at_max_capacity` |
| Invalid config | Creation config validation | `create_fails_with_invalid_config`, `create_fails_with_payout_not_summing_to_100` |
| Unauthorised prize withdrawal | Settlement requires authority, state, winners, exact payouts | `submit_fails_unauthorized_signer` |
| Settlement before end | Time check | `submit_fails_before_end` |
| Duplicate settlement | State must be `ResultsSubmitted` | `settle_fails_when_already_settled` |
| Non-participant winner | Participant registry check | `submit_fails_non_participant` |
| Wrong payout amount | Recomputed from on-chain totals | `submit_fails_wrong_payout_amount` |
| Payout exceeds pool | Exact output total check | `settle_fails_missing_deposit` |
| Premature settlement | Dispute window check | `settle_fails_before_dispute_window` |
| Unauthorised refund | State must be `Cancelled`; participant signature | `refund_fails_when_not_cancelled`, `refund_fails_wrong_signer` |
| Refund without burning receipt | Mint handler requires matching input | `refund_fails_without_burning_receipt` |
| Bad cancellation | Only failed minimum / timeout / empty | `cancel_above_minimum_fails`, `cancel_created_requires_organiser` |
| Forged sponsor accounting | Sponsor receipt token required | `sponsor_fails_without_receipt` |
| Sponsor after end | Time check | `sponsor_fails_after_end` |
| Missing seed / duplicate instance | One-shot seed check | `create_fails_without_seed` |

Run:

```bash
just test-on-chain
just test-off-chain
```

## Known limitations and residual risks

1. **Off-chain ranking trust.** A malicious settlement authority can choose a
   different order among registered participants. It cannot pay a
   non-participant or exceed the configured split. A future version could use a
   commit-reveal scheme, an oracle, or an on-chain verification of a Merkle
   root of trades.
2. **Settlement size.** Settlement is one transaction over all deposits. With
   the MVP cap of 100 participants this may approach transaction size or
   execution limits. The protocol should move to batched claims or a Merkle
   accumulator for larger fields.
3. **Registration contention.** Registration spends the single state UTxO, so
   joins are sequential. This is a deliberate simplicity/correctness trade-off.
4. **State UTxO growth.** The state stores participant key hashes. The
   off-chain builder adds 0.5 ADA per registration to cover the growing minimum
   UTxO; a very large field may still need a higher state deposit.
5. **Market data.** CoinGecko can be unavailable or rate-limited. The app fails
   closed rather than inventing a price, but a determined operator could trade
   around a short outage.
6. **Private tournaments.** Invite codes are not enforced cryptographically.
7. **Social actions are not signature-authenticated.** Profiles, follows and
   comments are keyed to the wallet's payment key hash by the UI, but the MVP
   API accepts a pkh in the request. They never move funds; do not treat social
   identity as stronger than a display name.
8. **Sponsor refunds.** A sponsor must sign a refund after cancellation; lost
   keys lock the contribution.
9. **Contract library.** `contracts-library-aiken` v0.2.0 is pre-release and
   unaudited.
10. **No mainnet deployment.** Preprod only.

## Operational security

- Never commit a mnemonic, Blockfrost key or CoinGecko key.
- Use a dedicated preprod wallet with only test funds.
- Treat the Blockfrost project id as rate-limited infrastructure.
- Verify the policy id and script address shown by the app against the on-chain
  transaction before joining a tournament.
- The database is not authoritative for locked funds. Settlement reads the
  chain snapshot.

## Reporting

This is a hackathon project. Open an issue in the repository with a minimal
reproduction, affected commit, and expected/actual behavior. Do not test against
mainnet or other people’s funds.
