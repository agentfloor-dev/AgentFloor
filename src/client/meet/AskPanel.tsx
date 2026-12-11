// "Ask a question" on a leader's stage: a short answer in their own voice (one chat from today's allowance). Answers
// that help others stay here on their world, most helpful first; visitors mark them helpful or report them.
import { useEffect, useState } from "react";
import { ASK_LIMITS, type AskItem } from "../../shared/frontdesk";
import { TEAM_BY_ID } from "../../shared/team";
import { api, ApiFailure } from "../api";
import { hit } from "../hits";
import { useStore } from "../store";
import type { Leader } from "./leaders";

const QUESTIONS: Record<string, string> = {
  jason: "How do you decide who works on a task?",
  ada: "What makes a first app easy to use?",
  marcus: "What should I do the week before a launch?",
  owen: "How do I write a product page that sells?",
  dante: "How do you pick colours for a poster?",
  viktor: "How can I tell if a token contract is risky?",
  nora: "What's a good first agent to build?",
  milo: "What makes a tiny game fun?",
  iris: "How do I reply to an angry customer?",
  evelyn: "How much should I keep aside for taxes as a freelancer?",
  audrey: "How do I write a job post people finish reading?",
  simone: "What should every freelance contract have?",
  quinn: "How do I start a podcast people keep listening to?",
};
const voted = new Set<string>();

/** One answer read out loud at a time, in the leader's own voice (the same words come from the cache). */
let playing: { key: string; audio: HTMLAudioElement; url: string } | null = null;
function stopPlaying() {
  if (!playing) return;
  playing.audio.pause();
  URL.revokeObjectURL(playing.url);
  playing = null;
}
function Listen({ who, text, k }: { who: string; text: string; k: string }) {
  const [st, setSt] = useState<"idle" | "loading" | "on">(() => (playing?.key === k ? "on" : "idle"));
  useEffect(() => () => {
    if (playing?.key === k) stopPlaying();
  }, [k]);
  const go = async () => {
    if (st !== "idle") {
      if (playing?.key === k) stopPlaying();
      setSt("idle");
      return;
    }
    stopPlaying();
    setSt("loading");
    try {
      const blob = await api.speak({ visitorId: useStore.getState().visitorId, text: text.slice(0, 1200), voice: who });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      playing = { key: k, audio, url };
      audio.onended = () => {
        if (playing?.key === k) stopPlaying();
        setSt("idle");
      };
      // don't wait on play(): some browsers only settle it when the sound ends
      audio.play().catch(() => {
        if (playing?.key === k) stopPlaying();
        setSt("idle");
      });
      setSt("on");
      hit("listen");
    } catch {
      setSt("idle");
    }
  };
  return (
    <button type="button" className={`mt-listen ${st}`} onClick={() => void go()} aria-label={st === "on" ? "Stop" : "Listen to the answer"}>
      <i aria-hidden="true">{st === "on" ? "■" : st === "loading" ? "…" : "▶"}</i>
      {st === "on" ? "Stop" : "Listen"}
    </button>
  );
}

export function AskPanel({ L }: { L: Leader }) {
  const name = TEAM_BY_ID[L.id].name;
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mine, setMine] = useState<{ q: string; a: string; shown: boolean } | null>(null);
  const [list, setList] = useState<AskItem[] | null>(null);
  const [, bump] = useState(0);

  useEffect(() => {
    let live = true;
    api
      .asks(L.id)
      .then((r) => live && setList(r.asks))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [L.id]);

  const ask = async () => {
    const text = q.trim();
    if (text.length < 5 || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await api.ask({ visitorId: useStore.getState().visitorId, leader: L.id, question: text });
      hit("ask");
      setMine({ q: text, a: r.answer, shown: r.public });
      setQ("");
      if (r.id) voted.add(`${r.id}:helpful`); // your own answer: no voting it up
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const vote = (id: string, kind: "helpful" | "report") => {
    const k = `${id}:${kind}`;
    if (voted.has(k)) return;
    voted.add(k);
    void api.askVote(id, kind).catch(() => {});
    if (kind === "helpful") setList((l) => l?.map((x) => (x.id === id ? { ...x, helpful: x.helpful + 1 } : x)) ?? l);
    else setList((l) => l?.filter((x) => x.id !== id) ?? l);
    bump((n) => n + 1);
  };

  return (
    <>
      <form
        className="mt-stage-form"
        onSubmit={(ev) => {
          ev.preventDefault();
          void ask();
        }}
      >
        <textarea value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={`e.g. ${QUESTIONS[L.id] ?? "What do you work on?"}`} rows={2} maxLength={ASK_LIMITS.question} aria-label={`Your question for ${name}`} />
        <div className="mt-stage-foot">
          <button type="submit" className="mt-btn" disabled={busy || q.trim().length < 5}>
            {busy ? `${name} is thinking…` : `Ask ${name}`}
          </button>
          <span className="mt-sub">Uses one free chat</span>
        </div>
      </form>
      {error && <p className="mt-stage-err">{error}</p>}
      <div className="mt-asks mt-scroll">
        {mine && (
          <div className="mt-ask mine">
            <p className="mt-ask-q">{mine.q}</p>
            <p className="mt-ask-a">
              <b>{name.toUpperCase()}</b>
              {mine.a}
            </p>
            <div className="mt-ask-votes">
              <Listen who={L.id} text={mine.a} k={`mine:${mine.q}`} />
            </div>
            <p className="mt-ask-note">{mine.shown ? `This one helps others, so it stays on ${name}'s page (without your name).` : "Just for you: this one isn't kept."}</p>
          </div>
        )}
        {list && list.length > 0 && <p className="mt-no mt-asks-head">ASKED BEFORE</p>}
        {list?.map((x) => (
          <div className="mt-ask" key={x.id}>
            <p className="mt-ask-q">{x.question}</p>
            <p className="mt-ask-a">
              <b>{name.toUpperCase()}</b>
              {x.answer}
            </p>
            <div className="mt-ask-votes">
              <Listen who={L.id} text={x.answer} k={x.id} />
              <button type="button" className={voted.has(`${x.id}:helpful`) ? "on" : ""} onClick={() => vote(x.id, "helpful")}>
                Helpful{x.helpful ? ` · ${x.helpful}` : ""}
              </button>
              <button type="button" className="rep" onClick={() => vote(x.id, "report")}>
                Report
              </button>
            </div>
          </div>
        ))}
        {list && list.length === 0 && !mine && <p className="mt-sub">No questions kept yet. The best answers stay here for everyone.</p>}
      </div>
    </>
  );
}
