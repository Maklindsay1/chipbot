import { get, now, run, today } from "../db";
import type { ChatMessage } from "../types";
import { demoComplete } from "./demo-model";
import { PROVIDERS, candidatesFor, type Candidate, type Tier } from "./providers";

/* Router entry point: picks a provider, retries the next one on failure,
   tracks uptime, speed and daily quota. */

export type Completion = {
  text: string;
  provider: string;
  providerLabel: string;
  model: string;
  latencyMs: number;
  demo: boolean;
  attempts: { provider: string; ok: boolean; error?: string }[];
};

export type StatRow = {
  provider: string;
  model: string;
  user_id: string;
  day: string;
  ok: number;
  fail: number;
  calls: number;
  latency_ms: number;
  last_error: string;
  cooldown_until: number;
};

class ProviderError extends Error {
  status: number;
  retryAfterMs: number;
  constructor(message: string, status: number, retryAfterMs = 0) {
    super(message);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

function getStat(provider: string, userId: string): StatRow | undefined {
  return get<StatRow>(
    "SELECT * FROM provider_stats WHERE provider = ? AND user_id = ? AND day = ?",
    provider,
    userId,
    today(),
  );
}

function recordStat(
  provider: string,
  model: string,
  userId: string,
  ok: boolean,
  latencyMs: number,
  error: string,
  cooldownMs: number,
): void {
  const prev = getStat(provider, userId);
  const calls = (prev?.calls ?? 0) + 1;
  const okCount = (prev?.ok ?? 0) + (ok ? 1 : 0);
  const failCount = (prev?.fail ?? 0) + (ok ? 0 : 1);
  const avg = prev && prev.calls > 0 ? Math.round((prev.latency_ms * prev.calls + latencyMs) / calls) : latencyMs;
  run(
    `INSERT INTO provider_stats (provider, model, user_id, day, ok, fail, calls, latency_ms, last_error, cooldown_until, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(provider, user_id, day) DO UPDATE SET
       model = excluded.model, ok = excluded.ok, fail = excluded.fail, calls = excluded.calls,
       latency_ms = excluded.latency_ms, last_error = excluded.last_error,
       cooldown_until = excluded.cooldown_until, updated_at = excluded.updated_at`,
    provider,
    model,
    userId,
    today(),
    okCount,
    failCount,
    calls,
    avg,
    error.slice(0, 300),
    ok ? 0 : now() + cooldownMs,
    now(),
  );
}

function cooldownFor(status: number): number {
  if (status === 429 || status === 402 || status === 403) return 10 * 60 * 1000;
  if (status >= 500) return 2 * 60 * 1000;
  return 60 * 1000;
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) return String((part as { text: unknown }).text);
        return "";
      })
      .join("");
  }
  return "";
}

function providerHeaders(candidate: Candidate): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (candidate.apiKey) headers.Authorization = `Bearer ${candidate.apiKey}`;
  if (candidate.def.id === "openrouter") {
    headers["HTTP-Referer"] = "https://chipbot.local";
    headers["X-Title"] = "ChipBot";
  }
  return headers;
}

/** A provider error that happened after words already reached the screen. */
class StreamBroken extends Error {}

/** Read an OpenAI-style SSE stream and pass text deltas on as they arrive. */
async function streamProvider(
  candidate: Candidate,
  messages: ChatMessage[],
  maxTokens: number,
  temperature: number,
  onDelta: (delta: string) => void,
): Promise<string> {
  const base = candidate.def.baseUrl(candidate.accountId).replace(/\/+$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: providerHeaders(candidate),
    body: JSON.stringify({ model: candidate.model, messages, temperature, max_tokens: maxTokens, stream: true }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok || !res.body) {
    let detail = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } | string };
      detail = typeof body.error === "string" ? body.error : body.error?.message ?? "";
    } catch {
      detail = await res.text().catch(() => "");
    }
    const retryAfter = Number(res.headers.get("retry-after") ?? 0) * 1000;
    throw new ProviderError(detail || `HTTP ${res.status}`, res.status, retryAfter);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut = buffer.indexOf("\n");
      while (cut >= 0) {
        const line = buffer.slice(0, cut).trim();
        buffer = buffer.slice(cut + 1);
        cut = buffer.indexOf("\n");
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const chunk = JSON.parse(data) as {
            choices?: { delta?: { content?: unknown } }[];
            error?: { message?: string };
          };
          if (chunk.error?.message) throw new StreamBroken(chunk.error.message);
          const delta = textFromContent(chunk.choices?.[0]?.delta?.content);
          if (delta) {
            text += delta;
            onDelta(delta);
          }
        } catch (err) {
          if (err instanceof StreamBroken) throw err;
          /* a half line or an unusual chunk: keep reading */
        }
      }
    }
  } catch (err) {
    if (err instanceof StreamBroken) throw err;
  }

  if (!text) throw new ProviderError("Empty reply from provider", 502);
  return text;
}

async function callProvider(
  candidate: Candidate,
  messages: ChatMessage[],
  maxTokens: number,
  temperature: number,
  onDelta?: (delta: string) => void,
): Promise<string> {
  if (candidate.def.id === "demo") {
    return demoComplete(messages);
  }
  if (onDelta) return streamProvider(candidate, messages, maxTokens, temperature, onDelta);

  const base = candidate.def.baseUrl(candidate.accountId).replace(/\/+$/, "");
  const headers = providerHeaders(candidate);

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: candidate.model, messages, temperature, max_tokens: maxTokens, stream: false }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } | string };
      detail = typeof body.error === "string" ? body.error : body.error?.message ?? "";
    } catch {
      detail = await res.text().catch(() => "");
    }
    const retryAfter = Number(res.headers.get("retry-after") ?? 0) * 1000;
    throw new ProviderError(detail || `HTTP ${res.status}`, res.status, retryAfter);
  }

  const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
  const text = textFromContent(body.choices?.[0]?.message?.content);
  if (!text) throw new ProviderError("Empty reply from provider", 502);
  return text;
}

export async function complete(opts: {
  userId: string;
  tier: Tier;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  /** When set, replies stream word by word to this callback. */
  onDelta?: (delta: string) => void;
}): Promise<Completion> {
  const { userId, tier, messages, onDelta } = opts;
  const maxTokens = opts.maxTokens ?? 900;
  const temperature = opts.temperature ?? 0.4;
  const candidates = candidatesFor(userId, tier);
  const attempts: Completion["attempts"] = [];
  const started = Date.now();

  let streamed = false;
  const delta = (chunk: string) => {
    streamed = true;
    onDelta?.(chunk);
  };

  for (const candidate of candidates) {
    const stats = getStat(candidate.def.id, userId);
    if (stats && stats.cooldown_until > now()) {
      attempts.push({ provider: candidate.def.id, ok: false, error: "cooling down" });
      continue;
    }
    if (stats && stats.calls >= candidate.def.dailyCap) {
      attempts.push({ provider: candidate.def.id, ok: false, error: "daily quota used" });
      continue;
    }
    const t0 = Date.now();
    try {
      const text = await callProvider(candidate, messages, maxTokens, temperature, onDelta ? delta : undefined);
      const latency = Date.now() - t0;
      recordStat(candidate.def.id, candidate.model, userId, true, latency, "", 0);
      attempts.push({ provider: candidate.def.id, ok: true });
      return {
        text,
        provider: candidate.def.id,
        providerLabel: candidate.def.label,
        model: candidate.model,
        latencyMs: latency,
        demo: candidate.def.id === "demo",
        attempts,
      };
    } catch (err) {
      const latency = Date.now() - t0;
      if (streamed) {
        // Words are already on the screen. Do not repeat the answer from another provider.
        const message = err instanceof Error ? err.message : String(err);
        recordStat(candidate.def.id, candidate.model, userId, false, latency, message, cooldownFor(0));
        throw new Error(`The model stopped in the middle of its answer (${message}). Try again.`);
      }
      const isProviderError = err instanceof ProviderError;
      const status = isProviderError ? err.status : 0;
      const message = err instanceof Error ? err.message : String(err);
      const cooldown = isProviderError ? Math.max(err.retryAfterMs, cooldownFor(status)) : 60_000;
      recordStat(candidate.def.id, candidate.model, userId, false, latency, message, cooldown);
      attempts.push({ provider: candidate.def.id, ok: false, error: message.slice(0, 160) });
      console.warn(`[router] ${candidate.def.id} failed: ${message}`);
    }
  }

  throw new Error(
    `No model answered. Tried ${attempts.length} providers in ${Date.now() - started}ms. Add a key in Settings.`,
  );
}

/** Ask a vision model what is on the bot's screen. Returns a plain description. */
export async function visionComplete(opts: {
  userId: string;
  prompt: string;
  imageDataUrl: string;
}): Promise<{ text: string; provider: string; model: string }> {
  const candidates = candidatesFor(opts.userId, "strong").filter(
    (c) => c.def.id === "gemini" || c.def.id === "openrouter",
  );
  if (!candidates.length) {
    throw new Error("No vision model is set up. Add a Gemini or OpenRouter key in Settings, Models.");
  }
  const attempts: string[] = [];
  for (const candidate of candidates) {
    const model = candidate.def.id === "openrouter" ? "google/gemma-3-27b-it:free" : candidate.model;
    const base = candidate.def.baseUrl(candidate.accountId).replace(/\/+$/, "");
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: providerHeaders(candidate),
        body: JSON.stringify({
          model,
          max_tokens: 500,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: opts.prompt.slice(0, 2000) },
                { type: "image_url", image_url: { url: opts.imageDataUrl } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        attempts.push(`${candidate.def.id}: HTTP ${res.status}`);
        continue;
      }
      const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
      const text = textFromContent(body.choices?.[0]?.message?.content).trim();
      if (!text) {
        attempts.push(`${candidate.def.id}: empty reply`);
        continue;
      }
      return { text: text.slice(0, 3000), provider: candidate.def.label, model };
    } catch (err) {
      attempts.push(`${candidate.def.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`The vision model did not answer. ${attempts.join("; ")}`);
}

export type HealthRow = {
  id: string;
  label: string;
  configured: boolean;
  source: "byok" | "env" | "free" | "builtin" | "none";
  calls: number;
  ok: number;
  fail: number;
  latencyMs: number;
  cooldownUntil: number;
  model: string;
  note: string;
};

export function providerHealth(userId: string, tier: Tier = "strong"): HealthRow[] {
  return PROVIDERS.map((def) => {
    const candidates = candidatesFor(userId, tier).filter((c) => c.def.id === def.id);
    const candidate = candidates[0];
    const stats = getStat(def.id, userId);
    const configured = !!candidate || def.id === "demo";
    return {
      id: def.id,
      label: def.label,
      configured,
      source: candidate?.source ?? "none",
      calls: stats?.calls ?? 0,
      ok: stats?.ok ?? 0,
      fail: stats?.fail ?? 0,
      latencyMs: stats?.latency_ms ?? 0,
      cooldownUntil: stats?.cooldown_until ?? 0,
      model: def.models[tier],
      note: def.note,
    };
  });
}

/* Some free models ignore the JSON rule and send a Hermes-style call:
   <|tool_call:start|>name="run_shell"\n<|tool_arg:start|>name="command" string="true"<|tool_arg:value|>ls<|tool_arg:end|><|tool_call:end|>
   Read it so the bot still acts instead of printing the call. */
function parseTaggedToolCall(text: string): { type: string; tool: string; args: Record<string, unknown> } | null {
  const START = "<|tool_call:start|>";
  const ARG_START = "<|tool_arg:start|>";
  const ARG_VALUE = "<|tool_arg:value|>";
  const ARG_END = "<|tool_arg:end|>";
  const END = "<|tool_call:end|>";
  const start = text.indexOf(START);
  if (start < 0) return null;
  const end = text.indexOf(END, start);
  const body = text.slice(start + START.length, end > start ? end : undefined);
  const firstArg = body.indexOf(ARG_START);
  const name = /name\s*=\s*"([^"]+)"/.exec(firstArg >= 0 ? body.slice(0, firstArg) : body)?.[1];
  if (!name) return null;

  const args: Record<string, unknown> = {};
  let rest = body;
  for (;;) {
    const at = rest.indexOf(ARG_START);
    if (at < 0) break;
    rest = rest.slice(at + ARG_START.length);
    const metaEnd = rest.indexOf(ARG_VALUE);
    if (metaEnd < 0) break;
    const meta = rest.slice(0, metaEnd);
    const key = /name\s*=\s*"([^"]+)"/.exec(meta)?.[1];
    const asString = /string\s*=\s*"true"/.test(meta);
    rest = rest.slice(metaEnd + ARG_VALUE.length);
    const valueEnd = rest.indexOf(ARG_END);
    const value = valueEnd >= 0 ? rest.slice(0, valueEnd) : rest;
    if (valueEnd >= 0) rest = rest.slice(valueEnd + ARG_END.length);
    if (!key) continue;
    if (asString) {
      args[key] = value;
      continue;
    }
    try {
      args[key] = JSON.parse(value);
    } catch {
      args[key] = value;
    }
  }
  return { type: "tool", tool: name, args };
}

/** Pull the first JSON object out of a model reply, tolerating fences and prose. */
export function parseModelOutput(raw: string): { type: string; text?: string; tool?: string; args?: Record<string, unknown> } | null {
  const trimmed = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const tryParse = (s: string) => {
    try {
      const value = JSON.parse(s) as Record<string, unknown>;
      if (value && typeof value === "object") return value;
    } catch {
      /* not JSON */
    }
    return null;
  };

  const direct = tryParse(trimmed);
  if (direct) {
    return {
      type: String(direct.type ?? "message"),
      text: typeof direct.text === "string" ? direct.text : undefined,
      tool: typeof direct.tool === "string" ? direct.tool : undefined,
      args: (direct.args as Record<string, unknown>) ?? {},
    };
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const sliced = tryParse(trimmed.slice(start, end + 1));
    if (sliced) {
      return {
        type: String(sliced.type ?? "message"),
        text: typeof sliced.text === "string" ? sliced.text : undefined,
        tool: typeof sliced.tool === "string" ? sliced.tool : undefined,
        args: (sliced.args as Record<string, unknown>) ?? {},
      };
    }
  }

  const tagged = parseTaggedToolCall(trimmed);
  if (tagged) return tagged;

  if (trimmed) {
    // Never show raw tool tags to the user if the call could not be read.
    const text = trimmed.replace(/<\|tool_(?:call|arg):(?:start|end|value)\|>/g, " ").replace(/\s+/g, " ").trim();
    return { type: "message", text: text.slice(0, 4000) };
  }
  return null;
}
