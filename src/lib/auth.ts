import { cookies } from "next/headers";
import crypto from "node:crypto";
import { get, now, nextId, run } from "./db";
import { hashPassword, verifyPassword } from "./util";

export const SESSION_COOKIE = "cb_session";
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000;

export type User = {
  id: string;
  email: string;
  name: string;
  plan: string;
  created_at: number;
};

export async function createSession(userId: string): Promise<void> {
  const token = crypto.randomBytes(32).toString("hex");
  const t = now();
  run(
    "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)",
    token,
    userId,
    t,
    t + SESSION_TTL,
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL / 1000,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE token = ?", token);
  jar.delete(SESSION_COOKIE);
}

/** End every session for this user, including the current one. */
export async function signOutEverywhere(userId: string): Promise<void> {
  run("DELETE FROM sessions WHERE user_id = ?", userId);
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = get<User & { expires_at: number }>(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
    token,
  );
  if (!row) return null;
  if (row.expires_at < now()) {
    run("DELETE FROM sessions WHERE token = ?", token);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, plan: row.plan, created_at: row.created_at };
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new Error("Not signed in");
  return user;
}

export function signUp(email: string, name: string, password: string): User {
  const clean = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error("Enter a valid email");
  if (password.length < 8) throw new Error("Password must have 8 or more characters");
  if (!name.trim()) throw new Error("Enter your name");
  if (get("SELECT id FROM users WHERE email = ?", clean)) throw new Error("This email already has an account");
  const id = nextId("usr");
  run(
    "INSERT INTO users (id, email, name, password_hash, plan, created_at) VALUES (?,?,?,?,?,?)",
    id,
    clean,
    name.trim(),
    hashPassword(password),
    "free",
    now(),
  );
  return { id, email: clean, name: name.trim(), plan: "free", created_at: now() };
}

export function signIn(email: string, password: string): User {
  const row = get<User & { password_hash: string }>("SELECT * FROM users WHERE email = ?", email.trim().toLowerCase());
  if (!row || !verifyPassword(password, row.password_hash)) throw new Error("Wrong email or password");
  return { id: row.id, email: row.email, name: row.name, plan: row.plan, created_at: row.created_at };
}
