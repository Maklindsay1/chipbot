import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireUser, SESSION_COOKIE } from "@/lib/auth";
import { deleteAccount } from "@/lib/account";
import { logError } from "@/lib/errors";
import { jsonError } from "@/lib/http";

/** Delete the account, its bots, chats, files, tokens and memories. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = (await req.json()) as { password?: string; confirm?: string };
    await deleteAccount(user.id, body.password ?? "", body.confirm ?? "");
    const jar = await cookies();
    jar.delete(SESSION_COOKIE);
    return NextResponse.json({ ok: true });
  } catch (err) {
    logError("account/delete", err);
    return jsonError(err, 400);
  }
}
