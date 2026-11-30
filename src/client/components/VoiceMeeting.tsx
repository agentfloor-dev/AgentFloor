import { useEffect, useRef, useState } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { api, ApiFailure } from "../api";
import { services } from "../services";
import { actions, useStore } from "../store";
import { useVoiceMeet, voiceMeetUi } from "../voicemeet";
import { Avatar } from "./bits";

const MAX_SECONDS = 45;

/** Talk to the team: a mic, the people in the room, and what was said. */
export function VoiceMeeting() {
  const vm = useVoiceMeet();
  const [secs, setSecs] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; timer: number } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const supported = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

  useEffect(() => () => release(), []);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [vm.lines.length]);
  if (!vm.open) return null;

  function release() {
    const r = rec.current;
    if (!r) return;
    clearInterval(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  }

  async function startRec() {
    if (useStore.getState().running && !vm.lines.length) {
      actions.toast("The team is busy. Try again in a moment.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      actions.toast("Microphone access was blocked. Allow it in your browser to talk to the team.");
      return;
    }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks: Blob[] = [];
    const begun = Date.now();
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      release();
      void send(new Blob(chunks, { type: mr.mimeType || type || "audio/webm" }), (Date.now() - begun) / 1000);
    };
    const timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - begun) / 1000);
      setSecs(s);
      if (s >= MAX_SECONDS) stopRec();
    }, 250);
    rec.current = { mr, stream, timer };
    setSecs(0);
    voiceMeetUi.set({ status: "listening" });
    mr.start(250);
  }

  function stopRec() {
    const r = rec.current;
    if (!r || r.mr.state === "inactive") return;
    clearInterval(r.timer);
    voiceMeetUi.set({ status: "transcribing" });
    r.mr.stop();
  }

  async function send(blob: Blob, seconds: number) {
    if (seconds < 0.8 || blob.size < 200) {
      voiceMeetUi.set({ status: "ready" });
      actions.toast("That was too short. Hold on a moment longer and try again.");
      return;
    }
    try {
      const { text } = await api.voice(useStore.getState().visitorId, blob);
      if (!text.trim()) throw new ApiFailure("invalid", "I didn't catch that. Try again a little closer to the mic.");
      if (!vm.lines.length) void services.docs?.voiceStart(text.trim());
      else void services.docs?.voiceSay(text.trim());
    } catch (err) {
      voiceMeetUi.set({ status: "ready" });
      actions.toast(err instanceof ApiFailure ? err.message : "Voice didn't work this time. Try again.");
    }
  }

  const busy = vm.status !== "ready" && vm.status !== "listening";
  const started = vm.lines.length > 0;
  const statusText: Record<typeof vm.status, string> = {
    ready: started ? (vm.turnsLeft > 0 ? `Your turn. Tap the mic and talk (${vm.turnsLeft} left).` : "That's the time for this meeting. End it for the minutes.") : "Tap the mic and say what you want to talk about.",
    listening: `Listening… 0:${String(secs).padStart(2, "0")} (tap again when you're done)`,
    transcribing: "Catching your words…",
    gathering: "Jason is calling the right people to the meeting room…",
    thinking: vm.speaking ? `${TEAM_BY_ID[vm.speaking].name} is thinking…` : "Thinking…",
    talking: vm.speaking ? `${TEAM_BY_ID[vm.speaking].name} is talking` : "Talking",
    ending: "Jason is wrapping up and Grace is writing the minutes…",
  };
  return (
    <section className="voice-meet card" role="dialog" aria-label="Voice meeting">
      <header className="vm-head">
        <div>
          <b>{vm.title || "Talk to the team"}</b>
          <span className="muted small">{vm.textOnly ? "Replies in text" : "They answer out loud"}</span>
        </div>
        <div className="vm-people">
          {vm.people.map((id) => (
            <span key={id} className={vm.speaking === id ? "on" : ""} title={`${TEAM_BY_ID[id].name}, ${TEAM_BY_ID[id].role}`}>
              <Avatar id={id} size={30} />
            </span>
          ))}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" disabled={vm.status === "ending"} onClick={() => (started ? void services.docs?.voiceEnd() : (release(), voiceMeetUi.close()))}>
          ×
        </button>
      </header>
      {started && (
        <div className="vm-log" ref={logRef}>
          {vm.lines.slice(-8).map((l, i) => (
            <p key={i} className={l.who === "you" ? "me" : ""}>
              <b>{l.who === "you" ? "You" : TEAM_BY_ID[l.who].name}</b> {l.text}
            </p>
          ))}
        </div>
      )}
      <div className="vm-controls">
        {supported ? (
          <button
            type="button"
            className={`vm-mic${vm.status === "listening" ? " is-rec" : ""}`}
            disabled={busy || (started && vm.turnsLeft <= 0)}
            aria-pressed={vm.status === "listening"}
            aria-label={vm.status === "listening" ? "Stop and send" : "Talk to the team"}
            onClick={() => (vm.status === "listening" ? stopRec() : void startRec())}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        ) : (
          <p className="muted small">This browser can't record audio. Try Chrome, Edge or Safari.</p>
        )}
        <p className="vm-status small">{statusText[vm.status]}</p>
        {started && (
          <button type="button" className="btn small" disabled={busy} onClick={() => void services.docs?.voiceEnd()}>
            End meeting
          </button>
        )}
      </div>
    </section>
  );
}
