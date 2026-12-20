import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { botAccess, botMembers } from "@/lib/access";
import { getLimits } from "@/lib/limits";
import { listMessages, pendingApprovals, tasksFor } from "@/lib/agent/run";
import { botRoster } from "@/lib/roster";
import { listRoutines } from "@/lib/routines";
import { getSkill, listSkills } from "@/lib/skills";
import { pickSponsor } from "@/lib/sponsors";
import { Workspace } from "@/components/Workspace";

export const dynamic = "force-dynamic";

export default async function BotPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ skill?: string; prefill?: string }>;
}) {
  const { id } = await params;
  const { skill: skillId, prefill: startText } = await searchParams;
  const user = await currentUser();
  if (!user) redirect("/");

  const access = botAccess(user.id, id);
  if (!access) notFound();
  const { bot, role } = access;

  const messages = listMessages(bot.id, 200);
  const tasks = tasksFor(bot.id);
  const approvals = pendingApprovals(bot.id);
  const limits = getLimits(user.id, user.plan);
  const bots = botRoster(user.id);
  const skills = listSkills(user.id).filter((s) => !s.bot_id || s.bot_id === bot.id);
  const routines = listRoutines(user.id).filter((r) => r.bot_id === bot.id);
  const prefill = (skillId ? getSkill(user.id, skillId)?.prompt : undefined) ?? (startText ? startText.slice(0, 600) : undefined);

  return (
    <Workspace
      bot={bot}
      bots={bots}
      user={{ name: user.name, email: user.email }}
      initialMessages={messages}
      initialTasks={tasks}
      initialApprovals={approvals}
      messagesUsed={limits.messages.used}
      messageLimit={limits.messages.limit}
      skills={skills}
      prefill={prefill}
      sponsor={pickSponsor(bot.id)}
      role={role}
      members={botMembers(bot.id)}
      routines={routines}
      meId={user.id}
    />
  );
}
