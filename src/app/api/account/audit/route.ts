import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { auditCsv } from "@/lib/account";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Approval history as a CSV file for a client audit. */
export async function GET() {
  try {
    const user = await requireUser();
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(auditCsv(user.id), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="chipbot-approvals-${day}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return jsonError(err, 401);
  }
}
