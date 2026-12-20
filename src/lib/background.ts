/* One place that starts the in-process jobs: routines, backups and email digests.
   Started lazily on the first database use, so it runs on whatever host boots the
   app (Node server, dev server) and never during a production build. */

declare global {
  // eslint-disable-next-line no-var
  var __chipbotBg: boolean | undefined;
}

export async function startBackground(): Promise<void> {
  if (globalThis.__chipbotBg) return;
  globalThis.__chipbotBg = true;
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    const { startRoutineScheduler } = await import("./routines");
    const { maybeBackup } = await import("./backup");
    startRoutineScheduler();
    maybeBackup();
  } catch (err) {
    console.error("[chipbot] background jobs did not start:", err);
  }
}
