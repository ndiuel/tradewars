# Protocol specification

This folder holds the human-readable specification of TradeWars: what the
protocol does, how the scripts behave, and why the money rules are safe. Nothing
here is executed or built.

Use it to design a change before writing validators, and to review changes
against. If the code and the spec disagree, one of them is wrong.

## Documents

- [`tournament.md`](tournament.md): the tournament lifecycle, UTxO model,
  validator rules, payout math, state machine, trust assumptions and security
  invariants.

The generated gift-card example has been replaced by the tournament protocol.
