import { recordTransaction, updateTournamentStatus } from "../lib/tournaments";

import {
  loadDemoContext,
  readDemo,
  waitForTx,
  waitUntil,
  walletFor,
} from "./preprod-lib";

type Demo = { id: string; scripts: any; startTime: number; endTime: number };

/** Activates trading after the start time, without placing demo trades. */
async function main() {
  const context = await loadDemoContext();
  const demo = readDemo<Demo>();
  await waitUntil(demo.startTime + 120_000, "trading start + chain buffer");

  const organiser = await walletFor(context, "organiser");
  let state = await organiser.contract.fetchState(demo.scripts);
  console.log("status:", state.state.status);

  if (state.state.status === "registration_open") {
    const activated = await organiser.contract.activate(demo.scripts, state);
    await activated.sign();
    await activated.submit();
    console.log("activate tx:", activated.txHash);
    await waitForTx(context, activated.txHash);
    state = await organiser.contract.fetchState(demo.scripts);
    recordTransaction({
      pkh: organiser.pkh,
      tournamentId: demo.id,
      kind: "activate",
      txHash: activated.txHash,
    });
    updateTournamentStatus(demo.id, state.state.status, state.state);
  }

  console.log("final:", state.state.status);
  console.log("id:   ", demo.id);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
