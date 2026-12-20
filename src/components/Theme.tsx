"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

/* Light, dark or follow the system. The choice lives in localStorage and is
   applied on <html data-theme> so CSS can swap tokens in one place. */

export type ThemeChoice = "system" | "light" | "dark";

const KEY = "chipbot-theme";
const ThemeCtx = createContext<{ choice: ThemeChoice; setChoice: (t: ThemeChoice) => void }>({
  choice: "system",
  setChoice: () => {},
});

/* Runs before paint so the first frame already has the right theme. */
export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem("${KEY}")||"system";var d=c==="dark"||(c==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light");}catch(e){document.documentElement.setAttribute("data-theme","dark");}})();`;

export function applyTheme(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#131211" : "#faf9f7");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>("system");

  useEffect(() => {
    const saved = (localStorage.getItem(KEY) as ThemeChoice | null) ?? "system";
    setChoiceState(saved);
    applyTheme(saved);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if ((localStorage.getItem(KEY) ?? "system") === "system") applyTheme("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    localStorage.setItem(KEY, next);
    applyTheme(next);
  }, []);

  return <ThemeCtx.Provider value={{ choice, setChoice }}>{children}</ThemeCtx.Provider>;
}

export function useTheme() {
  return useContext(ThemeCtx);
}

const OPTIONS: { key: ThemeChoice; label: string; icon: string }[] = [
  { key: "system", label: "System", icon: "◐" },
  { key: "light", label: "Light", icon: "☀" },
  { key: "dark", label: "Dark", icon: "☾" },
];

export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const { choice, setChoice } = useTheme();
  return (
    <div className="theme-switch" role="group" aria-label="Theme">
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          className={choice === o.key ? "on" : ""}
          onClick={() => setChoice(o.key)}
          aria-pressed={choice === o.key}
          title={`${o.label} theme`}
        >
          <span aria-hidden>{o.icon}</span>
          {!compact && o.label}
        </button>
      ))}
    </div>
  );
}
