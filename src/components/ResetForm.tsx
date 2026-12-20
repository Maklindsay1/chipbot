"use client";

import { useState } from "react";

export function ResetForm({ token }: { token: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch(token ? "/api/auth/reset" : "/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token ? { token, password } : { email }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      setDone(
        data.message ??
          (token ? "Password changed. You can sign in now." : "Check your email for the link."),
      );
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {token ? (
        <div className="field">
          <label htmlFor="reset-password">New password</label>
          <input
            id="reset-password"
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            required
          />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="reset-email">Email</label>
          <input
            id="reset-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      {done && <p className="note">{done}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? "Working…" : token ? "Set new password" : "Send me a link"}
      </button>
      {!token && (
        <p className="note">
          If email is not set up on this server, ask the admin to reset the password. Until then the app cannot send mail.
        </p>
      )}
    </form>
  );
}
