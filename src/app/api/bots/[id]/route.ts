import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { run, DATA_DIR } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { jsonError } from "@/lib/http";
import { AVATAR_HUES, AVATAR_SHAPES } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "owner");
    const body = (await req.json()) as {
      accent?: string;
      avatar_shape?: string;
      pinned?: boolean;
      name?: string;
      job?: string;
    };
    const accent = AVATAR_HUES.find((h) => h.key === body.accent)?.key ?? bot.accent;
    const shape = AVATAR_SHAPES.find((s) => s.key === body.avatar_shape)?.key ?? bot.avatar_shape;
    const pinned = typeof body.pinned === "boolean" ? (body.pinned ? 1 : 0) : bot.pinned;
    const name = body.name !== undefined ? body.name.trim().slice(0, 40) : bot.name;
    const job = body.job !== undefined ? body.job.trim().slice(0, 400) : bot.job;
    if (!name) throw new Error("A bot needs a name");
    if (!job) throw new Error("A bot needs a job");
    run(
      "UPDATE bots SET accent = ?, avatar_shape = ?, pinned = ?, name = ?, job = ? WHERE id = ?",
      accent,
      shape,
      pinned,
      name,
      job,
      id,
    );
    return NextResponse.json({ bot: { ...bot, accent, avatar_shape: shape, pinned, name, job } });
  } catch (err) {
    return jsonError(err, 400);
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    requireBotAccess(user.id, id, "owner");
    run("DELETE FROM bots WHERE id = ?", id);
    try {
      fs.rmSync(path.join(DATA_DIR, "bots", id), { recursive: true, force: true });
    } catch {
      /* the folder may be in use */
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err, 400);
  }
}
