import { all } from "./db";

/* The bot roster for the sidebar: name, job, state and last message preview.
   It lists the bots you own and the bots a teammate shared with you. */

export type RosterBot = {
  id: string;
  name: string;
  job: string;
  accent: string;
  avatar_shape: string;
  pinned: number;
  status: string;
  created_at: number;
  preview: string;
  preview_at: number;
  pending: number;
  unread: number;
  role: string;
  shared: boolean;
};

export function botRoster(userId: string): RosterBot[] {
  const rows = all<{
    id: string;
    name: string;
    job: string;
    accent: string;
    avatar_shape: string;
    pinned: number;
    status: string;
    created_at: number;
    preview: string | null;
    preview_at: number | null;
    pending: number;
    last_seen: number | null;
    role: string;
  }>(
    `SELECT b.id, b.name, b.job, b.accent, b.avatar_shape, b.pinned, b.status, b.created_at,
       (SELECT content FROM messages m WHERE m.bot_id = b.id ORDER BY m.id DESC LIMIT 1) AS preview,
       (SELECT created_at FROM messages m WHERE m.bot_id = b.id ORDER BY m.id DESC LIMIT 1) AS preview_at,
       (SELECT COUNT(*) FROM approvals a WHERE a.bot_id = b.id AND a.status = 'pending') AS pending,
       (SELECT MAX(created_at) FROM messages m WHERE m.bot_id = b.id AND m.role = 'user') AS last_seen,
       CASE WHEN b.user_id = ? THEN 'owner' ELSE m.role END AS role
     FROM bots b
     LEFT JOIN bot_members m ON m.bot_id = b.id AND m.user_id = ?
     WHERE b.user_id = ? OR m.user_id IS NOT NULL
     ORDER BY b.pinned DESC, b.created_at ASC`,
    userId,
    userId,
    userId,
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    job: r.job,
    accent: r.accent,
    avatar_shape: r.avatar_shape,
    pinned: r.pinned,
    status: r.status,
    created_at: r.created_at,
    preview: (r.preview ?? r.job ?? "").replace(/\s+/g, " ").slice(0, 90),
    preview_at: r.preview_at ?? r.created_at,
    pending: r.pending,
    unread: r.pending > 0 ? 1 : 0,
    role: r.role,
    shared: r.role !== "owner",
  }));
}
