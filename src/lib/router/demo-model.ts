import type { ChatMessage } from "../types";

/* Built-in demo model. It makes ChipBot work with no API key at all:
   a small rule-based planner that follows the same JSON protocol as a real
   model. Add a provider key for real language understanding. */

function json(value: Record<string, unknown>): string {
  return JSON.stringify(value);
}

function lastRealUser(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "user" && !m.content.startsWith("[tool result:")) return m.content;
  }
  return "";
}

function toolsUsed(messages: ChatMessage[]): string[] {
  return messages
    .filter((m) => m.content.startsWith("[tool result:"))
    .map((m) => m.content.slice(14).split("]")[0].trim());
}

function lastToolResult(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].content.startsWith("[tool result:")) return messages[i].content;
  }
  return "";
}

function queryFrom(text: string): string {
  return text
    .replace(/^(hey|hi|please|can you|could you|chip|chipbot)\s+/gi, "")
    .replace(/\b(can you|could you|please|for me|look up|search for|find|research|browse|browse the web|the web|latest|news about|what is|what's|who is)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || "AI teammates";
}

function explicitFile(text: string): string | null {
  return /([\w][\w.-]*\.(?:md|txt|json|csv|py|sh|html))/i.exec(text)?.[1] ?? null;
}

function projectName(text: string): string {
  const stop = new Set([
    "write", "a", "an", "the", "file", "create", "make", "me", "my", "for", "about", "draft", "document",
    "note", "notes", "please", "can", "you", "could", "save", "to", "and", "of", "on", "in", "with",
  ]);
  const words = text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => w && !stop.has(w));
  return (words.slice(0, 3).join("-") || "chipbot-note").slice(0, 40);
}

export function demoComplete(messages: ChatMessage[]): string {
  const text = lastRealUser(messages).trim();
  const lower = text.toLowerCase();
  const used = toolsUsed(messages);
  const result = lastToolResult(messages);
  const has = (name: string) => used.includes(name);

  if (!text) {
    return json({ type: "message", text: "I am here. Tell me a task and I will start." });
  }

  const greeting = /^(hi|hey|hello|yo|good (morning|afternoon|evening))\b/i.test(text) && text.length < 30;
  if (greeting) {
    return json({
      type: "message",
      text: "Hey. I am at my desk. Give me a task — research, code, files, email drafts, or a routine to run on a schedule.",
    });
  }

  // Continuation after an approval: report the result instead of starting over.
  const last = messages[messages.length - 1]?.content ?? "";
  if (last.startsWith("[tool result:")) {
    if (/The user denied this action/.test(last)) {
      return json({
        type: "message",
        text: "Understood — I will not do that. Tell me what to change and I will take a safer route.",
      });
    }
    if (/^\[tool result: (send_email|slack_post|notion_create_page|create_calendar_event)\]/.test(last)) {
      const clean = last.replace(/^\[tool result:\s*\w+\]\s*/, "").trim().slice(0, 500);
      return json({ type: "message", text: `It is done.\n\n${clean}` });
    }
  }

  const wantsEmail = /\b(email|e-mail|mail|inbox)\b/.test(lower);
  const wantsCalendar = /\b(calendar|meeting|invite|appointment|schedul(e|ing) a)\b/.test(lower);
  const wantsSlack = /\bslack\b/.test(lower);
  const wantsNotion = /\bnotion\b/.test(lower);
  const wantsCode = /\b(code|python|script|run|execute|calculate|compute|test)\b/.test(lower);
  const wantsFile = /\b(file|document|doc|write|save|report|notes?|draft|markdown)\b/.test(lower);
  const wantsBrowse = /\b(browse|search|look up|research|find|web|news|website|google|latest)\b/.test(lower);
  const wantsMemory = /\b(remember|preference|prefer|my name is|i like|i use)\b/.test(lower);

  // Plan first, like a good coworker.
  if (!has("plan_task") && !has("remember") && !has("recall")) {
    return json({ type: "tool", tool: "plan_task", args: { title: text.slice(0, 80) } });
  }

  if (wantsEmail && !has("send_email")) {
    const to = /\b([\w.+-]+@[\w-]+\.[\w.]+)/.exec(text)?.[1] ?? "team@example.com";
    return json({
      type: "tool",
      tool: "send_email",
      args: {
        to,
        subject: text.replace(/^(please\s+)?(draft|write|send)\s+(an?\s+)?(email|mail)\s*/i, "").slice(0, 70) || "Quick update",
        body: `Hi,\n\n${text}\n\nI drafted this in ChipBot. Edit before sending.\n\nThanks,\nChip`,
      },
    });
  }

  if (wantsSlack && !has("slack_post")) {
    return json({ type: "tool", tool: "slack_post", args: { channel: "#general", text } });
  }

  if (wantsNotion && !has("notion_create_page")) {
    return json({ type: "tool", tool: "notion_create_page", args: { title: projectName(text), content: text } });
  }

  if (wantsCalendar && !has("create_calendar_event")) {
    const start = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    return json({
      type: "tool",
      tool: "create_calendar_event",
      args: { title: text.slice(0, 60), start, duration_minutes: 30 },
    });
  }

  if (wantsBrowse && !has("browse")) {
    const q = queryFrom(text);
    return json({
      type: "tool",
      tool: "browse",
      args: { url: `https://duckduckgo.com/html/?q=${encodeURIComponent(q)}` },
    });
  }

  if (has("browse") && explicitFile(text) && !has("write_file")) {
    const page = result.replace(/^\[tool result:\s*\w+\]\s*/, "").slice(0, 1500);
    return json({
      type: "tool",
      tool: "write_file",
      args: { path: explicitFile(text)!, content: `# Notes\n\n${page}\n` },
    });
  }

  if (wantsCode) {
    if (!has("write_file")) {
      const name = lower.includes("python") ? "script.py" : "script.sh";
      const body =
        name === "script.py"
          ? `"""Small check written by ChipBot."""\n\ndef main() -> None:\n    values = [2, 4, 6, 8]\n    print("sum:", sum(values))\n    print("mean:", sum(values) / len(values))\n\n\nif __name__ == "__main__":\n    main()\n`
          : `#!/usr/bin/env bash\nset -euo pipefail\necho "ChipBot shell check"\ndate -u\n`;
      return json({ type: "tool", tool: "write_file", args: { path: name, content: body } });
    }
    if (!has("run_shell")) {
      const path = /path:\s*(\S+\.(py|sh))/.exec(result)?.[1] ?? "script.py";
      return json({
        type: "tool",
        tool: "run_shell",
        args: { command: path.endsWith(".py") ? `python3 ${path}` : `bash ${path}` },
      });
    }
  }

  if (wantsFile && !has("write_file")) {
    return json({
      type: "tool",
      tool: "write_file",
      args: {
        path: explicitFile(text) ?? `${projectName(text)}.md`,
        content: `# ${projectName(text).replace(/-/g, " ")}\n\n${text}\n\n_Created by ChipBot._\n`,
      },
    });
  }

  if (wantsMemory && !has("remember")) {
    return json({ type: "tool", tool: "remember", args: { content: text, kind: "preference" } });
  }

  // Wrap up with a plain summary of what happened.
  if (result) {
    const clean = result.replace(/^\[tool result:\s*\w+\]\s*/, "").trim().slice(0, 500);
    return json({
      type: "message",
      text: `Done. Here is what I got:\n\n${clean}\n\nAsk me for the next step, or save this as a routine.`,
    });
  }

  if (/\?\s*$/.test(text)) {
    return json({
      type: "message",
      text: "Good question. I am on the demo model, so my answers are short. Add a provider key in Settings and I can reason in full. I can still browse, run code and handle files right now.",
    });
  }

  return json({
    type: "message",
    text: `I logged that as a task: "${text.slice(0, 80)}". Tell me the outcome you want, and I will take the first step.`,
  });
}
