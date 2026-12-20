import { all, get, nextId, now, run } from "./db";
import { runAgent } from "./agent/run";
import { maybeBackup } from "./backup";
import { maybeSendDigests } from "./digest";
import { logEvent, setBotStatus } from "./events";
import type { Role } from "./access";
import type { Bot, Routine } from "./types";

/* Routines: teach a task once, the bot repeats it on a schedule. */

export const SCHEDULES = [
  { id: "hourly", label: "Every hour" },
  { id: "daily", label: "Every day at 09:00 UTC" },
  { id: "weekdays", label: "Weekdays at 09:00 UTC" },
  { id: "weekly", label: "Mondays at 09:00 UTC" },
] as const;

export type ScheduleId = (typeof SCHEDULES)[number]["id"];

export function computeNext(schedule: string, from = Date.now()): number {
  const d = new Date(from);
  switch (schedule) {
    case "hourly":
      return from + 60 * 60 * 1000;
    case "daily": {
      const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9, 0, 0));
      if (next.getTime() <= from) next.setUTCDate(next.getUTCDate() + 1);
      return next.getTime();
    }
    case "weekdays": {
      const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9, 0, 0));
      if (next.getTime() <= from) next.setUTCDate(next.getUTCDate() + 1);
      while (next.getUTCDay() === 0 || next.getUTCDay() === 6) next.setUTCDate(next.getUTCDate() + 1);
      return next.getTime();
    }
    case "weekly": {
      const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9, 0, 0));
      const days = (8 - next.getUTCDay()) % 7;
      next.setUTCDate(next.getUTCDate() + days);
      if (next.getTime() <= from) next.setUTCDate(next.getUTCDate() + 7);
      return next.getTime();
    }
    default:
      return from + 24 * 60 * 60 * 1000;
  }
}

export type ListedRoutine = Routine & { bot_name: string; by: string; role: Role };

/** Routines on every bot this user can see: their own and shared ones. */
export function listRoutines(userId: string): ListedRoutine[] {
  return all<ListedRoutine>(
    `SELECT * FROM (
       SELECT r.*, b.name AS bot_name, u.name AS by,
         CASE WHEN b.user_id = ? THEN 'owner' ELSE m.role END AS role
       FROM routines r
       JOIN bots b ON b.id = r.bot_id
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN bot_members m ON m.bot_id = b.id AND m.user_id = ?
       WHERE b.user_id = ? OR m.user_id IS NOT NULL
     ) ORDER BY created_at DESC`,
    userId,
    userId,
    userId,
  );
}

export function createRoutine(opts: {
  userId: string;
  botId: string;
  name: string;
  prompt: string;
  schedule: string;
}): Routine {
  const id = nextId("rtn");
  const t = now();
  run(
    "INSERT INTO routines (id, bot_id, user_id, name, prompt, schedule, enabled, next_run_at, run_count, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    id,
    opts.botId,
    opts.userId,
    opts.name.slice(0, 120),
    opts.prompt.slice(0, 4000),
    opts.schedule,
    1,
    computeNext(opts.schedule),
    0,
    t,
  );
  return get<Routine>("SELECT * FROM routines WHERE id = ?", id)!;
}

/** Run one routine now (also used by the scheduler). The actor is who started it. */
export async function runRoutine(
  routine: Routine,
  actorId = routine.user_id,
): Promise<{ ok: boolean; note: string }> {
  const bot = get<Bot>("SELECT * FROM bots WHERE id = ?", routine.bot_id);
  if (!bot) return { ok: false, note: "Bot not found" };

  const runId = nextId("rrun");
  run("INSERT INTO routine_runs (id, routine_id, status, note, created_at) VALUES (?,?,?,?,?)", runId, routine.id, "running", "", now());
  setBotStatus(bot.id, "working");
  logEvent(bot.id, "routine", `Routine started: ${routine.name}`, { routineId: routine.id });

  try {
    await runAgent({
      bot,
      userId: actorId,
      userText: `[Routine: ${routine.name}] ${routine.prompt}`,
      emit: () => {},
    });
    run("UPDATE routine_runs SET status = 'done', note = ? WHERE id = ?", "Run finished", runId);
    run(
      "UPDATE routines SET last_run_at = ?, next_run_at = ?, run_count = run_count + 1 WHERE id = ?",
      now(),
      computeNext(routine.schedule),
      routine.id,
    );
    logEvent(bot.id, "routine", `Routine finished: ${routine.name}`, { routineId: routine.id });
    return { ok: true, note: "Run finished" };
  } catch (err) {
    const note = err instanceof Error ? err.message : String(err);
    run("UPDATE routine_runs SET status = 'failed', note = ? WHERE id = ?", note.slice(0, 400), runId);
    logEvent(bot.id, "error", `Routine failed: ${routine.name}`, { routineId: routine.id, note });
    return { ok: false, note };
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __chipbotScheduler: { timer: NodeJS.Timeout; busy: boolean } | undefined;
}

/** Start the in-process scheduler once per server. */
export function startRoutineScheduler(): void {
  if (globalThis.__chipbotScheduler) return;
  const state = { timer: setInterval(() => void tick(), 45_000), busy: false };
  globalThis.__chipbotScheduler = state;
  console.log("[chipbot] routine scheduler started");
}

async function tick(): Promise<void> {
  const state = globalThis.__chipbotScheduler;
  if (!state || state.busy) return;
  state.busy = true;
  try {
    maybeBackup();
    await maybeSendDigests();
    const due = all<Routine>(
      "SELECT * FROM routines WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at LIMIT 5",
      now(),
    );
    for (const routine of due) {
      run("UPDATE routines SET next_run_at = ? WHERE id = ?", computeNext(routine.schedule), routine.id);
      await runRoutine(routine);
    }
  } catch (err) {
    console.error("[chipbot] scheduler tick failed", err);
  } finally {
    state.busy = false;
  }
}
