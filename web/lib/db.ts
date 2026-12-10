import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

const dbPath =
  process.env.DATABASE_PATH ??
  path.join(process.cwd(), "data", "tradewars.db");

mkdirSync(path.dirname(dbPath), { recursive: true });

const globalForDb = globalThis as unknown as { tradewarsDb?: Database.Database };

export const db =
  globalForDb.tradewarsDb ??
  (() => {
    const instance = new Database(dbPath);
    instance.pragma("journal_mode = WAL");
    instance.pragma("foreign_keys = ON");
    migrate(instance);
    return instance;
  })();

if (process.env.NODE_ENV !== "production") globalForDb.tradewarsDb = db;

function migrate(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      wallet_address TEXT PRIMARY KEY,
      username TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      seed_tx_hash TEXT NOT NULL,
      seed_output_index INTEGER NOT NULL,
      script_address TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      invite_code TEXT,
      organiser_address TEXT NOT NULL,
      organiser_pkh TEXT NOT NULL,
      settlement_authority_pkh TEXT NOT NULL,
      platform_receiver_pkh TEXT NOT NULL,
      entry_fee_lovelace TEXT NOT NULL,
      min_participants INTEGER NOT NULL,
      max_participants INTEGER NOT NULL,
      registration_deadline INTEGER NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER NOT NULL,
      initial_balance_cents INTEGER NOT NULL,
      platform_fee_bps INTEGER NOT NULL,
      payout_json TEXT NOT NULL,
      dispute_window INTEGER NOT NULL,
      sponsor_name TEXT,
      sponsor_description TEXT,
      status TEXT NOT NULL DEFAULT 'created',
      state_json TEXT,
      prize_pool_lovelace TEXT NOT NULL DEFAULT '0',
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE INDEX IF NOT EXISTS tournaments_status_idx ON tournaments(status);
    CREATE INDEX IF NOT EXISTS tournaments_visibility_idx ON tournaments(visibility);

    CREATE TABLE IF NOT EXISTS participants (
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      pkh TEXT NOT NULL,
      wallet_address TEXT NOT NULL,
      entry_tx_hash TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      joined_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      PRIMARY KEY (tournament_id, pkh)
    );

    CREATE TABLE IF NOT EXISTS portfolios (
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      pkh TEXT NOT NULL,
      cash_cents REAL NOT NULL,
      initial_cents REAL NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      PRIMARY KEY (tournament_id, pkh)
    );

    CREATE TABLE IF NOT EXISTS holdings (
      tournament_id TEXT NOT NULL,
      pkh TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      avg_cost_cents REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (tournament_id, pkh, asset_id),
      FOREIGN KEY (tournament_id, pkh) REFERENCES portfolios(tournament_id, pkh) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS price_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id TEXT NOT NULL,
      price_cents REAL NOT NULL,
      source TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      raw_hash TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS price_snapshots_asset_idx ON price_snapshots(asset_id, fetched_at);

    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      pkh TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      side TEXT NOT NULL,
      quantity REAL NOT NULL,
      price_cents REAL NOT NULL,
      value_cents REAL NOT NULL,
      fee_cents REAL NOT NULL,
      price_snapshot_id INTEGER NOT NULL REFERENCES price_snapshots(id),
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE INDEX IF NOT EXISTS trades_tournament_idx ON trades(tournament_id, created_at);

    CREATE TABLE IF NOT EXISTS tournament_prices (
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      asset_id TEXT NOT NULL,
      price_cents REAL NOT NULL,
      snapshot_id INTEGER NOT NULL REFERENCES price_snapshots(id),
      frozen_at INTEGER NOT NULL,
      PRIMARY KEY (tournament_id, asset_id)
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      winners_json TEXT NOT NULL,
      results_hash TEXT,
      tx_hash TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT,
      pkh TEXT,
      kind TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      metadata_json TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE INDEX IF NOT EXISTS transactions_wallet_idx ON transactions(pkh, created_at);

    CREATE TABLE IF NOT EXISTS profiles (
      pkh TEXT PRIMARY KEY,
      username TEXT,
      bio TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#c2f23c',
      twitter TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_idx
      ON profiles(username COLLATE NOCASE)
      WHERE username IS NOT NULL;

    CREATE TABLE IF NOT EXISTS follows (
      follower_pkh TEXT NOT NULL,
      following_pkh TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      PRIMARY KEY (follower_pkh, following_pkh)
    );

    CREATE INDEX IF NOT EXISTS follows_following_idx ON follows(following_pkh);

    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pkh TEXT NOT NULL,
      tournament_id TEXT,
      kind TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata_json TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE INDEX IF NOT EXISTS activity_created_idx ON activity(created_at);
    CREATE INDEX IF NOT EXISTS activity_pkh_idx ON activity(pkh, created_at);

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      pkh TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE INDEX IF NOT EXISTS comments_tournament_idx
      ON comments(tournament_id, created_at);
  `);
}
