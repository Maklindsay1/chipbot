import { all } from "./db";
import { decryptKey } from "./util";

/* Server speech-to-text fallback for browsers without a speech service
   (for example Firefox, or Safari without dictation). Uses a Groq key:
   the user's own key first, then GROQ_API_KEY. */

export class VoiceNotConfigured extends Error {
  constructor() {
    super("Speech-to-text is not set up. Add a Groq key in Settings, Models, or type your message.");
  }
}

function groqKey(userId: string): string {
  const own = all<{ api_key: string }>("SELECT api_key FROM user_keys WHERE user_id = ? AND provider = 'groq'", userId)[0];
  if (own) {
    const key = decryptKey(own.api_key);
    if (key) return key;
  }
  return process.env.GROQ_API_KEY ?? "";
}

export async function transcribeAudio(
  userId: string,
  bytes: Uint8Array,
  mime: string,
): Promise<{ text: string; provider: string }> {
  const key = groqKey(userId);
  if (!key) throw new VoiceNotConfigured();
  if (bytes.byteLength < 800) throw new Error("The recording was too short. Hold the button and speak, then stop.");
  if (bytes.byteLength > 20 * 1024 * 1024) throw new Error("The recording is too long.");

  const type = /^audio\/[a-z0-9.+-]+$/i.test(mime) ? mime : "audio/webm";
  const form = new FormData();
  const ext = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  form.set("file", new Blob([new Uint8Array(bytes)], { type }), `speech.${ext}`);
  form.set("model", "whisper-large-v3");
  form.set("response_format", "json");

  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(45_000),
  });
  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(`Speech-to-text failed: ${data.error?.message ?? `HTTP ${res.status}`}`);
  const text = (data.text ?? "").trim();
  if (!text) throw new Error("I did not hear words in that recording. Try again.");
  return { text: text.slice(0, 2000), provider: "groq" };
}
