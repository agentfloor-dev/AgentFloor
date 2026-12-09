import { useEffect, useRef, useState } from "react";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { Avatar } from "../components/bits";
import { callUi, useCall } from "./call";

const STATUS: Record<string, string> = {
  idle: "Dialling…",
  ringing: "Ringing…",
  line: "On the line",
  listening: "Listening… let go when you're done",
  hearing: "Hearing you…",
  thinking: "Thinking…",
  talking: "Talking",
};
const QUICK: EmployeeId[] = ["jason", "pablo", "ravi", "hana"];

/** The call: who's on the line, what was said, and the button you hold to talk. */
export function CallPanel() {
  const { open, status, who, lines, incoming } = useCall();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [lines.length]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && callUi.hangUp();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  if (incoming && !open) {
    const e = TEAM_BY_ID[incoming.who];
    return (
      <section className="card call-incoming" role="alertdialog" aria-label={`${e.name} is calling`}>
        <span className="call-ring" aria-hidden="true"><Avatar id={incoming.who} size={44} /></span>
        <div>
          <b>{e.name} is calling back</b>
          <span className="muted small">{incoming.kind}: {incoming.title}</span>
        </div>
        <button type="button" className="btn small ghost" onClick={callUi.later}>Later</button>
        <button type="button" className="btn small call-answer" onClick={() => void callUi.answer()}>📞 Answer</button>
      </section>
    );
  }
  if (!open) return null;
  const e = who ? TEAM_BY_ID[who] : null;
  const busy = status === "ringing" || status === "hearing" || status === "thinking" || status === "idle";
  const holding = status === "listening";
  return (
    <section className="card call-panel" role="dialog" aria-label={e ? `On a call with ${e.name}` : "Calling the office"}>
      <header className="call-head">
        {who ? <span className={status === "ringing" ? "call-ring" : status === "talking" ? "call-talk" : ""}><Avatar id={who} size={42} /></span> : <span className="call-dot" />}
        <div>
          <b>{e ? e.name : "The office"}</b>
          <span className="muted small">{e?.role ? `${e.role} · ` : ""}{STATUS[status]}</span>
        </div>
        <button type="button" className="btn small call-hang" onClick={callUi.hangUp}>Hang up</button>
      </header>
      <ol className="call-lines" ref={list} aria-live="polite">
        {lines.map((l, i) => (
          <li key={i} className={l.who === "you" ? "you" : ""}>
            <b>{l.who === "you" ? "You" : TEAM_BY_ID[l.who].name}</b>
            <span>{l.text}</span>
          </li>
        ))}
        {!lines.length && <li className="muted small">The phone is ringing…</li>}
      </ol>
      {who === "rosa" && lines.length <= 1 && (
        <div className="call-quick">
          <span className="muted small">Or ask for:</span>
          {QUICK.map((id) => (
            <button key={id} type="button" className="chip" disabled={busy} onClick={() => callUi.typed(`${TEAM_BY_ID[id].name}, please.`)}>{TEAM_BY_ID[id].name}</button>
          ))}
        </div>
      )}
      {typing ? (
        <form
          className="call-type"
          onSubmit={(ev) => {
            ev.preventDefault();
            callUi.typed(text);
            setText("");
          }}
        >
          <input autoFocus value={text} maxLength={600} onChange={(ev) => setText(ev.target.value)} placeholder={e ? `Say something to ${e.name}…` : "Say something…"} aria-label="What you'd say" />
          <button type="submit" className="btn small primary" disabled={busy || !text.trim()}>Say it</button>
          <button type="button" className="link-btn small" onClick={() => setTyping(false)}>Talk instead</button>
        </form>
      ) : (
        <div className="call-talkrow">
          <button
            type="button"
            className={`call-hold ${holding ? "on" : ""}`}
            disabled={busy}
            onPointerDown={(ev) => {
              ev.currentTarget.setPointerCapture?.(ev.pointerId);
              void callUi.start();
            }}
            onPointerUp={() => callUi.stop()}
            onPointerCancel={() => callUi.stop(true)}
            onKeyDown={(ev) => {
              if ((ev.key === " " || ev.key === "Enter") && !ev.repeat) {
                ev.preventDefault();
                void callUi.start();
              }
            }}
            onKeyUp={(ev) => (ev.key === " " || ev.key === "Enter") && callUi.stop()}
          >
            {holding ? "Listening… let go to send" : "Hold to talk"}
          </button>
          <button type="button" className="link-btn small" onClick={() => setTyping(true)}>Type instead</button>
        </div>
      )}
      <p className="muted small call-note">Say a name to reach someone. Ask for work and they'll call you back when it's done. Your voice is turned into text and not kept.</p>
    </section>
  );
}
