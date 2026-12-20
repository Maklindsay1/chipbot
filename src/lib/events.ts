import { all, get, now, run, today } from "./db";

/* Activity log. One table feeds the office feed and the live desk view. */

export type BotEvent = {
  id: number;
  bot_id: string;
  kind: string;
  text: string;
  meta: string;
  created_at: number;
};

export function logEvent(botId: string, kind: string, text: string, meta: Record<string, unknown> = {}): void {
  run(
    "INSERT INTO events (bot_id, kind, text, meta, created_at) VALUES (?,?,?,?,?)",
    botId,
    kind,
    text.slice(0, 2000),
    JSON.stringify(meta),
    now(),
  );
  // Keep the log small.
  run(
    "DELETE FROM events WHERE bot_id = ? AND id NOT IN (SELECT id FROM events WHERE bot_id = ? ORDER BY id DESC LIMIT 300)",
    botId,
    botId,
  );
}

export function listEvents(botId: string, limit = 40): BotEvent[] {
  return all<BotEvent>("SELECT * FROM events WHERE bot_id = ? ORDER BY id DESC LIMIT ?", botId, limit).reverse();
}

export function setBotStatus(botId: string, status: string): void {
  run("UPDATE bots SET status = ? WHERE id = ?", status, botId);
}

export function providerDayCalls(provider: string, userId = ""): number {
  const row = get<{ calls: number }>(
    "SELECT calls FROM provider_stats WHERE provider = ? AND user_id = ? AND day = ?",
    provider,
    userId,
    today(),
  );
  return row?.calls ?? 0;
}
