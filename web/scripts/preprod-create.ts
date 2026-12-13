import type { TournamentConfig } from "cardano-tournament-protocol-off-chain";

import {
  createTournament as insertTournamentRecord,
  recordTransaction,
  updateTournamentStatus,
} from "../lib/tournaments";
import {
  loadDemoContext,
  walletFor,
  waitForTx,
  writeDemo,
} from "./preprod-lib";

async function main() {
  const context = await loadDemoContext();
  const organiser = await walletFor(context, "organiser");
  const now = Date.now();
  const registrationDeadline = now + 20 * 60_000;
  const startTime = now + 21 * 60_000;
  const endTime = now + 60 * 60_000;

  const config: TournamentConfig = {
    organiser: { type: "vkey", hash: organiser.pkh },
    settlementAuthority: { type: "vkey", hash: organiser.pkh },
    platformReceiver: { type: "vkey", hash: organiser.pkh },
    name: "TradeWars Trading Test",
    entryFee: 5_000_000n,
    minParticipants: 3,
    maxParticipants: 10,
    registrationDeadline,
    startTime,
    endTime,
    initialBalance: 1_000_000,
    platformFeeBps: 200,
    payout: { shares: [6_000, 2_500, 1_500] },
    disputeWindow: 60_000,
  };

  console.log("Picking seed UTxO…");
  const seed = await organiser.contract.pickSeedUtxo();
  console.log(`Seed: ${seed.txHash}#${seed.outputIndex}`);

  console.log("Creating tournament…");
  const created = await organiser.contract.createTournament(config, seed, 8_000_000n);
  await created.built.sign();
  await created.built.submit();
  console.log(`create tx: ${created.built.txHash}`);
  await waitForTx(context, created.built.txHash);

  console.log("Fetching state UTxO…");
  const state = await organiser.contract.fetchState(created.scripts);

  console.log("Opening registration…");
  const opened = await organiser.contract.open(created.scripts, state);
  await opened.sign();
  await opened.submit();
  console.log(`open tx: ${opened.txHash}`);
  await waitForTx(context, opened.txHash);

  const openedState = await organiser.contract.fetchState(created.scripts);
  insertTournamentRecord({
    id: created.scripts.policyId,
    seedTxHash: seed.txHash,
    seedOutputIndex: seed.outputIndex,
    scriptAddress: created.scripts.address,
    name: config.name,
    description:
      "TradeWars Preprod Cup — a real on-chain prize-pool tournament with three funded wallets and live CoinGecko prices.",
    visibility: "public",
    organiserAddress: organiser.changeAddress,
    organiserPkh: organiser.pkh,
    settlementAuthorityPkh: organiser.pkh,
    platformReceiverPkh: organiser.pkh,
    entryFeeLovelace: config.entryFee,
    minParticipants: config.minParticipants,
    maxParticipants: config.maxParticipants,
    registrationDeadline,
    startTime,
    endTime,
    initialBalanceCents: config.initialBalance,
    platformFeeBps: config.platformFeeBps,
    payoutShares: config.payout.shares,
    disputeWindow: config.disputeWindow,
  });
  updateTournamentStatus(created.scripts.policyId, "registration_open", openedState.state);
  recordTransaction({
    pkh: organiser.pkh,
    tournamentId: created.scripts.policyId,
    kind: "create",
    txHash: created.built.txHash,
  });
  recordTransaction({
    pkh: organiser.pkh,
    tournamentId: created.scripts.policyId,
    kind: "open",
    txHash: opened.txHash,
  });

  writeDemo({
    id: created.scripts.policyId,
    seed: {
      txHash: seed.txHash,
      outputIndex: seed.outputIndex,
    },
    scripts: created.scripts,
    config,
    registrationDeadline,
    startTime,
    endTime,
    txs: {
      create: created.built.txHash,
      open: opened.txHash,
    },
  });

  console.log("");
  console.log("Tournament:", created.scripts.policyId);
  console.log("Script:    ", created.scripts.address);
  console.log("Create:    ", created.built.txHash);
  console.log("Open:      ", opened.txHash);
  console.log("Registration closes in 5 minutes; start in 6.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
