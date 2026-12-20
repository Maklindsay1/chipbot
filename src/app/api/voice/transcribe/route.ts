import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { transcribeAudio } from "@/lib/voice";
import { logError } from "@/lib/errors";
import { jsonError } from "@/lib/http";

export const maxDuration = 60;

/** Speech-to-text for browsers that cannot do it themselves. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const form = await req.formData();
    const file = form.get("audio");
    if (!(file instanceof File)) throw new Error("No audio was sent.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await transcribeAudio(user.id, bytes, file.type);
    return NextResponse.json(result);
  } catch (err) {
    logError("voice/transcribe", err);
    return jsonError(err, 400);
  }
}
