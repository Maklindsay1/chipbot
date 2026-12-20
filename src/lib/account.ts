import fs from "node:fs";
import path from "node:path";
import { all, DATA_DIR, get, run } from "./db";
import { verifyPassword } from "./util";
import { disconnectGmail } from "./google";

/* Account data controls: a full export, an audit CSV, and real deletion. */

export type ExportBundle = {
  exported_at: string;
  account: Record<string, unknown>;
  bots: unknown[];
  messages: unknown[];
  tasks: unknown[];
  approvals: unknown[];
  routines: unknown[];
  routine_runs: unknown[];
  memories: unknown[];
  skills: unknown[];
  events: unknown[];
  connector_log: unknown[];
  connectors: unknown[];
  settings: unknown[];
  usage: unknown[];
};

export function exportAccount(userId: string): ExportBundle {
  const user = get<{ id: string; email: string; name: string; plan: string; created_at: number }>(
    "SELECT id, email, name, plan, created_at FROM users WHERE id = ?",
    userId,
  );
  const botIds = all<{ id: string }>("SELECT id FROM bots WHERE user_id = ?", userId).map((b) => b.id);
  const inBots = (table: string) =>
    botIds.length
      ? all(`SELECT * FROM ${table} WHERE bot_id IN (${botIds.map(() => "?").join(",")}) ORDER BY rowid ASC`, ...botIds)
      : [];

  const settings = all<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE user_id = ?",
    userId,
  ).map((s) => (s.key.includes("token") ? { key: s.key, value: "(hidden)" } : s));

  return {
    exported_at: new Date().toISOString(),
    account: user ?? {},
    bots: all("SELECT * FROM bots WHERE user_id = ? ORDER BY created_at ASC", userId),
    messages: inBots("messages"),
    tasks: all("SELECT * FROM tasks WHERE user_id = ?", userId),
    approvals: all("SELECT * FROM approvals WHERE user_id = ?", userId),
    routines: all("SELECT * FROM routines WHERE user_id = ?", userId),
    routine_runs: all(
      `SELECT rr.* FROM routine_runs rr JOIN routines r ON r.id = rr.routine_id WHERE r.user_id = ? ORDER BY rr.created_at ASC`,
      userId,
    ),
    memories: all("SELECT * FROM memories WHERE user_id = ?", userId),
    skills: all("SELECT * FROM skills WHERE user_id = ?", userId),
    events: inBots("events"),
    connector_log: all("SELECT * FROM connector_log WHERE user_id = ? ORDER BY id ASC", userId),
    connectors: all<{ provider: string; mode: string; status: string; created_at: number }>(
      "SELECT provider, mode, status, created_at FROM connectors WHERE user_id = ?",
      userId,
    ),
    settings,
    usage: all("SELECT * FROM usage WHERE user_id = ?", userId),
  };
}

/** Approval history as CSV for a client audit. */
export function auditCsv(userId: string): string {
  const rows = all<{
    created_at: number;
    bot: string | null;
    tool: string;
    summary: string;
    risk: string;
    status: string;
    resolved_at: number | null;
  }>(
    `SELECT a.created_at, b.name AS bot, a.tool, a.summary, a.risk, a.status, a.resolved_at
     FROM approvals a LEFT JOIN bots b ON b.id = a.bot_id
     WHERE a.user_id = ? ORDER BY a.created_at ASC`,
    userId,
  );
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ["created_at,decided_at,bot,tool,risk,status,summary"];
  for (const r of rows) {
    lines.push(
      [
        new Date(r.created_at).toISOString(),
        r.resolved_at ? new Date(r.resolved_at).toISOString() : "",
        esc(r.bot ?? ""),
        esc(r.tool),
        esc(r.risk),
        esc(r.status),
        esc(r.summary),
      ].join(","),
    );
  }
  return lines.join("\n");
}

/** Delete everything tied to the account. Returns the number of bots removed. */
export async function deleteAccount(userId: string, password: string, confirmText: string): Promise<void> {
  if (confirmText.trim().toUpperCase() !== "DELETE") throw new Error('Type DELETE to confirm.');
  const row = get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", userId);
  if (!row || !verifyPassword(password, row.password_hash)) throw new Error("Password is not correct.");

  // Revoke Google access first, while the tokens still exist.
  await disconnectGmail(userId).catch(() => null);

  const bots = all<{ id: string }>("SELECT id FROM bots WHERE user_id = ?", userId);
  for (const bot of bots) {
    try {
      fs.rmSync(path.join(DATA_DIR, "bots", bot.id), { recursive: true, force: true });
    } catch {
      /* a missing folder is fine */
    }
    run("DELETE FROM chat_summaries WHERE bot_id = ?", bot.id);
  }

  run("DELETE FROM bots WHERE user_id = ?", userId);
  for (const table of [
    "messages",
    "tasks",
    "approvals",
    "memories",
    "user_keys",
    "provider_stats",
    "connectors",
    "connector_log",
    "oauth_states",
    "skills",
    "settings",
    "usage",
    "password_resets",
    "sessions",
    "bot_members",
  ]) {
    try {
      run(`DELETE FROM ${table} WHERE user_id = ?`, userId);
    } catch {
      /* table without user_id is cleared through its parent */
    }
  }
  run("DELETE FROM users WHERE id = ?", userId);
}
