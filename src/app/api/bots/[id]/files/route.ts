import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { jsonError } from "@/lib/http";
import { listBotFiles, writeBotBytes } from "@/lib/sandbox";
import { logEvent } from "@/lib/events";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024;

/* Files the user drops into the chat land in the bot's workspace/uploads. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "editor");

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Pick a file first");
    if (file.size === 0) throw new Error("That file is empty");
    if (file.size > MAX_BYTES) throw new Error("Files must be 15 MB or smaller");

    const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 80) || "upload";
    const rel = `uploads/${safeName}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await writeBotBytes(bot.id, rel, bytes);
    logEvent(bot.id, "file", `Uploaded ${saved}`, { name: safeName, size: file.size });

    return NextResponse.json({ ok: true, path: saved, name: safeName, size: file.size });
  } catch (err) {
    return jsonError(err, 400);
  }
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "viewer");
    return NextResponse.json({ files: listBotFiles(bot.id) });
  } catch (err) {
    return jsonError(err, 400);
  }
}
