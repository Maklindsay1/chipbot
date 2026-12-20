/* Outgoing email through Resend (one HTTPS call, no SDK).
   When no key is set the app says so instead of pretending it sent mail. */

export function emailConfigured(): boolean {
  return !!(process.env.RESEND_API_KEY && process.env.CHIPBOT_MAIL_FROM);
}

export function mailFrom(): string {
  return process.env.CHIPBOT_MAIL_FROM || "ChipBot <onboarding@resend.dev>";
}

export class EmailNotConfigured extends Error {
  constructor() {
    super("Email is not set up on this server. Set RESEND_API_KEY and CHIPBOT_MAIL_FROM.");
  }
}

export async function sendEmail(opts: { to: string; subject: string; text: string }): Promise<void> {
  if (!emailConfigured()) throw new EmailNotConfigured();
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: mailFrom(),
      to: [opts.to],
      subject: opts.subject.slice(0, 200),
      text: opts.text.slice(0, 50_000),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) detail = body.message;
    } catch {
      /* keep the status */
    }
    throw new Error(`Email service said: ${detail}`);
  }
}
