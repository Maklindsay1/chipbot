"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { fmtClock } from "@/lib/format";
import { ThemeSwitch } from "./Theme";
import { InstallButton } from "./InstallButton";

type ProviderView = {
  id: string;
  label: string;
  note: string;
  model: string;
  configured: boolean;
  source: string;
  calls: number;
  ok: number;
  fail: number;
  latencyMs: number;
  cooldownUntil: number;
  fromEnv: boolean;
  keyless: boolean;
};

type ConnectorView = {
  id: string;
  label: string;
  blurb: string;
  mode: "mock" | "live";
  status: "mock" | "live" | "needs_auth";
  connected: boolean;
  account: string;
  available: boolean;
  liveSupported: boolean;
};
type MemoryView = { id: string; kind: string; content: string; created_at: number };
type LogView = { id: number; provider: string; action: string; payload: string; mode: string; created_at: number };

const TABS = [
  { key: "general", label: "General" },
  { key: "models", label: "Models" },
  { key: "apps", label: "Apps" },
  { key: "memory", label: "Memory" },
  { key: "computer", label: "Computer" },
  { key: "account", label: "Account" },
  { key: "developers", label: "Developers" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export function SettingsClient({
  providers,
  connectors,
  memories,
  log,
  sandboxMode,
  account,
  prefs,
  billing,
  apiTokenSet,
  digest,
  emailReady,
  errors,
  sponsorCount,
  initialTab,
  notice,
  error,
}: {
  providers: ProviderView[];
  connectors: ConnectorView[];
  memories: MemoryView[];
  log: LogView[];
  sandboxMode: "docker" | "local";
  account: { email: string; plan: string };
  prefs: { always: string[]; reviewFirst: boolean };
  billing: { configured: boolean; plan: string; hasCustomer: boolean };
  apiTokenSet: boolean;
  digest: boolean;
  emailReady: boolean;
  errors: { id: number; where_at: string; message: string; created_at: number }[];
  sponsorCount: number;
  initialTab?: string;
  notice?: string;
  error?: string;
}) {
  const router = useRouter();
  const startTab = TABS.find((t) => t.key === initialTab)?.key ?? "general";
  const [tab, setTab] = useState<TabKey>(startTab);
  const [open, setOpen] = useState<string | null>(null);
  const [keyValue, setKeyValue] = useState("");
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [memText, setMemText] = useState("");
  const [memKind, setMemKind] = useState("preference");
  const [always, setAlways] = useState(prefs.always);
  const [review, setReview] = useState(prefs.reviewFirst);
  const [digestOn, setDigestOn] = useState(digest);
  const [token, setToken] = useState("");
  const [delPassword, setDelPassword] = useState("");
  const [delConfirm, setDelConfirm] = useState("");
  const [evalText, setEvalText] = useState("");

  async function runChecks() {
    setBusy(true);
    setEvalText("Running five checks…");
    try {
      const res = await fetch("/api/evals", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        passed?: number;
        total?: number;
        results?: { id: string; ok: boolean; detail: string; latencyMs: number }[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Checks did not run.");
      const lines = (data.results ?? []).map(
        (r) => `${r.ok ? "PASS" : "FAIL"}  ${r.id}  ${r.latencyMs}ms  ${r.detail}`,
      );
      setEvalText(`${data.passed ?? 0}/${data.total ?? 0} passed\n${lines.join("\n")}`);
    } catch (err) {
      setEvalText(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function billingGo(kind: "checkout" | "portal") {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(`/api/billing/${kind}`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Billing did not answer.");
      window.location.href = data.url;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function rotateToken() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "api_token_rotate" }),
      });
      const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setToken(data.token ?? "");
      setMessage("New token created. Copy it now: the server keeps only a hash.");
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function signOutEverywhere() {
    setBusy(true);
    try {
      await fetch("/api/auth/sessions", { method: "DELETE" });
      window.location.href = "/";
    } catch {
      setBusy(false);
      setMessage("Could not sign out. Try again.");
    }
  }

  async function deleteAccountNow() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: delPassword, confirm: delConfirm }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not delete the account.");
      window.location.href = "/";
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }
  const [notifyState, setNotifyState] = useState<string>(() => {
    if (typeof Notification === "undefined") return "blocked";
    return Notification.permission === "granted" ? "on" : Notification.permission === "denied" ? "blocked" : "ask";
  });

  async function askNotify() {
    if (typeof Notification === "undefined") return;
    const result = await Notification.requestPermission();
    setNotifyState(result === "granted" ? "on" : result === "denied" ? "blocked" : "ask");
  }

  async function act(body: Record<string, unknown>, okText: string) {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setMessage(okText);
      setKeyValue("");
      setAccountId("");
      setOpen(null);
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function setReviewFirst(next: boolean) {
    setReview(next);
    await act({ action: "review_first", mode: next ? "on" : "off" }, next ? "Drafts wait for you." : "Rules only.");
  }

  async function forgetTool(tool: string) {
    setAlways((list) => list.filter((t) => t !== tool));
    await act({ action: "forget_tool", provider: tool }, `${tool.replace(/_/g, " ")} asks again.`);
  }

  return (
    <div className="stack">
      <div className="seg settings-tabs">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {error ? <p className="note amber">{error}</p> : notice ? <p className="note amber">{notice}</p> : null}
      {message && <p className="note amber">{message}</p>}

      {tab === "general" && (
        <div className="two-col">
          <div className="panel">
            <div className="panel-head"><h2>Appearance</h2></div>
            <div className="panel-body stack" style={{ gap: 12 }}>
              <div className="row between">
                <div>
                  <b className="small">Theme</b>
                  <p className="note">Follow the system, or keep light or dark.</p>
                </div>
                <ThemeSwitch />
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Approvals</h2></div>
            <div className="panel-body stack" style={{ gap: 12 }}>
              <div className="row between">
                <div>
                  <b className="small">Show changes before they happen</b>
                  <p className="note">On: every email, Slack post and calendar event waits for you.</p>
                </div>
                <button
                  type="button"
                  className={`switch ${review ? "on" : ""}`}
                  onClick={() => void setReviewFirst(!review)}
                  aria-pressed={review}
                  aria-label="Show changes before they happen"
                >
                  <i />
                </button>
              </div>
              <div>
                <b className="small">Always allowed tools</b>
                {always.length === 0 ? (
                  <p className="note">None yet. Use “Always allow” on an approval card to add one.</p>
                ) : (
                  <div className="rule-list">
                    {always.map((tool) => (
                      <div className="rule" key={tool}>
                        <span>{tool.replace(/_/g, " ")}</span>
                        <span className="grow" />
                        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void forgetTool(tool)}>
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Account</h2></div>
            <div className="panel-body stack" style={{ gap: 8 }}>
              <div className="row between"><span className="note">Email</span><span>{account.email}</span></div>
              <div className="row between"><span className="note">Plan</span><span style={{ textTransform: "capitalize" }}>{account.plan}</span></div>
              <InstallButton />
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Notifications</h2></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">
                Get an alert when a bot finishes while the tab is in the background. Your browser asks once.
              </p>
              <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => void askNotify()}>
                {notifyState === "on" ? "Notifications are on" : notifyState === "blocked" ? "Blocked in this browser" : "Turn on notifications"}
              </button>
              <div className="row between" style={{ gap: 10 }}>
                <div>
                  <b className="small">Daily routine summary</b>
                  <p className="note">
                    {emailReady
                      ? "One email each morning with what your routines did, sent after 08:00 UTC."
                      : "Needs email on the server: set RESEND_API_KEY and CHIPBOT_MAIL_FROM."}
                  </p>
                </div>
                <button
                  type="button"
                  className={`switch ${digestOn ? "on" : ""}`}
                  aria-pressed={digestOn}
                  disabled={!emailReady || busy}
                  aria-label="Daily routine summary by email"
                  onClick={() => {
                    const next = !digestOn;
                    setDigestOn(next);
                    void act({ action: "digest_toggle", mode: next ? "on" : "off" }, next ? "Daily summary is on." : "Daily summary is off.");
                  }}
                >
                  <i />
                </button>
              </div>
              {digestOn && emailReady && (
                <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void act({ action: "send_digest" }, "Summary sent to your email.")}>
                  Send a summary now
                </button>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>App</h2></div>
            <div className="panel-body">
              <p className="note">
                ChipBot is one web app. On a phone, open the browser menu and choose “Add to Home screen”,
                or use the install button. It opens full screen like an app and keeps its place.
              </p>
              <p className="note">
                Sponsors: {sponsorCount > 0 ? `${sponsorCount} set. A small “Sponsored” line shows while a bot works. Each bot and the office page keep one sponsor for six hours, then move to the next one in line.` : "none set. Set CHIPBOT_SPONSORS to show a small labeled line. No sponsor, no ad slot."}
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === "models" && (
        <div className="panel">
          <div className="panel-head">
            <h2>Models</h2>
            <span className="pill">Router: your key → env key → free lanes → Ollama → demo</span>
          </div>
          <div className="panel-body" style={{ paddingTop: 12, paddingBottom: 8 }}>
            <p className="note" style={{ marginBottom: 6 }}>
              One router, many OpenAI-compatible providers. It tries the next provider on 429, 402, 5xx or a timeout.
              Cheap models take small steps; strong models take hard ones. Keys you add here are encrypted and are
              never shared with other users.
            </p>
          </div>
          {providers.map((p) => {
            const attempts = p.ok + p.fail;
            const uptime = attempts ? Math.round((p.ok / attempts) * 100) : 100;
            const cooling = p.cooldownUntil > Date.now();
            return (
              <div key={p.id}>
                <div className="provider-row">
                  <div>
                    <div className="pname">
                      <i className={`dot ${p.configured ? (cooling ? "dot-needs_you" : "dot-idle") : "dot-empty"}`} />
                      {p.label}
                      {p.fromEnv && <span className="pill">env</span>}
                      {p.keyless && <span className="pill pill-green">no key</span>}
                      {p.source === "byok" && <span className="pill pill-amber">your key</span>}
                    </div>
                    <div className="pnote">{p.note}</div>
                  </div>
                  <div className="pstat">
                    <div className="stat mono">{p.model}</div>
                    <div className="stat">{p.calls} calls today</div>
                  </div>
                  <div className="pstat">
                    <div className="stat"><b>{uptime}%</b> up · {p.latencyMs || "—"}ms</div>
                    <div className="uptime"><i style={{ width: `${uptime}%` }} /></div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {p.id === "demo" ? (
                      <span className="pill pill-amber">always on</span>
                    ) : p.keyless ? (
                      <span className="pill">free lane</span>
                    ) : p.source === "byok" ? (
                      <>
                        <button className="btn btn-sm" onClick={() => setOpen(open === p.id ? null : p.id)}>Replace</button>
                        <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => act({ action: "delete_key", provider: p.id }, "Key removed.")}>
                          Remove
                        </button>
                      </>
                    ) : p.fromEnv ? (
                      <span className="pill">from env</span>
                    ) : (
                      <button className="btn btn-sm" onClick={() => setOpen(open === p.id ? null : p.id)}>Add key</button>
                    )}
                  </div>
                </div>
                {open === p.id && (
                  <div className="provider-row key-open">
                    <div style={{ width: "100%" }}>
                      <div className="key-form">
                        <input
                          className="input"
                          type="password"
                          placeholder={`${p.label} API key`}
                          value={keyValue}
                          onChange={(e) => setKeyValue(e.target.value)}
                          autoComplete="off"
                        />
                        {p.id === "cloudflare" && (
                          <input
                            className="input"
                            placeholder="Account ID"
                            value={accountId}
                            onChange={(e) => setAccountId(e.target.value)}
                            autoComplete="off"
                          />
                        )}
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={busy || !keyValue.trim()}
                          onClick={() => act({ action: "save_key", provider: p.id, key: keyValue, accountId }, `${p.label} key saved.`)}
                        >
                          Save
                        </button>
                      </div>
                      <p className="note" style={{ marginTop: 6 }}>
                        Stored encrypted with your CHIPBOT_SECRET. Used only for your bots.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === "apps" && (
        <div className="two-col">
          <div className="panel">
            <div className="panel-head">
              <h2>Connectors</h2>
              <span className="pill">{connectors.filter((c) => c.connected).length} live</span>
            </div>
            {connectors.map((c) => (
              <div className="connector" key={c.id}>
                <span className="cico">{c.label.slice(0, 2).toUpperCase()}</span>
                <div className="grow">
                  <div className="row" style={{ gap: 8 }}>
                    <b style={{ fontSize: 13.5 }}>{c.label}</b>
                    <span className={`pill ${c.status === "live" ? "pill-green" : ""}`}>
                      {c.status === "live" ? "live" : c.status === "needs_auth" ? "needs sign-in" : "mock"}
                    </span>
                  </div>
                  <p className="note" style={{ marginTop: 3 }}>{c.blurb}</p>
                  {c.connected && c.account && (
                    <p className="note" style={{ marginTop: 2 }}>Signed in as {c.account}.</p>
                  )}
                  {!c.connected && c.id === "gmail" && (
                    <p className="note" style={{ marginTop: 2 }}>
                      {c.available
                        ? "Mail stays mock until you sign in with Google. The bot then sends and searches your real Gmail after your approval."
                        : "The server needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before Google sign-in can work."}
                    </p>
                  )}
                  {!c.liveSupported && (
                    <p className="note" style={{ marginTop: 2 }}>
                      Not connected yet. Mock only for now, because this service has no sign-in flow in ChipBot.
                    </p>
                  )}
                </div>
                {c.id === "gmail" ? (
                  c.connected ? (
                    <button
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => void act({ action: "connector_disconnect", provider: "gmail" }, "Gmail disconnected. Mail is back in mock mode.")}
                    >
                      Disconnect
                    </button>
                  ) : c.available ? (
                    <a className="btn btn-sm" href="/api/connectors/gmail/start">Connect Google</a>
                  ) : (
                    <button className="btn btn-sm" disabled title="The server has no Google OAuth keys">
                      Connect Google
                    </button>
                  )
                ) : (
                  <span className="pill">not connected</span>
                )}
              </div>
            ))}
            <div className="panel-body">
              <p className="note">
                Gmail uses real Google sign-in. ChipBot asks for two permissions only: send mail and read mail.
                Every send still waits for your approval. The other services are honest mock mode until they get
                the same sign-in flow, so their pill stays “mock”.
              </p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Activity</h2><span className="tiny faint">{sandboxMode} computer</span></div>
            {log.length === 0 && <p className="note" style={{ padding: 14 }}>No connector actions yet.</p>}
            {log.map((l) => (
              <div className="log-item" key={l.id}>
                <span className="pill">{l.provider}</span>
                <span className="grow mono">{l.action}</span>
                <span className="faint">{fmtClock(l.created_at)}</span>
              </div>
            ))}
            <div className="panel-body">
              <p className="note">Every connector action is logged here, with its mode. Mock actions never leave the app.</p>
            </div>
          </div>
        </div>
      )}

      {tab === "memory" && (
        <div className="panel">
          <div className="panel-head"><h2>Memory</h2><span className="pill">{memories.length}</span></div>
          <div className="panel-body" style={{ paddingBottom: 10 }}>
            <div className="field">
              <label htmlFor="mem-kind">Add something to remember</label>
              <div className="row" style={{ gap: 6 }}>
                <select id="mem-kind" className="select" style={{ width: 130 }} value={memKind} onChange={(e) => setMemKind(e.target.value)}>
                  <option value="preference">Preference</option>
                  <option value="fact">Fact</option>
                </select>
                <input
                  className="input"
                  value={memText}
                  onChange={(e) => setMemText(e.target.value)}
                  placeholder="I like short updates, no bullet lists."
                />
                <button
                  className="btn btn-sm btn-primary"
                  disabled={busy || !memText.trim()}
                  onClick={() => {
                    void act({ action: "add_memory", content: memText, kind: memKind }, "Saved to memory.");
                    setMemText("");
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
          {memories.length === 0 && <p className="note" style={{ padding: "4px 16px 14px" }}>No memories yet. Bots also save these while they work.</p>}
          {memories.map((m) => (
            <div className="mem-item" key={m.id}>
              <span className="pill">{m.kind}</span>
              <span className="grow">{m.content}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => act({ action: "delete_memory", id: m.id }, "Memory removed.")}>×</button>
            </div>
          ))}
        </div>
      )}

      {tab === "computer" && (
        <div className="two-col">
          <div className="panel">
            <div className="panel-head"><h2>Bot computer</h2><span className="pill">{sandboxMode}</span></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">
                {sandboxMode === "docker"
                  ? "Each bot runs in its own container with memory and CPU limits. The bot has a browser, files and a terminal inside it."
                  : "Bots share the server process in a private folder. This is a development fallback, not real isolation. Run ChipBot with Docker for a true container per bot."}
              </p>
              <p className="note">
                Every bot keeps its files under its own folder. A delete removes the folder and the chat history.
              </p>
            </div>
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Limits</h2></div>
            <div className="panel-body stack" style={{ gap: 8 }}>
              <div className="row between"><span className="note">Bots</span><span>{account.plan === "pro" ? "Unlimited" : "1"}</span></div>
              <div className="row between"><span className="note">Routines</span><span>{account.plan === "pro" ? "Unlimited" : "3"}</span></div>
              <div className="row between"><span className="note">Messages a day</span><span>{account.plan === "pro" ? "Unlimited" : "50"}</span></div>
              <p className="note">Limits are enforced on the server and reset at midnight UTC.</p>
            </div>
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Recent server errors</h2><span className="pill">{errors.length}</span></div>
            {errors.length === 0 && <p className="note" style={{ padding: 14 }}>No errors logged. Good.</p>}
            {errors.map((e) => (
              <div className="mem-item" key={e.id}>
                <span className="pill">{fmtClock(e.created_at)}</span>
                <span className="grow">{e.message}</span>
                <span className="tiny faint nowrap">{e.where_at}</span>
              </div>
            ))}
            <div className="panel-body">
              <p className="note">The last six uncaught errors on this server, newest first. Full details go to the server log.</p>
            </div>
          </div>
        </div>
      )}

      {tab === "account" && (
        <div className="two-col">
          <div className="panel">
            <div className="panel-head">
              <h2>Plan</h2>
              <span className={`pill ${billing.plan === "pro" ? "pill-green" : ""}`}>{billing.plan === "pro" ? "Pro" : "Free"}</span>
            </div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <div className="row between"><span className="note">Email</span><span>{account.email}</span></div>
              <p className="note">
                {billing.plan === "pro"
                  ? "Pro: unlimited bots, routines and messages."
                  : "Free: 1 bot, 3 routines, 50 messages a day."}
              </p>
              {!billing.configured ? (
                <p className="note">
                  Billing is not set up on this server. Set STRIPE_SECRET_KEY, STRIPE_PRICE_PRO and STRIPE_WEBHOOK_SECRET to
                  sell the Pro plan.
                </p>
              ) : billing.plan === "pro" && billing.hasCustomer ? (
                <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void billingGo("portal")}>
                  Manage subscription
                </button>
              ) : (
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void billingGo("checkout")}>
                    Upgrade to Pro
                  </button>
                  {billing.hasCustomer && (
                    <button className="btn btn-sm" disabled={busy} onClick={() => void billingGo("portal")}>
                      Billing page
                    </button>
                  )}
                </div>
              )}
              <p className="note">Payments go through Stripe. ChipBot never sees your card.</p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Your data</h2></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">A JSON file with your account, bots, chats, tasks, routines, memory notes and settings.</p>
              <div className="row" style={{ gap: 6 }}>
                <a className="btn btn-sm" href="/api/account/export">Download my data</a>
                <a className="btn btn-sm" href="/api/account/audit">Approvals log (CSV)</a>
              </div>
              <p className="note">Bot files stay in each bot workspace. Delete a bot to remove its folder and history.</p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Sessions</h2></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">Use this when a phone or laptop is lost. It ends every session, including this one.</p>
              <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void signOutEverywhere()}>
                Sign out everywhere
              </button>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Delete account</h2></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">This removes the account, bots, chats, files, memory notes and connected tokens. It cannot be undone.</p>
              <div className="field">
                <label htmlFor="del-pass">Password</label>
                <input
                  id="del-pass"
                  className="input"
                  type="password"
                  value={delPassword}
                  onChange={(e) => setDelPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
              <div className="field">
                <label htmlFor="del-confirm">Type DELETE to confirm</label>
                <input id="del-confirm" className="input" value={delConfirm} onChange={(e) => setDelConfirm(e.target.value)} />
              </div>
              <button
                className="btn btn-danger btn-sm"
                style={{ alignSelf: "flex-start" }}
                disabled={busy || delConfirm.trim().toUpperCase() !== "DELETE" || !delPassword}
                onClick={() => void deleteAccountNow()}
              >
                Delete my account
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "developers" && (
        <div className="two-col">
          <div className="panel">
            <div className="panel-head">
              <h2>API token</h2>
              <span className={`pill ${apiTokenSet ? "pill-green" : ""}`}>{apiTokenSet ? "active" : "none"}</span>
            </div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">
                Let another tool send a message to your first bot and get the answer back. Keep the token secret: the server
                stores only a hash of it.
              </p>
              {token && (
                <div className="stack" style={{ gap: 4 }}>
                  <code className="token-box">{token}</code>
                  <span className="tiny faint">Copy it now. It is shown once.</span>
                </div>
              )}
              <div className="row" style={{ gap: 6 }}>
                <button className="btn btn-sm" disabled={busy} onClick={() => void rotateToken()}>
                  {apiTokenSet ? "Make a new token" : "Create token"}
                </button>
                {apiTokenSet && (
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setToken("");
                      void act({ action: "api_token_revoke" }, "Token removed.");
                    }}
                  >
                    Revoke
                  </button>
                )}
              </div>
              <pre className="code-block">{`curl -X POST https://your-domain/api/hooks \\
  -H "Authorization: Bearer YOUR_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"message":"Check the inbox and tell me what needs a reply."}'`}</pre>
              <p className="note">The reply is JSON with reply, provider and demo. Messages count toward the daily limit.</p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h2>Protocol checks</h2></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="note">
                Five fixed tasks check that the model still answers in the JSON protocol and picks the right tool. Run them
                after a model or prompt change.
              </p>
              <p className="note">
                This is not a quality score. It does not test whether an answer is good, true or useful. Only a person
                reading real answers can judge that.
              </p>
              <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void runChecks()}>
                Run checks now
              </button>
              {evalText && <pre className="code-block">{evalText}</pre>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
