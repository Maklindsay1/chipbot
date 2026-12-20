"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { fmtDay, scheduleLabel } from "@/lib/format";

/* The routines of one bot, inside its Details pane.
   Everyone on the bot sees the schedule. Only the owner and editors act. */

export type PanelRole = "owner" | "editor" | "viewer";

export type PanelRoutine = {
  id: string;
  name: string;
  schedule: string;
  enabled: number;
  next_run_at: number | null;
  run_count: number;
  user_id: string;
  by: string;
};

export function RoutinePanel({
  routines,
  role,
  meId,
}: {
  routines: PanelRoutine[];
  role: PanelRole;
  meId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const canEdit = role !== "viewer";

  async function call(id: string, busyKey: string, run: () => Promise<Response>, okText: string) {
    setBusy(busyKey);
    setNote("");
    setError("");
    try {
      const res = await run();
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "That did not work.");
      }
      await res.text().catch(() => "");
      setNote(okText);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  const toggle = (r: PanelRoutine) =>
    call(
      r.id,
      `toggle-${r.id}`,
      () =>
        fetch(`/api/routines/${r.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: !r.enabled }),
        }),
      r.enabled ? "Routine paused." : "Routine resumed.",
    );

  const runNow = (r: PanelRoutine) =>
    call(r.id, `run-${r.id}`, () => fetch(`/api/routines/${r.id}/run`, { method: "POST" }), "Routine finished.");

  return (
    <div className="stack" style={{ gap: 8 }}>
      {routines.length === 0 && (
        <p className="note">
          No routines on this bot yet.
          {canEdit ? " Add one on the Routines page." : " The owner or an editor can add one on the Routines page."}
        </p>
      )}
      <div className="rtn-list">
        {routines.map((r) => (
          <div className="rtn-item" key={r.id}>
            <div className="row" style={{ gap: 8 }}>
              <span className={`dot dot-${r.enabled ? "working" : "idle"}`} />
              <span className="rtn-name">{r.name}</span>
              <span className="grow" />
              <span className={`pill pill-sm ${r.enabled ? "pill-green" : ""}`}>{r.enabled ? "on" : "paused"}</span>
            </div>
            <div className="rtn-meta">
              <span className="sched">{scheduleLabel(r.schedule)}</span>
              <span>next {r.enabled ? fmtDay(r.next_run_at) : "—"}</span>
              <span>ran {r.run_count}×</span>
              {r.by && r.user_id !== meId && <span>by {r.by}</span>}
            </div>
            {canEdit && (
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== "" || !r.enabled}
                  onClick={() => void runNow(r)}
                >
                  {busy === `run-${r.id}` ? "Running…" : "Run now"}
                </button>
                <button type="button" className="btn btn-sm" disabled={busy !== ""} onClick={() => void toggle(r)}>
                  {r.enabled ? "Pause" : "Resume"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {error && <p className="error-text">{error}</p>}
      {note && <p className="note amber">{note}</p>}
    </div>
  );
}
