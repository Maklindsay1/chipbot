import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createCheckout } from "@/lib/billing";
import { publicOrigin, jsonError } from "@/lib/http";

/** Start a Stripe checkout for the Pro plan. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const url = await createCheckout(user.id, user.email, publicOrigin(req));
    return NextResponse.json({ url });
  } catch (err) {
    return jsonError(err, 400);
  }
}
