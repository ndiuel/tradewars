# AGENTS.md — TradeWars (cardano-tournament-protocol)

TradeWars is a Cardano-native tournament and prize-pool protocol generated with
[`cardano-init`](https://github.com/input-output-hk/cardano-init). Components
compose through the shared **CIP-57 blueprint** and the root **`.env`** seam.

## Stack

| Role | Tool | Language | Directory |
|------|------|----------|-----------|
| On-chain | Aiken 1.1.24 + ContractsLibrary authorization | Aiken | `on-chain/` |
| Off-chain | MeshJS 2.0.1 | TypeScript | `off-chain/` |
| Devnet | Yaci DevKit | TypeScript / shell | `devnet/` |
| Web app | Next.js 15, React 19, Tailwind, SQLite | TypeScript | `web/` |

## Golden rules

1. **Blueprint is the on-chain → off-chain contract.** `on-chain/just build`
   writes `on-chain/plutus.json` and copies it to `blueprint/plutus.json`.
   Consumers read that file; never reach into validator source for script bytes.
2. **`plutus.json` may be absent.** Consumers degrade gracefully.
3. **`.env` is the connection seam.** A local devnet writes `INDEXER_URL` and
   `YACI_ADMIN_URL`; otherwise consumers use the public provider key.
4. **Every component is standalone.** Each `Justfile` exposes `build`, `test`,
   `clean`; `dev` is optional and per-component.
5. **Components do not import each other's source.** The web app imports the
   built off-chain package and reads the shared env.
6. **Spec is the source of intent.** Read `spec/tournament.md` before changing a
   validator or transaction, and update it in the same change.

## Layout

```
cardano-tournament-protocol/
├── on-chain/
│   ├── lib/tournament/{types,math}.ak
│   └── validators/tournament.ak
├── off-chain/
│   └── src/{contract,node,cli}.ts
├── web/
│   ├── app/                 # Next.js routes
│   ├── components/
│   ├── lib/                 # SQLite, CoinGecko, portfolios, leaderboard
│   └── scripts/seed-demo.ts # UI-only fake data; not chain data
├── devnet/
├── blueprint/
├── spec/tournament.md
├── SECURITY.md
└── README.md
```

## Commands

```bash
just build        # Aiken + blueprint + MeshJS library + Next.js
just test         # Aiken tests + off-chain unit tests + web typecheck + devnet smoke
just test-on-chain
just test-off-chain
just test-web
just test-integration   # requires Yaci DevKit / Docker
```

Long-running modes:

```bash
just -f devnet/Justfile dev       # persistent Yaci devnet, writes .env
just -f web/Justfile dev          # Next.js app
just -f off-chain/Justfile dev    # CLI status
```

## Protocol notes

- One parameterised script instance per tournament. The script hash is the
  tournament id, state-NFT policy id and the address of the state, deposits and
  sponsor UTxOs.
- `seat accounting`: one state UTxO, one deposit per participant, one UTxO per
  sponsor. Registration serializes on the state UTxO; settlement is one
  all-or-nothing transaction.
- Participation and sponsor receipts are unforgeable accounting markers.
- Authorization is delegated to `contracts_library/authorization`.
- Rankings are computed off-chain and attested by the settlement authority.
  The contract enforces the winner set and payout math, not the strategy.
- Prices come from CoinGecko. Never substitute a stale or missing price.

## Cardano knowledge

Consult [cardano-dev-skills](https://github.com/cardano-foundation/cardano-dev-skills)
for Cardano-specific work. Most relevant: `write-validator`,
`review-contract`, `build-transaction`, `debug-transaction`, `connect-wallet`,
`setup-devnet`, `query-chain`.
