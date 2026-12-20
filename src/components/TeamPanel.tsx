"use client";

import { useState } from "react";

/* Who is on this bot. The owner invites by email; anyone can leave. */

export type TeamRole = "owner" | "editor" | "viewer";

export type TeamMember = {
  user_id: string;
  name: string;
  email: string;
  role: TeamRole;
  created_at: number;
};

const ROLE_TEXT: Record<TeamRole, string> = {
  owner: "Owner",
  editor: "Can work",
  viewer: "Can view",
};

export function TeamPanel({
  botId,
  role,
  initial,
  meId,
}: {
  botId: string;
  role: TeamRole;
  initial: TeamMember[];
  meId: string;
}) {
  const [members, setMembers] = useState<TeamMember[]>(initial);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const isOwner = role === "owner";

  async function call(method: "POST" | "DELETE", body: Record<string, unknown>, okText: string) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const res = await fetch(`/api/bots/${botId}/members`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; members?: TeamMember[] };
      if (!res.ok) throw new Error(data.error ?? "That did not work.");
      setMembers(data.members ?? []);
      setNote(okText);
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="members">
        {members.map((m) => (
          <div className="member-row" key={m.user_id}>
            <span className="member-name">
              <b>{m.name}</b>
              {m.user_id === meId && <span className="tiny faint"> you</span>}
              <span className="tiny faint member-email">{m.email}</span>
            </span>
            <span className={`pill pill-sm ${m.role === "owner" ? "pill-amber" : ""}`}>{ROLE_TEXT[m.role]}</span>
            {m.role !== "owner" && (isOwner || m.user_id === meId) && (
              <button
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => void call("DELETE", { userId: m.user_id }, m.user_id === meId ? "You left the bot." : `${m.name} removed.`)}
              >
                {m.user_id === meId ? "Leave" : "Remove"}
              </button>
            )}
          </div>
        ))}
      </div>

      {isOwner ? (
        <div className="field" style={{ marginTop: 4 }}>
          <label htmlFor="team-email">Invite a teammate</label>
          <input
            id="team-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teammate@example.com"
            style={{ width: "100%" }}
          />
          <div className="row" style={{ gap: 6, marginTop: 6 }}>
            <select
              className="select"
              style={{ flex: 1 }}
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value === "viewer" ? "viewer" : "editor")}
              aria-label="Role"
            >
              <option value="editor">Can work</option>
              <option value="viewer">Can view</option>
            </select>
            <button
              className="btn btn-sm btn-primary"
              disabled={busy || !email.trim()}
              onClick={() => void call("POST", { email, role: inviteRole }, `${email.trim()} added to this bot.`)}
            >
              Add
            </button>
          </div>
          <p className="note">
            They need a ChipBot account first. People with “Can work” chat with the bot and move tasks. “Can view” only
            reads.
          </p>
        </div>
      ) : (
        <p className="note">Only the owner can invite people. You can leave the bot at any time.</p>
      )}

      {error && <p className="error-text">{error}</p>}
      {note && <p className="note amber">{note}</p>}
    </div>
  );
}
