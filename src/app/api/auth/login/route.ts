import { NextRequest, NextResponse } from "next/server";
import { createSession, signIn } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const user = signIn(body.email ?? "", body.password ?? "");
    await createSession(user.id);
    return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } });
  } catch (err) {
    return jsonError(err, 401);
  }
}
