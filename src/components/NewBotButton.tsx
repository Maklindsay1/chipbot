"use client";

/* A plain button that opens the New bot dialog that lives in the shell. */
export function NewBotButton({ label = "+ New bot" }: { label?: string }) {
  return (
    <button
      type="button"
      className="btn btn-primary"
      onClick={() => window.dispatchEvent(new Event("chipbot:new-bot"))}
    >
      {label}
    </button>
  );
}
