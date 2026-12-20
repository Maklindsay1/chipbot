"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Approval, Bot, Message, Task, TaskStatus } from "@/lib/types";
import type { DeskSnapshot } from "@/lib/desk";
import { avatarStyle, fmtClock, initials, statusLabel } from "@/lib/format";
import type { RosterBot } from "@/lib/roster";
import { Shell, NavToggle } from "./Shell";
import { BubbleText } from "./BubbleText";
import type { Skill } from "@/lib/skills";
import { DeskPanel } from "./DeskPanel";
import { VoiceLive } from "./VoiceLive";
import { TaskBoard } from "./TaskBoard";
import { DeleteBotButton } from "./DeleteBotButton";
import { AvatarPicker } from "./AvatarPicker";
import { SponsorLine } from "./Sponsor";
import { TeamPanel, type TeamMember, type TeamRole } from "./TeamPanel";
import { RoutinePanel, type PanelRoutine } from "./RoutinePanel";
import type { Sponsor } from "@/lib/sponsors";

type StreamEvent = {
  type?: string;
  content?: string;
  text?: string;
  status?: string;
  tool?: string;
  result?: string;
  task?: Task;
  approval?: Approval;
  provider?: string;
  model?: string;
  demo?: boolean;
  level?: string;
};

type LiveLine = { id: number; kind: "tool" | "notice" | "error"; text: string };

type StateReply = {
  messages: { id: number; role: string; content: string; meta: string; created_at: number }[];
  tasks: Task[];
  approvals: Approval[];
  status: string;
  messagesUsed: number;
  messageLimit: number;
};

async function streamSSE(
  url: string,
  body: Record<string, unknown>,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let split = buffer.indexOf("\n\n");
    while (split >= 0) {
      const chunk = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      const line = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (line) {
        try {
          onEvent(JSON.parse(line.slice(6)) as StreamEvent);
        } catch {
          /* keep reading */
        }
      }
      split = buffer.indexOf("\n\n");
    }
  }
}

export function Workspace({
  bot,
  bots,
  user,
  initialMessages,
  initialTasks,
  initialApprovals,
  messagesUsed,
  messageLimit,
  skills,
  prefill,
  sponsor,
  role,
  members,
  routines,
  meId,
}: {
  bot: Bot;
  bots: RosterBot[];
  user: { name: string; email: string };
  initialMessages: Message[];
  initialTasks: Task[];
  initialApprovals: Approval[];
  messagesUsed: number;
  messageLimit: number;
  skills: Skill[];
  prefill?: string;
  sponsor?: Sponsor | null;
  role?: TeamRole;
  members?: TeamMember[];
  routines?: PanelRoutine[];
  meId?: string;
}) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [approvals, setApprovals] = useState<Approval[]>(initialApprovals);
  const [status, setStatus] = useState<string>(bot.status);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<LiveLine[]>([]);
  const [draft, setDraft] = useState("");
  const [input, setInput] = useState("");
  const [used, setUsed] = useState(messagesUsed);
  const [desk, setDesk] = useState<DeskSnapshot | null>(null);
  const [notice, setNotice] = useState("");
  const [pane, setPane] = useState(true);
  const [copied, setCopied] = useState<number | null>(null);
  const [jumpIndex, setJumpIndex] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [attached, setAttached] = useState<{ name: string; path: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [skillOpen, setSkillOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);

  useEffect(() => {
    if (window.innerWidth <= 1180) setPane(false);
  }, []);
  const [tab, setTab] = useState<"computer" | "tasks" | "about">("computer");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  const atLimit = used >= messageLimit;
  const readOnly = role === "viewer";
  const isOwner = !role || role === "owner";
  const lastReply = messages.filter((m) => m.role === "assistant").slice(-1)[0]?.content ?? "";

  useEffect(() => {
    const source = new EventSource(`/api/bots/${bot.id}/desk`);
    source.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data) as { type?: string; snapshot?: DeskSnapshot };
        if (data.type === "desk" && data.snapshot) {
          setDesk(data.snapshot);
          setStatus(data.snapshot.status);
        }
      } catch {
        /* ignore */
      }
    };
    return () => source.close();
  }, [bot.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, live, busy, approvals, draft]);

  /* The tab title tells you when a bot needs an answer. */
  useEffect(() => {
    const waiting = approvals.length;
    document.title = waiting ? `(${waiting}) ${bot.name} needs you · ChipBot` : `${bot.name} · ChipBot`;
    return () => {
      document.title = "ChipBot";
    };
  }, [approvals.length, bot.name]);

  useEffect(() => {
    if (prefill) setInput(prefill);
  }, [prefill]);

  /* A phone alert when the bot finishes while the tab is in the background. */
  useEffect(() => {
    if (busy || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (!document.hidden) return;
    const last = messages[messages.length - 1];
    try {
      new Notification(`${bot.name} finished`, {
        body: (last?.content ?? "Ready for your next message.").slice(0, 140),
        tag: `chipbot-${bot.id}`,
      });
    } catch {
      /* some browsers block this silently */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
      }
      if (e.key === "Escape") setFindOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(176, el.scrollHeight)}px`;
  }, [input]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/bots/${bot.id}/state`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as StateReply;
      setMessages(
        data.messages.map((m) => ({
          id: m.id,
          bot_id: bot.id,
          role: m.role as Message["role"],
          content: m.content,
          meta: m.meta,
          created_at: m.created_at,
        })),
      );
      setTasks(data.tasks);
      setApprovals(data.approvals);
      setStatus(data.status);
      setUsed(data.messagesUsed);
    } catch {
      /* the next stream will sync */
    }
  }, [bot.id]);

  const handleEvent = useCallback(
    (event: StreamEvent) => {
      switch (event.type) {
        case "delta": {
          if (event.text) setDraft((prev) => prev + event.text);
          break;
        }
        case "message": {
          setDraft("");
          if (!event.content) break;
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === "assistant" && last.content === event.content) return prev;
            return [
              ...prev,
              {
                id: -Date.now(),
                bot_id: bot.id,
                role: "assistant",
                content: event.content ?? "",
                meta: JSON.stringify({ provider: event.provider, model: event.model, demo: event.demo }),
                created_at: Date.now(),
              },
            ];
          });
          break;
        }
        case "tool":
          setDraft("");
          setLive((prev) => [
            ...prev,
            {
              id: Date.now() + Math.random(),
              kind: "tool",
              text: `${event.tool ?? "tool"} → ${(event.result ?? "").split("\n")[0].slice(0, 100) || "done"}`,
            },
          ]);
          break;
        case "task": {
          if (!event.task) break;
          const task = event.task;
          setTasks((prev) => [task, ...prev.filter((t) => t.id !== task.id)]);
          break;
        }
        case "approval":
          if (event.approval) {
            const approval = event.approval;
            setApprovals((prev) => [approval, ...prev.filter((a) => a.id !== approval.id)]);
          }
          break;
        case "status":
          if (event.status) setStatus(event.status);
          break;
        case "done":
          setDraft("");
          break;
        case "notice":
          setLive((prev) => [
            ...prev,
            { id: Date.now() + Math.random(), kind: event.level === "error" ? "error" : "notice", text: event.text ?? "" },
          ]);
          break;
        case "error":
          setLive((prev) => [...prev, { id: Date.now() + Math.random(), kind: "error", text: event.text ?? "Something failed" }]);
          break;
        default:
          break;
      }
    },
    [bot.id],
  );

  async function send(e?: React.FormEvent, override?: string) {
    e?.preventDefault();
    const text = (override ?? input).trim();
    if (!text || busy) return;
    if (atLimit) {
      setNotice("Daily message limit reached. It resets at midnight UTC.");
      return;
    }
    const files = attached.map((a) => a.path);
    const outgoing = files.length
      ? `${text}\n\n[I attached ${files.length === 1 ? "a file" : `${files.length} files`}: ${files.join(", ")}. They are in the workspace.]`
      : text;
    if (override === undefined) setInput("");
    setAttached([]);
    setBusy(true);
    setLive([]);
    setDraft("");
    setNotice("");
    setStatus("working");
    setMessages((prev) => [
      ...prev,
      { id: -Date.now(), bot_id: bot.id, role: "user", content: outgoing, meta: "{}", created_at: Date.now() },
    ]);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamSSE(`/api/bots/${bot.id}/chat`, { message: outgoing }, handleEvent, controller.signal);
    } catch (err) {
      if (controller.signal.aborted) {
        setNotice("Stopped. The bot will pick up your next message.");
      } else {
        setLive((prev) => [
          ...prev,
          { id: Date.now(), kind: "error", text: err instanceof Error ? err.message : String(err) },
        ]);
      }
    } finally {
      abortRef.current = null;
      await refresh();
      setBusy(false);
      setStatus((s) => (s === "working" ? "idle" : s));
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function uploadFile(file: File) {
    setUploading(true);
    setNotice("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`/api/bots/${bot.id}/files`, { method: "POST", body: form });
      const data = (await res.json()) as { error?: string; name?: string; path?: string };
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      setAttached((prev) => [...prev, { name: data.name ?? file.name, path: data.path ?? file.name }]);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  function findMatches(): HTMLElement[] {
    const root = scrollRef.current;
    if (!root || findText.trim().length < 2) return [];
    return Array.from(root.querySelectorAll<HTMLElement>(".bubble.hit"));
  }

  function jumpMatch(dir: 1 | -1) {
    const hits = findMatches();
    if (!hits.length) return;
    const next = (jumpIndex + dir + hits.length) % hits.length;
    setJumpIndex(next);
    hits[next].scrollIntoView({ block: "center", behavior: "smooth" });
  }

  async function copyMessage(m: Message) {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopied(m.id);
      window.setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 1400);
    } catch {
      setNotice("Could not copy. Select the text instead.");
    }
  }

  async function respond(approval: Approval, decision: "approve" | "deny", remember = false) {
    if (busy) return;
    setBusy(true);
    setStatus("working");
    setApprovals((prev) => prev.filter((a) => a.id !== approval.id));
    setLive([]);
    try {
      await streamSSE(`/api/approvals/${approval.id}`, { decision, remember }, handleEvent);
    } catch (err) {
      setLive((prev) => [
        ...prev,
        { id: Date.now(), kind: "error", text: err instanceof Error ? err.message : String(err) },
      ]);
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  async function moveTask(id: string, next: TaskStatus) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: next } : t)));
    try {
      await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
    } catch {
      await refresh();
    }
  }

  const openTab = (next: "computer" | "tasks" | "about") => {
    setTab(next);
    setPane(true);
  };

  return (
    <Shell
      user={user}
      bots={bots}
      activeBotId={bot.id}
      flush
      rightOpen={pane}
      right={
        <BotDetails
          bot={bot}
          desk={desk}
          tasks={tasks}
          tab={tab}
          setTab={setTab}
          onMove={moveTask}
          onClose={() => setPane(false)}
          onReview={() => openTab("tasks")}
          role={role ?? "owner"}
          members={members ?? []}
          routines={routines ?? []}
          meId={meId ?? ""}
        />
      }
    >
      <div className="room">
        {voiceOpen && (
          <VoiceLive
            bot={bot}
            reply={lastReply}
            busy={busy}
            onSend={(text) => {
              void send(undefined, text);
            }}
            onClose={() => setVoiceOpen(false)}
          />
        )}
        <header className="room-head">
          <NavToggle />
          <div className="room-id">
            <span className={`av sm ${bot.status}`} style={avatarStyle(bot)}>{initials(bot.name)}</span>
            <span className="room-id-text">
              <b>{bot.name}</b>
              <span className={`state state-${bot.status}`}>
                {bot.status === "working" && <i className="spinner" />}
                {statusLabel(bot.status)}
              </span>
            </span>
          </div>
          <span className="grow" />
          <button
            type="button"
            className={`icon-btn ${findOpen ? "on" : ""}`}
            onClick={() => setFindOpen((v) => !v)}
            aria-label="Find in chat"
            title="Find in chat (Ctrl F)"
          >
            ⌕
          </button>
          <button type="button" className="icon-btn" onClick={() => openTab("tasks")} aria-label="Tasks" title="Tasks">
            <span className="ico-check" />
            {tasks.some((t) => t.status === "needs_you") && <i className="icon-dot" />}
          </button>
          <button
            type="button"
            className={`icon-btn ${pane && tab === "computer" ? "on" : ""}`}
            onClick={() => (pane && tab === "computer" ? setPane(false) : openTab("computer"))}
            aria-label="Computer"
            title="Computer"
          >
            <span className="ico-screen" />
          </button>
          <button
            type="button"
            className={`icon-btn ${pane && tab === "about" ? "on" : ""}`}
            onClick={() => (pane && tab === "about" ? setPane(false) : openTab("about"))}
            aria-label="Bot details"
            title="Bot details"
          >
            <span className="ico-dots">···</span>
          </button>
        </header>

        {findOpen && (
          <div className="findbar">
            <input
              autoFocus
              value={findText}
              onChange={(e) => {
                setFindText(e.target.value);
                setJumpIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") jumpMatch(e.shiftKey ? -1 : 1);
              }}
              placeholder="Find in this chat"
              aria-label="Find in this chat"
            />
            <span className="tiny faint">{findMatches().length} found</span>
            <button type="button" className="icon-btn" onClick={() => jumpMatch(-1)} aria-label="Previous match">↑</button>
            <button type="button" className="icon-btn" onClick={() => jumpMatch(1)} aria-label="Next match">↓</button>
            <button type="button" className="icon-btn" onClick={() => setFindOpen(false)} aria-label="Close find">×</button>
          </div>
        )}

        <div className="transcript" ref={scrollRef}>
          <div className="thread">
            <div className="dayline">
              {messages.length ? `Today · ${fmtClock(messages[0].created_at).replace(" UTC", "")}` : ""}
            </div>

            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const newRun = !prev || prev.role !== m.role;
              const by = m.role === "user" ? senderName(m.meta, user.name) : "";
              return (
                <div className="msg-wrap" key={`${m.id}-${m.content.slice(0, 12)}`}>
                  {m.role !== "user" && newRun && (
                    <div className="msg-author">
                      <span className={`av xs ${bot.status}`} style={avatarStyle(bot)}>{initials(bot.name)}</span>
                      <b>{bot.name}</b>
                      <span>{fmtClock(m.created_at)}</span>
                    </div>
                  )}
                  {by && (
                    <div className="msg-author you">
                      <b>{by}</b>
                    </div>
                  )}
                  <div className={`msg ${m.role === "user" ? "user" : "bot"}`}>
                    <div
                      className={`bubble ${
                        findText.trim().length > 1 && m.content.toLowerCase().includes(findText.trim().toLowerCase()) ? "hit" : ""
                      }`}
                      title={metaTitle(m.meta)}
                    >
                      <BubbleText text={m.content} />
                    </div>
                  </div>
                  <div className="msg-actions">
                    <button type="button" onClick={() => void copyMessage(m)} aria-label="Copy message">
                      {copied === m.id ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              );
            })}

            {draft && (
              <div className="msg-wrap">
                <div className="msg bot">
                  <div className="bubble streaming">
                    <BubbleText text={draft} />
                  </div>
                </div>
              </div>
            )}

            {(live.length > 0 || busy) && (
              <div className="worklog">
                <div className={`worklog-head ${busy ? "busy" : ""}`}>
                  {busy ? <i className="spinner" /> : <span className="tick-done" />}
                  <span className="worklog-state">{busy ? "Working" : "Done"}</span>
                </div>
                {live
                  .filter((l) => l.kind === "tool")
                  .map((l) => {
                    const [tool, ...rest] = l.text.split(" → ");
                    return (
                      <div className="worklog-row" key={l.id}>
                        <span className="tick-done" />
                        <b>{tool.replace(/_/g, " ")}</b>
                        <span>→ {rest.join(" → ") || "done"}</span>
                      </div>
                    );
                  })}
                {live
                  .filter((l) => l.kind !== "tool")
                  .map((l) => (
                    <div className={`worklog-row ${l.kind === "error" ? "bad" : ""}`} key={l.id}>
                      <span className={l.kind === "error" ? "tick-bad" : "tick-info"} />
                      <span>{l.text}</span>
                    </div>
                  ))}
                <SponsorLine sponsor={sponsor ?? null} />
              </div>
            )}

            {approvals.map((a) => (
              <ApprovalCard key={a.id} approval={a} disabled={busy} readOnly={readOnly} onDecision={respond} />
            ))}
          </div>
        </div>

        <div className="composer-wrap">
          {attached.length > 0 && (
            <div className="attach-row">
              {attached.map((a) => (
                <span className="attach-chip" key={a.path}>
                  {a.name}
                  <button
                    type="button"
                    onClick={() => setAttached((prev) => prev.filter((x) => x.path !== a.path))}
                    aria-label={`Remove ${a.name}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {skillOpen && (
            <div className="skill-menu">
              <p className="palette-label">Skills</p>
              {skills.length === 0 && <p className="note" style={{ padding: "4px 10px 10px" }}>No skills yet. Add one on the Routines page.</p>}
              {skills.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="palette-item"
                  onClick={() => {
                    setInput((v) => (v.trim() ? `${v}\n\n${s.prompt}` : s.prompt));
                    setSkillOpen(false);
                    textRef.current?.focus();
                  }}
                >
                  <span>{s.name}</span>
                </button>
              ))}
            </div>
          )}
          <form className="composer" onSubmit={send}>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileRef.current?.click()}
              disabled={busy || uploading}
              aria-label="Attach a file"
              title="Attach a file"
            >
              {uploading ? <i className="spinner" /> : "+"}
            </button>
            <div className="composer-field">
              <textarea
                ref={textRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder={readOnly ? "Read-only bot. You can watch and read." : atLimit ? "Daily limit reached." : `Ask ${bot.name}`}
                rows={1}
                disabled={busy || atLimit || readOnly}
                aria-label="Message the bot"
              />
              {skills.length > 0 && (
                <button
                  type="button"
                  className="attach-btn skill-btn"
                  onClick={() => setSkillOpen((v) => !v)}
                  aria-label="Insert a skill"
                  title="Skills"
                >
                  ⌁
                </button>
              )}
              <button
                type="button"
                className="attach-btn mic-btn"
                onClick={() => setVoiceOpen(true)}
                disabled={busy || atLimit}
                aria-label={`Talk to ${bot.name} live`}
                title="Talk live (voice)"
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <rect x="5.5" y="1.4" width="5" height="8.2" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M3.1 7.6a4.9 4.9 0 0 0 9.8 0M8 12.4v2.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </button>
              {busy ? (
                <button className="send stop" type="button" onClick={stop} aria-label="Stop work" title="Stop work">
                  ■
                </button>
              ) : (
                <button className="send" type="submit" disabled={atLimit || readOnly || !input.trim()} aria-label="Send">
                  ↑
                </button>
              )}
            </div>
          </form>
          <div className="composer-hint">
            <span>{used}/{messageLimit === Infinity ? "∞" : messageLimit} messages today</span>
            {readOnly && <span>Read-only: a teammate shared this bot with you.</span>}
            {notice && <span className="amber">{notice}</span>}
          </div>
        </div>
      </div>
    </Shell>
  );
}

/** Who wrote a user message, when it was not you (a shared bot). */
function senderName(meta: string, me: string): string {
  try {
    const parsed = JSON.parse(meta) as { by?: string };
    const by = (parsed.by ?? "").trim();
    return by && by !== me ? by : "";
  } catch {
    return "";
  }
}

function metaTitle(meta: string): string | undefined {
  try {
    const parsed = JSON.parse(meta) as { provider?: string; model?: string; demo?: boolean };
    if (!parsed.model && !parsed.provider) return undefined;
    return [parsed.provider, parsed.model, parsed.demo ? "demo model" : ""].filter(Boolean).join(" · ");
  } catch {
    return undefined;
  }
}

function BotDetails({
  bot,
  desk,
  tasks,
  tab,
  setTab,
  onMove,
  onClose,
  onReview,
  role,
  members,
  routines,
  meId,
}: {
  bot: Bot;
  desk: DeskSnapshot | null;
  tasks: Task[];
  tab: "computer" | "tasks" | "about";
  setTab: (t: "computer" | "tasks" | "about") => void;
  onMove: (id: string, status: TaskStatus) => void;
  onClose: () => void;
  onReview: () => void;
  role: TeamRole;
  members: TeamMember[];
  routines: PanelRoutine[];
  meId: string;
}) {
  const isOwner = role === "owner";
  const router = useRouter();
  const [accent, setAccent] = useState(bot.accent);
  const [shape, setShape] = useState(bot.avatar_shape);
  const [name, setName] = useState(bot.name);
  const [job, setJob] = useState(bot.job);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const dirty = accent !== bot.accent || shape !== bot.avatar_shape || name !== bot.name || job !== bot.job;

  async function saveBot() {
    setSaving(true);
    setAvatarError("");
    try {
      const res = await fetch(`/api/bots/${bot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accent, avatar_shape: shape, name, job }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not save the bot");
      }
      setSaved(true);
      router.refresh();
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="pane">
      <header className="pane-head">
        <span className="pane-title">{bot.name}</span>
        <span className="grow" />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close panel">»</button>
      </header>

      <div className="seg pane-seg">
        {(["computer", "tasks", "about"] as const).map((t) => (
          <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "computer" ? "Computer" : t === "tasks" ? "Tasks" : "Details"}
          </button>
        ))}
      </div>

      <div className="pane-body">
        {tab === "computer" && <DeskPanel snapshot={desk} botId={bot.id} />}

        {tab === "tasks" && (
          <TaskBoard tasks={tasks} onMove={onMove} onReview={onReview} />
        )}

        {tab === "about" && (
          <div className="about">
            <span className={`av lg ${bot.status}`} style={avatarStyle({ name: bot.name, accent, avatar_shape: shape })}>
              {initials(bot.name)}
            </span>
            <h2>{bot.name}</h2>
            <p className="about-job">{bot.job}</p>
            <div className="about-edit">
              <div className="field">
                <label htmlFor="bot-name">Name</label>
                <input
                  id="bot-name"
                  className="input"
                  value={name}
                  disabled={!isOwner}
                  maxLength={40}
                  onChange={(e) => {
                    setName(e.target.value);
                    setSaved(false);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="bot-job">What it does</label>
                <textarea
                  id="bot-job"
                  className="textarea"
                  value={job}
                  disabled={!isOwner}
                  maxLength={400}
                  onChange={(e) => {
                    setJob(e.target.value);
                    setSaved(false);
                  }}
                />
              </div>
            </div>
            {!isOwner && <p className="note">Only the owner can change this bot or invite people.</p>}
            <dl className="about-list">
              <div><dt>State</dt><dd>{statusLabel(bot.status)}</dd></div>
              <div><dt>Desk</dt><dd>{desk?.mode === "docker" ? "Docker container" : "Local sandbox"}</dd></div>
              <div><dt>Hired</dt><dd>{fmtClock(bot.created_at)}</dd></div>
            </dl>
            <div className="about-avatar">
              <span className="av-pick-label">Avatar</span>
              <AvatarPicker
                name={bot.name}
                accent={accent}
                shape={shape}
                onAccent={(key) => { setAccent(key); setSaved(false); }}
                onShape={(key) => { setShape(key); setSaved(false); }}
                size="sm"
                disabled={!isOwner}
              />
              {isOwner && (
                <div className="about-avatar-foot">
                  {saved && <span className="tiny faint">Saved</span>}
                  <span className="grow" />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={saving || !dirty}
                    onClick={() => void saveBot()}
                  >
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                </div>
              )}
              {avatarError && <p className="error-text">{avatarError}</p>}
            </div>
            <section className="team-block">
              <div className="row between">
                <h3 className="small" style={{ margin: 0 }}>Routines</h3>
                <Link className="tiny faint" href="/routines">Manage</Link>
              </div>
              <p className="note">Saved tasks on a schedule. Everyone on this bot sees them.</p>
              <RoutinePanel routines={routines} role={role} meId={meId} />
            </section>
            <section className="team-block">
              <div className="row between">
                <h3 className="small" style={{ margin: 0 }}>Team</h3>
                <span className="pill pill-sm">{role === "owner" ? "You own this bot" : role === "editor" ? "Shared with you" : "View only"}</span>
              </div>
              <p className="note">Two or more people can work on this bot together: chat, tasks and approvals are shared.</p>
              <TeamPanel botId={bot.id} role={role} initial={members} meId={meId} />
            </section>
            <LinkRow />
            {isOwner && <DeleteBotButton botId={bot.id} botName={bot.name} />}
          </div>
        )}
      </div>
    </div>
  );
}

function LinkRow() {
  return (
    <div className="about-links">
      <a className="side-link" href="/routines"><span className="side-ico">◷</span> Routines</a>
      <a className="side-link" href="/settings"><span className="side-ico">⌁</span> Keys and connectors</a>
    </div>
  );
}

function ApprovalCard({
  approval,
  disabled,
  readOnly = false,
  onDecision,
}: {
  approval: Approval;
  disabled: boolean;
  readOnly?: boolean;
  onDecision: (a: Approval, d: "approve" | "deny", remember?: boolean) => void;
}) {
  return (
    <div className="approval">
      <div className="approval-top">
        <span className="approval-badge">Needs your OK</span>
        <span className="grow" />
        <span className="tiny faint">{fmtClock(approval.created_at)}</span>
      </div>
      <p className="approval-text">{approval.summary}</p>
      <div className="approval-meta">
        <span className={`risk ${approval.risk}`}>{approval.risk} risk</span>
        <span className="tiny faint">{approval.tool.replace(/_/g, " ")}</span>
        {approval.risk === "high" && <span className="tiny danger-text">This can&apos;t be undone</span>}
      </div>
      {readOnly ? (
        <p className="note">Waiting for someone who can work on this bot to decide.</p>
      ) : (
      <div className="approval-actions">
        <button className="btn btn-primary btn-sm" disabled={disabled} onClick={() => onDecision(approval, "approve")}>
          Allow once
        </button>
        <button className="btn btn-sm" disabled={disabled} onClick={() => onDecision(approval, "deny")}>
          Deny
        </button>
        <button
          className="btn btn-ghost btn-sm"
          disabled={disabled}
          onClick={() => onDecision(approval, "approve", true)}
          title="Approve this and every later call of the same tool"
        >
          Always allow
        </button>
      </div>
      )}
    </div>
  );
}
