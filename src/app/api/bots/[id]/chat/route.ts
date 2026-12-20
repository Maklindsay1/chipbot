import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { assertCanSendMessage, countMessage } from "@/lib/limits";
import { runAgent } from "@/lib/agent/run";
import { ensureBotComputer } from "@/lib/sandbox";
import { jsonError, sse } from "@/lib/http";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "editor");
    const body = (await req.json()) as { message?: string };
    const message = (body.message ?? "").trim();
    if (!message) throw new Error("Message is empty");
    if (message.length > 4000) throw new Error("Message is too long");
    assertCanSendMessage(user.id, user.plan);
    countMessage(user.id);

    return sse(async (send) => {
      await ensureBotComputer(bot.id, bot.name, bot.job);
      await runAgent({ bot, userId: user.id, userText: message, emit: send });
    });
  } catch (err) {
    return jsonError(err, 400);
  }
}
