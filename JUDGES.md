# For judges

Two paths: browse it in ~3 minutes with no keys, or drive the full lifecycle with
a funded Preprod wallet (~15 minutes). Both were verified from a fresh clone.

## Fast path — build and browse (no API keys)

```bash
git clone https://github.com/ndiuel/tradewars.git
cd tradewars/web
npm install
npm run dev
```

Open <http://localhost:3000>.

- `npm run dev` (and `npm run build`) first builds the off-chain TypeScript
  library in `../off-chain`. The repository does not commit `dist/`, so this step
  is required and automatic — do not run the app from a half-installed clone.
- A snapshot database is committed at `web/data/tradewars.db`, so tournaments,
  leaderboards, polls and the feed render immediately with no Blockfrost or
  CoinGecko key.
- Without keys, live prices and wallet transactions are unavailable. The UI says
  so instead of failing silently.

Production-style demo (faster first paint):

```bash
npm run build
npx next start -p 3000
```

## Full path — real chain actions

1. Create a free **Preprod** Blockfrost project and copy the project id.
2. `cp web/.env.example web/.env.local` and fill in:

   ```env
   NEXT_PUBLIC_CARDANO_NETWORK=preprod
   NEXT_PUBLIC_BLOCKFROST_PROJECT_ID=preprod...
   BLOCKFROST_API_KEY=preprod...
   # Optional, for Demeter/custom endpoints:
   NEXT_PUBLIC_BLOCKFROST_ENDPOINT=
   BLOCKFROST_ENDPOINT=
   # Optional; public CoinGecko works with limits:
   COINGECKO_API_KEY=
   COINGECKO_API_BASE=
   ```

   Restart the app after editing `NEXT_PUBLIC_*` values.
3. Fund a CIP-30 wallet (Lace tested) on **Preprod** from
   <https://faucet.preprod.world.dev.cardano.org> — 10,000 tADA is plenty.
4. Connect at `/create`, create a tournament, open registration, join from a
   second wallet, activate at the start time, trade, then end/submit/settle.
   The same flow is scriptable from `web/scripts/` (`npm run preprod:*`).

The app refuses a wallet on the wrong network, and every transaction shows the
node's real rejection reason if the ledger refuses it.

## Tests

| Command | Needs | Runs |
|---|---|---|
| `just test-on-chain` | Aiken 1.1.24 | 44 validator checks |
| `just test-off-chain` | Node 22 | 4 MeshJS builder tests |
| `just test-web` | Node 22 | TypeScript typecheck |
| `just test` | + Docker/Yaci DevKit | all of the above plus the devnet integration test |

If Docker is not available, use the three component commands — they cover the
contract, the transaction builders and the app.

## Recorded Preprod run

A full tournament settled on Preprod on 13 December 2026 (30 tADA pool, paid
18 / 7.5 / 4.5 tADA). The README's **Verified values** table lists the policy id,
script address, seed and every transaction hash; each hash resolves on
<https://preprod.cardanoscan.io>.

The committed database snapshot also contains that settled tournament and a
later live trading test, so the leaderboard and trade history are inspectable
without a chain connection.

## Known quirks

- `next dev` compiles each route on first visit (5–13 s). Use the production
  build for demos.
- A CIP-30 handle dies when the extension reloads or the dev server hot-reloads;
  the app re-enables the wallet automatically. If an action still complains,
  refresh once.
- Preprod blocks trail wall clock by up to a minute. Transaction validity is
  anchored to the latest block for this reason; the scripts also wait a buffer
  before each deadline.
- The trade page requires a live window (`active`) and a registered participant.
- The dispute window is fixed in each tournament's immutable config, so a
  settlement cannot be accelerated after results are submitted.
