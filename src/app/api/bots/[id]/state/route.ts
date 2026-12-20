import { NextRequest, NextResponse } from "next/server";
import { all } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { getLimits } from "@/lib/limits";
import { jsonError } from "@/lib/http";
import type { Approval, Task } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Fresh chat, board and approval state for the workspace after a turn. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot, role } = requireBotAccess(user.id, id, "viewer");

    const messages = all<{ id: number; role: string; content: string; meta: string; created_at: number }>(
      "SELECT id, role, content, meta, created_at FROM messages WHERE bot_id = ? ORDER BY id ASC LIMIT 200",
      id,
    );
    const tasks = all<Task>(
      `SELECT * FROM tasks WHERE bot_id = ? AND status != 'archived'
       ORDER BY CASE status WHEN 'needs_you' THEN 0 WHEN 'working' THEN 1 WHEN 'todo' THEN 2 ELSE 3 END, updated_at DESC LIMIT 60`,
      id,
    );
    const approvals = all<Approval>(
      "SELECT * FROM approvals WHERE bot_id = ? AND status = 'pending' ORDER BY created_at DESC",
      id,
    );
    const limits = getLimits(user.id, user.plan);

    return NextResponse.json({
      bot: { ...bot, status: bot.status },
      role,
      messages,
      tasks,
      approvals,
      messagesUsed: limits.messages.used,
      messageLimit: limits.messages.limit,
    });
  } catch (err) {
    return jsonError(err, 401);
  }
}
