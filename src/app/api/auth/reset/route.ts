import { NextRequest, NextResponse } from "next/server";
import { finishPasswordReset } from "@/lib/password-reset";
import { jsonError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { token?: string; password?: string };
    finishPasswordReset(body.token ?? "", body.password ?? "");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err, 400);
  }
}
