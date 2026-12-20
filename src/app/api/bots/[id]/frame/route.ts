import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { captureScreen } from "@/lib/sandbox";

export const dynamic = "force-dynamic";

/** Real desktop frame when ChipBot runs in Docker mode. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = await requireUser().catch(() => null);
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  try {
    requireBotAccess(user.id, id, "viewer");
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }

  const frame = await captureScreen(id);
  if (!frame) return new NextResponse("No screen available", { status: 404 });
  return new NextResponse(new Uint8Array(frame), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}
