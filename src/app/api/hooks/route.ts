import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/db";
import { assertCanSendMessage, countMessage } from "@/lib/limits";
import { runAgent } from "@/lib/agent/run";
import { ensureBotComputer } from "@/lib/sandbox";
import { logError } from "@/lib/errors";
import { jsonError } from "@/lib/http";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Who owns this API token? The token itself is never stored. */
function userForToken(token: string): { id: string; plan: string } | null {
  if (!token) return null;
  return (
    get<{ id: string; plan: string }>(
      `SELECT u.id, u.plan FROM settings s JOIN users u ON u.id = s.user_id
       WHERE s.key = 'api.token_hash' AND s.value = ?`,
      hashToken(token),
    ) ?? null
  );
}

/**
 * Inbound API: another tool can send a message to a bot and get the answer back.
 * POST /api/hooks with "Authorization: Bearer <token>" and {"message": "..."}.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    const user = userForToken(token);
    if (!user) return NextResponse.json({ error: "Bad token" }, { status: 401 });

    const body = (await req.json()) as { message?: string; bot_id?: string };
    const message = (body.message ?? "").trim();
    if (!message) throw new Error("Send a message");
    if (message.length > 4000) throw new Error("Message is too long");

    const bot =
      (body.bot_id
        ? get<Bot>("SELECT * FROM bots WHERE id = ? AND user_id = ?", body.bot_id, user.id)
        : undefined) ?? get<Bot>("SELECT * FROM bots WHERE user_id = ? ORDER BY created_at ASC LIMIT 1", user.id);
    if (!bot) throw new Error("This account has no bot yet. Create one in ChipBot first.");

    assertCanSendMessage(user.id, user.plan);
    countMessage(user.id);

    let reply = "";
    let provider = "";
    let demo = false;
    await ensureBotComputer(bot.id, bot.name, bot.job);
    await runAgent({
      bot,
      userId: user.id,
      userText: message,
      emit: (event) => {
        if (event.type === "message") {
          reply = event.content;
          provider = event.provider ?? provider;
          demo = event.demo ?? demo;
        }
        if (event.type === "approval" && !reply) {
          reply = `Needs your approval in ChipBot: ${event.summary}`;
        }
      },
    });

    return NextResponse.json({
      bot: { id: bot.id, name: bot.name },
      reply: reply || "The bot finished without a spoken answer. Open ChipBot to see its work.",
      provider,
      demo,
    });
  } catch (err) {
    logError("hooks", err);
    return jsonError(err, 400);
  }
}
