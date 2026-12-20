import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { botAccess, requireBotAccess } from "@/lib/access";
import { runRoutine } from "@/lib/routines";
import { assertCanSendMessage, countMessage } from "@/lib/limits";
import { jsonError, sse } from "@/lib/http";
import type { Routine } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const routine = get<Routine>("SELECT * FROM routines WHERE id = ?", id);
    if (!routine || !botAccess(user.id, routine.bot_id)) return jsonError("Routine not found", 404);
    requireBotAccess(user.id, routine.bot_id, "editor");
    // The run counts as a message from the person who started it.
    assertCanSendMessage(user.id, user.plan);
    countMessage(user.id);

    return sse(async (send) => {
      send({ type: "notice", text: `Running “${routine.name}” now…`, level: "info" });
      const result = await runRoutine(routine, user.id);
      send({ type: "notice", text: result.ok ? "Routine finished." : `Routine failed: ${result.note}`, level: result.ok ? "info" : "error" });
      send({ type: "done" });
    });
  } catch (err) {
    return jsonError(err, 400);
  }
}
