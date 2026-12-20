"use client";

import { useState } from "react";
import type { Task, TaskStatus } from "@/lib/types";

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "working", label: "Working" },
  { id: "needs_you", label: "Needs you" },
  { id: "done", label: "Done" },
];

/* Task list for the details pane: one stacked group per status. */

export function TaskBoard({
  tasks,
  onMove,
  onReview,
}: {
  tasks: Task[];
  onMove: (id: string, status: TaskStatus) => void;
  onReview: () => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const open = tasks.filter((t) => t.status !== "done");

  return (
    <div className="tasks">
      <div className="tasks-head">
        <span className="tiny faint">{open.length ? `${open.length} open` : "Nothing open"}</span>
        {tasks.some((t) => t.status === "needs_you") && (
          <button type="button" className="btn btn-sm" onClick={onReview}>Review</button>
        )}
      </div>
      {tasks.length === 0 && <p className="note tight">Tasks the bot plans show up here.</p>}
      {COLUMNS.map((col) => {
        const items = tasks.filter((t) => t.status === col.id);
        if (items.length === 0) return null;
        return (
          <div
            className="task-group"
            key={col.id}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragId) onMove(dragId, col.id);
              setDragId(null);
            }}
          >
            <p className="task-group-label">
              {col.label} <span>{items.length}</span>
            </p>
            {items.map((task) => (
              <div
                className={`task-card ${task.status === "needs_you" ? "needs_you" : ""}`}
                key={task.id}
                draggable
                onDragStart={() => setDragId(task.id)}
                title={task.title}
              >
                <span className={`dot dot-${task.status === "done" ? "done" : task.status}`} />
                <span className="task-title">{task.title}</span>
                {col.id === "todo" && (
                  <button type="button" className="task-act" onClick={() => onMove(task.id, "working")}>Start</button>
                )}
                {col.id === "working" && (
                  <button type="button" className="task-act" onClick={() => onMove(task.id, "done")}>Finish</button>
                )}
                {col.id === "done" && (
                  <button type="button" className="task-act" onClick={() => onMove(task.id, "todo")}>Reopen</button>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
