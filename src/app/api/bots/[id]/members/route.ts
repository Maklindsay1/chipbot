import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import {
  addBotMember,
  botMembers,
  isRole,
  removeBotMember,
  requireBotAccess,
  type Role,
} from "@/lib/access";
import { sendEmail, emailConfigured } from "@/lib/email";
import { publicOrigin, jsonError } from "@/lib/http";
import { logEvent } from "@/lib/events";
import { errorMessage } from "@/lib/util";

export const dynamic = "force-dynamic";

/** Who is on this bot. Any member can see the team. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    requireBotAccess(user.id, id);
    return NextResponse.json({ members: botMembers(id) });
  } catch (err) {
    return jsonError(err, errorMessage(err) === "Not signed in" ? 401 : 404);
  }
}

/** Owner only: invite a teammate, or change the role of one already on the bot. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const { bot } = requireBotAccess(user.id, id, "owner");
    const body = (await req.json()) as { email?: string; role?: string };
    const email = (body.email ?? "").trim().toLowerCase();
    const role: Role = isRole(body.role) ? body.role : "editor";
    if (role === "owner") throw new Error("A bot has one owner.");
    if (!email) throw new Error("Enter your teammate's email.");

    const person = get<{ id: string; name: string; email: string }>(
      "SELECT id, name, email FROM users WHERE email = ?",
      email,
    );
    if (!person) throw new Error("No ChipBot account uses that email. Ask them to sign up first.");
    if (person.id === user.id) throw new Error("You are already on this bot.");

    const before = get<{ role: string }>(
      "SELECT role FROM bot_members WHERE bot_id = ? AND user_id = ?",
      bot.id,
      person.id,
    );
    addBotMember(bot.id, person.id, role);
    logEvent(
      bot.id,
      "team",
      before ? `${user.name} made ${person.name} ${role}` : `${user.name} added ${person.name} as ${role}`,
      { role },
    );

    if (!before && emailConfigured()) {
      const link = `${publicOrigin(req)}/bots/${bot.id}`;
      await sendEmail({
        to: person.email,
        subject: `${user.name} shared a bot with you`,
        text: `${user.name} added you to "${bot.name}" in ChipBot as ${role}.\n\nOpen it: ${link}\n\nYou can leave the bot from its Details pane.`,
      }).catch(() => null);
    }

    return NextResponse.json({ members: botMembers(bot.id) });
  } catch (err) {
    return jsonError(err, 400);
  }
}

/** Owner removes a teammate. A member can remove themselves (leave). */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const body = (await req.json().catch(() => ({}))) as { userId?: string };
    const target = body.userId ?? "";
    const { bot, role } = requireBotAccess(user.id, id);
    if (!target) throw new Error("Pick a teammate.");
    if (role !== "owner" && target !== user.id) throw new Error("Only the owner can remove teammates.");
    if (target === bot.user_id) throw new Error("The owner cannot be removed.");

    const member = get<{ name: string }>(
      "SELECT u.name FROM bot_members m JOIN users u ON u.id = m.user_id WHERE m.bot_id = ? AND m.user_id = ?",
      bot.id,
      target,
    );
    if (!member) throw new Error("That person is not on this bot.");

    removeBotMember(bot.id, target);
    logEvent(bot.id, "team", `${member.name} left the bot`, { by: target === user.id ? "self" : user.name });
    return NextResponse.json({ members: botMembers(bot.id) });
  } catch (err) {
    return jsonError(err, 400);
  }
}
