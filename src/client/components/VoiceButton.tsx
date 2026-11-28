import { useEffect, useRef, useState } from "react";
import { api, ApiFailure } from "../api";
import { actions, useStore } from "../store";

const MAX_SECONDS = 60;

/** Say your request instead of typing it: records a short clip, then fills in the text. */
export function VoiceButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [secs, setSecs] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; timer: number; chunks: Blob[] } | null>(null);
  const supported = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

  useEffect(() => () => stopTracks(), []);

  function stopTracks() {
    const r = rec.current;
    if (!r) return;
    clearInterval(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
  }

  async function start() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      actions.toast("Microphone access was blocked. Allow it in your browser to talk to Jason.");
      return;
    }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks: Blob[] = [];
    const begun = Date.now();
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      stopTracks();
      void send(new Blob(chunks, { type: mr.mimeType || type || "audio/webm" }), (Date.now() - begun) / 1000);
    };
    const timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - begun) / 1000);
      setSecs(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
    rec.current = { mr, stream, timer, chunks };
    setSecs(0);
    setState("recording");
    mr.start(250);
  }

  function stop() {
    const r = rec.current;
    if (!r || r.mr.state === "inactive") return;
    clearInterval(r.timer);
    setState("working");
    r.mr.stop(); // onstop releases the microphone and sends the clip
  }

  async function send(blob: Blob, seconds: number) {
    rec.current = null;
    if (seconds < 0.8 || blob.size < 200) {
      setState("idle");
      actions.toast("That was too short. Hold on a moment longer and try again.");
      return;
    }
    try {
      const { text } = await api.voice(useStore.getState().visitorId, blob);
      onText(text);
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Voice didn't work this time. Please type your request.");
    } finally {
      setState("idle");
    }
  }

  if (!supported) return null;
  const label = state === "recording" ? `Stop 0:${String(secs).padStart(2, "0")}` : state === "working" ? "…" : "🎙";
  return (
    <button
      type="button"
      className={`btn ghost small voice-btn${state === "recording" ? " is-rec" : ""}`}
      disabled={disabled || state === "working"}
      aria-pressed={state === "recording"}
      aria-label={state === "recording" ? "Stop recording" : state === "working" ? "Turning your words into text" : "Speak your request"}
      title={state === "recording" ? "Stop and turn your words into text" : "Say your request instead of typing it (up to a minute)"}
      onClick={() => (state === "recording" ? stop() : start())}
    >
      {label}
    </button>
  );
}
