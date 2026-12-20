import { NextRequest, NextResponse } from "next/server";
import { publicOrigin, jsonError } from "@/lib/http";
import { startPasswordReset } from "@/lib/password-reset";
import { emailConfigured } from "@/lib/email";

export async function POST(req: NextRequest) {
  try {
    if (!emailConfigured()) {
      return NextResponse.json(
        { error: "Email is not set up on this server. Ask the admin to reset your password." },
        { status: 503 },
      );
    }
    const body = (await req.json()) as { email?: string };
    await startPasswordReset(body.email ?? "", publicOrigin(req));
    return NextResponse.json({
      ok: true,
      message: "If that email has an account, a reset link is on its way. Check your inbox and spam folder.",
    });
  } catch (err) {
    return jsonError(err, 400);
  }
}
