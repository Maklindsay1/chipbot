/* Shared shapes for bots, tasks, approvals and the agent protocol. */

export type BotStatus = "idle" | "working" | "needs_you" | "booting" | "offline";
export type TaskStatus = "todo" | "working" | "needs_you" | "done";
export type Risk = "low" | "medium" | "high";

export type Bot = {
  id: string;
  user_id: string;
  name: string;
  job: string;
  accent: string;
  avatar_shape: string;
  pinned: number;
  status: BotStatus;
  created_at: number;
};

export type Message = {
  id: number;
  bot_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  meta: string;
  created_at: number;
};

export type Task = {
  id: string;
  bot_id: string;
  title: string;
  detail: string;
  status: TaskStatus;
  created_at: number;
  updated_at: number;
};

export type Approval = {
  id: string;
  bot_id: string;
  task_id: string | null;
  tool: string;
  args: string;
  summary: string;
  risk: Risk;
  status: "pending" | "approved" | "denied";
  created_at: number;
  resolved_at: number | null;
};

export type Routine = {
  id: string;
  bot_id: string;
  user_id: string;
  name: string;
  prompt: string;
  schedule: string;
  enabled: number;
  next_run_at: number | null;
  last_run_at: number | null;
  run_count: number;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type AgentEvent =
  | { type: "status"; status: BotStatus; label?: string }
  | { type: "message"; content: string; provider?: string; model?: string; demo?: boolean }
  | { type: "delta"; text: string }
  | { type: "tool"; tool: string; args: Record<string, unknown>; result: string; risk: Risk }
  | { type: "approval"; approval: Approval; summary: string }
  | { type: "task"; task: Task }
  | { type: "notice"; text: string; level?: "info" | "warn" | "error" }
  | { type: "error"; text: string }
  | { type: "done" };
