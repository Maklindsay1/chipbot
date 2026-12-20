import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, db } from "./db";

/* Daily database backups: a full copy of chipbot.db next to the data folder.
   Files a bot made are not copied here; back up the data folder for those. */

const KEEP = 7;

export function backupDir(): string {
  return path.join(DATA_DIR, "backups");
}

export function backupNow(): string | null {
  try {
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const target = path.join(dir, `chipbot-${stamp}.db`);
    db().exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith("chipbot-") && f.endsWith(".db"))
      .sort();
    for (const old of files.slice(0, Math.max(0, files.length - KEEP))) {
      fs.rmSync(path.join(dir, old), { force: true });
    }
    return target;
  } catch (err) {
    console.error("[chipbot] backup failed:", err);
    return null;
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __chipbotBackupDay: string | undefined;
}

/** Called from the scheduler. Makes at most one backup per UTC day. */
export function maybeBackup(): void {
  if (process.env.CHIPBOT_BACKUPS === "off") return;
  const day = new Date().toISOString().slice(0, 10);
  if (globalThis.__chipbotBackupDay === day) return;
  const dir = backupDir();
  let haveToday = false;
  try {
    haveToday = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.startsWith(`chipbot-${day}`));
  } catch {
    haveToday = false;
  }
  globalThis.__chipbotBackupDay = day;
  if (haveToday) return;
  const file = backupNow();
  if (file) console.log(`[chipbot] backup written: ${file}`);
}
