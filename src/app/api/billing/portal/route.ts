import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createPortal } from "@/lib/billing";
import { publicOrigin, jsonError } from "@/lib/http";

/** Stripe billing portal: change card, download invoices, cancel. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const url = await createPortal(user.id, publicOrigin(req));
    return NextResponse.json({ url });
  } catch (err) {
    return jsonError(err, 400);
  }
}
