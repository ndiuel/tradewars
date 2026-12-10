/**
 * UI preview seed. This inserts demo rows into the local SQLite database so the
 * interface can be reviewed without a chain. It is NOT on-chain data and must
 * not be used to claim a live tournament exists.
 *
 *   npx tsx scripts/seed-demo.ts
 *
 * Delete web/data/tradewars.db before a real demo.
 */
import { createHash } from "node:crypto";

import { db } from "../lib/db";
import { follow, recordActivity, upsertProfile } from "../lib/social";

const now = Date.now();
const day = 24 * 60 * 60_000;

const assets = [
  { id: "btc", price: 9_850_000 },
  { id: "eth", price: 312_000 },
  { id: "ada", price: 52 },
  { id: "sol", price: 18_400 },
  { id: "xrp", price: 214 },
  { id: "doge", price: 17 },
];

db.exec(`
  DELETE FROM comments;
  DELETE FROM activity;
  DELETE FROM follows;
  DELETE FROM profiles;
  DELETE FROM settlements;
  DELETE FROM trades;
  DELETE FROM holdings;
  DELETE FROM portfolios;
  DELETE FROM participants;
  DELETE FROM tournament_prices;
  DELETE FROM tournaments;
  DELETE FROM price_snapshots;
  DELETE FROM transactions;
`);

const rawHash = createHash("sha256").update("tradewars-demo-prices").digest("hex");
const insertSnapshot = db.prepare(
  `INSERT INTO price_snapshots (asset_id, price_cents, source, fetched_at, raw_hash)
   VALUES (?, ?, 'coingecko', ?, ?)`,
);
const snapshotIds: Record<string, number> = {};
for (const asset of assets) {
  const info = insertSnapshot.run(asset.id, asset.price, now, rawHash);
  snapshotIds[asset.id] = Number(info.lastInsertRowid);
}

const hex = (byte: string, length: number) => byte.repeat(length);

type Demo = {
  id: string;
  name: string;
  description: string;
  status: string;
  entry: string;
  min: number;
  max: number;
  start: number;
  end: number;
  shares: number[];
  participants: number;
  sponsor?: string;
  settled?: boolean;
};

const demos: Demo[] = [
  {
    id: hex("a1", 28),
    name: "Friday Night Markets",
    description:
      "A one-week virtual trading sprint across BTC, ETH, ADA and SOL. Real prices, paper portfolios, real ADA prizes. Open to everyone.",
    status: "registration_open",
    entry: "10000000",
    min: 3,
    max: 20,
    start: now + 1 * day,
    end: now + 8 * day,
    shares: [6000, 2500, 1500],
    participants: 7,
  },
  {
    id: hex("b2", 28),
    name: "BTC Maxi Sprint",
    description:
      "48 hours. One asset. No excuses. The highest BTC-only return takes the entire pool, sponsored by the Satoshi Desk.",
    status: "active",
    entry: "25000000",
    min: 3,
    max: 30,
    start: now - 6 * 60 * 60_000,
    end: now + 42 * 60 * 60_000,
    shares: [10000],
    participants: 12,
    sponsor: "Satoshi Desk",
  },
  {
    id: hex("c3", 28),
    name: "Cardano Community Cup",
    description:
      "A community tournament for Cardano builders and traders. Low entry, top-three payout, and a sponsored prize boost.",
    status: "registration_open",
    entry: "5000000",
    min: 3,
    max: 16,
    start: now + 3 * day,
    end: now + 10 * day,
    shares: [6000, 2500, 1500],
    participants: 5,
    sponsor: "Cardano Builders",
  },
  {
    id: hex("d4", 28),
    name: "Macro Masters · Season 1",
    description:
      "The first TradeWars invitational. Twelve traders, one week, and a winner-takes-all pool settled on preprod.",
    status: "settled",
    entry: "50000000",
    min: 3,
    max: 12,
    start: now - 20 * day,
    end: now - 13 * day,
    shares: [10000],
    participants: 12,
    settled: true,
  },
];

const insertTournament = db.prepare(
  `INSERT INTO tournaments (
    id, seed_tx_hash, seed_output_index, script_address, name, description,
    visibility, invite_code, organiser_address, organiser_pkh,
    settlement_authority_pkh, platform_receiver_pkh, entry_fee_lovelace,
    min_participants, max_participants, registration_deadline, start_time,
    end_time, initial_balance_cents, platform_fee_bps, payout_json,
    dispute_window, sponsor_name, sponsor_description, status, prize_pool_lovelace
  ) VALUES (
    ?, ?, 0, ?, ?, ?, 'public', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1000000, 200, ?,
    3600000, ?, ?, ?, ?
  )`,
);
const insertParticipant = db.prepare(
  `INSERT INTO participants (tournament_id, pkh, wallet_address, entry_tx_hash, status)
   VALUES (?, ?, ?, ?, 'registered')`,
);
const insertPortfolio = db.prepare(
  `INSERT INTO portfolios (tournament_id, pkh, cash_cents, initial_cents)
   VALUES (?, ?, ?, 1000000)`,
);
const insertHolding = db.prepare(
  `INSERT INTO holdings (tournament_id, pkh, asset_id, quantity, avg_cost_cents)
   VALUES (?, ?, ?, ?, ?)`,
);
const insertTrade = db.prepare(
  `INSERT INTO trades (
    tournament_id, pkh, asset_id, side, quantity, price_cents, value_cents,
    fee_cents, price_snapshot_id, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);

const write = db.transaction(() => {
  demos.forEach((demo, demoIndex) => {
    const organiser = hex(String(demoIndex + 5).padStart(2, "0").slice(-2), 28);
    const scriptAddress = `addr_test1w${hex(String(demoIndex + 1), 20)}`;
    const deadline = demo.status === "registration_open" ? demo.start - 60 * 60_000 : demo.start;
    const pool = BigInt(demo.entry) * BigInt(demo.participants);
    insertTournament.run(
      demo.id,
      hex(String(demoIndex + 1), 32),
      scriptAddress,
      demo.name,
      demo.description,
      `addr_test1v${organiser}`,
      organiser,
      organiser,
      organiser,
      demo.entry,
      demo.min,
      demo.max,
      deadline,
      demo.start,
      demo.end,
      JSON.stringify({ shares: demo.shares }),
      demo.sponsor ?? null,
      demo.sponsor ? "Sponsored prize-pool boost for the community." : null,
      demo.status,
      pool.toString(),
    );

    for (let index = 0; index < demo.participants; index += 1) {
      const pkh = hex(String(index + 1).padStart(2, "0"), 28);
      insertParticipant.run(
        demo.id,
        pkh,
        `addr_test1v${pkh}`,
        hex(String(index + 1).padStart(2, "0"), 32),
      );
      const cash = 1_000_000 - (index + 1) * 42_000;
      insertPortfolio.run(demo.id, pkh, cash);
      const btcQty = (index + 1) * 0.0004;
      const ethQty = (index % 3) * 0.35;
      insertHolding.run(demo.id, pkh, "btc", btcQty, 9_500_000);
      if (ethQty > 0) insertHolding.run(demo.id, pkh, "eth", ethQty, 305_000);
      insertTrade.run(
        demo.id,
        pkh,
        "btc",
        "buy",
        btcQty,
        9_500_000,
        btcQty * 9_500_000,
        (btcQty * 9_500_000 * 10) / 10_000,
        snapshotIds.btc,
        now - (index + 1) * 3_600_000,
      );
      if (ethQty > 0) {
        insertTrade.run(
          demo.id,
          pkh,
          "eth",
          "buy",
          ethQty,
          305_000,
          ethQty * 305_000,
          (ethQty * 305_000 * 10) / 10_000,
          snapshotIds.eth,
          now - (index + 1) * 2_400_000,
        );
      }
    }

    if (demo.settled) {
      const winners = [1, 2, 3].map((rank) => ({
        participant: hex(String(rank).padStart(2, "0"), 28),
        amount: String(BigInt(demo.entry) * BigInt(demo.participants) - BigInt(rank) * 1_000_000n),
      }));
      db.prepare(
        `INSERT INTO settlements (tournament_id, winners_json, results_hash, status, created_at)
         VALUES (?, ?, ?, 'paid', ?)`,
      ).run(demo.id, JSON.stringify(winners), hex("e", 64), now - 12 * day);
    }
  });
});

write();
console.log(`Seeded ${demos.length} demo tournaments.`);

// ---------------------------------------------------------------------------
// Social fixtures demo data: profiles, follows, activity and tournament talk.
// ---------------------------------------------------------------------------
const names = [
  "satoshi_son",
  "ada_maxi",
  "blockwhale",
  "liquidity_lu",
  "chart_carl",
  "degen_dana",
  "plutus_pat",
  "keto_kid",
  "nft_nina",
  "stake_sam",
  "oracle_omar",
  "vault_vic",
];
const bios = [
  "Momentum first, questions later.",
  "Cardano native. Long horizon, short fuse.",
  "I only trade things that have a whitepaper.",
  "Liquidity is a personality trait.",
  "Charts are just vibes with axes.",
  "Here for the volatility and the group chat.",
  "Smart contracts, dumber trades.",
  "I have a system. It is mostly coffee.",
  "NFTs, but make it a portfolio.",
  "Staking is my risk management.",
  "I read the docs so you don't have to.",
  "Vaulting through the drawdown.",
];

const social = db.transaction(() => {
  demos.forEach((demo, demoIndex) => {
    const organiser = hex(String(demoIndex + 5).padStart(2, "0").slice(-2), 28);
    upsertProfile(organiser, {
      username: demoIndex === 0 ? "tradewars_hq" : `host_${demoIndex + 1}`,
      bio: "Tournament organiser on TradeWars.",
      avatarColor: "#c2f23c",
    });
    recordActivity({
      pkh: organiser,
      tournamentId: demo.id,
      kind: "created",
      message: `created ${demo.name}`,
    });

    for (let index = 0; index < demo.participants; index++) {
      const pkh = hex(String(index + 1).padStart(2, "0"), 28);
      upsertProfile(pkh, {
        username: names[index % names.length]!,
        bio: bios[index % bios.length]!,
        avatarColor: ["#c2f23c", "#3dd6f5", "#ff7a6e", "#f5b93d", "#b18cff", "#52e0a4"][index % 6],
      });
      recordActivity({
        pkh,
        tournamentId: demo.id,
        kind: "joined",
        message: `joined ${demo.name}`,
      });
      if (index % 2 === 0) {
        recordActivity({
          pkh,
          tournamentId: demo.id,
          kind: "trade",
          message: `bought ${(0.002 + index * 0.0004).toFixed(4)} BTC in ${demo.name}`,
        });
      }
      if (demo.settled && index < 3) {
        recordActivity({
          pkh,
          tournamentId: demo.id,
          kind: "won",
          message: `finished #${index + 1} in ${demo.name}`,
        });
      }
    }

    // A social graph: each trader follows the next two traders.
    for (let index = 0; index < demo.participants; index++) {
      const follower = hex(String(index + 1).padStart(2, "0"), 28);
      const next = hex(String(((index + 1) % demo.participants) + 1).padStart(2, "0"), 28);
      const next2 = hex(String(((index + 2) % demo.participants) + 1).padStart(2, "0"), 28);
      try {
        follow(follower, next);
        follow(follower, next2);
      } catch {
        // self-follow edge case in tiny fields
      }
    }
  });

  const talk = [
    { pkh: hex("01", 28), body: "Opening with 60% cash. Let the first candle pick a direction." },
    { pkh: hex("02", 28), body: "BTC looks heavy into the weekend. I'm fading the pump." },
    { pkh: hex("03", 28), body: "Cardano at this level is either a gift or a trap. I'm in." },
    { pkh: hex("04", 28), body: "Reminder: the tie-break is the lower key hash. Play the game, not the ref." },
    { pkh: hex("01", 28), body: "Settled. Good luck to everyone still holding." },
  ];
  const insertComment = db.prepare(
    `INSERT INTO comments (tournament_id, pkh, body, created_at) VALUES (?, ?, ?, ?)`,
  );
  talk.forEach((item, index) => {
    insertComment.run(demos[0]!.id, item.pkh, item.body, now - (talk.length - index) * 900_000);
  });
});

social();
console.log("Seeded social fixtures demo data.");
