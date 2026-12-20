import { spawn } from "node:child_process";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./db";

/* Every bot gets its own Linux computer.
   - Docker mode: a real container (see docker/bot.Dockerfile) with Xvfb + Chromium.
   - Local mode: a private folder and a guarded shell on the server.
   ChipBot picks Docker when it is available, unless CHIPBOT_SANDBOX=local. */

export type ExecResult = { ok: boolean; stdout: string; stderr: string; code: number };

const SANDBOX_ROOT = path.join(DATA_DIR, "bots");
const MAX_OUTPUT = 20_000;
let dockerChecked: boolean | null = null;

export function hasDocker(): boolean {
  if (dockerChecked !== null) return dockerChecked;
  try {
    const res = spawnSync("docker", ["info"], { timeout: 4000, stdio: "ignore" });
    dockerChecked = res.status === 0;
  } catch {
    dockerChecked = false;
  }
  return dockerChecked;
}

export function sandboxMode(): "docker" | "local" {
  if (process.env.CHIPBOT_SANDBOX === "local") return "local";
  return hasDocker() ? "docker" : "local";
}

export function botRoot(botId: string): string {
  const root = path.join(SANDBOX_ROOT, botId, "workspace");
  fs.mkdirSync(root, { recursive: true });
  return root;
}

export function botContainer(botId: string): string {
  return `chipbot-bot-${botId.replace(/[^a-zA-Z0-9_.-]/g, "")}`;
}

/** Create the bot computer (container or folder) and seed a README. */
export async function ensureBotComputer(botId: string, botName: string, job: string): Promise<"docker" | "local"> {
  const mode = sandboxMode();
  const root = botRoot(botId);
  const readme = `# ${botName}'s desk\n\nJob: ${job}\nCreated: ${new Date().toISOString()}\n`;
  if (!fs.existsSync(path.join(root, "README.md"))) fs.writeFileSync(path.join(root, "README.md"), readme);

  if (mode === "docker") {
    const name = botContainer(botId);
    const inspect = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", name], { timeout: 8000 });
    if (inspect.status !== 0) {
      const image = process.env.CHIPBOT_BOT_IMAGE || "chipbot/desktop:latest";
      await runProcess("docker", [
        "run", "-d", "--name", name,
        "--memory", "1g", "--cpus", "1", "--pids-limit", "256",
        "-v", `${name}-data:/home/chip`,
        "-e", `BOT_NAME=${botName}`,
        image,
      ], 60_000);
    }
  }
  return mode;
}

function runProcess(cmd: string, args: string[], timeoutMs: number, cwd?: string, input?: string): Promise<ExecResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      env: {
        PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
        HOME: cwd ?? process.env.HOME ?? "/tmp",
        LANG: "C.UTF-8",
      } as unknown as NodeJS.ProcessEnv,
      stdio: "pipe",
    });
    let stdout = "";
    let stderr = "";
    let done = false;
    const finish = (code: number) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout: stdout.slice(0, MAX_OUTPUT), stderr: stderr.slice(0, MAX_OUTPUT), code });
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      stderr += `\n[timeout after ${timeoutMs / 1000}s]`;
      finish(124);
    }, timeoutMs);
    child.stdout.on("data", (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on("data", (d: Buffer) => { stderr += d.toString(); });
    child.on("error", (err) => { stderr += String(err); finish(1); });
    child.on("close", (code) => finish(code ?? 0));
    if (input !== undefined) {
      child.stdin.write(input);
      child.stdin.end();
    } else {
      child.stdin.end();
    }
  });
}

/** Resolve a path inside the bot computer and refuse escapes. */
export function safePath(botId: string, rel: string): string {
  const root = botRoot(botId);
  const clean = rel.replace(/^\/+/, "").replace(/^workspace\//, "");
  const resolved = path.resolve(root, clean);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error("Path is outside the bot workspace");
  return resolved;
}

export async function execInBot(botId: string, command: string, timeoutSec = 25): Promise<ExecResult> {
  if (sandboxMode() === "docker") {
    const res = await runProcess(
      "docker",
      ["exec", botContainer(botId), "bash", "-lc", command],
      timeoutSec * 1000,
    );
    return res;
  }
  return runProcess("bash", ["-lc", command], timeoutSec * 1000, botRoot(botId));
}

export async function writeBotFile(botId: string, rel: string, content: string): Promise<string> {
  const target = safePath(botId, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, "utf8");
  return path.relative(botRoot(botId), target);
}

/** Save an uploaded file (bytes) inside the bot workspace. */
export async function writeBotBytes(botId: string, rel: string, bytes: Uint8Array): Promise<string> {
  const target = safePath(botId, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  return path.relative(botRoot(botId), target);
}

export function botFilePath(botId: string, rel: string): string {
  return safePath(botId, rel);
}

export async function readBotFile(botId: string, rel: string): Promise<string> {
  const target = safePath(botId, rel);
  const stat = fs.statSync(target);
  if (stat.size > 200_000) throw new Error("File is too large to read");
  return fs.readFileSync(target, "utf8");
}

export type FileEntry = { name: string; dir: boolean; size: number };

export function listBotFiles(botId: string, rel = ""): FileEntry[] {
  const root = botRoot(botId);
  const target = rel ? safePath(botId, rel) : root;
  return fs
    .readdirSync(target, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".chipbot"))
    .slice(0, 60)
    .map((e) => {
      let size = 0;
      try {
        size = fs.statSync(path.join(target, e.name)).size;
      } catch {
        size = 0;
      }
      return { name: e.name, dir: e.isDirectory(), size };
    })
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
}

/** All files in the workspace, two folders deep, for the library. */
export function treeBotFiles(botId: string, max = 200): { name: string; path: string; size: number }[] {
  const root = botRoot(botId);
  const out: { name: string; path: string; size: number }[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= max) return;
      if (e.name.startsWith(".chipbot") || e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full);
      if (e.isDirectory()) {
        if (depth > 0) walk(full, depth - 1);
        continue;
      }
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        size = 0;
      }
      out.push({ name: e.name, path: rel, size });
    }
  };
  walk(root, 1);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Real screen frame, only in Docker mode. Returns null when unavailable. */
export async function captureScreen(botId: string): Promise<Buffer | null> {
  if (sandboxMode() !== "docker") return null;
  const remote = "/tmp/chipbot-screen.png";
  const shot = await runProcess("docker", ["exec", botContainer(botId), "sh", "-lc", `scrot -o ${remote} 2>/dev/null || import -window root ${remote}`], 15_000);
  if (!shot.ok) return null;
  const out = await runProcess("docker", ["exec", botContainer(botId), "base64", remote], 15_000);
  if (!out.ok) return null;
  try {
    return Buffer.from(out.stdout.replace(/\s+/g, ""), "base64");
  } catch {
    return null;
  }
}
