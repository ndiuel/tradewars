import { recordTransaction, updateTournamentStatus } from "../lib/tournaments";

import { loadDemoContext, waitForTx, walletFor } from "./preprod-lib";

/**
 * Opens registration for a tournament created outside these scripts, e.g. from
 * the browser. Pass the seed UTxO that created it:
 *   npx tsx scripts/preprod-open.ts <seedTxHash> [outputIndex]
 */
async function main() {
  const [txHash, index] = process.argv.slice(2);
  if (!txHash) {
    throw new Error("Pass the create transaction hash as the seed");
  }
  const seed = { txHash, outputIndex: Number(index ?? 0) };
  const context = await loadDemoContext();
  const organiser = await walletFor(context, "organiser");
  const scripts = organiser.contract.getScripts(seed);
  let state = await organiser.contract.fetchState(scripts);
  console.log("id:     ", scripts.policyId);
  console.log("address:", scripts.address);
  console.log("status: ", state.state.status);

  if (state.state.status === "created") {
    const opened = await organiser.contract.open(scripts, state);
    await opened.sign();
    await opened.submit();
    console.log("open tx:", opened.txHash);
    await waitForTx(context, opened.txHash);
    state = await organiser.contract.fetchState(scripts);
    recordTransaction({
      pkh: organiser.pkh,
      tournamentId: scripts.policyId,
      kind: "open",
      txHash: opened.txHash,
    });
    updateTournamentStatus(scripts.policyId, state.state.status, state.state);
  }

  console.log("final:  ", state.state.status);
  console.log("deadline:", new Date(state.state.config.registrationDeadline).toISOString());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
