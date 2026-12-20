import { all, get, nextId, now, run } from "./db";

/* Skills: a saved method a bot can repeat. The user writes it once, then runs it
   from chat whenever it helps. Routines use the same text on a schedule. */

export type Skill = {
  id: string;
  user_id: string;
  bot_id: string | null;
  name: string;
  prompt: string;
  created_at: number;
};

export function listSkills(userId: string): (Skill & { bot_name: string | null })[] {
  return all<Skill & { bot_name: string | null }>(
    `SELECT s.*, b.name AS bot_name FROM skills s LEFT JOIN bots b ON b.id = s.bot_id
     WHERE s.user_id = ? ORDER BY s.created_at DESC`,
    userId,
  );
}

export function createSkill(opts: { userId: string; botId: string | null; name: string; prompt: string }): Skill {
  const id = nextId("skl");
  run(
    "INSERT INTO skills (id, user_id, bot_id, name, prompt, created_at) VALUES (?,?,?,?,?,?)",
    id,
    opts.userId,
    opts.botId,
    opts.name.slice(0, 120),
    opts.prompt.slice(0, 4000),
    now(),
  );
  return get<Skill>("SELECT * FROM skills WHERE id = ?", id)!;
}

export function deleteSkill(userId: string, id: string): void {
  run("DELETE FROM skills WHERE id = ? AND user_id = ?", id, userId);
}

export function getSkill(userId: string, id: string): Skill | undefined {
  return get<Skill>("SELECT * FROM skills WHERE id = ? AND user_id = ?", id, userId);
}
