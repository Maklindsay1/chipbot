import { all, get } from "./db";
import { listEvents } from "./events";
import { listBotFiles, sandboxMode } from "./sandbox";
import type { Bot } from "./types";

/* A snapshot of the bot's computer for the live desk view. */

export type DeskSnapshot = {
  status: string;
  mode: "docker" | "local";
  hasScreen: boolean;
  files: { name: string; dir: boolean; size: number }[];
  terminal: { command: string; output: string; code: number; at: number }[];
  browser: { url: string; title: string; text: string; at: number } | null;
  feed: { id: number; kind: string; text: string; at: number }[];
  pendingApprovals: number;
  activeTask: string | null;
};

export function deskSnapshot(bot: Bot): DeskSnapshot {
  const events = listEvents(bot.id, 60);
  let files: DeskSnapshot["files"] = [];
  try {
    files = listBotFiles(bot.id);
  } catch {
    files = [];
  }

  const terminal = events
    .filter((e) => e.kind === "shell")
    .slice(-12)
    .map((e) => {
      try {
        const meta = JSON.parse(e.meta) as { command?: string; output?: string; code?: number };
        return { command: meta.command ?? e.text, output: meta.output ?? "", code: meta.code ?? 0, at: e.created_at };
      } catch {
        return { command: e.text, output: "", code: 0, at: e.created_at };
      }
    });

  let browser: DeskSnapshot["browser"] = null;
  const lastBrowser = [...events].reverse().find((e) => e.kind === "browser");
  if (lastBrowser) {
    try {
      const meta = JSON.parse(lastBrowser.meta) as { url?: string; title?: string; text?: string };
      browser = {
        url: meta.url ?? "",
        title: meta.title ?? lastBrowser.text,
        text: (meta.text ?? "").slice(0, 900),
        at: lastBrowser.created_at,
      };
    } catch {
      browser = { url: "", title: lastBrowser.text, text: "", at: lastBrowser.created_at };
    }
  }

  const mode = sandboxMode();
  return {
    status: bot.status,
    mode,
    hasScreen: mode === "docker",
    files: files.slice(0, 24),
    terminal,
    browser,
    feed: events.slice(-18).map((e) => ({ id: e.id, kind: e.kind, text: e.text, at: e.created_at })),
    pendingApprovals: get<{ n: number }>("SELECT COUNT(*) AS n FROM approvals WHERE bot_id = ? AND status = 'pending'", bot.id)?.n ?? 0,
    activeTask:
      all<{ title: string }>(
        "SELECT title FROM tasks WHERE bot_id = ? AND status = 'working' ORDER BY updated_at DESC LIMIT 1",
        bot.id,
      )[0]?.title ?? null,
  };
}
