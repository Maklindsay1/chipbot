import { all, now, run } from "./db";

/* Server error log. Kept short: one row per error, last 200 rows. */

export function logError(where: string, err: unknown, userId = ""): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? (err.stack ?? "").slice(0, 1200) : "";
  try {
    run(
      "INSERT INTO app_errors (where_at, user_id, message, stack, created_at) VALUES (?,?,?,?,?)",
      where.slice(0, 120),
      userId,
      message.slice(0, 600),
      stack,
      now(),
    );
    run("DELETE FROM app_errors WHERE id NOT IN (SELECT id FROM app_errors ORDER BY id DESC LIMIT 200)");
  } catch {
    /* logging must never break a request */
  }
  console.error(`[chipbot] ${where}: ${message}`);
}

export function recentErrors(limit = 50) {
  return all<{ id: number; where_at: string; message: string; created_at: number }>(
    "SELECT id, where_at, message, created_at FROM app_errors ORDER BY id DESC LIMIT ?",
    limit,
  );
}
