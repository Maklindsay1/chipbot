"use client";

import { useEffect, useState } from "react";
import type { DeskSnapshot } from "@/lib/desk";
import { fmtClock } from "@/lib/format";

/* The bot's computer, as it appears in the right pane: a live screen,
   a terminal and the files the bot made. */

export function DeskPanel({ snapshot, botId }: { snapshot: DeskSnapshot | null; botId: string }) {
  const [tab, setTab] = useState<"screen" | "terminal" | "files">("screen");
  const [shot, setShot] = useState(Date.now());
  const [screenOk, setScreenOk] = useState(true);

  useEffect(() => {
    if (!snapshot?.hasScreen || !screenOk) return;
    const timer = window.setInterval(() => setShot(Date.now()), 4000);
    return () => window.clearInterval(timer);
  }, [snapshot?.hasScreen, screenOk]);

  const url = snapshot?.browser?.url || "about:desk";
  const files = snapshot?.files ?? [];
  const terminal = snapshot?.terminal ?? [];
  const status = snapshot?.status ?? "idle";
  const working = status === "working";

  return (
    <div className="computer">
      <div className="computer-screen">
        <div className="screen-bar">
          <span className="lights"><i /><i /><i /></span>
          <span className="addr">{url}</span>
          <span className={`pill pill-sm ${working ? "pill-working" : "pill-done"}`}>
            {working && <i className="spinner" />}
            {working ? "Working" : "Done"}
          </span>
        </div>

        <div className="screen-body">
          {tab === "screen" && (
            snapshot?.hasScreen && screenOk ? (
              <img
                className="screen-shot"
                src={`/api/bots/${botId}/frame?t=${shot}`}
                alt="The bot's desktop"
                onError={() => setScreenOk(false)}
              />
            ) : (
              <div className="screen-idle">
                <span className="screen-idle-icon">▭</span>
                <b>{snapshot?.activeTask ?? "Desk is ready"}</b>
                <span>
                  {snapshot?.browser
                    ? snapshot.browser.title || "A page is open"
                    : "Your bot has not opened anything yet."}
                </span>
              </div>
            )
          )}

          {tab === "terminal" && (
            terminal.length ? (
              <div className="screen-term">
                {terminal.map((line, i) => (
                  <div className="term-line" key={`${line.at}-${i}`}>
                    <div className="cmd">$ {line.command}</div>
                    {line.output ? (
                      <div className={line.code === 0 ? "out" : "out fail"}>{line.output}</div>
                    ) : (
                      <div className="out faint">(no output)</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="screen-empty">The terminal is quiet.</p>
            )
          )}

          {tab === "files" && (
            files.length ? (
              <div className="screen-files">
                {files.map((f) =>
                  f.dir ? (
                    <div className="file-row" key={f.name}>
                      <span className="file-ico dir" />
                      <span className="nowrap">{f.name}</span>
                      <span className="sz">dir</span>
                    </div>
                  ) : (
                    <a
                      className="file-row"
                      key={f.name}
                      href={`/api/bots/${botId}/file?path=${encodeURIComponent(f.name)}`}
                      download={f.name}
                      title={`Download ${f.name}`}
                    >
                      <span className="file-ico" />
                      <span className="nowrap">{f.name}</span>
                      <span className="sz">{f.size} B</span>
                    </a>
                  ),
                )}
              </div>
            ) : (
              <p className="screen-empty">No files yet. The bot writes here when it saves work.</p>
            )
          )}
        </div>
      </div>

      <div className="seg">
        {(["screen", "terminal", "files"] as const).map((t) => (
          <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "screen" ? "Screen" : t === "terminal" ? "Terminal" : `Files ${files.length ? files.length : ""}`}
          </button>
        ))}
      </div>

      <div className="computer-foot">
        <span className={`dot dot-${status}`} />
        <span>{working ? "Watching" : "Live"}</span>
        <span className="grow" />
        <span className="tiny faint">{snapshot?.mode === "docker" ? "container" : "local"}</span>
      </div>

      {snapshot?.mode !== "docker" && (
        <p className="note tight">
          Local mode shows real files, output and pages. Run ChipBot with Docker for a full desktop.
        </p>
      )}
      {snapshot?.browser && (
        <p className="computer-url" title={snapshot.browser.title || undefined}>
          {snapshot.browser.url} · {fmtClock(snapshot.browser.at)}
        </p>
      )}
    </div>
  );
}
