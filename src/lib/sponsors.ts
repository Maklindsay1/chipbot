import { all, get, run } from "./db";
import { formatSlot, parseSlot, rotateSlot } from "./sponsor-rotation";

/* Sponsor lines. A sponsor is plain text and one link, set by the server owner
   in CHIPBOT_SPONSORS. Nothing loads from a third party, and nothing tracks a
   user. No sponsor set means no ad slot anywhere.

   Rotation: every slot (the office page, each bot) keeps one sponsor for a
   window of six hours, so a page never changes under a user. When the window
   changes, the slot moves one step on, so sponsors take equal turns. A brand-new
   slot starts on a sponsor that no other slot shows in this window.
   The slot state lives in the settings table under the owner "__sponsor". */

export type Sponsor = { name: string; text: string; url: string };

export const SPONSOR_WINDOW_MS = 6 * 60 * 60 * 1000;
const OWNER = "__sponsor";

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Read and check the sponsor list from the environment. */
export function listSponsors(): Sponsor[] {
  const raw = (process.env.CHIPBOT_SPONSORS ?? "").trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: Sponsor[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const name = clean(row.name, 40);
      const text = clean(row.text, 90);
      const url = clean(row.url, 300);
      if (!name || !text) continue;
      if (!/^https?:\/\/[^\s]+$/i.test(url)) continue;
      out.push({ name, text, url });
      if (out.length >= 12) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function sponsorWindow(at: number = Date.now()): number {
  return Math.floor(at / SPONSOR_WINDOW_MS);
}

function readValue(key: string): string {
  return get<{ value: string }>("SELECT value FROM settings WHERE user_id = ? AND key = ?", OWNER, key)?.value ?? "";
}

/** Sponsor indices other slots already show in this window. */
function usedThisWindow(window: number): number[] {
  return all<{ value: string }>(
    "SELECT value FROM settings WHERE user_id = ? AND key LIKE 'sponsor.slot.%' AND value LIKE ?",
    OWNER,
    `${window}:%`,
  )
    .map((row) => Number(row.value.split(":")[1]))
    .filter((index) => Number.isInteger(index));
}

function writeValue(key: string, value: string): void {
  run(
    `INSERT INTO settings (user_id, key, value) VALUES (?,?,?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    OWNER,
    key,
    value,
  );
}

/** Stable hash: where a brand-new slot starts in the list. */
function offsetFor(seed: string): number {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
}

/**
 * Pick the sponsor for a slot ("office", or a bot id).
 * A slot keeps one sponsor for a window, then moves one step on (see
 * sponsor-rotation.ts). With no database, no sponsor shows: better none than a
 * wrong one.
 */
export function pickSponsor(seed: string, at: number = Date.now()): Sponsor | null {
  const list = listSponsors();
  if (!list.length) return null;
  const window = sponsorWindow(at);
  const slotKey = `sponsor.slot.${seed.slice(0, 60)}`;

  try {
    const held = readValue(slotKey);
    // Only a brand-new slot needs the list of sponsors other slots show now.
    const used = parseSlot(held)?.window === window ? [] : usedThisWindow(window);
    const step = rotateSlot(held, window, list.length, offsetFor(seed), used);
    if (!step.reuse) {
      // The slot moved on: drop slots from older windows so the table stays small.
      run(
        "DELETE FROM settings WHERE user_id = ? AND key LIKE 'sponsor.slot.%' AND value NOT LIKE ?",
        OWNER,
        `${window}:%`,
      );
      writeValue(slotKey, formatSlot(window, step.index));
    }
    return list[step.index] ?? null;
  } catch {
    return null;
  }
}
