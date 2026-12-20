"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/* Three ready bots, so the first minute shows what ChipBot is for. */

const TEMPLATES = [
  {
    key: "inbox",
    name: "Inbox helper",
    job: "Read my Gmail inbox, tell me what needs a reply, and draft short answers for me to approve.",
    first: "Search my inbox for unread mail, then tell me what needs a reply and draft the shortest answer for each.",
  },
  {
    key: "watcher",
    name: "Price watcher",
    job: "Check product pages on a schedule, note the price in a file, and tell me when something gets cheaper.",
    first: "Write a small note file called prices.md, then browse example.com and log what you find.",
  },
  {
    key: "reporter",
    name: "Weekly reporter",
    job: "Each Monday, turn last week's notes and tasks into a short report file and post the summary in chat.",
    first: "Create a weekly report template as report.md in your workspace and show me the outline.",
  },
];

export function StarterBots() {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function create(template: (typeof TEMPLATES)[number]) {
    setBusy(template.key);
    setError("");
    try {
      const res = await fetch("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: template.name, job: template.job }),
      });
      const data = (await res.json().catch(() => ({}))) as { bot?: { id: string }; error?: string };
      if (!res.ok || !data.bot) throw new Error(data.error ?? "Could not hire the bot.");
      router.push(`/bots/${data.bot.id}?prefill=${encodeURIComponent(template.first)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy("");
    }
  }

  return (
    <div className="panel-body stack" style={{ gap: 10 }}>
      <p className="note">Start with one of these, or use + at the top of the bot list to make your own.</p>
      {TEMPLATES.map((template) => (
        <div className="row between" key={template.key} style={{ gap: 10, alignItems: "flex-start" }}>
          <div>
            <b className="small">{template.name}</b>
            <p className="note">{template.job}</p>
          </div>
          <button className="btn btn-sm" disabled={!!busy} onClick={() => void create(template)}>
            {busy === template.key ? "Hiring…" : "Hire"}
          </button>
        </div>
      ))}
      {error && <p className="error-text">{error}</p>}
      <p className="note">The free plan includes one bot. You can rename it and change its job later.</p>
    </div>
  );
}
