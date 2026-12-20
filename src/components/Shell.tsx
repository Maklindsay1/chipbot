"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AVATAR_HUES, avatarHue, avatarStyle, initials, shortTime, statusLabel } from "@/lib/format";
import { AvatarPicker } from "./AvatarPicker";
import { Palette } from "./Palette";
import { ThemeSwitch, useTheme } from "./Theme";
import { InstallButton } from "./InstallButton";
import type { RosterBot } from "@/lib/roster";

/* Three-pane shell: bot roster on the left, the conversation in the middle,
   and the bot's details on the right. Mirrors the Grok Bot app frame. */

const NavCtx = createContext<{ toggle: () => void }>({ toggle: () => {} });

export function NavToggle() {
  const { toggle } = useContext(NavCtx);
  return (
    <button type="button" className="icon-btn nav-toggle" onClick={toggle} aria-label="Show bots">
      <span className="bars"><i /><i /><i /></span>
    </button>
  );
}

export function Shell({
  user,
  bots,
  activeBotId,
  right,
  rightOpen = true,
  flush = false,
  children,
}: {
  user: { name: string; email: string };
  bots: RosterBot[];
  activeBotId?: string;
  right?: ReactNode;
  rightOpen?: boolean;
  flush?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { choice, setChoice } = useTheme();
  const [nav, setNav] = useState(false);
  const [query, setQuery] = useState("");
  const [newBot, setNewBot] = useState(false);
  const [name, setName] = useState("");
  const [job, setJob] = useState("");
  const [accent, setAccent] = useState<string | null>(null);
  const [shape, setShape] = useState("squircle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /* Any page can ask for the New bot dialog with a plain button. */
  useEffect(() => {
    const open = () => setNewBot(true);
    window.addEventListener("chipbot:new-bot", open);
    return () => window.removeEventListener("chipbot:new-bot", open);
  }, []);

  const shown = bots.filter((b) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return b.name.toLowerCase().includes(q) || b.job.toLowerCase().includes(q);
  });

  async function createBot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, job, accent: accent ?? defaultAccent(name), avatar_shape: shape }),
      });
      const data = (await res.json()) as { error?: string; bot?: { id: string } };
      if (!res.ok) throw new Error(data.error ?? "Could not create the bot");
      setNewBot(false);
      setName("");
      setJob("");
      setAccent(null);
      setShape("squircle");
      router.push(`/bots/${data.bot?.id ?? ""}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  /* system → light → dark → system */
  function cycleTheme() {
    setChoice(choice === "system" ? "light" : choice === "light" ? "dark" : "system");
  }

  async function togglePin(bot: RosterBot) {
    await fetch(`/api/bots/${bot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: !bot.pinned }),
    });
    router.refresh();
  }

  const pinnedBots = shown.filter((b) => b.pinned);
  const otherBots = shown.filter((b) => !b.pinned);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <NavCtx.Provider value={{ toggle: () => setNav((v) => !v) }}>
      <div className={`app ${right && rightOpen ? "has-right" : ""}`}>
        <aside className={`sidebar ${nav ? "open" : ""}`}>
          <div className="side-top">
            <Link href="/office" className="brand" aria-label="ChipBot home">
              <span className="brand-mark"><i /></span>
              <span>ChipBot</span>
            </Link>
            <button type="button" className="icon-btn" onClick={() => setNewBot(true)} aria-label="New bot">
              +
            </button>
          </div>

          <label className="side-search">
            <span aria-hidden>⌕</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bots"
              aria-label="Search bots"
            />
          </label>

          <nav className="side-list" onClick={() => setNav(false)}>
            {shown.length === 0 && <p className="side-empty">No bots yet. Use + to hire one.</p>}
            {pinnedBots.length > 0 && <p className="side-label">Pinned</p>}
            {[...pinnedBots, ...otherBots].map((b, i) => (
              <BotRow
                key={b.id}
                bot={b}
                active={activeBotId === b.id || pathname === `/bots/${b.id}`}
                /* the first unpinned row gets the divider label */
                groupLabel={
                  b.pinned ? undefined : i === pinnedBots.length && pinnedBots.length > 0 ? "All bots" : !pinnedBots.length && i === 0 ? "Bots" : undefined
                }
                onPin={b.shared ? undefined : () => void togglePin(b)}
              />
            ))}
          </nav>

          <div className="side-foot">
            <InstallButton />
            <button
              type="button"
              className="side-link"
              onClick={() => window.dispatchEvent(new Event("chipbot:palette"))}
            >
              <span className="side-ico">⌘</span> Search and commands
              <span className="grow" />
              <span className="kbd">⌘K</span>
            </button>
            <p className="side-label side-group">Workspace</p>
            <Link href="/library" className="side-link">
              <span className="side-ico">▤</span> Library
            </Link>
            <Link href="/routines" className="side-link">
              <span className="side-ico">◷</span> Routines
            </Link>
            <p className="side-label side-group">Account</p>
            <Link href="/settings" className="side-link">
              <span className="side-ico">⌁</span> Connect apps &amp; settings
            </Link>
            <Link href="/privacy" className="side-link">
              <span className="side-ico">◌</span> Privacy
            </Link>
            <div className="side-theme">
              <ThemeSwitch compact />
            </div>
            <div className="user-row">
              <span className="avatar-you">{initials(user.name)}</span>
              <span className="user-row-body">
                <b>{user.name}</b>
                <span>{user.email}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}>
                Sign out
              </button>
            </div>
          </div>
        </aside>

        {nav && <button type="button" className="nav-scrim" onClick={() => setNav(false)} aria-label="Close bots" />}

        <main className={`main ${flush ? "flush" : ""}`}>
          {/* Every page except the chat gets its own menu button on a phone. */}
          {!flush && (
            <div className="mobile-nav">
              <NavToggle />
              <span className="mobile-brand">ChipBot</span>
            </div>
          )}
          {children}
        </main>

        {right && <aside className={`details ${rightOpen ? "open" : ""}`}>{right}</aside>}
      </div>

      <Palette
        bots={bots.map((b) => ({ id: b.id, name: b.name, job: b.job }))}
        onNewBot={() => setNewBot(true)}
        onToggleNav={() => setNav((v) => !v)}
        onCycleTheme={cycleTheme}
      />

      {newBot && (
        <div className="modal-scrim" onClick={() => setNewBot(false)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={createBot}>
            <div className="modal-head">
              <h2>New bot</h2>
              <button type="button" className="icon-btn" onClick={() => setNewBot(false)} aria-label="Close">×</button>
            </div>
            <p className="note">Give it a name and one clear job. It gets its own computer.</p>
            <div className="field">
              <label htmlFor="nb-name">Name</label>
              <input
                id="nb-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rook"
                maxLength={40}
                required
                autoFocus
              />
            </div>
            <div className="field">
              <label>Avatar</label>
              <AvatarPicker
                name={name}
                accent={accent ?? defaultAccent(name)}
                shape={shape}
                onAccent={setAccent}
                onShape={setShape}
              />
            </div>
            <div className="field">
              <label htmlFor="nb-job">What it does</label>
              <textarea
                id="nb-job"
                className="textarea"
                value={job}
                onChange={(e) => setJob(e.target.value)}
                placeholder="Watch competitor pricing pages and post a short weekly summary to Slack."
                maxLength={400}
                required
              />
            </div>
            {error && <p className="error-text">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setNewBot(false)}>Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={busy || !name.trim() || !job.trim()}>
                {busy ? "Booting…" : "Create bot"}
              </button>
            </div>
          </form>
        </div>
      )}
    </NavCtx.Provider>
  );
}

function BotRow({
  bot,
  active,
  groupLabel,
  onPin,
}: {
  bot: RosterBot;
  active: boolean;
  groupLabel?: string;
  onPin?: () => void;
}) {
  return (
    <div className="bot-row-item">
      {groupLabel && <p className="side-label">{groupLabel}</p>}
      <Link href={`/bots/${bot.id}`} className={`bot-row ${active ? "on" : ""}`}>
        <span className={`av ${bot.status}`} style={avatarStyle(bot)}>
          {initials(bot.name)}
          {bot.status === "working" && <i className="av-ring" />}
        </span>
        <span className="bot-row-body">
          <span className="bot-row-top">
            <b>{bot.name}</b>
            {bot.shared && <span className="pill pill-sm">shared</span>}
            <span className="bot-row-time">{shortTime(bot.preview_at)}</span>
          </span>
          <span className="bot-row-preview">{bot.preview}</span>
        </span>
        {bot.pending > 0 && <span className="unread" title="Needs you" />}
      </Link>
      {onPin && (
        <button
          type="button"
          className={`pin ${bot.pinned ? "on" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onPin();
          }}
          aria-label={bot.pinned ? `Unpin ${bot.name}` : `Pin ${bot.name}`}
          title={bot.pinned ? "Unpin" : "Pin to top"}
        >
          {bot.pinned ? "★" : "☆"}
        </button>
      )}
    </div>
  );
}

export function botStateLabel(status: string): string {
  return statusLabel(status);
}

/* The colour a new bot gets before you pick one. Same hash as the old avatars. */
function defaultAccent(name: string): string {
  const hue = avatarHue(name || "New bot");
  return AVATAR_HUES.find((h) => h.hue === hue)?.key ?? AVATAR_HUES[0].key;
}
