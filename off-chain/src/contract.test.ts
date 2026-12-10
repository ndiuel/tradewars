import { describe, expect, it } from "vitest";

import { serializeData } from "@meshsdk/core";

import {
  computePayouts,
  decodeProtocolDatum,
  protocolDatumState,
  TournamentConfig,
  TournamentContract,
  hasBundledBlueprint,
} from "./contract.js";

const bundled = hasBundledBlueprint();
const SEED = {
  txHash: "0000000000000000000000000000000000000000000000000000000000000000",
  outputIndex: 0,
};

const CONFIG: TournamentConfig = {
  organiser: { type: "vkey", hash: "01".repeat(28) },
  settlementAuthority: { type: "vkey", hash: "01".repeat(28) },
  platformReceiver: { type: "vkey", hash: "05".repeat(28) },
  name: "TradeWars Cup",
  entryFee: 100_000_000n,
  minParticipants: 3,
  maxParticipants: 10,
  registrationDeadline: 1_000_000,
  startTime: 2_000_000,
  endTime: 3_000_000,
  initialBalance: 1_000_000,
  platformFeeBps: 200,
  payout: { shares: [6_000, 2_500, 1_500] },
  disputeWindow: 100_000,
};

describe("TradeWars off-chain", () => {
  it.runIf(bundled)("bundles the tournament validator", () => {
    const contract = new TournamentContract({
      provider: undefined as never,
      wallet: undefined as never,
      network: "preview",
    });
    const scripts = contract.getScripts(SEED);
    expect(scripts.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(scripts.address.startsWith("addr_test")).toBe(true);
    expect(scripts.stateUnit).toBe(scripts.policyId + "5354415445");
  });

  it("round-trips the state datum through Plutus data", () => {
    const state = {
      config: CONFIG,
      status: "created" as const,
      participantCount: 0,
      participants: [],
      totalEntries: 0n,
      sponsorTotal: 0n,
      platformFee: 0n,
      winners: [],
      disputeUntil: 0,
      resultsHash: "",
    };
    const decoded = decodeProtocolDatum(
      // encode via Mesh's serializer through the public helper
      serializeData(protocolDatumState(state)),
    );
    expect(decoded?.kind).toBe("state");
    if (decoded?.kind === "state") {
      expect(decoded.state.config.name).toBe("TradeWars Cup");
      expect(decoded.state.config.payout.shares).toEqual([6000, 2500, 1500]);
      expect(decoded.state.status).toBe("created");
    }
  });

  it("computes the same 60/25/15 split as the validator", () => {
    const { amounts, platformFee } = computePayouts(300_000_000n, CONFIG);
    expect(platformFee).toBe(6_000_000n);
    expect(amounts).toEqual([176_400_000n, 73_500_000n, 44_100_000n]);
  });

  it("waives a platform fee below the minimum output", () => {
    const small = { ...CONFIG, entryFee: 10_000_000n, minParticipants: 3 };
    const { amounts, platformFee } = computePayouts(30_000_000n, small);
    expect(platformFee).toBe(0n);
    expect(amounts.reduce((a, b) => a + b, 0n)).toBe(30_000_000n);
  });
});
