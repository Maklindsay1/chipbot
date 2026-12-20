#!/usr/bin/env node
/**
 * Tiny OpenAI-compatible stub for local checks. It streams one JSON reply in
 * small pieces, so the streaming path can be tested without a paid provider.
 *
 *   node scripts/fake-llm.mjs 11500
 *   OLLAMA_BASE_URL=http://127.0.0.1:11500/v1 npm run dev
 */
import http from "node:http";

const port = Number(process.argv[2] || 11500);
const JSON_REPLY = '{"type":"message","text":"Hello. This answer arrives in pieces, and the JSON never shows on screen."}';

const server = http.createServer((req, res) => {
  if (req.method !== "POST") {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    let stream = false;
    try {
      stream = !!JSON.parse(body).stream;
    } catch {
      /* ignore */
    }
    if (!stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON_REPLY } }] }));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    const pieces = JSON_REPLY.match(/[\s\S]{1,6}/g) ?? [];
    let i = 0;
    const timer = setInterval(() => {
      if (i >= pieces.length) {
        clearInterval(timer);
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pieces[i++] } }] })}\n\n`);
    }, 130);
    res.on("close", () => clearInterval(timer));
  });
});

server.listen(port, "127.0.0.1", () => console.log(`fake llm on ${port}`));
