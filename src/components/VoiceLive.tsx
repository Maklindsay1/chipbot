"use client";

import { useEffect, useRef, useState } from "react";
import type { Bot } from "@/lib/types";
import { avatarStyle, initials, statusLabel } from "@/lib/format";

/* Live voice: the browser asks for the mic, your speech becomes a message,
   and the bot's answer is spoken back. The mic stops while the bot speaks,
   so it never hears its own voice. */

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; 0?: SpeechAlternative };
type SpeechEvent = { resultIndex: number; results: { length: number } & Record<number, SpeechResult> };

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/* Speech is short. Drop code blocks and markup so the voice stays natural. */
function plainText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " Code block. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/[*_#>\-]{1,3}\s?/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 700);
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const lang = (navigator.language || "en").slice(0, 2);
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
  const pool = sameLang.length ? sameLang : voices;
  return (
    pool.find((v) => /natural|samantha|aria|jenny|google/i.test(v.name)) ??
    pool.find((v) => !v.localService) ??
    pool[0] ??
    null
  );
}

type Phase = "opening" | "listening" | "thinking" | "speaking" | "blocked";

export function VoiceLive({
  bot,
  reply,
  busy,
  onSend,
  onClose,
}: {
  bot: Bot;
  reply: string;
  busy: boolean;
  onSend: (text: string) => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("opening");
  const [heard, setHeard] = useState("");
  const [caption, setCaption] = useState("");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [canTranscribe, setCanTranscribe] = useState(true);
  const [typed, setTyped] = useState("");
  const [attempt, setAttempt] = useState(0);

  const wanted = useRef(true);
  const busyRef = useRef(busy);
  const speakingRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recRef = useRef<RecognitionLike | null>(null);
  /* Browsers without a speech service record a clip instead. */
  const mediaRec = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const stopTimer = useRef<number | null>(null);
  const [recording, setRecording] = useState(false);
  /* Set when the speech service says no. The mic stays on for the level meter. */
  const recOff = useRef(false);
  const pendingRef = useRef("");
  const sendTimer = useRef<number | null>(null);
  /* History is read, not spoken: only new answers come out loud. */
  const spokenRef = useRef(reply);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const smoothRef = useRef(0);
  const onSendRef = useRef(onSend);

  onSendRef.current = onSend;
  busyRef.current = busy;

  /* Send what the person said, once they stop for a moment. */
  function flush() {
    const text = pendingRef.current.trim();
    pendingRef.current = "";
    if (!text) return;
    setHeard("");
    setCaption(text);
    setPhase("thinking");
    try {
      recRef.current?.stop();
    } catch {
      /* already stopped */
    }
    onSendRef.current(text);
  }

  function scheduleFlush() {
    if (sendTimer.current) window.clearTimeout(sendTimer.current);
    sendTimer.current = window.setTimeout(flush, 1000);
  }

  function arm() {
    if (!wanted.current || busyRef.current || speakingRef.current || recOff.current) return;
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setCanTranscribe(false);
      return;
    }
    if (recRef.current) return;
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result) continue;
        const part = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += part;
        else interimText += part;
      }
      if (finalText.trim()) {
        pendingRef.current = `${pendingRef.current} ${finalText}`.trim();
        setHeard(pendingRef.current);
        scheduleFlush();
      } else {
        setHeard(`${pendingRef.current} ${interimText}`.trim());
      }
    };
    rec.onerror = (event) => {
      if (event.error !== "not-allowed" && event.error !== "service-not-allowed") return;
      /* The mic may be fine while the speech service is not. Do not blame the mic. */
      if (streamRef.current?.active) {
        recOff.current = true;
        setCanTranscribe(false);
        setPhase("listening");
        return;
      }
      setPhase("blocked");
      setError("The microphone is blocked. Allow it in your browser for this site, then tap Try again.");
    };
    rec.onend = () => {
      recRef.current = null;
      if (!wanted.current) return;
      window.setTimeout(arm, 400);
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
    }
  }

  function stopRecording() {
    if (stopTimer.current) {
      window.clearTimeout(stopTimer.current);
      stopTimer.current = null;
    }
    const rec = mediaRec.current;
    mediaRec.current = null;
    setRecording(false);
    if (rec && rec.state !== "inactive") rec.stop();
  }

  async function uploadRecording(mime: string) {
    const blob = new Blob(chunksRef.current, { type: mime || "audio/webm" });
    chunksRef.current = [];
    if (blob.size < 800) {
      setError("That was too short. Tap record, speak, then tap stop.");
      setPhase("listening");
      return;
    }
    setPhase("thinking");
    try {
      const form = new FormData();
      form.set("audio", blob, "speech.webm");
      const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || !data.text) throw new Error(data.error ?? "Speech-to-text failed.");
      setCaption(data.text);
      setHeard("");
      onSendRef.current(data.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("listening");
    }
  }

  function startRecording() {
    const stream = streamRef.current;
    if (!stream || recording) return;
    if (typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio. Type your message instead.");
      return;
    }
    setError("");
    chunksRef.current = [];
    const mime =
      ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .filter((type) => MediaRecorder.isTypeSupported?.(type))
        .pop() ?? "";
    try {
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      mediaRec.current = rec;
      rec.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      rec.onstop = () => {
        void uploadRecording(mime);
      };
      rec.start();
      setRecording(true);
      stopTimer.current = window.setTimeout(stopRecording, 30_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record audio.");
    }
  }

  function startMeter(stream: MediaStream) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    ctxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let last = 0;
    const loop = (now: number) => {
      rafRef.current = window.requestAnimationFrame(loop);
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const target = Math.min(1, Math.sqrt(sum / data.length) * 4.2);
      /* Ease the level, so the glow moves with the voice, not with each frame. */
      smoothRef.current += (target - smoothRef.current) * 0.18;
      if (now - last < 33) return;
      last = now;
      orbRef.current?.style.setProperty("--lvl", smoothRef.current.toFixed(3));
    };
    rafRef.current = window.requestAnimationFrame(loop);
  }

  useEffect(() => {
    wanted.current = true;
    recOff.current = false;
    let cancelled = false;

    async function boot() {
      setPhase("opening");
      setError("");
      if (!navigator.mediaDevices?.getUserMedia) {
        setPhase("blocked");
        setError("This browser has no microphone access. Open the app over HTTPS in Chrome, Edge or Safari.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled || !wanted.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        startMeter(stream);
        setPhase("listening");
        arm();
      } catch (err) {
        if (cancelled) return;
        setPhase("blocked");
        const name = err instanceof DOMException ? err.name : "";
        setError(
          name === "NotAllowedError" || name === "SecurityError"
            ? "The microphone is blocked. Allow it in your browser for this site, then tap Try again."
            : "The microphone did not start. Close other apps that use it, then tap Try again.",
        );
      }
    }

    void boot();

    return () => {
      cancelled = true;
      wanted.current = false;
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
      if (stopTimer.current) window.clearTimeout(stopTimer.current);
      stopTimer.current = null;
      if (mediaRec.current && mediaRec.current.state !== "inactive") mediaRec.current.stop();
      mediaRec.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (ctxRef.current && ctxRef.current.state !== "closed") void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    };
  }, [attempt]);

  /* Stop the mic while the bot works or speaks, then listen again. */
  useEffect(() => {
    if (busy) {
      setPhase("thinking");
      try {
        recRef.current?.stop();
      } catch {
        /* ignore */
      }
      return;
    }
    if (phase === "thinking" || phase === "listening") {
      if (!speakingRef.current && !recRef.current) arm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  useEffect(() => {
    if (!reply || busy) return;
    if (spokenRef.current === reply) return;
    spokenRef.current = reply;
    setCaption(reply.slice(0, 320));
    if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) {
      setPhase("listening");
      return;
    }
    const text = plainText(reply);
    if (!text) {
      setPhase("listening");
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utter.voice = voice;
    utter.rate = 1.02;
    utter.pitch = 1;
    /* Hold the mic off from this moment, so the bot never hears itself. */
    speakingRef.current = true;
    setPhase("speaking");
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
    const done = () => {
      speakingRef.current = false;
      setPhase("listening");
      arm();
    };
    utter.onend = done;
    utter.onerror = done;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      done();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reply, busy, muted]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") end();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function end() {
    wanted.current = false;
    if (sendTimer.current) window.clearTimeout(sendTimer.current);
    try {
      recRef.current?.abort();
    } catch {
      /* ignore */
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    onClose();
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    setCaption(text);
    setPhase("thinking");
    onSendRef.current(text);
  }

  const phaseText =
    phase === "opening"
      ? "Waiting for the mic"
      : phase === "listening"
        ? `Listening · ${statusLabel(bot.status).toLowerCase()}`
        : phase === "thinking"
          ? `${bot.name} is thinking`
          : phase === "speaking"
            ? `${bot.name} is speaking`
            : "Mic is off";

  return (
    <div
      className="live"
      style={avatarStyle(bot)}
      role="dialog"
      aria-modal="true"
      aria-label={`Live voice with ${bot.name}`}
    >
      <div className="live-aura" aria-hidden />
      <header className="live-head">
        <span className={`av sm ${bot.status}`} style={avatarStyle(bot)}>
          {initials(bot.name)}
        </span>
        <div className="live-id">
          <b>{bot.name}</b>
          <span>Live voice</span>
        </div>
        <span className="grow" />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            if (next && "speechSynthesis" in window) window.speechSynthesis.cancel();
            if (next) setPhase("listening");
          }}
          aria-pressed={!muted}
        >
          {muted ? "Voice off" : "Voice on"}
        </button>
        <button type="button" className="icon-btn" onClick={end} aria-label="End live voice">
          ×
        </button>
      </header>

      <div className="live-stage">
        <div className={`orb ${phase}`} ref={orbRef}>
          <span className="orb-ring" aria-hidden />
          <span className="orb-ring d2" aria-hidden />
          <span className="orb-core">{initials(bot.name)}</span>
        </div>

        <p className="live-phase">{phaseText}</p>
        <p className="live-heard">{phase === "blocked" ? error : heard || caption || "Say something. The answer comes back out loud."}</p>

        {phase === "blocked" && (
          <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        )}
        {!canTranscribe && phase !== "blocked" && (
          <div className="stack" style={{ alignItems: "center", gap: 8 }}>
            <p className="live-note">
              This browser cannot turn speech into text by itself. Record a question instead, or type below.
            </p>
            <button
              type="button"
              className={`btn ${recording ? "btn-primary" : ""}`}
              disabled={busy || phase === "speaking" || phase === "opening"}
              onClick={() => (recording ? stopRecording() : startRecording())}
            >
              {recording ? "Stop and send" : "Record a question"}
            </button>
          </div>
        )}
        {error && phase !== "blocked" && <p className="live-note">{error}</p>}
      </div>

      <form className="live-foot" onSubmit={submitTyped}>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={phase === "blocked" ? "Type instead" : `Type to ${bot.name} instead`}
          aria-label="Type a message"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!typed.trim()}>
          Send
        </button>
        <button type="button" className="btn btn-sm" onClick={end}>
          End
        </button>
      </form>
    </div>
  );
}
