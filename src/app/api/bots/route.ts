import { NextRequest, NextResponse } from "next/server";
import { all, get, nextId, now, run } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { assertCanAddBot } from "@/lib/limits";
import { logEvent } from "@/lib/events";
import { ensureBotComputer } from "@/lib/sandbox";
import { saveMessage } from "@/lib/agent/run";
import { jsonError } from "@/lib/http";
import { AVATAR_HUES, AVATAR_SHAPES, avatarHue } from "@/lib/format";
import type { Bot } from "@/lib/types";

/* Keep the avatar inside the known presets, or derive it from the name. */
function avatarAccent(value: string | undefined, name: string): string {
  const pick = AVATAR_HUES.find((h) => h.key === value);
  if (pick) return pick.key;
  return AVATAR_HUES.find((h) => h.hue === avatarHue(name))?.key ?? AVATAR_HUES[0].key;
}

function avatarShape(value: string | undefined): string {
  return AVATAR_SHAPES.find((s) => s.key === value)?.key ?? AVATAR_SHAPES[0].key;
}


export async function GET() {
  try {
    const user = await requireUser();
    const bots = all<Bot>("SELECT * FROM bots WHERE user_id = ? ORDER BY created_at ASC", user.id);
    return NextResponse.json({ bots });
  } catch (err) {
    return jsonError(err, 401);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    assertCanAddBot(user.id, user.plan);
    const body = (await req.json()) as { name?: string; job?: string; accent?: string; avatar_shape?: string };
    const name = (body.name ?? "").trim().slice(0, 40);
    const job = (body.job ?? "").trim().slice(0, 400);
    if (!name) throw new Error("Give the bot a name");
    if (!job) throw new Error("Describe the bot's job");
    const accent = avatarAccent(body.accent, name);
    const shape = avatarShape(body.avatar_shape);

    const id = nextId("bot");
    const t = now();
    run(
      "INSERT INTO bots (id, user_id, name, job, accent, avatar_shape, status, created_at) VALUES (?,?,?,?,?,?,?,?)",
      id,
      user.id,
      name,
      job,
      accent,
      shape,
      "booting",
      t,
    );
    const bot = get<Bot>("SELECT * FROM bots WHERE id = ?", id)!;
    logEvent(id, "boot", `${name} is booting a Linux desktop`, {});
    const mode = await ensureBotComputer(id, name, job);
    run("UPDATE bots SET status = 'idle' WHERE id = ?", id);
    logEvent(id, "boot", `${name} is ready (${mode} computer)`, { mode });

    saveMessage(
      id,
      user.id,
      "assistant",
      `Hi, I'm ${name}. My job: ${job.replace(/\.$/, "")}.\n\nMy desk is ready — browser, files and a terminal. Give me a task, or teach me a routine once and I will repeat it.`,
      { welcome: true },
    );

    return NextResponse.json({ bot: { ...bot, status: "idle" } });
  } catch (err) {
    return jsonError(err, 400);
  }
}
