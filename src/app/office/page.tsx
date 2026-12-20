import Link from "next/link";
import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getLimits } from "@/lib/limits";
import { listConnectors } from "@/lib/connectors";
import { sandboxMode } from "@/lib/sandbox";
import { botRoster } from "@/lib/roster";
import { avatarStyle, fmtClock, initials, statusLabel } from "@/lib/format";
import { Shell } from "@/components/Shell";
import { StarterBots } from "@/components/StarterBots";
import { SponsorCard } from "@/components/Sponsor";
import { pickSponsor } from "@/lib/sponsors";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";

type FeedRow = { id: number; kind: string; text: string; created_at: number; bot_name: string };

const KIND_LABEL: Record<string, string> = {
  boot: "boot",
  shell: "terminal",
  browser: "browser",
  screen: "screen",
  file: "files",
  connector: "connector",
  approval: "approval",
  agent: "bot",
  memory: "memory",
  routine: "routine",
  action: "action",
  error: "error",
};

export default async function OfficePage() {
  const user = await currentUser();
  if (!user) redirect("/");

  const bots = botRoster(user.id);
  const limits = getLimits(user.id, user.plan);
  const feed = all<FeedRow>(
    `SELECT e.id, e.kind, e.text, e.created_at, b.name AS bot_name
     FROM events e JOIN bots b ON b.id = e.bot_id
     WHERE b.user_id = ? ORDER BY e.id DESC LIMIT 40`,
    user.id,
  );
  const tasks = all<Task & { bot_name: string }>(
    `SELECT t.*, b.name AS bot_name FROM tasks t JOIN bots b ON b.id = t.bot_id
     WHERE t.user_id = ? AND t.status IN ('working','needs_you') ORDER BY t.updated_at DESC LIMIT 20`,
    user.id,
  );
  const connectors = listConnectors(user.id);
  const mode = sandboxMode();
  const sponsor = pickSponsor("office");

  return (
    <Shell user={{ name: user.name, email: user.email }} bots={bots}>
      <div className="page">
        <div className="page-head">
          <div>
            <p className="eyebrow">Your bots</p>
            <h1>Good to see you, {user.name.split(" ")[0]}.</h1>
            <p>
              {bots.length === 0
                ? "No bots yet. Use + at the top of the bot list to hire one."
                : `${bots.length} bot${bots.length === 1 ? "" : "s"} at work. Open one to talk, or watch its computer.`}
            </p>
          </div>
          <span className="pill">{user.plan === "free" ? "Free plan" : user.plan}</span>
        </div>

        <div className="limits" style={{ marginBottom: 20 }}>
          <span className="limit">
            <span className="lbl">Bots</span>
            <span className="val">{limits.bots.used} / {limits.bots.limit === Infinity ? "∞" : limits.bots.limit}</span>
          </span>
          <span className="limit">
            <span className="lbl">Routines</span>
            <span className="val">{limits.routines.used} / {limits.routines.limit === Infinity ? "∞" : limits.routines.limit}</span>
          </span>
          <span className="limit">
            <span className="lbl">Messages today</span>
            <span className="val">{limits.messages.used} / {limits.messages.limit === Infinity ? "∞" : limits.messages.limit}</span>
          </span>
        </div>

        <div className="office-grid">
          <div className="stack">
            <div className="panel">
              <div className="panel-head">
                <h2>Team</h2>
                <span className="tiny faint">{mode === "docker" ? "Docker computers" : "Local computers"}</span>
              </div>
              {bots.length === 0 && <StarterBots />}
              {bots.map((bot) => {
                const task = tasks.find((t) => t.bot_id === bot.id);
                return (
                  <Link key={bot.id} href={`/bots/${bot.id}`} className="bot-row team-row">
                    <span className={`av ${bot.status}`} style={avatarStyle(bot)}>
                      {initials(bot.name)}
                      {bot.status === "working" && <i className="av-ring" />}
                    </span>
                    <span className="bot-row-body">
                      <span className="bot-row-top">
                        <b>{bot.name}</b>
                        <span className="pill pill-sm">{statusLabel(bot.status)}</span>
                      </span>
                      <span className="bot-row-preview">{task ? task.title : bot.job}</span>
                    </span>
                  </Link>
                );
              })}
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>What happened</h2>
                <span className="tiny faint">Every bot, newest first</span>
              </div>
              <div className="feed">
                {feed.length === 0 && (
                  <div className="feed-empty">Quiet in the office. Open a bot and give it a task.</div>
                )}
                {feed.map((item) => (
                  <div className="feed-item" key={item.id}>
                    <span className="kind">{KIND_LABEL[item.kind] ?? item.kind}</span>
                    <span className="txt">
                      <b>{item.bot_name}</b> · {item.text}
                    </span>
                    <span className="tiny faint nowrap">{fmtClock(item.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="stack">
            <div className="panel">
              <div className="panel-head">
                <h2>Connections</h2>
                <span className={`pill pill-sm ${connectors.some((c) => c.connected) ? "pill-green" : ""}`}>
                  {connectors.some((c) => c.connected) ? "Gmail live" : "Mock mode"}
                </span>
              </div>
              <div className="panel-body stack" style={{ gap: 10 }}>
                {connectors.map((c) => (
                  <div className="row between" key={c.id}>
                    <span className="small">{c.label}</span>
                    <span className={`pill pill-sm ${c.connected ? "pill-green" : ""}`}>
                      {c.connected ? "live" : "mock"}
                    </span>
                  </div>
                ))}
                <Link href="/settings" className="btn btn-sm" style={{ marginTop: 4 }}>
                  Manage connections
                </Link>
              </div>
            </div>

            <SponsorCard sponsor={sponsor} />

            <div className="panel">
              <div className="panel-head"><h2>How it works</h2></div>
              <div className="howto">
                <div className="step"><span className="num">1</span><div><b>Chat is the work order</b><p>Ask in plain words. Your bot plans, acts and reports back.</p></div></div>
                <div className="step"><span className="num">2</span><div><b>Approvals protect you</b><p>Mail, Slack, Notion, calendar and risky shell commands wait for one tap.</p></div></div>
                <div className="step"><span className="num">3</span><div><b>Routines remember the steps</b><p>Save a task once and pick a schedule.</p></div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
