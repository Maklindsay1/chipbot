#!/usr/bin/env node
/**
 * Copy the SQLite database into .chipbot/backups and keep the last 7 copies.
 * The server also does this once a day by itself. Use this before an upgrade:
 *
 *   npm run backup
 */
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = process.env.CHIPBOT_DATA_DIR
  ? path.resolve(process.env.CHIPBOT_DATA_DIR)
  : path.join(process.cwd(), ".chipbot");
const source = path.join(dataDir, "chipbot.db");
if (!fs.existsSync(source)) {
  console.error(`No database at ${source}`);
  process.exit(1);
}

const dir = path.join(dataDir, "backups");
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const target = path.join(dir, `chipbot-${stamp}.db`);

const db = new DatabaseSync(source);
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();

const files = fs
  .readdirSync(dir)
  .filter((f) => f.startsWith("chipbot-") && f.endsWith(".db"))
  .sort();
for (const old of files.slice(0, Math.max(0, files.length - 7))) {
  fs.rmSync(path.join(dir, old), { force: true });
}
console.log(`Backup written: ${target}`);
console.log("Bot workspace files are not copied. Back up the data folder for those.");
