import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { getLimits } from "@/lib/limits";
import { listRoutines } from "@/lib/routines";
import { botRoster } from "@/lib/roster";
import { listSkills } from "@/lib/skills";
import { Shell } from "@/components/Shell";
import { RoutineManager } from "@/components/RoutineManager";
import { SkillManager } from "@/components/SkillManager";
import type { Bot } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function RoutinesPage() {
  const user = await currentUser();
  if (!user) redirect("/");

  const bots = all<Bot>("SELECT * FROM bots WHERE user_id = ? ORDER BY created_at ASC", user.id);
  // Shared bots too, but only where this user may edit. Viewers read only.
  const editableBots = all<Bot>(
    `SELECT b.* FROM bots b
       LEFT JOIN bot_members m ON m.bot_id = b.id AND m.user_id = ?
     WHERE b.user_id = ? OR (m.user_id IS NOT NULL AND m.role = 'editor')
     ORDER BY b.created_at ASC`,
    user.id,
    user.id,
  );
  const roster = botRoster(user.id);
  const routines = listRoutines(user.id);
  const limits = getLimits(user.id, user.plan);
  const skills = listSkills(user.id);

  return (
    <Shell user={{ name: user.name, email: user.email }} bots={roster}>
      <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Routines</p>
          <h1>Teach once. Repeat on a schedule.</h1>
          <p>
            A routine is a saved task: your bot runs it on the clock with the same browser, files and terminal.
            Anything risky still waits for your approval.
          </p>
        </div>
        <span className="pill">
          {limits.routines.used} / {limits.routines.limit === Infinity ? "∞" : limits.routines.limit} routines
        </span>
      </div>

      <RoutineManager
        bots={editableBots}
        routines={routines}
        meId={user.id}
        limitReached={limits.routines.used >= limits.routines.limit}
      />

      <div className="stack" style={{ marginTop: 18 }}>
        <SkillManager bots={bots} skills={skills} />
      </div>
      </div>
    </Shell>
  );
}
