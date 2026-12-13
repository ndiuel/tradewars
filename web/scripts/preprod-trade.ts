import { executeTrade } from "../lib/portfolio";
import { recordActivity } from "../lib/social";
import { updateTournamentStatus } from "../lib/tournaments";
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
  startTime: number;
  endTime: number;
};

async function main() {
  const context = await loadDemoContext();
  const demo = readDemo<Demo>();
  await waitUntil(demo.startTime + 120_000, "trading start + chain buffer");

  const organiser = await walletFor(context, "organiser");
  let state = await organiser.contract.fetchState(demo.scripts);
  if (state.state.status === "registration_open") {
    console.log("Activating trading…");
    const activated = await organiser.contract.activate(demo.scripts, state);
    await activated.sign();
    await activated.submit();
    console.log(`activate tx: ${activated.txHash}`);
    await waitForTx(context, activated.txHash);
    state = await organiser.contract.fetchState(demo.scripts);
  }
  updateTournamentStatus(demo.id, "active", state.state);
  console.log(`State: ${state.state.status}; participants: ${state.state.participantCount}`);

  const trades: {
    name: "organiser" | "player2" | "player3";
    assetId: string;
    amountCents: number;
  }[] = [
    { name: "organiser", assetId: "btc", amountCents: 400_000 },
    { name: "organiser", assetId: "eth", amountCents: 200_000 },
    { name: "player2", assetId: "sol", amountCents: 700_000 },
    { name: "player3", assetId: "ada", amountCents: 800_000 },
  ];

  for (const trade of trades) {
    const player = await walletFor(context, trade.name);
    const result = await executeTrade({
      tournamentId: demo.id,
      pkh: player.pkh,
      assetId: trade.assetId,
      side: "buy",
      amountCents: trade.amountCents,
    });
    console.log(
      `${trade.name} bought ${result.quantity.toFixed(4)} ${trade.assetId.toUpperCase()} for $${(trade.amountCents / 100).toFixed(2)}`,
    );
    recordActivity({
      pkh: player.pkh,
      tournamentId: demo.id,
      kind: "trade",
      message: `bought ${result.quantity.toFixed(4)} ${trade.assetId.toUpperCase()} in the Preprod Cup`,
    });
  }

  console.log("Trades complete. Waiting for the end time before settlement.");
  console.log(`End: ${new Date(demo.endTime).toISOString()}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
