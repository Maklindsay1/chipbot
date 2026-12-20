import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { requireBotAccess } from "@/lib/access";
import { resolveApproval } from "@/lib/agent/run";
import { jsonError, sse } from "@/lib/http";
import { allowTool } from "@/lib/prefs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    const body = (await req.json()) as { decision?: string; remember?: boolean };
    const decision = body.decision === "deny" ? "deny" : "approve";
    // Validate it exists and is pending before the stream opens.
    const { get } = await import("@/lib/db");
    const approval = get<{ status: string; tool: string; bot_id: string }>(
      "SELECT status, tool, bot_id FROM approvals WHERE id = ?",
      id,
    );
    if (!approval) return jsonError("Approval not found", 404);
    requireBotAccess(user.id, approval.bot_id, "editor");
    if (body.remember && decision === "approve") allowTool(user.id, approval.tool);
    if (approval.status !== "pending") return jsonError("This approval is already resolved", 409);

    return sse(async (send) => {
      send({ type: "status", status: "working" });
      await resolveApproval({ approvalId: id, userId: user.id, decision, emit: send });
    });
  } catch (err) {
    return jsonError(err, 400);
  }
}
