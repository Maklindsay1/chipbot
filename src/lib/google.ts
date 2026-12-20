import crypto from "node:crypto";
import { get, now, run } from "./db";
import { decryptKey, encryptKey } from "./util";

/* Google sign-in for the Gmail connector.
   Tokens are encrypted with the same AES-256-GCM key as provider keys and
   never leave this server. The refresh token is revoked on disconnect. */

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

/** A sign-in problem the user can fix by reconnecting Gmail. */
export class GmailAuthError extends Error {}

export function googleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** Redirect URI sent to Google. Set GOOGLE_REDIRECT_URI when the app sits behind a proxy. */
export function gmailRedirectUri(origin: string): string {
  const fromEnv = (process.env.GOOGLE_REDIRECT_URI ?? "").trim();
  return fromEnv || `${origin}/api/connectors/gmail/callback`;
}

export type GmailConfig = {
  email: string;
  refreshToken: string;
  accessToken: string;
  expiresAt: number;
  scope: string;
};

/** Read the saved Gmail connection. Returns null when Gmail is not connected. */
export function gmailConfig(userId: string): GmailConfig | null {
  const row = get<{ config: string }>("SELECT config FROM connectors WHERE user_id = ? AND provider = 'gmail'", userId);
  if (!row) return null;
  try {
    const raw = JSON.parse(row.config) as Partial<GmailConfig>;
    if (!raw || !raw.refreshToken) return null;
    return {
      email: String(raw.email ?? ""),
      refreshToken: raw.refreshToken,
      accessToken: String(raw.accessToken ?? ""),
      expiresAt: Number(raw.expiresAt ?? 0),
      scope: String(raw.scope ?? ""),
    };
  } catch {
    return null;
  }
}

export function createOAuthState(userId: string, redirectUri: string): string {
  run("DELETE FROM oauth_states WHERE expires_at < ?", now());
  const state = crypto.randomBytes(24).toString("hex");
  const t = now();
  run(
    "INSERT INTO oauth_states (state, user_id, provider, redirect_uri, created_at, expires_at) VALUES (?,?,?,?,?,?)",
    state,
    userId,
    "gmail",
    redirectUri,
    t,
    t + 10 * 60 * 1000,
  );
  return state;
}

/** Check and burn a state value. A state can be used once, in one browser session. */
export function takeOAuthState(state: string): { user_id: string; redirect_uri: string; provider: string } | null {
  const row = get<{ user_id: string; redirect_uri: string; provider: string; expires_at: number }>(
    "SELECT user_id, redirect_uri, provider, expires_at FROM oauth_states WHERE state = ?",
    state,
  );
  if (!row) return null;
  run("DELETE FROM oauth_states WHERE state = ?", state);
  if (row.expires_at < now()) return null;
  return { user_id: row.user_id, redirect_uri: row.redirect_uri, provider: row.provider };
}

export function buildAuthUrl(opts: { state: string; redirectUri: string; loginHint?: string }): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: opts.state,
  });
  if (opts.loginHint) params.set("login_hint", opts.loginHint);
  return `${AUTH_URL}?${params.toString()}`;
}

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse & {
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    const detail = data.error_description || data.error || `HTTP ${res.status}`;
    throw new GmailAuthError(`Google sign-in failed: ${detail}`);
  }
  return data;
}

async function accountEmail(accessToken: string): Promise<string> {
  const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return "";
  const body = (await res.json().catch(() => ({}))) as { email?: string };
  return body.email ?? "";
}

function saveConnection(
  userId: string,
  email: string,
  tokens: { accessToken: string; refreshToken: string; expiresAt: number; scope: string },
): void {
  const config = JSON.stringify({
    email,
    accessToken: encryptKey(tokens.accessToken),
    refreshToken: encryptKey(tokens.refreshToken),
    expiresAt: tokens.expiresAt,
    scope: tokens.scope,
  });
  const t = now();
  run(
    `INSERT INTO connectors (user_id, provider, mode, status, config, created_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT(user_id, provider) DO UPDATE SET mode = excluded.mode, status = excluded.status, config = excluded.config`,
    userId,
    "gmail",
    "live",
    "connected",
    config,
    t,
  );
}

function markNeedsAuth(userId: string): void {
  run("UPDATE connectors SET status = 'needs_auth' WHERE user_id = ? AND provider = 'gmail'", userId);
}

/** Trade the one-time code for tokens and save the connection. Returns the Gmail address. */
export async function connectGmail(userId: string, code: string, redirectUri: string): Promise<string> {
  const tokens = await tokenRequest({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  if (!tokens.refresh_token) {
    throw new GmailAuthError("Google did not send a refresh token. Remove ChipBot in your Google account permissions, then connect again.");
  }
  const email = await accountEmail(tokens.access_token ?? "");
  saveConnection(userId, email, {
    accessToken: tokens.access_token ?? "",
    refreshToken: tokens.refresh_token,
    expiresAt: now() + Number(tokens.expires_in ?? 3600) * 1000,
    scope: tokens.scope ?? GMAIL_SCOPES.join(" "),
  });
  return email || "your Google account";
}

/** Current access token, refreshed when it is close to expiry. */
async function gmailAccessToken(userId: string): Promise<{ token: string; email: string }> {
  const cfg = gmailConfig(userId);
  if (!cfg) throw new GmailAuthError("Gmail is not connected. Connect it in Settings, Apps.");

  const current = cfg.accessToken ? decryptKey(cfg.accessToken) : "";
  if (current && cfg.expiresAt > now() + 60_000) return { token: current, email: cfg.email };

  const refreshToken = decryptKey(cfg.refreshToken);
  if (!refreshToken) throw new GmailAuthError("Gmail sign-in expired. Connect Gmail again in Settings, Apps.");

  try {
    const tokens = await tokenRequest({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });
    saveConnection(userId, cfg.email, {
      accessToken: tokens.access_token ?? "",
      refreshToken: tokens.refresh_token ?? refreshToken,
      expiresAt: now() + Number(tokens.expires_in ?? 3600) * 1000,
      scope: tokens.scope ?? cfg.scope,
    });
    return { token: tokens.access_token ?? "", email: cfg.email };
  } catch (err) {
    markNeedsAuth(userId);
    throw new GmailAuthError(
      `Gmail sign-in expired. Connect Gmail again in Settings, Apps. (${err instanceof Error ? err.message : String(err)})`,
    );
  }
}

/** Remove the connection and revoke the token at Google. */
export async function disconnectGmail(userId: string): Promise<void> {
  const cfg = gmailConfig(userId);
  if (cfg) {
    const refreshToken = decryptKey(cfg.refreshToken);
    if (refreshToken) {
      await fetch(REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }).toString(),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
    }
  }
  run("UPDATE connectors SET mode = 'mock', status = 'not_connected', config = '{}' WHERE user_id = ? AND provider = 'gmail'", userId);
}

function cleanHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function addressList(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => {
      const inner = /<([^>]+)>/.exec(part)?.[1] ?? part;
      return cleanHeader(inner);
    })
    .filter(Boolean);
}

function validEmail(value: string): boolean {
  return /^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/.test(value);
}

function buildRawMessage(opts: { to: string[]; subject: string; body: string; from?: string }): string {
  const subject = cleanHeader(opts.subject) || "(no subject)";
  const encodedSubject = /^[\x20-\x7E]*$/.test(subject)
    ? subject
    : `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const headers = [
    opts.from ? `From: ${cleanHeader(opts.from)}` : "",
    `To: ${opts.to.join(", ")}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ].filter(Boolean);
  const encodedBody = Buffer.from(opts.body, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  return `${headers.join("\r\n")}\r\n\r\n${encodedBody}`;
}

async function gmailFailure(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } | string };
    const detail = typeof body.error === "string" ? body.error : body.error?.message;
    return detail || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

/** Send a plain-text email through the connected Gmail account. */
export async function gmailSend(
  userId: string,
  payload: Record<string, unknown>,
): Promise<{ id: string; email: string }> {
  const { token, email } = await gmailAccessToken(userId);
  const to = addressList(String(payload.to ?? ""));
  if (!to.length) throw new Error("No recipient. Give a full email address.");
  const bad = to.find((addr) => !validEmail(addr));
  if (bad) throw new Error(`"${bad}" is not a valid email address.`);
  const subject = String(payload.subject ?? "(no subject)").slice(0, 300);
  const body = String(payload.body ?? "").slice(0, 200_000);
  const raw = Buffer.from(
    buildRawMessage({ to, subject, body, from: email || undefined }),
    "utf8",
  ).toString("base64url");

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Gmail rejected the message: ${await gmailFailure(res)}`);
  const data = (await res.json()) as { id?: string };
  return { id: data.id ?? "sent", email };
}

type GmailHeader = { name?: string; value?: string };
type GmailMessage = {
  id?: string;
  snippet?: string;
  payload?: { headers?: GmailHeader[] };
};

/** Search the connected inbox and return a short readable list. */
export async function gmailSearch(userId: string, query: string, limit = 5): Promise<string> {
  const { token, email } = await gmailAccessToken(userId);
  const q = query.trim();
  const count = Math.min(Math.max(Number(limit) || 5, 1), 10);
  const params = new URLSearchParams({ maxResults: String(count) });
  if (q) params.set("q", q);

  const listRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!listRes.ok) throw new Error(`Gmail search failed: ${await gmailFailure(listRes)}`);
  const list = (await listRes.json()) as { messages?: { id: string }[] };
  const ids = (list.messages ?? []).map((m) => m.id).filter(Boolean);
  if (!ids.length) return `Gmail (${email || "connected account"}): no messages match ${q ? `“${q}”` : "this search"}.`;

  const rows: string[] = [];
  for (const id of ids) {
    const meta = new URLSearchParams({ format: "metadata" });
    for (const name of ["Subject", "From", "Date"]) meta.append("metadataHeaders", name);
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?${meta}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) continue;
    const msg = (await res.json()) as GmailMessage;
    const header = (name: string) => msg.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
    const words = (msg.snippet ?? "").replace(/\s+/g, " ").trim();
    rows.push(
      `${rows.length + 1}. “${header("Subject") || "(no subject)"}” — ${header("From") || "unknown sender"} — ${header("Date") || "no date"}${words ? `\n   ${words.slice(0, 180)}` : ""}`,
    );
  }

  return `Gmail (${email || "connected account"}), ${rows.length} of ${ids.length} message(s) for ${q ? `“${q}”` : "your inbox"}:\n${rows.join("\n")}`;
}
