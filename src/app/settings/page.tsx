import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getLimits } from "@/lib/limits";
import { providerHealth } from "@/lib/router";
import { PROVIDERS } from "@/lib/router/providers";
import { listConnectors, recentConnectorLog } from "@/lib/connectors";
import { sandboxMode } from "@/lib/sandbox";
import { botRoster } from "@/lib/roster";
import { getPref, userPrefs } from "@/lib/prefs";
import { billingConfigured } from "@/lib/billing";
import { digestEnabled } from "@/lib/digest";
import { emailConfigured } from "@/lib/email";
import { recentErrors } from "@/lib/errors";
import { listSponsors } from "@/lib/sponsors";
import { Shell } from "@/components/Shell";
import { SettingsClient } from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; notice?: string; error?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/");
  const params = await searchParams;

  const health = providerHealth(user.id, "strong");
  const keys = all<{ provider: string }>("SELECT provider FROM user_keys WHERE user_id = ?", user.id);
  const providers = health.map((h) => {
    const def = PROVIDERS.find((p) => p.id === h.id)!;
    return {
      ...h,
      fromEnv: !!(def.keyEnv && process.env[def.keyEnv]) || (h.id === "ollama" && !!process.env.OLLAMA_BASE_URL),
      hasOwnKey: keys.some((k) => k.provider === h.id),
      keyless: !!def.free,
    };
  });
  const connectors = listConnectors(user.id).map((c) => ({
    id: c.id,
    label: c.label,
    blurb: c.blurb,
    mode: c.mode,
    status: c.status,
    connected: c.connected,
    account: c.account,
    available: c.available,
    liveSupported: c.liveSupported,
  }));
  const memories = all<{ id: string; kind: string; content: string; created_at: number }>(
    "SELECT * FROM memories WHERE user_id = ? ORDER BY id DESC LIMIT 50",
    user.id,
  );
  const log = recentConnectorLog(user.id, 12).map((l) => ({
    id: l.id,
    provider: l.provider,
    action: l.action,
    payload: l.payload,
    mode: l.mode,
    created_at: l.created_at,
  }));
  const limits = getLimits(user.id, user.plan);
  const mode = sandboxMode();
  const roster = botRoster(user.id);
  const prefs = userPrefs(user.id);

  return (
    <Shell user={{ name: user.name, email: user.email }} bots={roster}>
      <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Your account</p>
          <h1>Settings</h1>
          <p>Theme, approvals, model keys, apps, memory and the bot computer. All in one place.</p>
        </div>
        <span className="pill">{user.email}</span>
      </div>

      <div className="limits" style={{ marginBottom: 18 }}>
        <div className="limit">
          <div className="lbl">Messages today</div>
          <div className="val">{limits.messages.used} / {limits.messages.limit === Infinity ? "∞" : limits.messages.limit}</div>
          <div className="meter"><i style={{ width: `${Math.min(100, (limits.messages.used / (limits.messages.limit || 1)) * 100)}%` }} /></div>
        </div>
        <div className="limit">
          <div className="lbl">Bots</div>
          <div className="val">{limits.bots.used} / {limits.bots.limit === Infinity ? "∞" : limits.bots.limit}</div>
          <div className="meter"><i style={{ width: `${Math.min(100, (limits.bots.used / (limits.bots.limit || 1)) * 100)}%` }} /></div>
        </div>
        <div className="limit">
          <div className="lbl">Routines</div>
          <div className="val">{limits.routines.used} / {limits.routines.limit === Infinity ? "∞" : limits.routines.limit}</div>
          <div className="meter"><i style={{ width: `${Math.min(100, (limits.routines.used / (limits.routines.limit || 1)) * 100)}%` }} /></div>
        </div>
      </div>

      <SettingsClient
        providers={providers}
        connectors={connectors}
        initialTab={params.tab}
        notice={params.notice ?? ""}
        error={params.error ?? ""}
        memories={memories}
        log={log}
        sandboxMode={mode}
        account={{ email: user.email, plan: user.plan }}
        prefs={prefs}
        billing={{
          configured: billingConfigured(),
          plan: user.plan,
          hasCustomer: !!getPref(user.id, "billing.customer"),
        }}
        apiTokenSet={!!getPref(user.id, "api.token_hash")}
        digest={digestEnabled(user.id)}
        emailReady={emailConfigured()}
        errors={recentErrors(6)}
        sponsorCount={listSponsors().length}
      />

      <div className="panel" style={{ marginTop: 18 }}>
        <div className="panel-head"><h2>About this build</h2><span className="pill">v1.0</span></div>
        <div className="panel-body stack" style={{ gap: 10 }}>
          <p className="note">
            Sandbox mode is <b className="amber">{mode}</b>.{" "}
            {mode === "docker"
              ? "Each bot runs in its own container with memory and CPU limits."
              : "Bots share the server process in a private folder. This is a development fallback, not real isolation. Run with Docker for a true container per bot."}
          </p>
          <p className="note">
            Free tier: 1 bot, 3 routines, 50 messages a day. Limits are enforced on the server.
            Mock connectors never leave the app. Keys you add are encrypted with AES-256-GCM using CHIPBOT_SECRET.
          </p>
          <p className="note">
            ChipBot is free and open source. Run it yourself, or install the web app on a phone from the browser menu.
          </p>
        </div>
      </div>
      </div>
    </Shell>
  );
}
