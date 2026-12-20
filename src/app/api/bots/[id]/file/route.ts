import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { jsonError } from "@/lib/http";
import { botFilePath } from "@/lib/sandbox";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";

/* Download one file from the bot's workspace. Paths are checked against the root. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "viewer");
    const rel = req.nextUrl.searchParams.get("path") ?? "";
    if (!rel) throw new Error("No file path");
    const target = botFilePath(bot.id, rel);
    const stat = fs.statSync(target);
    if (!stat.isFile()) throw new Error("Not a file");
    if (stat.size > 25 * 1024 * 1024) throw new Error("File is too large to download");

    const data = fs.readFileSync(target);
    const name = path.basename(target);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name.replace(/"/g, "")}"`,
        "Content-Length": String(stat.size),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return jsonError(err, 404);
  }
}
