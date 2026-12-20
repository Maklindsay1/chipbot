import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { runEvals } from "@/lib/evals";
import { jsonError } from "@/lib/http";

export const maxDuration = 300;

/** Run the small answer-quality check for the signed-in user's model keys. */
export async function POST() {
  try {
    const user = await requireUser();
    return NextResponse.json(await runEvals(user.id));
  } catch (err) {
    return jsonError(err, 400);
  }
}
