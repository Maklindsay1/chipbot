import { NextRequest, NextResponse } from "next/server";
import { get, now, run } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { jsonError } from "@/lib/http";
import type { Task } from "@/lib/types";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const task = get<Task>("SELECT * FROM tasks WHERE id = ?", id);
    if (!task) return jsonError("Task not found", 404);
    requireBotAccess(user.id, task.bot_id, "editor");
    const body = (await req.json()) as { status?: string };
    const status = body.status ?? "";
    if (!["todo", "working", "needs_you", "done"].includes(status)) throw new Error("Unknown task status");
    run("UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?", status, now(), id);
    return NextResponse.json({ task: { ...task, status } });
  } catch (err) {
    return jsonError(err, 400);
  }
}
