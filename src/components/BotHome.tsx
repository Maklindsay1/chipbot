"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { avatarStyle, fmtClock, initials, statusLabel } from "@/lib/format";
import type { RosterBot } from "@/lib/roster";
import { StarterBots } from "./StarterBots";

/* Home: the bots as big cards, with a search box and one New bot button. */
export function BotHome({ bots, tasks }: { bots: RosterBot[]; tasks: Record<string, string> }) {
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bots;
    return bots.filter((b) => {
      const task = tasks[b.id] ?? "";
      return (
        b.name.toLowerCase().includes(q) ||
        b.job.toLowerCase().includes(q) ||
        task.toLowerCase().includes(q)
      );
    });
  }, [bots, query, tasks]);

  return (
    <>
      <div className="home-search">
        <label className="search-pill">
          <span aria-hidden>⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bots"
            aria-label="Search bots"
            type="search"
          />
        </label>
        <button
          type="button"
          className="btn new-bot"
          onClick={() => window.dispatchEvent(new Event("chipbot:new-bot"))}
        >
          <span className="new-bot-plus" aria-hidden>
            +
          </span>
          <span className="new-bot-label">New bot</span>
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="panel home-empty">
          {bots.length === 0 ? (
            <StarterBots />
          ) : (
            <p className="note">No bot matches “{query}”. Clear the search to see all bots.</p>
          )}
        </div>
      ) : (
        <div className="bot-cards">
          {shown.map((bot) => (
            <Link key={bot.id} href={`/bots/${bot.id}`} className="bot-card">
              <div className="bot-card-top">
                <span className={`av card-av ${bot.status}`} style={avatarStyle(bot)}>
                  {initials(bot.name)}
                </span>
                <div className="bot-card-id">
                  <b>
                    {bot.name}
                    {bot.shared && <span className="pill pill-sm">shared</span>}
                  </b>
                  <span className="bot-card-job">{tasks[bot.id] ?? bot.job}</span>
                </div>
                {bot.pending > 0 && <span className="unread" title="Needs you" />}
              </div>
              <div className="bot-card-foot">
                <span className={`pill pill-sm ${bot.status === "needs_you" ? "pill-amber" : ""}`}>
                  {statusLabel(bot.status)}
                </span>
                <span className="tiny faint">{bot.preview_at ? fmtClock(bot.preview_at) : ""}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
