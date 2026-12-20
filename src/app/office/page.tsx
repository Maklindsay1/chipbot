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
import { NewBotButton } from "@/components/NewBotButton";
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

/* Home is the bot list, like the app: pick a bot, or hire one. */
export default async function BotsPage() {
  const user = await currentUser();
  if (!user) redirect("/");

  const bots = botRoster(user.id);
  const limits = getLimits(user.id, user.plan);
  const feed = all<FeedRow>(
    `SELECT e.id, e.kind, e.text, e.created_at, b.name AS bot_name
     FROM events e JOIN bots b ON b.id = e.bot_id
     WHERE b.user_id = ? ORDER BY e.id DESC LIMIT 8`,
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
      <div className="page home">
        <div className="page-head">
          <div>
            <p className="eyebrow">{user.name.split(" ")[0]}&apos;s workspace</p>
            <h1>Bots</h1>
            <p>Pick a bot and talk to it like a coworker. Each one has its own computer.</p>
          </div>
        </div>

        <div className="home-bar">
          <NewBotButton />
          <span className="tiny faint">
            {bots.length} of {limits.bots.limit === Infinity ? "∞" : limits.bots.limit} bots · {limits.messages.used} of{" "}
            {limits.messages.limit === Infinity ? "∞" : limits.messages.limit} messages today ·{" "}
            {mode === "docker" ? "Docker computers" : "Local computers"}
          </span>
        </div>

        <section className="panel bot-list">
          {bots.length === 0 && <StarterBots />}
          {bots.map((bot) => {
            const task = tasks.find((t) => t.bot_id === bot.id);
            return (
              <Link key={bot.id} href={`/bots/${bot.id}`} className="bot-row home-row">
                <span className={`av ${bot.status}`} style={avatarStyle(bot)}>
                  {initials(bot.name)}
                  {bot.status === "working" && <i className="av-ring" />}
                </span>
                <span className="bot-row-body">
                  <span className="bot-row-top">
                    <b>{bot.name}</b>
                    <span className="bot-row-time">{bot.preview_at ? fmtClock(bot.preview_at) : ""}</span>
                  </span>
                  <span className="bot-row-preview">{task ? task.title : bot.job}</span>
                </span>
                <span className={`pill pill-sm ${bot.status === "needs_you" ? "pill-amber" : ""}`}>
                  {statusLabel(bot.status)}
                </span>
              </Link>
            );
          })}
        </section>

        <div className="home-grid">
          <section className="panel">
            <div className="panel-head">
              <h2>Recent activity</h2>
              <Link className="tiny faint" href="/library">
                Files
              </Link>
            </div>
            <div className="feed">
              {feed.length === 0 && <div className="feed-empty">Quiet in the office. Give a bot a task.</div>}
              {feed.map((item) => (
                <div className="feed-item" key={item.id}>
                  <span className="kind">{KIND_LABEL[item.kind] ?? item.kind}</span>
                  <span className="txt">
                    <b>{item.bot_name}</b> · {item.text.length > 90 ? `${item.text.slice(0, 88)}…` : item.text}
                  </span>
                  <span className="tiny faint nowrap">{fmtClock(item.created_at)}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="panel">
              <div className="panel-head">
                <h2>Apps</h2>
                <Link className="tiny faint" href="/settings?tab=apps">
                  Manage
                </Link>
              </div>
              <div className="panel-body apps-row">
                {connectors.map((c) => (
                  <span className="pill pill-sm" key={c.id} title={c.blurb}>
                    {c.label} {c.connected ? "live" : "mock"}
                  </span>
                ))}
              </div>
            </section>

            <SponsorCard sponsor={sponsor} />
          </div>
        </div>
      </div>
    </Shell>
  );
}
