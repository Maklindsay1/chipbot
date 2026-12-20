import { NextResponse } from "next/server";
import { requireUser, signOutEverywhere } from "@/lib/auth";
import { jsonError } from "@/lib/http";

/** Sign out on every device. Uses the signed-in account, not a token in the body. */
export async function DELETE() {
  try {
    const user = await requireUser();
    await signOutEverywhere(user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err, 401);
  }
}
