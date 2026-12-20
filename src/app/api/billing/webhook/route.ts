import { NextRequest, NextResponse } from "next/server";
import { handleStripeEvent, verifyStripeSignature } from "@/lib/billing";
import { logError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** Stripe webhook. The signature is checked against the raw body. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!verifyStripeSignature(raw, signature)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  try {
    const event = JSON.parse(raw) as { type?: string; data?: { object?: Record<string, unknown> } };
    const note = handleStripeEvent(event);
    console.log(`[chipbot] stripe ${event.type}: ${note}`);
    return NextResponse.json({ received: true, note });
  } catch (err) {
    logError("billing/webhook", err);
    return NextResponse.json({ received: false }, { status: 400 });
  }
}
