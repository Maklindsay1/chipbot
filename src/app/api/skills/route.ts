import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { createSkill, deleteSkill, listSkills } from "@/lib/skills";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    return NextResponse.json({ skills: listSkills(user.id) });
  } catch (err) {
    return jsonError(err, 401);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = (await req.json()) as { botId?: string; name?: string; prompt?: string };
    const name = (body.name ?? "").trim();
    const prompt = (body.prompt ?? "").trim();
    if (!name) throw new Error("Give the skill a name");
    if (!prompt) throw new Error("Write what the bot should do");
    const bot = body.botId ? get<Bot>("SELECT * FROM bots WHERE id = ? AND user_id = ?", body.botId, user.id) : undefined;
    const skill = createSkill({ userId: user.id, botId: bot?.id ?? null, name, prompt });
    return NextResponse.json({ skill });
  } catch (err) {
    return jsonError(err, 400);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUser();
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!id) throw new Error("No skill id");
    deleteSkill(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err, 400);
  }
}
