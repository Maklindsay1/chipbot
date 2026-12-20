import { NextRequest, NextResponse } from "next/server";
import { get, run } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { botAccess, requireBotAccess } from "@/lib/access";
import { computeNext } from "@/lib/routines";
import { jsonError } from "@/lib/http";
import type { Routine } from "@/lib/types";

/** The routine plus an edit check. Anyone outside the bot gets a 404. */
async function openRoutine(id: string) {
  const user = await requireUser();
  const routine = get<Routine>("SELECT * FROM routines WHERE id = ?", id);
  if (!routine || !botAccess(user.id, routine.bot_id)) return { error: jsonError("Routine not found", 404) };
  requireBotAccess(user.id, routine.bot_id, "editor");
  return { routine, user };
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const opened = await openRoutine(id);
    if ("error" in opened) return opened.error;
    const { routine } = opened;
    const body = (await req.json()) as { enabled?: boolean };
    const enabled = body.enabled ? 1 : 0;
    run("UPDATE routines SET enabled = ?, next_run_at = ? WHERE id = ?", enabled, enabled ? computeNext(routine.schedule) : null, id);
    return NextResponse.json({ ok: true, enabled });
  } catch (err) {
    return jsonError(err, 400);
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const opened = await openRoutine(id);
    if ("error" in opened) return opened.error;
    run("DELETE FROM routines WHERE id = ?", id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err, 400);
  }
}
