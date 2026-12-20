/* Formatting helpers. Times are shown in UTC so server and client agree. */
import type { CSSProperties } from "react";

export function fmtClock(ts: number | null | undefined): string {
  if (!ts) return "—";
  return `${new Date(ts).toISOString().slice(11, 16)} UTC`;
}

export function fmtDay(ts: number | null | undefined): string {
  if (!ts) return "—";
  return `${new Date(ts).toISOString().slice(5, 10)} ${new Date(ts).toISOString().slice(11, 16)} UTC`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CB";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function shortTime(ts: number | null | undefined): string {
  if (!ts) return "";
  return new Date(ts).toISOString().slice(11, 16);
}

/* One colour per bot. Mist, clay, sky, sage, rose, gold. No purple. */
export const AVATAR_HUES = [
  { key: "mist", label: "Mist", hue: 168 },
  { key: "clay", label: "Clay", hue: 26 },
  { key: "sky", label: "Sky", hue: 210 },
  { key: "sage", label: "Sage", hue: 148 },
  { key: "rose", label: "Rose", hue: 336 },
  { key: "gold", label: "Gold", hue: 42 },
] as const;

export const AVATAR_SHAPES = [
  { key: "squircle", label: "Squircle", ratio: 0.3 },
  { key: "circle", label: "Circle", ratio: 0.5 },
  { key: "square", label: "Square", ratio: 0.16 },
] as const;

export type AvatarLook = { name: string; accent?: string | null; avatar_shape?: string | null };

const HUES = AVATAR_HUES.map((h) => h.hue);

export function avatarHue(name: string): number {
  let n = 0;
  for (const ch of name) n += ch.charCodeAt(0);
  return HUES[n % HUES.length];
}

/* The bot's own colour and shape, falling back to a stable hash of its name. */
export function avatarStyle(bot: AvatarLook | string): CSSProperties {
  const look: AvatarLook = typeof bot === "string" ? { name: bot } : bot;
  const pick = AVATAR_HUES.find((h) => h.key === look.accent);
  const shape = AVATAR_SHAPES.find((s) => s.key === look.avatar_shape) ?? AVATAR_SHAPES[0];
  return {
    "--h": pick ? pick.hue : avatarHue(look.name),
    "--rr": shape.ratio,
  } as CSSProperties;
}

export function statusLabel(status: string): string {
  switch (status) {
    case "working":
      return "Working";
    case "needs_you":
      return "Needs you";
    case "booting":
      return "Booting";
    case "offline":
      return "Offline";
    default:
      return "At desk";
  }
}

export function scheduleLabel(schedule: string): string {
  switch (schedule) {
    case "hourly":
      return "Every hour";
    case "daily":
      return "Daily 09:00";
    case "weekdays":
      return "Weekdays 09:00";
    case "weekly":
      return "Mondays 09:00";
    default:
      return schedule;
  }
}
