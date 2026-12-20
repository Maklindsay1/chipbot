import { all, get, now, run } from "./db";
import type { Bot } from "./types";

/* Who may use a bot: the owner, or a teammate invited to it.
   viewer: read the chat, tasks, files and desk.
   editor: also talk to the bot, move tasks, approve actions and upload files.
   owner:  also change the bot, invite people and delete it. */

export type Role = "owner" | "editor" | "viewer";
export type BotAccess = { bot: Bot; role: Role };

const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

export function isRole(value: unknown): value is Role {
  return value === "owner" || value === "editor" || value === "viewer";
}

/** The bot and this user's role in it, or null when the user has no access. */
export function botAccess(userId: string, botId: string): BotAccess | null {
  const bot = get<Bot>("SELECT * FROM bots WHERE id = ?", botId);
  if (!bot) return null;
  if (bot.user_id === userId) return { bot, role: "owner" };
  const row = get<{ role: string }>(
    "SELECT role FROM bot_members WHERE bot_id = ? AND user_id = ?",
    botId,
    userId,
  );
  if (!row || !isRole(row.role) || row.role === "owner") return null;
  return { bot, role: row.role };
}

/** Same as botAccess, but throws a readable error for API routes. */
export function requireBotAccess(userId: string, botId: string, min: Role = "viewer"): BotAccess {
  const access = botAccess(userId, botId);
  if (!access) throw new Error("Bot not found");
  if (RANK[access.role] < RANK[min]) {
    throw new Error(min === "owner" ? "Only the owner can do that." : "This bot is read-only for you.");
  }
  return access;
}

export type BotMember = {
  user_id: string;
  name: string;
  email: string;
  role: Role;
  created_at: number;
};

/** Owner first, then everyone else by name. */
export function botMembers(botId: string): BotMember[] {
  return all<BotMember>(
    `SELECT * FROM (
       SELECT u.id AS user_id, u.name, u.email, 'owner' AS role, b.created_at
         FROM bots b JOIN users u ON u.id = b.user_id WHERE b.id = ?
       UNION ALL
       SELECT m.user_id, u.name, u.email, m.role, m.created_at
         FROM bot_members m JOIN users u ON u.id = m.user_id WHERE m.bot_id = ?
     ) ORDER BY role = 'owner' DESC, name COLLATE NOCASE ASC`,
    botId,
    botId,
  );
}

export function addBotMember(botId: string, userId: string, role: Role): void {
  if (role === "owner") throw new Error("A bot has one owner.");
  run(
    `INSERT INTO bot_members (bot_id, user_id, role, created_at) VALUES (?,?,?,?)
     ON CONFLICT(bot_id, user_id) DO UPDATE SET role = excluded.role`,
    botId,
    userId,
    role,
    now(),
  );
}

export function removeBotMember(botId: string, userId: string): void {
  run("DELETE FROM bot_members WHERE bot_id = ? AND user_id = ?", botId, userId);
}
