/* Next.js runs this once when the server boots. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startRoutineScheduler } = await import("./src/lib/routines");
  const { maybeBackup } = await import("./src/lib/backup");
  startRoutineScheduler();
  maybeBackup();
}

/** Every uncaught request error lands in the app_errors table. */
export async function onRequestError(
  err: unknown,
  request: { path?: string },
  context: { routeType?: string },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("./src/lib/errors");
  const where = `${context?.routeType ?? "request"} ${request?.path ?? ""}`.trim();
  logError(where, err);
}
