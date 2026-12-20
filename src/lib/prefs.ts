import { get, run } from "./db";

/* Small per-user preferences, stored in the settings table as text. */

export function getPref(userId: string, key: string): string | null {
  return get<{ value: string }>("SELECT value FROM settings WHERE user_id = ? AND key = ?", userId, key)?.value ?? null;
}

export function setPref(userId: string, key: string, value: string): void {
  run(
    `INSERT INTO settings (user_id, key, value) VALUES (?,?,?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    userId,
    key,
    value,
  );
}

export function deletePref(userId: string, key: string): void {
  run("DELETE FROM settings WHERE user_id = ? AND key = ?", userId, key);
}

/* Tools the user said "always allow" to. */
export function alwaysAllow(userId: string): string[] {
  const raw = getPref(userId, "approval.always");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function allowTool(userId: string, tool: string): void {
  const list = alwaysAllow(userId);
  if (!list.includes(tool)) setPref(userId, "approval.always", JSON.stringify([...list, tool]));
}

export function forgetTool(userId: string, tool: string): void {
  const list = alwaysAllow(userId).filter((t) => t !== tool);
  if (list.length) setPref(userId, "approval.always", JSON.stringify(list));
  else deletePref(userId, "approval.always");
}

/* When on, the bot drafts changes instead of sending them without a look. */
export function reviewFirst(userId: string): boolean {
  return getPref(userId, "approval.review") !== "off";
}

export type Prefs = { always: string[]; reviewFirst: boolean };

export function userPrefs(userId: string): Prefs {
  return { always: alwaysAllow(userId), reviewFirst: reviewFirst(userId) };
}
