import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "./util";

/** Origin this server sees, which can be an internal proxy address. */
export function requestOrigin(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  return `${proto}://${host.split(",")[0].trim()}`;
}

/** Public origin a browser used: CHIPBOT_URL, else the referring page, else the proxy headers. */
export function publicOrigin(req: NextRequest): string {
  const env = (process.env.CHIPBOT_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/]+$/.test(env)) return env;

  const referrer = req.headers.get("referer") ?? req.headers.get("origin");
  if (referrer) {
    try {
      const url = new URL(referrer);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      /* ignore a malformed referrer */
    }
  }

  return requestOrigin(req);
}

export function jsonError(err: unknown, status = 400): NextResponse {
  return NextResponse.json({ error: errorMessage(err) }, { status });
}

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

/** Build an SSE response from an async runner. */
export function sse(runner: (send: (event: unknown) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await runner(send);
      } catch (err) {
        send({ type: "error", text: errorMessage(err) });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      }
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
