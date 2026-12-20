"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteBotButton({ botId, botName }: { botId: string; botName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`Remove ${botName}? Its files, tasks and memory go with it.`)) return;
    setBusy(true);
    const res = await fetch(`/api/bots/${botId}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/office");
      router.refresh();
    } else {
      setBusy(false);
      window.alert("Could not remove the bot.");
    }
  }

  return (
    <button className="btn btn-danger btn-sm" onClick={remove} disabled={busy}>
      {busy ? "Removing…" : "Remove bot"}
    </button>
  );
}
