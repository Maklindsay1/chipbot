import { NextRequest } from "next/server";
import { get } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { deskSnapshot } from "@/lib/desk";
import { jsonError, sleep, sse } from "@/lib/http";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Live desk stream: one snapshot every 2 seconds. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "viewer");

    return sse(async (send) => {
      const until = Date.now() + 5 * 60 * 1000;
      while (Date.now() < until && !req.signal.aborted) {
        const fresh = get<Bot>("SELECT * FROM bots WHERE id = ?", id) ?? bot;
        send({ type: "desk", snapshot: deskSnapshot(fresh), at: Date.now() });
        await sleep(2000);
      }
      send({ type: "end" });
    });
  } catch (err) {
    return jsonError(err, 401);
  }
}
