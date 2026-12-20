import { all } from "../db";
import { decryptKey } from "../util";

/* One router, many OpenAI-compatible providers. Cheap models for small steps,
   strong models for hard steps. Keys come from env vars or per-user BYOK. */

export type Tier = "cheap" | "strong";
export type ProviderId =
  | "gemini"
  | "groq"
  | "openrouter"
  | "cloudflare"
  | "zai"
  | "ovh"
  | "kilo"
  | "pollinations"
  | "ollama"
  | "demo";

export type ProviderDef = {
  id: ProviderId;
  label: string;
  keyEnv?: string;
  accountEnv?: string;
  baseUrl: (accountId: string) => string;
  models: Record<Tier, string>;
  dailyCap: number;
  note: string;
  /** True for a free public lane that needs no key at all. */
  free?: boolean;
};

export const PROVIDERS: ProviderDef[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    keyEnv: "GEMINI_API_KEY",
    baseUrl: () => "https://generativelanguage.googleapis.com/v1beta/openai",
    models: { cheap: "gemini-2.0-flash-lite", strong: "gemini-2.5-flash" },
    dailyCap: 1200,
    note: "Generous free tier. Good all-round fallback.",
  },
  {
    id: "groq",
    label: "Groq",
    keyEnv: "GROQ_API_KEY",
    baseUrl: () => "https://api.groq.com/openai/v1",
    models: { cheap: "llama-3.1-8b-instant", strong: "llama-3.3-70b-versatile" },
    dailyCap: 1000,
    note: "Very fast Llama models.",
  },
  {
    id: "openrouter",
    label: "OpenRouter (:free)",
    keyEnv: "OPENROUTER_API_KEY",
    baseUrl: () => "https://openrouter.ai/api/v1",
    models: { cheap: "meta-llama/llama-3.2-3b-instruct:free", strong: "meta-llama/llama-3.3-70b-instruct:free" },
    dailyCap: 50,
    note: "Many models. Filter for models with a :free suffix.",
  },
  {
    id: "cloudflare",
    label: "Cloudflare Workers AI",
    keyEnv: "CLOUDFLARE_API_KEY",
    accountEnv: "CLOUDFLARE_ACCOUNT_ID",
    baseUrl: (accountId) =>
      accountId
        ? `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`
        : "https://api.cloudflare.com/client/v4/accounts/CHIPBOT_MISSING_ACCOUNT/ai/v1",
    models: { cheap: "@cf/meta/llama-3.1-8b-instruct", strong: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
    dailyCap: 300,
    note: "Needs an account ID as well as the key.",
  },
  {
    id: "zai",
    label: "Z.AI GLM Flash",
    keyEnv: "ZAI_API_KEY",
    baseUrl: () => "https://api.z.ai/api/paas/v4",
    models: { cheap: "glm-4.5-flash", strong: "glm-4.5-flash" },
    dailyCap: 500,
    note: "GLM Flash is free and quick for small steps.",
  },
  /* Free lanes: no key, no account, no admin cost. Limits are per server IP and
     best effort, so they sit after every keyed provider and before local Ollama. */
  {
    id: "ovh",
    label: "OVHcloud AI Endpoints (free, no key)",
    baseUrl: () => "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
    models: { cheap: "gpt-oss-20b", strong: "gpt-oss-120b" },
    dailyCap: 240,
    note: "No key. About 2 requests a minute for each model and IP address. Hosted in the EU.",
    free: true,
  },
  {
    id: "kilo",
    label: "Kilo free gateway (no key)",
    baseUrl: () => "https://ai-gateway.kilo.ai/api/v1",
    /* A named free model, not "auto": auto can land on a reasoning-only model
       that returns no text and looks like an empty reply. */
    models: { cheap: "upstage/solar-mini-4-5-free", strong: "upstage/solar-mini-4-5-free" },
    dailyCap: 400,
    note: "No key. About 200 requests an hour for each IP address. Solar Mini 4.5 is free.",
    free: true,
  },
  {
    id: "pollinations",
    label: "Pollinations (free, no key)",
    baseUrl: () => "https://text.pollinations.ai/openai",
    models: { cheap: "openai-fast", strong: "openai-fast" },
    dailyCap: 60,
    note: "No key. 100 replies a day for each IP, one at a time. Best effort, no uptime promise.",
    free: true,
  },
  {
    id: "ollama",
    label: "Local Ollama",
    baseUrl: () => process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/v1",
    models: { cheap: "llama3.2", strong: "llama3.1:8b" },
    dailyCap: 100000,
    note: "Last fallback. Runs on your own machine.",
  },
  {
    id: "demo",
    label: "ChipBot demo model",
    baseUrl: () => "",
    models: { cheap: "chipbot-demo", strong: "chipbot-demo" },
    dailyCap: 100000,
    note: "Built-in rule-based model. No key needed. Add a provider key for real answers.",
  },
];

export type Candidate = {
  def: ProviderDef;
  tier: Tier;
  model: string;
  apiKey: string;
  accountId: string;
  source: "byok" | "env" | "free" | "builtin";
};

/** Free keyless lanes are on by default. CHIPBOT_FREE_LANES=off turns them off. */
export function freeLanesEnabled(): boolean {
  return process.env.CHIPBOT_FREE_LANES !== "off";
}

export function providerById(id: string): ProviderDef | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

type KeyRow = { provider: string; api_key: string; meta: string };

export function userKeyRows(userId: string): KeyRow[] {
  return all<KeyRow>("SELECT provider, api_key, meta FROM user_keys WHERE user_id = ?", userId);
}

/** Providers that have a key for this user, in priority order. */
export function candidatesFor(userId: string, tier: Tier): Candidate[] {
  const list: Candidate[] = [];
  const byok = new Map(userKeyRows(userId).map((r) => [r.provider, r]));

  for (const def of PROVIDERS) {
    if (def.id === "demo" || def.id === "ollama") continue;
    if (def.free) {
      if (freeLanesEnabled()) {
        list.push({ def, tier, model: def.models[tier], apiKey: "", accountId: "", source: "free" });
      }
      continue;
    }
    const own = byok.get(def.id);
    if (own) {
      const meta = safeJson(own.meta);
      list.push({
        def,
        tier,
        model: def.models[tier],
        apiKey: decryptKey(own.api_key),
        accountId: String(meta.accountId ?? process.env.CLOUDFLARE_ACCOUNT_ID ?? ""),
        source: "byok",
      });
      continue;
    }
    if (!def.keyEnv) continue;
    const envKey = process.env[def.keyEnv];
    if (envKey) {
      list.push({
        def,
        tier,
        model: def.models[tier],
        apiKey: envKey,
        accountId: String((def.accountEnv && process.env[def.accountEnv]) || ""),
        source: "env",
      });
    }
  }

  const ollamaByok = byok.get("ollama");
  if (ollamaByok || process.env.OLLAMA_BASE_URL) {
    const def = providerById("ollama")!;
    list.push({
      def,
      tier,
      model: def.models[tier],
      apiKey: ollamaByok ? decryptKey(ollamaByok.api_key) : "",
      accountId: "",
      source: ollamaByok ? "byok" : "env",
    });
  }

  const demo = providerById("demo")!;
  list.push({ def: demo, tier, model: demo.models[tier], apiKey: "", accountId: "", source: "builtin" });
  return list;
}

function safeJson(value: string): Record<string, unknown> {
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return {};
  }
}
