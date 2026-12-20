"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Bot } from "@/lib/types";
import type { Skill } from "@/lib/skills";

/* A skill is a saved method. Write it once, insert it in chat with one tap. */

type SkillRow = Skill & { bot_name: string | null };

export function SkillManager({ bots, skills }: { bots: Bot[]; skills: SkillRow[] }) {
  const router = useRouter();
  const [botId, setBotId] = useState("");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botId: botId || undefined, name, prompt }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save the skill");
      setName("");
      setPrompt("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(skill: SkillRow) {
    if (!window.confirm(`Delete the skill “${skill.name}”?`)) return;
    await fetch(`/api/skills?id=${encodeURIComponent(skill.id)}`, { method: "DELETE" });
    router.refresh();
  }

  const target = (skill: SkillRow) => skill.bot_id ?? bots[0]?.id ?? "";

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Skills</h2>
        <span className="pill">{skills.length} saved</span>
      </div>
      {skills.length === 0 && (
        <div className="panel-body">
          <p className="note">No skills yet. A skill is one clear method the bot can reuse, like a checklist.</p>
        </div>
      )}
      {skills.map((s) => (
        <div className="routine" key={s.id}>
          <div className="top">
            <span className="name">{s.name}</span>
            {s.bot_name && <span className="pill">{s.bot_name}</span>}
            <span className="grow" />
            {target(s) && (
              <Link className="btn btn-sm" href={`/bots/${target(s)}?skill=${s.id}`}>
                Use in chat
              </Link>
            )}
            <button className="btn btn-danger btn-sm" onClick={() => void remove(s)}>Delete</button>
          </div>
          <div className="prompt">{s.prompt}</div>
        </div>
      ))}
      <div className="panel-body">
        <form className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="sk-name">Skill name</label>
            <input
              id="sk-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Weekly pricing check"
              maxLength={120}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="sk-prompt">The method, step by step</label>
            <textarea
              id="sk-prompt"
              className="textarea"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="1. Open the pricing page. 2. Compare with last saved copy. 3. Write a short note. 4. Ask me before posting."
              required
            />
          </div>
          {bots.length > 0 && (
            <div className="field">
              <label htmlFor="sk-bot">Keep it for</label>
              <select id="sk-bot" className="select" value={botId} onChange={(e) => setBotId(e.target.value)}>
                <option value="">Every bot</option>
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}
          {error && <p className="error-text">{error}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy || !name.trim() || !prompt.trim()}>
            {busy ? "Saving…" : "Save skill"}
          </button>
        </form>
      </div>
    </div>
  );
}
