import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { assertCanAddRoutine } from "@/lib/limits";
import { computeNext, createRoutine, SCHEDULES } from "@/lib/routines";
import { jsonError } from "@/lib/http";
import type { Bot } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = (await req.json()) as { botId?: string; name?: string; prompt?: string; schedule?: string };
    const bot = get<Bot>("SELECT * FROM bots WHERE id = ?", body.botId ?? "");
    if (!bot) throw new Error("Pick a bot");
    // A teammate with edit rights may teach a routine on the shared bot.
    requireBotAccess(user.id, bot.id, "editor");
    const name = (body.name ?? "").trim();
    const prompt = (body.prompt ?? "").trim();
    const schedule = SCHEDULES.some((s) => s.id === body.schedule) ? String(body.schedule) : "daily";
    if (!name) throw new Error("Give the routine a name");
    if (prompt.length < 4) throw new Error("Describe what the bot should do");
    assertCanAddRoutine(user.id, user.plan);
    const routine = createRoutine({ userId: user.id, botId: bot.id, name, prompt, schedule });
    return NextResponse.json({ routine: { ...routine, next_run_at: computeNext(schedule) } });
  } catch (err) {
    return jsonError(err, 400);
  }
}
