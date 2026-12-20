import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { exportAccount } from "@/lib/account";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Download everything the account holds as one JSON file. */
export async function GET() {
  try {
    const user = await requireUser();
    const bundle = exportAccount(user.id);
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="chipbot-data-${day}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return jsonError(err, 401);
  }
}
