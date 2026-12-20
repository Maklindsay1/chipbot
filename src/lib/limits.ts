import { all, get, now, run, today } from "./db";

/* Free tier limits. One bot, three routines, 50 messages a day. */

export const FREE_LIMITS = {
  bots: 1,
  routinesPerUser: 3,
  messagesPerDay: 50,
};

export type LimitState = {
  plan: string;
  bots: { used: number; limit: number };
  routines: { used: number; limit: number };
  messages: { used: number; limit: number };
};

export function getLimits(userId: string, plan = "free"): LimitState {
  const bots = get<{ n: number }>("SELECT COUNT(*) AS n FROM bots WHERE user_id = ?", userId)?.n ?? 0;
  const routines = get<{ n: number }>("SELECT COUNT(*) AS n FROM routines WHERE user_id = ?", userId)?.n ?? 0;
  const messages = get<{ n: number }>("SELECT messages AS n FROM usage WHERE user_id = ? AND day = ?", userId, today())?.n ?? 0;
  const unlimited = plan === "pro";
  return {
    plan,
    bots: { used: bots, limit: unlimited ? Infinity : FREE_LIMITS.bots },
    routines: { used: routines, limit: unlimited ? Infinity : FREE_LIMITS.routinesPerUser },
    messages: { used: messages, limit: unlimited ? Infinity : FREE_LIMITS.messagesPerDay },
  };
}

export function assertCanAddBot(userId: string, plan: string): void {
  const state = getLimits(userId, plan);
  if (state.bots.used >= state.bots.limit) {
    throw new Error(`Free plan allows ${FREE_LIMITS.bots} bot. Upgrade or remove a bot to add another.`);
  }
}

export function assertCanAddRoutine(userId: string, plan: string): void {
  const state = getLimits(userId, plan);
  if (state.routines.used >= state.routines.limit) {
    throw new Error(`Free plan allows ${FREE_LIMITS.routinesPerUser} routines. Remove one to add another.`);
  }
}

export function assertCanSendMessage(userId: string, plan: string): void {
  const state = getLimits(userId, plan);
  if (state.messages.used >= state.messages.limit) {
    throw new Error(`Daily limit reached: ${FREE_LIMITS.messagesPerDay} messages a day on the free plan. It resets at midnight UTC.`);
  }
}

export function countMessage(userId: string): void {
  run(
    `INSERT INTO usage (user_id, day, messages) VALUES (?,?,1)
     ON CONFLICT(user_id, day) DO UPDATE SET messages = messages + 1`,
    userId,
    today(),
  );
}

export function allTasksFor(botId: string) {
  return all(
    "SELECT * FROM tasks WHERE bot_id = ? AND status != 'archived' ORDER BY CASE status WHEN 'needs_you' THEN 0 WHEN 'working' THEN 1 WHEN 'todo' THEN 2 ELSE 3 END, updated_at DESC LIMIT 60",
    botId,
  );
}

export function stamp(): number {
  return now();
}
