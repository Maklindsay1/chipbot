"use client";

import { useEffect, useState } from "react";

/* The phone install banner: the same web app, added to the home screen. */

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

export function InstallButton() {
  const [event, setEvent] = useState<PromptEvent | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as PromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setDone(true));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!event || done) return null;

  return (
    <button
      type="button"
      className="side-link"
      onClick={async () => {
        await event.prompt();
        setDone(true);
      }}
    >
      <span className="side-ico">↓</span> Install ChipBot
    </button>
  );
}

/* Keep the app shell available offline and let the browser update it. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* installability still works without the worker */
    });
  }, []);
  return null;
}
