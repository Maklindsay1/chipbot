import { all, get } from "./db";
import { sendEmail } from "./email";
import { getPref, setPref } from "./prefs";
import { today } from "./db";

/* Daily routine summary by email. The scheduler calls maybeSendDigests once an
   hour; a user gets one mail per day after 08:00 UTC, and only if they asked. */

export function digestEnabled(userId: string): boolean {
  return getPref(userId, "digest.daily") === "on";
}

type RunRow = {
  id: string;
  status: string;
  note: string;
  created_at: number;
  routine_name: string;
  bot_id: string;
  bot_name: string;
};

function runsToday(userId: string): RunRow[] {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  return all<RunRow>(
    `SELECT rr.id, rr.status, rr.note, rr.created_at, r.name AS routine_name, r.bot_id, b.name AS bot_name
     FROM routine_runs rr
     JOIN routines r ON r.id = rr.routine_id
     JOIN bots b ON b.id = r.bot_id
     WHERE r.user_id = ? AND rr.created_at >= ?
     ORDER BY rr.created_at ASC`,
    userId,
    start.getTime(),
  );
}

export function digestText(userId: string): string {
  const rows = runsToday(userId);
  if (!rows.length) return "No routines ran today.";
  const lines = rows.map((r) => {
    const answer = get<{ content: string }>(
      "SELECT content FROM messages WHERE bot_id = ? AND role = 'assistant' AND created_at >= ? ORDER BY id ASC LIMIT 1",
      r.bot_id,
      r.created_at,
    );
    const at = new Date(r.created_at).toISOString().slice(11, 16);
    return [
      `${at} UTC · ${r.routine_name} (${r.bot_name}) · ${r.status}`,
      answer ? `   ${answer.content.replace(/\s+/g, " ").slice(0, 300)}` : `   ${r.note}`,
    ].join("\n");
  });
  return `Routine results for ${today()}:\n\n${lines.join("\n\n")}`;
}

/** Send the digest now. Throws a readable error when email is not set up. */
export async function sendDigest(userId: string): Promise<string> {
  const user = get<{ email: string }>("SELECT email FROM users WHERE id = ?", userId);
  if (!user) throw new Error("Account not found.");
  const text = digestText(userId);
  await sendEmail({ to: user.email, subject: "ChipBot routine summary", text });
  setPref(userId, "digest.last", today());
  return text;
}

export function setDigest(userId: string, on: boolean): void {
  setPref(userId, "digest.daily", on ? "on" : "off");
}

export async function maybeSendDigests(): Promise<void> {
  if (new Date().getUTCHours() < 8) return;
  const users = all<{ user_id: string }>(
    "SELECT user_id FROM settings WHERE key = 'digest.daily' AND value = 'on' LIMIT 20",
  );
  for (const row of users) {
    if (getPref(row.user_id, "digest.last") === today()) continue;
    try {
      await sendDigest(row.user_id);
      console.log(`[chipbot] digest sent to ${row.user_id}`);
    } catch {
      // No email set up, or a temporary failure. Try again next hour.
      return;
    }
  }
}
