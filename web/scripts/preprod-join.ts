import { ensureParticipant, recordTransaction } from "../lib/tournaments";
import {
  loadDemoContext,
  readDemo,
  waitForTx,
  walletFor,
} from "./preprod-lib";

type Demo = {
  id: string;
  scripts: {
    script: string;
    policyId: string;
    address: string;
    stateUnit: string;
  };
  config: { name: string };
};

async function main() {
  const context = await loadDemoContext();
  const demo = readDemo<Demo>();
  for (const name of ["organiser", "player2", "player3"] as const) {
    const player = await walletFor(context, name);
    const state = await player.contract.fetchState(demo.scripts);
    if (state.state.participants.includes(player.pkh)) {
      console.log(`${name} already registered`);
      continue;
    }
    console.log(`Registering ${name} (${player.pkh})…`);
    const built = await player.contract.register(demo.scripts, state, player.pkh);
    await built.sign();
    await built.submit();
    console.log(`${name} tx: ${built.txHash}`);
    await waitForTx(context, built.txHash);
    ensureParticipant(demo.id, player.pkh, player.changeAddress, built.txHash);
    recordTransaction({
      pkh: player.pkh,
      tournamentId: demo.id,
      kind: "register",
      txHash: built.txHash,
    });
  }
  const final = await walletFor(context, "organiser").then((wallet) =>
    wallet.contract.fetchState(demo.scripts),
  );
  console.log(`Registered: ${final.state.participantCount}/3`);
  console.log(`Entry total: ${final.state.totalEntries} lovelace`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
