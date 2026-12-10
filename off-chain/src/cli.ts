import { resolvePaymentKeyHash } from "@meshsdk/core";

import {
  computePayouts,
  hasBundledBlueprint,
  TournamentConfig,
} from "./contract.js";
import {
  createTournamentContractFromEnv,
  loadEnv,
  topupOnDevnet,
} from "./node.js";

// Runnable entry point for `just dev` / `npm start` and the CLI commands.
// Submits real transactions when the blueprint is bundled and the environment
// is ready; otherwise prints what is missing.

function printStatus(): void {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log(
      "Build the on-chain component first:  just -f ../on-chain/Justfile build",
    );
    return;
  }
  console.log("Bundled on-chain blueprint: tournament.mint/spend/else");
  const env = loadEnv();
  if (env.ok) {
    console.log(`Environment ready (${env.env.network}).`);
    console.log("Commands:");
    console.log("  create-demo");
    console.log("  open <seedTxHash> <seedOutputIndex>");
    console.log("  register <seedTxHash> <seedOutputIndex>");
    console.log("  state <seedTxHash> <seedOutputIndex>");
  } else {
    console.log("To submit transactions, set (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
  }
}

function requireEnv() {
  if (!hasBundledBlueprint()) {
    throw new Error(
      "No blueprint bundled. Build on-chain first: " +
        "just -f ../on-chain/Justfile build",
    );
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(
      `Missing required configuration: ${env.missing.join(", ")}. See .env.example.`,
    );
  }
  return env.env;
}

async function ready() {
  const env = requireEnv();
  const { contract, wallet, provider } = await createTournamentContractFromEnv({
    env,
  });
  const address = await wallet.getChangeAddress();
  if (env.provider.kind === "yaci") {
    const topped = await topupOnDevnet(provider, address, "10000");
    if (topped) console.log(`Funded ${address} from the devnet faucet.`);
  }
  const pkh = resolvePaymentKeyHash(address);
  return { contract, wallet, provider, address, pkh };
}

async function createDemo(): Promise<void> {
  const { contract, wallet, pkh } = await ready();
  const now = Date.now();
  const config: TournamentConfig = {
    organiser: { type: "vkey", hash: pkh },
    settlementAuthority: { type: "vkey", hash: pkh },
    platformReceiver: { type: "vkey", hash: pkh },
    name: "TradeWars Demo Cup",
    entryFee: 10_000_000n,
    minParticipants: 3,
    maxParticipants: 10,
    registrationDeadline: now + 24 * 60 * 60_000,
    startTime: now + 24 * 60 * 60_000 + 60_000,
    endTime: now + 3 * 24 * 60 * 60_000,
    initialBalance: 1_000_000,
    platformFeeBps: 200,
    payout: { shares: [6_000, 2_500, 1_500] },
    disputeWindow: 60 * 60_000,
  };
  const seed = await contract.pickSeedUtxo();
  const created = await contract.createTournament(config, seed, 8_000_000n);
  await created.built.sign();
  await created.built.submit();
  console.log("Tournament created.");
  console.log(`  policyId: ${created.scripts.policyId}`);
  console.log(`  address:  ${created.scripts.address}`);
  console.log(`  seed:     ${seed.txHash}#${seed.outputIndex}`);
  console.log(`  tx:       ${created.built.txHash}`);
  console.log("");
  console.log("Open registration next:");
  console.log(`  npx tsx src/cli.ts open ${seed.txHash} ${seed.outputIndex}`);
}

async function loadSnapshot(seedTxHash: string, seedIndex: number) {
  const { contract } = await ready();
  const seed = { txHash: seedTxHash, outputIndex: seedIndex };
  const scripts = contract.getScripts(seed);
  return { contract, scripts, seed };
}

async function open(seedTxHash: string, seedIndex: number): Promise<void> {
  const { contract, scripts } = await loadSnapshot(seedTxHash, seedIndex);
  const state = await contract.fetchState(scripts);
  const built = await contract.open(scripts, state);
  await built.sign();
  await built.submit();
  console.log(`Registration opened: ${built.txHash}`);
}

async function register(seedTxHash: string, seedIndex: number): Promise<void> {
  const { contract, wallet } = await ready();
  const scripts = contract.getScripts({
    txHash: seedTxHash,
    outputIndex: seedIndex,
  });
  const state = await contract.fetchState(scripts);
  const address = await wallet.getChangeAddress();
  const pkh = resolvePaymentKeyHash(address);
  const built = await contract.register(scripts, state, pkh);
  await built.sign();
  await built.submit();
  console.log(`Registered ${pkh}: ${built.txHash}`);
}

async function showState(seedTxHash: string, seedIndex: number): Promise<void> {
  const { contract, scripts } = await loadSnapshot(seedTxHash, seedIndex);
  const snapshot = await contract.snapshot(scripts);
  const { state } = snapshot.state;
  const total = state.totalEntries + state.sponsorTotal;
  const { amounts, platformFee } = computePayouts(total, state.config);
  console.dir(
    {
      scripts,
      status: state.status,
      participants: state.participants,
      totalEntries: state.totalEntries.toString(),
      sponsorTotal: state.sponsorTotal.toString(),
      projectedPayouts: amounts.map((a) => a.toString()),
      projectedPlatformFee: platformFee.toString(),
      winners: state.winners.map((w) => ({
        ...w,
        amount: w.amount.toString(),
      })),
      deposits: snapshot.deposits.length,
      sponsors: snapshot.sponsors.length,
    },
    { depth: 8 },
  );
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case undefined:
    case "status":
      printStatus();
      break;
    case "create-demo":
      await createDemo();
      break;
    case "open":
      if (args.length < 2) throw new Error("usage: open <seedTxHash> <index>");
      await open(args[0]!, Number(args[1]));
      break;
    case "register":
      if (args.length < 2)
        throw new Error("usage: register <seedTxHash> <index>");
      await register(args[0]!, Number(args[1]));
      break;
    case "state":
      if (args.length < 2) throw new Error("usage: state <seedTxHash> <index>");
      await showState(args[0]!, Number(args[1]));
      break;
    default:
      throw new Error(
        `Unknown command "${command}". Use: status | create-demo | open | register | state`,
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
