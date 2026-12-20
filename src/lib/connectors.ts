import { all, get, now, nextId, run } from "./db";
import { disconnectGmail, gmailConfig, gmailSearch, gmailSend, googleConfigured } from "./google";

/* Connectors: Gmail, Google Calendar, Slack, Notion.
   Gmail uses a real Google sign-in. The other three stay in mock mode until a
   real sign-in flow exists, and say so in the UI. */

export type ConnectorId = "gmail" | "gcal" | "slack" | "notion";
export type ConnectorMode = "mock" | "live";
export type ConnectorStatus = "mock" | "live" | "needs_auth";

export const CONNECTORS: {
  id: ConnectorId;
  label: string;
  blurb: string;
  actions: string[];
  liveSupported: boolean;
}[] = [
  { id: "gmail", label: "Gmail", blurb: "Send mail and search your inbox.", actions: ["send_email", "search_mail"], liveSupported: true },
  { id: "gcal", label: "Google Calendar", blurb: "Create events and find free time.", actions: ["create_calendar_event"], liveSupported: false },
  { id: "slack", label: "Slack", blurb: "Post updates to channels.", actions: ["slack_post"], liveSupported: false },
  { id: "notion", label: "Notion", blurb: "Create pages and notes.", actions: ["notion_create_page"], liveSupported: false },
];

export type ConnectorRow = {
  user_id: string;
  provider: ConnectorId;
  mode: ConnectorMode;
  status: string;
  config: string;
  created_at: number;
};

export type ConnectorView = (typeof CONNECTORS)[number] & {
  mode: ConnectorMode;
  status: ConnectorStatus;
  connected: boolean;
  account: string;
  available: boolean;
};

export function listConnectors(userId: string): ConnectorView[] {
  const rows = all<ConnectorRow>("SELECT * FROM connectors WHERE user_id = ?", userId);
  return CONNECTORS.map((def) => {
    const row = rows.find((r) => r.provider === def.id);
    const mode = (row?.mode ?? "mock") as ConnectorMode;
    const gmail = def.id === "gmail" ? gmailConfig(userId) : null;
    const connected = !!gmail;
    const status: ConnectorStatus = connected ? "live" : mode === "live" ? "needs_auth" : "mock";
    return {
      ...def,
      mode,
      status,
      connected,
      account: gmail?.email ?? "",
      available: def.id === "gmail" ? googleConfigured() : false,
    };
  });
}

export function connectorMode(userId: string, provider: ConnectorId): ConnectorMode {
  if (provider === "gmail") return gmailConfig(userId) ? "live" : "mock";
  const row = get<{ mode: ConnectorMode }>("SELECT mode FROM connectors WHERE user_id = ? AND provider = ?", userId, provider);
  return row?.mode ?? "mock";
}

/** Put a connector back to mock. Gmail also drops its Google tokens. */
export async function setConnectorMock(userId: string, provider: ConnectorId): Promise<void> {
  if (provider === "gmail") {
    await disconnectGmail(userId);
    return;
  }
  const exists = get("SELECT provider FROM connectors WHERE user_id = ? AND provider = ?", userId, provider);
  if (exists) {
    run("UPDATE connectors SET mode = 'mock', status = 'mock' WHERE user_id = ? AND provider = ?", userId, provider);
  } else {
    run(
      "INSERT INTO connectors (user_id, provider, mode, status, config, created_at) VALUES (?,?,?,?,?,?)",
      userId,
      provider,
      "mock",
      "mock",
      "{}",
      now(),
    );
  }
}

export type ConnectorResult = { ok: boolean; text: string; mode: ConnectorMode; ref?: string };

function notReady(provider: ConnectorId): ConnectorResult {
  return {
    ok: false,
    mode: "live",
    text: `Live ${provider} is not available yet. It stays in mock mode. Nothing was sent.`,
  };
}

function logAction(userId: string, provider: ConnectorId, action: string, payload: unknown, mode: ConnectorMode): void {
  run(
    "INSERT INTO connector_log (user_id, provider, action, payload, mode, created_at) VALUES (?,?,?,?,?,?)",
    userId,
    provider,
    action,
    JSON.stringify(payload).slice(0, 4000),
    mode,
    now(),
  );
}

export function recentConnectorLog(userId: string, limit = 12) {
  return all<{ id: number; provider: string; action: string; payload: string; mode: string; created_at: number }>(
    "SELECT * FROM connector_log WHERE user_id = ? ORDER BY id DESC LIMIT ?",
    userId,
    limit,
  );
}

export async function runConnectorAction(
  userId: string,
  provider: ConnectorId,
  action: string,
  payload: Record<string, unknown>,
): Promise<ConnectorResult> {
  const mode = connectorMode(userId, provider);

  if (mode === "live") {
    if (provider !== "gmail") return notReady(provider);
    try {
      if (action === "send_email") {
        const sent = await gmailSend(userId, payload);
        logAction(userId, provider, action, { to: payload.to, subject: payload.subject, id: sent.id }, "live");
        return {
          ok: true,
          mode: "live",
          ref: sent.id,
          text: `Sent through Gmail${sent.email ? ` from ${sent.email}` : ""}. Message id ${sent.id}.`,
        };
      }
      if (action === "search_mail") {
        const text = await gmailSearch(userId, String(payload.query ?? ""), Number(payload.limit ?? 5));
        logAction(userId, provider, action, { query: payload.query }, "live");
        return { ok: true, mode: "live", text };
      }
      return { ok: false, mode: "live", text: `Gmail does not support the action "${action}".` };
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      logAction(userId, provider, action, { error: text.slice(0, 400) }, "live");
      return { ok: false, mode: "live", text };
    }
  }

  logAction(userId, provider, action, payload, "mock");
  const ref = nextId(provider);

  switch (`${provider}:${action}`) {
    case "gmail:send_email":
      return {
        ok: true,
        mode,
        ref,
        text: `[mock Gmail] Email queued to ${String(payload.to ?? "unknown")} with subject "${String(payload.subject ?? "")}". Message id ${ref}. No real mail was sent. Connect Gmail in Settings, Apps to send real mail.`,
      };
    case "gmail:search_mail":
      return {
        ok: true,
        mode,
        ref,
        text: `[mock Gmail] 2 messages match "${String(payload.query ?? "")}":\n1. "Weekly sync notes" from Dana (2 days ago)\n2. "Invoice #2291" from Billing (5 days ago)\nThis is sample data. Connect Gmail in Settings, Apps to read your real inbox.`,
      };
    case "gcal:create_calendar_event":
      return {
        ok: true,
        mode,
        ref,
        text: `[mock Calendar] Event "${String(payload.title ?? "Untitled")}" created at ${String(payload.start ?? "")} for ${String(payload.duration_minutes ?? 30)} minutes. Event id ${ref}. Nothing reached Google.`,
      };
    case "slack:slack_post":
      return {
        ok: true,
        mode,
        ref,
        text: `[mock Slack] Posted to ${String(payload.channel ?? "#general")}: "${String(payload.text ?? "").slice(0, 200)}" (ts ${ref}). Nothing reached Slack.`,
      };
    case "notion:notion_create_page":
      return {
        ok: true,
        mode,
        ref,
        text: `[mock Notion] Page "${String(payload.title ?? "Untitled")}" created (${ref}). View: https://notion.mock/${ref}. Nothing reached Notion.`,
      };
    default:
      return { ok: false, mode, text: `Unknown connector action ${provider}:${action}` };
  }
}
