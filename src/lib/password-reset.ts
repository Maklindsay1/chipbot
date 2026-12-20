import crypto from "node:crypto";
import { get, now, nextId, run } from "./db";
import { hashPassword } from "./util";
import { sendEmail } from "./email";

/* Password reset by email. The link holds a random token; only its hash is
   stored, it works once, and it expires after one hour. */

const TTL = 60 * 60 * 1000;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function startPasswordReset(email: string, origin: string): Promise<"sent" | "no-email" | "unknown"> {
  const clean = email.trim().toLowerCase();
  if (!clean) return "unknown";
  const user = get<{ id: string; email: string; name: string }>(
    "SELECT id, email, name FROM users WHERE email = ?",
    clean,
  );
  // Always answer the same way, so nobody can test which emails have accounts.
  if (!user) return "unknown";

  const token = crypto.randomBytes(32).toString("hex");
  run("DELETE FROM password_resets WHERE user_id = ?", user.id);
  run(
    "INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at) VALUES (?,?,?,?,?,?)",
    nextId("rst"),
    user.id,
    hashToken(token),
    now() + TTL,
    now(),
    0,
  );

  const link = `${origin}/reset?token=${token}`;
  try {
    await sendEmail({
      to: user.email,
      subject: "Reset your ChipBot password",
      text: `Hi ${user.name},\n\nUse this link to choose a new password. It works once and expires in one hour:\n\n${link}\n\nIf you did not ask for this, ignore this mail. Your password stays the same.\n\nChipBot`,
    });
    return "sent";
  } catch {
    // The caller shows a neutral message; this return tells the server log why.
    return "no-email";
  }
}

/** Set a new password from a reset token. Also signs the account out everywhere. */
export function finishPasswordReset(token: string, password: string): void {
  if (password.length < 8) throw new Error("Password must have 8 or more characters.");
  const row = get<{ id: string; user_id: string; expires_at: number; used: number }>(
    "SELECT id, user_id, expires_at, used FROM password_resets WHERE token_hash = ?",
    hashToken(token.trim()),
  );
  if (!row || row.used) throw new Error("This reset link is not valid. Ask for a new one.");
  if (row.expires_at < now()) throw new Error("This reset link has expired. Ask for a new one.");
  run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(password), row.user_id);
  run("UPDATE password_resets SET used = 1 WHERE id = ?", row.id);
  run("DELETE FROM sessions WHERE user_id = ?", row.user_id);
}
