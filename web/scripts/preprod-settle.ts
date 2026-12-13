import { createHash } from "node:crypto";

import {
  computePayouts,
  type Winner,
} from "cardano-tournament-protocol-off-chain";

import { db } from "../lib/db";
import { computeLeaderboard } from "../lib/portfolio";
import { freezeTournamentPrices } from "../lib/prices";
import { recordActivity } from "../lib/social";
import { recordTransaction, updateTournamentStatus } from "../lib/tournaments";
import {
  loadDemoContext,
  readDemo,
  waitForTx,
  waitUntil,
  walletFor,
} from "./preprod-lib";

type Demo = {
  id: string;
  scripts: any;
  endTime: number;
};

async function main() {
  const context = await loadDemoContext();
  const demo = readDemo<Demo>();
  await waitUntil(demo.endTime + 120_000, "end time + chain buffer");

  const organiser = await walletFor(context, "organiser");
  let state = await organiser.contract.fetchState(demo.scripts);
  console.log(`Status: ${state.state.status}`);

  if (state.state.status !== "ended") {
    console.log("Ending tournament…");
    const ended = await organiser.contract.end(demo.scripts, state);
    await ended.sign();
    await ended.submit();
    console.log(`end tx: ${ended.txHash}`);
    await waitForTx(context, ended.txHash);
    state = await organiser.contract.fetchState(demo.scripts);
    updateTournamentStatus(demo.id, "ended", state.state);
    recordTransaction({
      pkh: organiser.pkh,
      tournamentId: demo.id,
      kind: "end",
      txHash: ended.txHash,
    });
  }

  console.log("Freezing prices and computing winners…");
  const prices = await freezeTournamentPrices(demo.id);
  const entries = computeLeaderboard(demo.id, prices);
  if (entries.length < 3) throw new Error("Not enough leaderboard entries");
  const total = state.state.totalEntries + state.state.sponsorTotal;
  const { amounts, platformFee } = computePayouts(total, state.state.config);
  const winners: Winner[] = entries.slice(0, amounts.length).map((entry, index) => ({
    participant: entry.pkh,
    amount: amounts[index]!,
  }));
  const resultsHash = createHash("sha256")
    .update(
      JSON.stringify({
        tournamentId: demo.id,
        prices,
        entries: entries.map((entry) => ({
          pkh: entry.pkh,
          returnPct: entry.returnPct,
          portfolioCents: entry.portfolioCents,
          cashCents: entry.cashCents,
        })),
      }),
    )
    .digest("hex");

  db.prepare(
    `INSERT INTO settlements (tournament_id, winners_json, results_hash, status)
     VALUES (?, ?, ?, 'pending')`,
  ).run(
    demo.id,
    JSON.stringify(
      winners.map((winner, index) => ({
        ...winner,
        amount: winner.amount.toString(),
        rank: index + 1,
      })),
    ),
    resultsHash,
  );

  console.log("Submitting results…");
  const submitted = await organiser.contract.submitResults(
    demo.scripts,
    state,
    winners,
    resultsHash,
  );
  await submitted.sign();
  await submitted.submit();
  console.log(`submit tx: ${submitted.txHash}`);
  await waitForTx(context, submitted.txHash);
  state = await organiser.contract.fetchState(demo.scripts);
  updateTournamentStatus(demo.id, "results_submitted", state.state);
  recordTransaction({
    pkh: organiser.pkh,
    tournamentId: demo.id,
    kind: "submit-results",
    txHash: submitted.txHash,
  });

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]!;
    recordActivity({
      pkh: entry.pkh,
      tournamentId: demo.id,
      kind: "result",
      message: `finished #${index + 1} in the Preprod Cup with ${entry.returnPct.toFixed(2)}%`,
    });
  }

  await waitUntil(state.state.disputeUntil + 150_000, "dispute window + chain buffer");

  console.log("Settling prize pool…");
  const snapshot = await organiser.contract.snapshot(demo.scripts);
  const settled = await organiser.contract.settle(snapshot);
  await settled.sign();
  await settled.submit();
  console.log(`settle tx: ${settled.txHash}`);
  await waitForTx(context, settled.txHash);

  const final = await organiser.contract.fetchState(demo.scripts);
  updateTournamentStatus(demo.id, "settled", final.state);
  db.prepare(
    `UPDATE settlements SET status = 'paid', tx_hash = ?
     WHERE id = (SELECT id FROM settlements WHERE tournament_id = ? ORDER BY id DESC LIMIT 1)`,
  ).run(settled.txHash, demo.id);
  recordTransaction({
    pkh: organiser.pkh,
    tournamentId: demo.id,
    kind: "settle",
    txHash: settled.txHash,
  });

  console.log("");
  console.log("FINAL");
  console.log("status:  ", final.state.status);
  console.log("prize:   ", total.toString(), "lovelace");
  console.log("platform:", platformFee.toString(), "lovelace");
  console.log("winners:");
  for (let index = 0; index < winners.length; index += 1) {
    console.log(
      `  #${index + 1} ${winners[index]!.participant} — ${winners[index]!.amount} lovelace (${entries[index]!.returnPct.toFixed(2)}%)`,
    );
  }
  console.log("create:  ", readDemo<{ txs: { create: string } }>().txs.create);
  console.log("open:    ", readDemo<{ txs: { open: string } }>().txs.open);
  console.log("end:     ", "see above");
  console.log("submit:  ", submitted.txHash);
  console.log("settle:  ", settled.txHash);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
