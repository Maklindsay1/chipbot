"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Bot, Routine } from "@/lib/types";
import { fmtDay, scheduleLabel } from "@/lib/format";

type RoutineRow = Routine & { bot_name: string; by: string; role: string };

export function RoutineManager({
  bots,
  routines,
  meId,
  limitReached,
}: {
  bots: Bot[];
  routines: RoutineRow[];
  meId: string;
  limitReached: boolean;
}) {
  const router = useRouter();
  const [botId, setBotId] = useState(bots[0]?.id ?? "");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [schedule, setSchedule] = useState("daily");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/routines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botId, name, prompt, schedule }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save the routine");
      setName("");
      setPrompt("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(routine: RoutineRow) {
    await fetch(`/api/routines/${routine.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !routine.enabled }),
    });
    router.refresh();
  }

  async function remove(routine: RoutineRow) {
    if (!window.confirm(`Delete the routine “${routine.name}”?`)) return;
    await fetch(`/api/routines/${routine.id}`, { method: "DELETE" });
    router.refresh();
  }

  async function runNow(routine: RoutineRow) {
    setNotice(`Running “${routine.name}”…`);
    setBusy(true);
    try {
      const res = await fetch(`/api/routines/${routine.id}/run`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Run failed");
      }
      await res.text();
      setNotice("");
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="two-col">
      <div className="panel">
        <div className="panel-head">
          <h2>Your routines</h2>
          <span className="pill">{routines.length} saved</span>
        </div>
        {routines.length === 0 && (
          <div className="panel-body">
            <p className="note">
              No routines yet. Teach a task once with the form. The bot saves the steps and repeats them on the
              schedule you pick.
            </p>
          </div>
        )}
        {routines.map((r) => {
          const canEdit = r.role !== "viewer";
          return (
            <div className="routine" key={r.id}>
              <div className="top">
                <span className={`dot dot-${r.enabled ? "working" : "idle"}`} />
                <span className="name">{r.name}</span>
                <span className="pill">{r.bot_name}</span>
                {r.role !== "owner" && <span className="pill">shared</span>}
                <span className="grow" />
                <span className={`pill ${r.enabled ? "pill-green" : ""}`}>{r.enabled ? "on" : "paused"}</span>
              </div>
              <div className="prompt">{r.prompt}</div>
              <div className="foot">
                <span className="sched">{scheduleLabel(r.schedule)}</span>
                <span>next {r.enabled ? fmtDay(r.next_run_at) : "—"}</span>
                <span>ran {r.run_count}×</span>
                {r.by && r.user_id !== meId && <span>by {r.by}</span>}
                <span className="grow" />
                {canEdit ? (
                  <>
                    <button className="btn btn-sm" onClick={() => runNow(r)} disabled={busy || !r.enabled}>Run now</button>
                    <button className="btn btn-sm" onClick={() => toggle(r)}>{r.enabled ? "Pause" : "Resume"}</button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(r)}>Delete</button>
                  </>
                ) : (
                  <span className="note">View only</span>
                )}
              </div>
            </div>
          );
        })}
        {notice && <div className="panel-body"><p className="note amber">{notice}</p></div>}
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Teach a routine</h2></div>
        <div className="panel-body">
          {bots.length === 0 ? (
            <p className="note">
              Routines belong to a bot. Only the owner or an editor of a bot can add one. Create a bot first in the
              office, or ask the owner for edit rights.
            </p>
          ) : (
            <form className="stack" onSubmit={create}>
              <div className="field">
                <label htmlFor="r-bot">Which bot</label>
                <select id="r-bot" className="select" value={botId} onChange={(e) => setBotId(e.target.value)}>
                  {bots.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="r-name">Routine name</label>
                <input
                  id="r-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Monday pricing check"
                  required
                  maxLength={120}
                />
              </div>
              <div className="field">
                <label htmlFor="r-prompt">The task, in plain words</label>
                <textarea
                  id="r-prompt"
                  className="textarea"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Open the pricing page, note changes since last week, save a short markdown note, and post the highlights to Slack #pricing. Ask me before posting."
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="r-sched">Schedule</label>
                <select id="r-sched" className="select" value={schedule} onChange={(e) => setSchedule(e.target.value)}>
                  <option value="hourly">Every hour</option>
                  <option value="daily">Every day at 09:00 UTC</option>
                  <option value="weekdays">Weekdays at 09:00 UTC</option>
                  <option value="weekly">Mondays at 09:00 UTC</option>
                </select>
              </div>
              {error && <p className="error-text">{error}</p>}
              {limitReached && <p className="note amber">Free plan includes 3 routines. Delete one to add another.</p>}
              <button className="btn btn-primary" type="submit" disabled={busy || limitReached}>
                {busy ? "Saving…" : "Save routine"}
              </button>
              <p className="note">
                The bot runs the routine with the same tools as chat. Risky steps still wait in Needs you.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
