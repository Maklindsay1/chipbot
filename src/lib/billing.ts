import crypto from "node:crypto";
import { all, get, run } from "./db";
import { getPref, setPref } from "./prefs";

/* Pro plan through Stripe Checkout (hosted page) and a signed webhook.
   Without STRIPE_SECRET_KEY, STRIPE_PRICE_PRO and STRIPE_WEBHOOK_SECRET the
   app says billing is not set up and shows no fake buttons. */

const STRIPE_API = "https://api.stripe.com/v1";

export function billingConfigured(): boolean {
  return !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_PRO);
}

export function webhookConfigured(): boolean {
  return !!process.env.STRIPE_WEBHOOK_SECRET;
}

async function stripePost(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(`${STRIPE_API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
    error?: { message?: string };
  };
  if (!res.ok) throw new Error(`Stripe said: ${body.error?.message ?? `HTTP ${res.status}`}`);
  return body;
}

export async function createCheckout(userId: string, email: string, origin: string): Promise<string> {
  if (!billingConfigured()) throw new Error("Billing is not set up on this server.");
  const session = await stripePost("/checkout/sessions", {
    mode: "subscription",
    "line_items[0][price]": process.env.STRIPE_PRICE_PRO ?? "",
    "line_items[0][quantity]": "1",
    customer_email: email,
    client_reference_id: userId,
    "metadata[user_id]": userId,
    "subscription_data[metadata][user_id]": userId,
    success_url: `${origin}/settings?tab=account&notice=${encodeURIComponent("Payment received. Your plan is being updated.")}`,
    cancel_url: `${origin}/settings?tab=account&error=${encodeURIComponent("Checkout cancelled. No charge was made.")}`,
  });
  const url = typeof session.url === "string" ? session.url : "";
  if (!url) throw new Error("Stripe did not return a checkout page.");
  return url;
}

export async function createPortal(userId: string, origin: string): Promise<string> {
  if (!billingConfigured()) throw new Error("Billing is not set up on this server.");
  const customer = getPref(userId, "billing.customer");
  if (!customer) throw new Error("No billing account yet. Subscribe first.");
  const session = await stripePost("/billing_portal/sessions", {
    customer,
    return_url: `${origin}/settings?tab=account`,
  });
  const url = typeof session.url === "string" ? session.url : "";
  if (!url) throw new Error("Stripe did not return a billing page.");
  return url;
}

/** Check a Stripe signature header against the raw body. */
export function verifyStripeSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const [k, ...rest] = p.split("=");
      return [k.trim(), rest.join("=").trim()];
    }),
  ) as { t?: string; v1?: string };
  if (!parts.t || !parts.v1 || !/^\d+$/.test(parts.t)) return false;
  const age = Math.abs(Date.now() / 1000 - Number(parts.t));
  if (age > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function setPlan(userId: string, plan: "free" | "pro"): void {
  run("UPDATE users SET plan = ? WHERE id = ?", plan, userId);
}

function userForCustomer(customerId: string): string | null {
  const row = get<{ user_id: string }>(
    "SELECT user_id FROM settings WHERE key = 'billing.customer' AND value = ?",
    customerId,
  );
  return row?.user_id ?? null;
}

/** Handle one Stripe event. Returns a short note for the response. */
export function handleStripeEvent(event: { type?: string; data?: { object?: Record<string, unknown> } }): string {
  const obj = event.data?.object ?? {};
  const userIdFrom = (o: Record<string, unknown>): string => {
    const meta = (o.metadata ?? {}) as Record<string, string>;
    return meta.user_id || String(o.client_reference_id ?? "");
  };

  switch (event.type) {
    case "checkout.session.completed": {
      const userId = userIdFrom(obj);
      if (!userId) return "no user on session";
      if (typeof obj.customer === "string" && obj.customer) setPref(userId, "billing.customer", obj.customer);
      setPlan(userId, "pro");
      return "plan set to pro";
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const userId = userIdFrom(obj) || userForCustomer(String(obj.customer ?? ""));
      if (!userId) return "no user on subscription";
      const active = obj.status === "active" || obj.status === "trialing" || obj.status === "past_due";
      setPlan(userId, active ? "pro" : "free");
      return active ? "plan stays pro" : "plan set to free";
    }
    case "customer.subscription.deleted": {
      const userId = userIdFrom(obj) || userForCustomer(String(obj.customer ?? ""));
      if (!userId) return "no user on subscription";
      setPlan(userId, "free");
      return "plan set to free";
    }
    default:
      return "ignored";
  }
}

/** Only used by tests and the health page. */
export function planCounts(): { free: number; pro: number } {
  const rows = all<{ plan: string; n: number }>("SELECT plan, COUNT(*) AS n FROM users GROUP BY plan");
  return {
    free: rows.find((r) => r.plan === "free")?.n ?? 0,
    pro: rows.find((r) => r.plan === "pro")?.n ?? 0,
  };
}
