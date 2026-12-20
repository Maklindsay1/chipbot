"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

/* Cmd/Ctrl+K palette and the global shortcuts, like the Grok Bot app. */

type Item = {
  id: string;
  label: string;
  group: "Bots" | "Go to" | "Actions";
  hint?: string;
  run: () => void;
};

export function Palette({
  bots,
  onNewBot,
  onToggleNav,
  onCycleTheme,
}: {
  bots: { id: string; name: string; job: string }[];
  onNewBot: () => void;
  onToggleNav: () => void;
  onCycleTheme: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<Item[]>(
    () => [
      ...bots.map((b) => ({
        id: `bot-${b.id}`,
        label: b.name,
        group: "Bots" as const,
        hint: b.job,
        run: () => router.push(`/bots/${b.id}`),
      })),
      { id: "go-office", label: "Office", group: "Go to", run: () => router.push("/office") },
      { id: "go-library", label: "Library", group: "Go to", run: () => router.push("/library") },
      { id: "go-routines", label: "Routines", group: "Go to", run: () => router.push("/routines") },
      { id: "go-settings", label: "Settings", group: "Go to", hint: "⌘,", run: () => router.push("/settings") },
      { id: "act-new", label: "New bot", group: "Actions", hint: "⌘N", run: onNewBot },
      { id: "act-theme", label: "Switch theme", group: "Actions", run: onCycleTheme },
      { id: "act-keys", label: "Keyboard shortcuts", group: "Actions", hint: "⌘/", run: () => setShortcuts(true) },
    ],
    [bots, router, onNewBot, onCycleTheme],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => i.label.toLowerCase().includes(q) || (i.hint ?? "").toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (meta && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery("");
        setActive(0);
        return;
      }
      if (meta && e.key === "/") {
        e.preventDefault();
        setShortcuts((v) => !v);
        return;
      }
      if (meta && e.key.toLowerCase() === "b") {
        e.preventDefault();
        onToggleNav();
        return;
      }
      if (meta && e.key === ",") {
        e.preventDefault();
        router.push("/settings");
        return;
      }
      if (meta && e.key.toLowerCase() === "n") {
        e.preventDefault();
        onNewBot();
        return;
      }
      if (e.key === "Escape") {
        setOpen(false);
        setShortcuts(false);
      }
      if (!meta && e.key === "?" && !typing) setShortcuts(true);
    }
    const onOpen = () => {
      setOpen(true);
      setQuery("");
      setActive(0);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("chipbot:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("chipbot:palette", onOpen);
    };
  }, [onNewBot, onToggleNav, router]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function choose(item: Item) {
    setOpen(false);
    setQuery("");
    item.run();
  }

  if (!open && !shortcuts) return null;

  return (
    <>
      {open && (
        <div className="palette-scrim" onClick={() => setOpen(false)}>
          <div className="palette" onClick={(e) => e.stopPropagation()}>
            <div className="palette-field">
              <span aria-hidden className="faint">⌕</span>
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive((i) => Math.min(shown.length - 1, i + 1));
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((i) => Math.max(0, i - 1));
                  }
                  if (e.key === "Enter" && shown[active]) {
                    e.preventDefault();
                    choose(shown[active]);
                  }
                }}
                placeholder="Search bots, jump to a page, run a command"
                aria-label="Command palette"
              />
              <span className="kbd">esc</span>
            </div>
            <div className="palette-list">
              {shown.length === 0 && <p className="palette-empty">Nothing matches “{query}”.</p>}
              {shown.map((item, i) => {
                const first = i === 0 || shown[i - 1].group !== item.group;
                return (
                  <div key={item.id}>
                    {first && <p className="palette-label">{item.group}</p>}
                    <button
                      type="button"
                      className={`palette-item ${i === active ? "on" : ""}`}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(item)}
                    >
                      <span>{item.label}</span>
                      {item.hint && <span className="hint nowrap">{item.hint}</span>}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="palette-foot">
              <span><span className="kbd">↑</span> <span className="kbd">↓</span> to move</span>
              <span><span className="kbd">↵</span> to open</span>
            </div>
          </div>
        </div>
      )}

      {shortcuts && (
        <div className="modal-scrim" onClick={() => setShortcuts(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard shortcuts">
            <div className="modal-head">
              <h2>Keyboard shortcuts</h2>
              <button type="button" className="icon-btn" onClick={() => setShortcuts(false)} aria-label="Close">×</button>
            </div>
            <div>
              {[
                ["Search and commands", ["⌘", "K"]],
                ["New bot", ["⌘", "N"]],
                ["Show or hide the bot list", ["⌘", "B"]],
                ["Settings", ["⌘", ","]],
                ["Keyboard shortcuts", ["⌘", "/"]],
                ["Send message", ["↵"]],
                ["New line", ["⇧", "↵"]],
                ["Close a dialog", ["esc"]],
              ].map(([label, keys]) => (
                <div className="shortcut-row" key={label as string}>
                  <span>{label}</span>
                  <span className="shortcut-keys">
                    {(keys as string[]).map((k) => (
                      <span className="kbd" key={k}>{k}</span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
            <p className="note">On Windows and Linux, use Ctrl in place of ⌘.</p>
          </div>
        </div>
      )}
    </>
  );
}
