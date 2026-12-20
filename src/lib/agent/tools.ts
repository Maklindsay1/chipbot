import { all, get, nextId, now, run } from "../db";
import { runConnectorAction } from "../connectors";
import { logEvent, setBotStatus } from "../events";
import { visionComplete } from "../router";
import {
  captureScreen,
  execInBot,
  listBotFiles,
  readBotFile,
  writeBotFile,
} from "../sandbox";
import type { AgentEvent, Bot, Risk, Task } from "../types";
import { clip } from "../util";

export type ToolContext = {
  bot: Bot;
  userId: string;
  emit: (event: AgentEvent) => void;
  taskId?: string | null;
};

const EXTERNAL: Record<string, Risk> = {
  send_email: "high",
  slack_post: "medium",
  notion_create_page: "medium",
  create_calendar_event: "medium",
};

export function toolRisk(tool: string, args: Record<string, unknown>): Risk {
  if (EXTERNAL[tool]) return EXTERNAL[tool];
  if (tool === "run_shell") {
    const cmd = String(args.command ?? "");
    if (/(^|\s)(sudo|rm\s+-rf|mkfs|dd\s+if=|shutdown|reboot|poweroff|chmod\s+777|git\s+push|:\(\)\s*\{)/i.test(cmd)) return "high";
    if (/\b(curl|wget)\b[^|]*\|\s*(bash|sh)/i.test(cmd)) return "high";
  }
  return "low";
}

export function approvalSummary(tool: string, args: Record<string, unknown>): string {
  switch (tool) {
    case "send_email":
      return `Send an email to ${clip(String(args.to ?? "someone"), 60)}: “${clip(String(args.subject ?? "no subject"), 70)}”`;
    case "slack_post":
      return `Post to Slack ${clip(String(args.channel ?? "#general"), 30)}: “${clip(String(args.text ?? ""), 80)}”`;
    case "notion_create_page":
      return `Create a Notion page: “${clip(String(args.title ?? "Untitled"), 80)}”`;
    case "create_calendar_event":
      return `Add a calendar event: “${clip(String(args.title ?? "Untitled"), 70)}”`;
    case "run_shell":
      return `Run this shell command: ${clip(String(args.command ?? ""), 120)}`;
    default:
      return `Run ${tool}`;
  }
}

export function eventKind(tool: string): string {
  if (tool === "run_shell") return "shell";
  if (tool === "browse") return "browser";
  if (tool === "see_screen") return "screen";
  if (["write_file", "read_file", "list_files"].includes(tool)) return "file";
  if (["send_email", "search_mail", "slack_post", "notion_create_page", "create_calendar_event"].includes(tool)) return "connector";
  return "action";
}

export function createTask(botId: string, userId: string, title: string, detail = ""): Task {
  const t = now();
  const task: Task = {
    id: nextId("tsk"),
    bot_id: botId,
    title: clip(title, 120) || "Untitled task",
    detail,
    status: "todo",
    created_at: t,
    updated_at: t,
  };
  run(
    "INSERT INTO tasks (id, bot_id, user_id, title, detail, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    task.id,
    botId,
    userId,
    task.title,
    detail,
    "todo",
    t,
    t,
  );
  return task;
}

function setTask(ctx: ToolContext, status: Task["status"], taskId?: string): Task | null {
  const id = taskId ?? ctx.taskId;
  if (!id) return null;
  run("UPDATE tasks SET status = ?, updated_at = ? WHERE id = ? AND bot_id = ?", status, now(), id, ctx.bot.id);
  return get<Task>("SELECT * FROM tasks WHERE id = ?", id) ?? null;
}

function stripHtml(html: string): { title: string; text: string } {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? "";
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  return { title, text: body };
}

export async function executeTool(
  ctx: ToolContext,
  tool: string,
  args: Record<string, unknown>,
): Promise<string> {
  const botId = ctx.bot.id;

  switch (tool) {
    case "plan_task": {
      const title = clip(String(args.title ?? "New task"), 120);
      const task = createTask(botId, ctx.userId, title);
      ctx.taskId = task.id;
      run("UPDATE tasks SET status = 'working', updated_at = ? WHERE id = ?", now(), task.id);
      setBotStatus(botId, "working");
      ctx.emit({ type: "task", task: { ...task, status: "working" } });
      return `Task added to the board: ${title}`;
    }

    case "write_file": {
      const rel = String(args.path ?? "note.txt");
      const written = await writeBotFile(botId, rel, String(args.content ?? ""));
      return `Wrote ${written} (${String(args.content ?? "").length} bytes).`;
    }

    case "read_file": {
      const rel = String(args.path ?? "");
      const content = await readBotFile(botId, rel);
      setTask(ctx, "working");
      return content.slice(0, 8000);
    }

    case "list_files": {
      const rel = String(args.path ?? "");
      const files = listBotFiles(botId, rel);
      return files.length
        ? files.map((f) => `${f.dir ? "[dir]" : "[file]"} ${f.name}${f.dir ? "" : ` (${f.size} bytes)`}`).join("\n")
        : "Workspace is empty.";
    }

    case "run_shell": {
      const command = String(args.command ?? "pwd");
      const res = await execInBot(botId, command);
      const output = [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join("\n");
      setTask(ctx, "working");
      logEvent(botId, "shell", `$ ${clip(command, 200)}`, { command, output: output.slice(0, 1500), code: res.code });
      return `Exit code ${res.code}.\n${output.slice(0, 6000) || "(no output)"}`;
    }

    case "browse": {
      const url = String(args.url ?? "");
      if (!/^https?:\/\//i.test(url)) return "Only http(s) URLs are allowed.";
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; ChipBot/0.1; +https://chipbot.local)" },
          signal: AbortSignal.timeout(20_000),
          redirect: "follow",
        });
        const raw = await res.text();
        const { title, text } = stripHtml(raw);
        const body = text.slice(0, 5000);
        logEvent(botId, "browser", title || url, { url, title, text: body.slice(0, 1200), status: res.status });
        setTask(ctx, "working");
        return `Opened ${url} (HTTP ${res.status}).\nTitle: ${title || "(none)"}\n\n${body || "(no readable text)"}`;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logEvent(botId, "browser", `Failed to open ${url}`, { url, error: message });
        return `Could not open ${url}: ${message}`;
      }
    }

    case "see_screen": {
      const frame = await captureScreen(botId);
      if (!frame) {
        return "No screen is available. The bot computer is in local sandbox mode, so it has no display. Use browse or the files instead.";
      }
      const question = String(args.question ?? "Describe what is on this screen. Name any error, dialog or page that matters for the task.");
      try {
        const seen = await visionComplete({
          userId: ctx.userId,
          prompt: question,
          imageDataUrl: `data:image/png;base64,${frame.toString("base64")}`,
        });
        logEvent(botId, "screen", `Looked at the screen: ${clip(seen.text, 140)}`, {
          provider: seen.provider,
          model: seen.model,
          question: clip(question, 200),
        });
        setTask(ctx, "working");
        return `You looked at the screen (seen by ${seen.provider}).\n${seen.text}`;
      } catch (err) {
        return `Could not look at the screen: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    case "remember": {
      const content = String(args.content ?? "").trim();
      if (!content) return "Nothing to remember.";
      const kind = args.kind === "preference" ? "preference" : "fact";
      run(
        "INSERT INTO memories (id, user_id, bot_id, kind, content, created_at) VALUES (?,?,?,?,?,?)",
        nextId("mem"),
        ctx.userId,
        botId,
        kind,
        content.slice(0, 1000),
        now(),
      );
      logEvent(botId, "memory", `Saved a ${kind}: ${clip(content, 120)}`);
      return `Saved to memory (${kind}): ${content}`;
    }

    case "recall": {
      const q = String(args.query ?? "");
      const rows = all<{ content: string; kind: string }>(
        "SELECT content, kind FROM memories WHERE user_id = ? AND (bot_id IS NULL OR bot_id = ?) AND content LIKE ? ORDER BY id DESC LIMIT 8",
        ctx.userId,
        botId,
        `%${q}%`,
      );
      return rows.length ? rows.map((r) => `- (${r.kind}) ${r.content}`).join("\n") : "No memories match that.";
    }

    case "send_email": {
      const res = await runConnectorAction(ctx.userId, "gmail", "send_email", args);
      logEvent(botId, "connector", `Gmail: ${clip(String(args.subject ?? "email"), 100)}`, { ...args, mode: res.mode });
      setTask(ctx, "working");
      return res.text;
    }

    case "search_mail": {
      const res = await runConnectorAction(ctx.userId, "gmail", "search_mail", args);
      logEvent(botId, "connector", `Gmail search: ${clip(String(args.query ?? "inbox"), 80)}`, { ...args, mode: res.mode });
      return res.text;
    }

    case "create_calendar_event": {
      const res = await runConnectorAction(ctx.userId, "gcal", "create_calendar_event", args);
      logEvent(botId, "connector", `Calendar: ${clip(String(args.title ?? "event"), 100)}`, { ...args, mode: res.mode });
      return res.text;
    }

    case "slack_post": {
      const res = await runConnectorAction(ctx.userId, "slack", "slack_post", args);
      logEvent(botId, "connector", `Slack: ${clip(String(args.channel ?? "#general"), 60)}`, { ...args, mode: res.mode });
      return res.text;
    }

    case "notion_create_page": {
      const res = await runConnectorAction(ctx.userId, "notion", "notion_create_page", args);
      logEvent(botId, "connector", `Notion: ${clip(String(args.title ?? "page"), 100)}`, { ...args, mode: res.mode });
      return res.text;
    }

    case "finish": {
      const summary = String(args.summary ?? "Task complete");
      const task = setTask(ctx, "done");
      if (task) ctx.emit({ type: "task", task: { ...task, status: "done" } });
      logEvent(botId, "agent", `Finished: ${clip(summary, 160)}`);
      return summary;
    }

    default:
      return `Unknown tool "${tool}". Use one of the tools in your instructions.`;
  }
}
