import { all, get, nextId, now, run } from "../db";
import { logEvent, setBotStatus } from "../events";
import { complete, parseModelOutput } from "../router";
import type { AgentEvent, Approval, Bot, ChatMessage, Message, Task } from "../types";
import { clip } from "../util";
import { buildSystemPrompt } from "./prompt";
import { approvalSummary, createTask, eventKind, executeTool, toolRisk, type ToolContext } from "./tools";
import { alwaysAllow } from "../prefs";
import { requireBotAccess } from "../access";

const MAX_STEPS = 6;

export function saveMessage(
  botId: string,
  userId: string,
  role: Message["role"],
  content: string,
  meta: Record<string, unknown> = {},
): Message {
  const t = now();
  const res = run(
    "INSERT INTO messages (bot_id, user_id, role, content, meta, created_at) VALUES (?,?,?,?,?,?)",
    botId,
    userId,
    role,
    content,
    JSON.stringify(meta),
    t,
  );
  return {
    id: Number(res.lastInsertRowid),
    bot_id: botId,
    role,
    content,
    meta: JSON.stringify(meta),
    created_at: t,
  };
}

/** The most recent messages, oldest first. */
export function listMessages(botId: string, limit = 100): Message[] {
  return all<Message>(
    "SELECT * FROM messages WHERE bot_id = ? ORDER BY id DESC LIMIT ?",
    botId,
    limit,
  ).reverse();
}

/* Older turns leave the prompt. A stored summary keeps the thread's memory. */
async function maybeSummarize(bot: Bot, userId: string): Promise<string> {
  const previous = get<{ through_id: number; summary: string }>(
    "SELECT through_id, summary FROM chat_summaries WHERE bot_id = ?",
    bot.id,
  );
  const newer = all<Message>(
    "SELECT * FROM messages WHERE bot_id = ? AND id > ? AND role IN ('user','assistant') ORDER BY id ASC LIMIT 60",
    bot.id,
    previous?.through_id ?? 0,
  );
  const cut = newer.length - 12;
  if (cut < 12) return previous?.summary ?? "";
  const slice = newer.slice(0, cut);
  const log = slice
    .map((m) => `${m.role === "user" ? "User" : bot.name}: ${m.content.replace(/\s+/g, " ").slice(0, 400)}`)
    .join("\n");
  try {
    const reply = await complete({
      userId,
      tier: "cheap",
      maxTokens: 260,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You compress chat logs for an AI teammate. Keep facts, names, numbers, decisions and open threads. Plain text, 150 words or fewer. No preamble.",
        },
        {
          role: "user",
          content: `Earlier summary:\n${previous?.summary || "(none)"}\n\nNew lines:\n${log}`,
        },
      ],
    });
    const summary = reply.text.trim().slice(0, 1600);
    if (!summary) return previous?.summary ?? "";
    run(
      `INSERT INTO chat_summaries (bot_id, through_id, summary, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(bot_id) DO UPDATE SET through_id = excluded.through_id, summary = excluded.summary, updated_at = excluded.updated_at`,
      bot.id,
      slice[slice.length - 1].id,
      summary,
      now(),
    );
    return summary;
  } catch {
    return previous?.summary ?? "";
  }
}

/** Turn the streamed JSON into words as soon as the model starts its reply. */
function decodePartial(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = s[i + 1];
    if (n === undefined) break;
    if (n === "n") { out += "\n"; i += 1; }
    else if (n === "t") { out += "\t"; i += 1; }
    else if (n === "r") { out += "\r"; i += 1; }
    else if (n === "b") { out += "\b"; i += 1; }
    else if (n === "f") { out += "\f"; i += 1; }
    else if (n === "u") {
      const hex = s.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
    } else {
      out += n;
      i += 1;
    }
  }
  return out;
}

function textOfStream(raw: string): string | null {
  const head = /^\s*\{?\s*"type"\s*:\s*"message"\s*,\s*"text"\s*:\s*"/.exec(raw);
  if (!head) return null;
  const rest = raw.slice(head[0].length);
  let end = -1;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === "\\") i += 1;
    else if (rest[i] === '"') {
      end = i;
      break;
    }
  }
  return decodePartial(end >= 0 ? rest.slice(0, end) : rest);
}

function activeTask(bot: Bot, userId: string, title: string): Task {
  const existing = get<Task>(
    "SELECT * FROM tasks WHERE bot_id = ? AND status IN ('todo','working','needs_you') ORDER BY updated_at DESC LIMIT 1",
    bot.id,
  );
  if (existing) return existing;
  return createTask(bot.id, userId, title);
}

export async function runAgent(opts: {
  bot: Bot;
  userId: string;
  userText?: string;
  prelude?: string;
  taskId?: string | null;
  emit: (event: AgentEvent) => void;
}): Promise<void> {
  const { bot, userId, emit } = opts;

  if (opts.userText) {
    // Keep the writer's name: a bot can be shared by a team.
    const author = get<{ name: string }>("SELECT name FROM users WHERE id = ?", userId)?.name ?? "";
    saveMessage(bot.id, userId, "user", opts.userText, author ? { by: author } : {});
  }

  const summary = await maybeSummarize(bot, userId);
  const history = listMessages(bot.id, 16);
  const messages: ChatMessage[] = [{ role: "system", content: buildSystemPrompt(bot, userId) }];
  if (summary) messages.push({ role: "system", content: `Earlier in this chat:\n${summary}` });
  for (const m of history) {
    if (m.role === "user" || m.role === "assistant") messages.push({ role: m.role, content: m.content });
  }
  if (opts.prelude) messages.push({ role: "user", content: opts.prelude });

  setBotStatus(bot.id, "working");
  emit({ type: "status", status: "working" });

  const ctx: ToolContext = { bot, userId, emit, taskId: opts.taskId ?? null };
  let askedAgain = false;

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const tier = (opts.userText && opts.userText.length > 180) || step >= 2 ? "strong" : "cheap";
    let completion;
    let shown = "";
    let raw = "";
    const onDelta = (chunk: string) => {
      raw += chunk;
      const text = textOfStream(raw);
      if (text === null || text.length <= shown.length) return;
      const add = text.slice(shown.length);
      shown = text;
      if (add) emit({ type: "delta", text: add });
    };
    try {
      completion = await complete({ userId, tier, messages, maxTokens: 900, onDelta });
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      saveMessage(bot.id, userId, "assistant", `I could not reach a model. ${text}`);
      emit({ type: "message", content: `I could not reach a model. ${text}`, demo: true });
      emit({ type: "error", text });
      logEvent(bot.id, "error", clip(text, 200));
      break;
    }

    const parsed = parseModelOutput(completion.text);
    if (!parsed) {
      emit({ type: "notice", text: "The model sent an empty reply. Try again.", level: "warn" });
      break;
    }

    if (parsed.type === "tool" && parsed.tool) {
      const name = parsed.tool;
      const args = parsed.args ?? {};
      const risk = toolRisk(name, args);
      const summary = approvalSummary(name, args);
      const preAllowed = alwaysAllow(userId).includes(name);

      if (preAllowed && risk !== "low") {
        logEvent(bot.id, "approval", `Ran ${name} under your always-allow rule`, { tool: name });
      }

      if (risk !== "low" && !preAllowed) {
        const task = ctx.taskId
          ? get<Task>("SELECT * FROM tasks WHERE id = ?", ctx.taskId) ?? activeTask(bot, userId, summary)
          : activeTask(bot, userId, opts.userText ? clip(opts.userText, 100) : summary);
        ctx.taskId = task.id;
        const t = now();
        const approval: Approval = {
          id: nextId("apr"),
          bot_id: bot.id,
          task_id: task.id,
          tool: name,
          args: JSON.stringify(args).slice(0, 6000),
          summary,
          risk,
          status: "pending",
          created_at: t,
          resolved_at: null,
        };
        run(
          "INSERT INTO approvals (id, bot_id, user_id, task_id, tool, args, summary, risk, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
          approval.id,
          bot.id,
          userId,
          task.id,
          name,
          approval.args,
          summary,
          risk,
          "pending",
          t,
        );
        run("UPDATE tasks SET status = 'needs_you', updated_at = ? WHERE id = ?", t, task.id);
        const note = `I need your OK before I continue: ${summary}`;
        saveMessage(bot.id, userId, "assistant", note, { provider: completion.providerLabel, approval: approval.id });
        emit({ type: "message", content: note, provider: completion.providerLabel, demo: completion.demo });
        emit({ type: "task", task: { ...task, status: "needs_you" } });
        emit({ type: "approval", approval, summary });
        emit({ type: "status", status: "needs_you" });
        setBotStatus(bot.id, "needs_you");
        logEvent(bot.id, "approval", `Waiting for approval: ${clip(summary, 160)}`, { approvalId: approval.id, tool: name });
        return;
      }

      // Make sure real work lands on the task board.
      if (!ctx.taskId && name !== "plan_task") {
        const task = activeTask(bot, userId, opts.userText ? clip(opts.userText, 100) : summary);
        ctx.taskId = task.id;
        run("UPDATE tasks SET status = 'working', updated_at = ? WHERE id = ?", now(), task.id);
        emit({ type: "task", task: { ...task, status: "working" } });
      }

      let result: string;
      try {
        result = await executeTool(ctx, name, args);
      } catch (err) {
        result = `Tool failed: ${err instanceof Error ? err.message : String(err)}`;
      }

      logEvent(bot.id, eventKind(name), `${name}: ${clip(result, 160)}`, {
        tool: name,
        args: Object.fromEntries(Object.entries(args).map(([k, v]) => [k, String(v).slice(0, 300)])),
        result: result.slice(0, 1200),
      });
      emit({ type: "tool", tool: name, args, result: result.slice(0, 800), risk });

      messages.push({ role: "assistant", content: completion.text });
      messages.push({ role: "user", content: `[tool result: ${name}] ${result.slice(0, 4000)}` });
      continue;
    }

    const text = (parsed.text ?? "").trim();
    if (!text && !askedAgain) {
      // A broken or empty reply. Ask once more before the chat goes quiet.
      askedAgain = true;
      messages.push({ role: "assistant", content: completion.text });
      messages.push({
        role: "user",
        content:
          'Your last reply was empty or not valid. Reply with exactly one JSON object and nothing else: {"type":"message","text":"..."} or {"type":"tool","tool":"name","args":{...}}.',
      });
      continue;
    }
    if (text) {
      saveMessage(bot.id, userId, "assistant", text, {
        provider: completion.provider,
        model: completion.model,
        demo: completion.demo,
        latencyMs: completion.latencyMs,
      });
      emit({
        type: "message",
        content: text,
        provider: completion.providerLabel,
        model: completion.model,
        demo: completion.demo,
      });
    } else {
      // Two empty replies: save a short note so the thread is not silent.
      const note = "I did not get a usable reply that time. Please ask me again.";
      saveMessage(bot.id, userId, "assistant", note, { provider: completion.provider, model: completion.model });
      emit({ type: "message", content: note, provider: completion.providerLabel, model: completion.model });
    }
    break;
  }

  // Close the task this turn worked on. Approvals return before this point.
  const task = ctx.taskId ? get<Task>("SELECT * FROM tasks WHERE id = ?", ctx.taskId) : undefined;
  if (task && task.status === "working") {
    run("UPDATE tasks SET status = 'done', updated_at = ? WHERE id = ?", now(), task.id);
    emit({ type: "task", task: { ...task, status: "done" } });
  }

  setBotStatus(bot.id, "idle");
  emit({ type: "status", status: "idle" });
  emit({ type: "done" });
}

/** Apply an approval decision, run the held action, and let the bot continue. */
export async function resolveApproval(opts: {
  approvalId: string;
  userId: string;
  decision: "approve" | "deny";
  emit: (event: AgentEvent) => void;
}): Promise<{ bot: Bot; approval: Approval }> {
  const approval = get<Approval>("SELECT * FROM approvals WHERE id = ?", opts.approvalId);
  if (!approval) throw new Error("Approval not found");
  const { bot } = requireBotAccess(opts.userId, approval.bot_id, "editor");
  if (approval.status !== "pending") throw new Error("This approval is already resolved");

  const t = now();
  const args = JSON.parse(approval.args) as Record<string, unknown>;
  let prelude: string;

  if (opts.decision === "approve") {
    run("UPDATE approvals SET status = 'approved', resolved_at = ? WHERE id = ?", t, approval.id);
    if (approval.task_id) run("UPDATE tasks SET status = 'working', updated_at = ? WHERE id = ?", t, approval.task_id);
    let result: string;
    try {
      result = await executeTool(
        { bot, userId: opts.userId, emit: opts.emit, taskId: approval.task_id },
        approval.tool,
        args,
      );
    } catch (err) {
      result = `Tool failed: ${err instanceof Error ? err.message : String(err)}`;
    }
    logEvent(bot.id, eventKind(approval.tool), `${approval.tool} approved: ${clip(result, 160)}`, {
      tool: approval.tool,
      result: result.slice(0, 1200),
      approvalId: approval.id,
    });
    opts.emit({ type: "tool", tool: approval.tool, args, result: result.slice(0, 800), risk: approval.risk });
    prelude = `[tool result: ${approval.tool}] ${result.slice(0, 4000)}`;
  } else {
    run("UPDATE approvals SET status = 'denied', resolved_at = ? WHERE id = ?", t, approval.id);
    if (approval.task_id) run("UPDATE tasks SET status = 'todo', updated_at = ? WHERE id = ?", t, approval.task_id);
    logEvent(bot.id, "approval", `Denied: ${clip(approval.summary, 140)}`, { approvalId: approval.id });
    opts.emit({ type: "notice", text: "Action denied. The bot will not retry it.", level: "info" });
    prelude = `[tool result: ${approval.tool}] The user denied this action. Do not retry it. Suggest a safer alternative or ask what to change.`;
  }

  const updated = get<Approval>("SELECT * FROM approvals WHERE id = ?", approval.id)!;
  await runAgent({ bot, userId: opts.userId, prelude, taskId: approval.task_id, emit: opts.emit });
  return { bot, approval: updated };
}

export function pendingApprovals(botId: string): Approval[] {
  return all<Approval>("SELECT * FROM approvals WHERE bot_id = ? AND status = 'pending' ORDER BY created_at DESC", botId);
}

export function tasksFor(botId: string): Task[] {
  return all<Task>(
    `SELECT * FROM tasks WHERE bot_id = ? AND status != 'archived'
     ORDER BY CASE status WHEN 'needs_you' THEN 0 WHEN 'working' THEN 1 WHEN 'todo' THEN 2 ELSE 3 END, updated_at DESC
     LIMIT 60`,
    botId,
  );
}
