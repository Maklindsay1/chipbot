#!/usr/bin/env node
/**
 * Answer-quality check against a running ChipBot server.
 *
 *   CHIPBOT_URL=http://localhost:3000 \
 *   CHIPBOT_EVAL_EMAIL=you@example.com \
 *   CHIPBOT_EVAL_PASSWORD=your-password \
 *   npm run evals
 *
 * Exits with code 1 when a check fails, so a deploy script can stop.
 */

const base = (process.env.CHIPBOT_URL || "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.CHIPBOT_EVAL_EMAIL;
const password = process.env.CHIPBOT_EVAL_PASSWORD;

if (!email || !password) {
  console.error("Set CHIPBOT_EVAL_EMAIL and CHIPBOT_EVAL_PASSWORD first.");
  process.exit(2);
}

const login = await fetch(`${base}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) {
  console.error(`Login failed: ${login.status} ${await login.text()}`);
  process.exit(2);
}

const cookie = login.headers.getSetCookie?.().map((c) => c.split(";")[0]).join("; ") ?? "";
const run = await fetch(`${base}/api/evals`, {
  method: "POST",
  headers: { cookie },
});
const data = await run.json().catch(() => ({}));
if (!run.ok) {
  console.error(`Checks failed to run: ${run.status} ${data.error ?? ""}`);
  process.exit(2);
}

for (const result of data.results ?? []) {
  console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.id}  ${result.latencyMs}ms  ${result.detail}`);
}
console.log(`\n${data.passed}/${data.total} checks passed`);
process.exit(data.passed === data.total ? 0 : 1);
