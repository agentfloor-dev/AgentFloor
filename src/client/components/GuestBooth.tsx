// The guest booth (Podcast Studio level 2): one question at a time, Nina or Max asking; the visitor records an
// answer (up to 90 seconds) or picks a recording, hears it back, and sends the answers to the studio once they
// agree their voice and words go on the public episode.
import { useEffect, useRef, useState } from "react";
import { clock, PODCAST_LIMITS } from "../../shared/podcast";
import { MeetingRecorder } from "../meeting/recorder";
import { boothUi, useBooth } from "../podcast/booth";
import { toStudioMp3 } from "../podcast/media";
import { Avatar } from "./bits";

const toUrl = (base64: string) => {
  const bin = atob(base64);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([b], { type: "audio/mpeg" }));
};

export function GuestBooth() {
  const s = useBooth();
  const [rec, setRec] = useState<MeetingRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => rec?.discard(), [rec]);
  if (!s.open) return null;
  const i = s.at;
  const q = s.questions[i];
  const asker = i % 2 === 0 ? "nina" : "max";
  const ans = s.answers[i];
  const given = s.answers.filter(Boolean).length;

  const keep = async (blob: Blob) => {
    setBusy("Getting your answer ready for the studio…");
    setErr("");
    try {
      const mp3 = await toStudioMp3(blob);
      boothUi.answer(i, { base64: mp3.base64, seconds: mp3.seconds, url: toUrl(mp3.base64) });
    } catch (e) {
      setErr((e as Error).message === "too short" ? "That answer is too short. Say a sentence or two." : "That recording couldn't be read. Try again, or pick another file.");
    } finally {
      setBusy("");
    }
  };
  const start = async () => {
    setErr("");
    const r = new MeetingRecorder({
      maxSeconds: PODCAST_LIMITS.guestSeconds,
      onTick: setSecs,
      onLevel: setLevel,
      onLimit: () => stopRef.current(),
      onTabEnded: () => {},
    });
    try {
      await r.start("mic");
      setSecs(0);
      setRec(r);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const stop = async () => {
    if (!rec) return;
    const blob = await rec.stop();
    setRec(null);
    setLevel(0);
    await keep(blob);
  };
  stopRef.current = () => void stop();

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="card modal booth-modal" role="dialog" aria-modal="true" aria-label="The guest booth">
        <header className="modal-head">
          <Avatar id="quinn" size={40} />
          <div>
            <h2>You're the guest</h2>
            <p className="muted small">Nina and Max ask, you answer out loud. Your own voice goes into the episode between theirs.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Leave the booth" disabled={!!rec || !!busy} onClick={() => boothUi.leave()}>×</button>
        </header>
        <div className="modal-body booth">
          <label>
            <span>Your name on the show</span>
            <input value={s.name} maxLength={PODCAST_LIMITS.guestName} placeholder="e.g. Sam from Ember & Wick" onChange={(e) => boothUi.set({ name: e.target.value })} />
          </label>
          <ol className="booth-steps" aria-label="Questions">
            {s.questions.map((_, k) => (
              <li key={k}>
                <button type="button" className={k === i ? "on" : s.answers[k] ? "done" : ""} disabled={!!rec || !!busy} onClick={() => boothUi.set({ at: k })} aria-label={`Question ${k + 1}${s.answers[k] ? ", answered" : ""}`}>
                  {k + 1}
                </button>
              </li>
            ))}
          </ol>
          <div className="booth-q">
            <Avatar id={asker} size={34} />
            <div>
              <b>{asker === "nina" ? "Nina" : "Max"} asks</b>
              <p>{q}</p>
            </div>
          </div>
          <div className="booth-rec">
            {rec ? (
              <>
                <span className="booth-dot" aria-hidden="true" />
                <span className="booth-time">{clock(secs)} / {clock(PODCAST_LIMITS.guestSeconds)}</span>
                <span className="booth-level" aria-hidden="true"><i style={{ width: `${Math.round(level * 100)}%` }} /></span>
                <button type="button" className="btn" onClick={stop}>Stop</button>
              </>
            ) : busy ? (
              <span className="muted small">{busy}</span>
            ) : ans ? (
              <>
                <audio controls src={ans.url} />
                <span className="muted small">{clock(ans.seconds)}</span>
                <button type="button" className="btn small ghost" onClick={start}>Record it again</button>
              </>
            ) : (
              <>
                <button type="button" className="btn booth-go" onClick={start}>● Record your answer</button>
                <button type="button" className="btn small ghost" onClick={() => file.current?.click()}>Or pick a recording</button>
                <input ref={file} type="file" accept="audio/*,video/mp4,video/webm" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void keep(f); }} />
              </>
            )}
          </div>
          {err && <p className="notice error" role="alert">{err}</p>}
          <p className="muted small">Up to {PODCAST_LIMITS.guestSeconds} seconds an answer. Skip any question you'd rather not answer.</p>
          <div className="booth-nav">
            <button type="button" className="btn small ghost" disabled={i === 0 || !!rec || !!busy} onClick={() => boothUi.set({ at: i - 1 })}>Back</button>
            <button type="button" className="btn small ghost" disabled={i >= s.questions.length - 1 || !!rec || !!busy} onClick={() => boothUi.set({ at: i + 1 })}>{ans ? "Next question" : "Skip"}</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={s.consent} onChange={(e) => boothUi.set({ consent: e.target.checked })} />
            <span>My recorded voice, my name and what I say go into the public episode, its transcript and its feed. I won't name or describe other people without their OK.</span>
          </label>
          <div className="modal-actions">
            <button type="button" className="btn ghost" disabled={!!rec || !!busy} onClick={() => boothUi.leave()}>No guest this time</button>
            <button type="button" className="btn primary" disabled={given < 2 || !s.consent || !!rec || !!busy} onClick={() => boothUi.send()}>
              Send {given} answer{given === 1 ? "" : "s"} to the studio
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
