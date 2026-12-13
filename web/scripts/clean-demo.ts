import { db } from "../lib/db";

const keep =
  process.env.KEEP_TOURNAMENT_ID ??
  "d3e2b1c746f141d73901ce796bed7e660dd8c548b07c33993de47ffa";
const players = [
  "a7fb366745ce63dad0d5aaedb0d496aee6d535710e431cf10a4885c5",
  "7687ad9c7f246b4280f653b87579542170d397de36575e6d9d9626e3",
  "461e39b601e7b5705e66bc87bfad1b58aa1e42f86fee6426dfb37136",
];

const removed = db.prepare(`DELETE FROM tournaments WHERE id <> ?`).run(keep);

db.prepare(
  `DELETE FROM activity WHERE tournament_id IS NOT NULL AND tournament_id <> ?`,
).run(keep);
db.prepare(
  `DELETE FROM transactions WHERE tournament_id IS NOT NULL AND tournament_id <> ?`,
).run(keep);
db.prepare(
  `DELETE FROM profiles WHERE pkh NOT IN (${players.map(() => "?").join(",")})`,
).run(...players);

console.log(`Removed ${removed.changes} demo tournaments; kept ${keep}.`);
const rows = db
  .prepare(`SELECT id, name, status FROM tournaments ORDER BY created_at`)
  .all() as { id: string; name: string; status: string }[];
for (const row of rows) console.log(`  ${row.status.padEnd(18)} ${row.name} (${row.id})`);
