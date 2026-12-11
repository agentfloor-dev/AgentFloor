// Office Wrapped: your year in the office, card by card, with Jason reading it out. The cards play by themselves
// (tap the right side for the next one, the left side to go back, hold to pause), and the last one makes the
// share card.
import { useCallback, useEffect, useRef, useState } from "react";
import { TEAM, TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { tgIntent, xIntent } from "../../shared/rewards";
import { jasonLine, fmtDay, PERSONALITIES, toShare, WRAPPED_SHARE_TEXT, type WrappedCardId, type WrappedStats } from "../../shared/wrapped";
import { api, ApiFailure } from "../api";
import { portrait } from "../chatapp/portrait";
import { useProgress } from "../progress/progress";
import { BADGES } from "../progress/xp";
import { actions, useStore } from "../store";
import { useWrapped, wrappedUi } from "./wrapped";
import { makeWrappedCard } from "./wrappedcard";

const SECS = 5.5;

/** Which cards there are to play for these numbers. */
export function cardsFor(s: WrappedStats): WrappedCardId[] {
  if (s.empty) return ["hello", "you", "share"];
  const out: WrappedCardId[] = ["hello", "work"];
  if (s.top.length) out.push("favorite");
  if (s.desk) out.push("desk");
  if (s.met) out.push("team");
  if (s.streakBest > 1) out.push("streak");
  out.push("level", "you", "share");
  return out;
}

const COLOR: Record<WrappedCardId, string> = { hello: "#13203F", work: "#E8960C", favorite: "#BE185D", desk: "#1E40AF", team: "#0D9488", streak: "#DC2626", level: "#6D28D9", you: "#13203F", share: "#E8960C" };

export function WrappedPlayer() {
  const { open, stats, loading } = useWrapped();
  const [i, setI] = useState(0);
  const [t, setT] = useState(0);
  const [paused, setPaused] = useState(false);
  const raf = useRef(0);
  const cards = stats ? cardsFor(stats) : [];
  const last = cards.length - 1;
  const go = useCallback((n: number) => { setI(Math.max(0, Math.min(last, n))); setT(0); }, [last]);

  useEffect(() => {
    if (open) { setI(0); setT(0); setPaused(false); }
  }, [open]);
  // the clock: each card for SECS seconds, the last one stays
  useEffect(() => {
    if (!open || !stats || paused || i >= last) return;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = (now - prev) / 1000;
      prev = now;
      setT((x) => {
        const n = x + dt;
        if (n >= SECS) { setI((k) => Math.min(last, k + 1)); return 0; }
        return n;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [open, stats, paused, i, last]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") wrappedUi.close();
      else if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === " ") { e.preventDefault(); setPaused((p) => !p); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, i, go]);

  if (!open) return null;
  const card = cards[i];
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    const r = e.currentTarget.getBoundingClientRect();
    go(e.clientX - r.left < r.width / 3 ? i - 1 : i + 1);
  };
  return (
    <div className="wr-back" role="presentation" onClick={(e) => e.target === e.currentTarget && wrappedUi.close()}>
      <section className="wr-phone" role="dialog" aria-modal="true" aria-label={`Your ${stats?.year ?? ""} in the office`} style={{ background: card ? COLOR[card] : "#13203F" }}>
        <div className="wr-bars" aria-hidden="true">
          {cards.map((c, k) => (
            <i key={c}><b style={{ width: `${k < i ? 100 : k === i ? (i === last ? 100 : (t / SECS) * 100) : 0}%` }} /></i>
          ))}
        </div>
        <div className="wr-top">
          <span>AGENTFLOOR · {stats?.year ?? ""} WRAPPED</span>
          <button type="button" className="wr-x" aria-label="Close" onClick={wrappedUi.close}>×</button>
        </div>
        {loading || !stats ? (
          <div className="wr-body wr-loading">Counting up your year…</div>
        ) : (
          <div className="wr-body" key={card} onClick={tap} onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)}>
            <Card id={card} s={stats} />
            {card !== "share" && (
              <div className="wr-jason">
                <img src={portrait("jason", 44)} width={44} height={44} alt="" />
                <p><b>Jason</b> {jasonLine(card, stats)}</p>
              </div>
            )}
          </div>
        )}
        {stats && (
          <div className="wr-nav">
            <button type="button" className="wr-arrow" disabled={i === 0} aria-label="Back" onClick={() => go(i - 1)}>‹</button>
            <span className="wr-count">{i + 1} / {cards.length}</span>
            <button type="button" className="wr-arrow" disabled={i === last} aria-label="Next" onClick={() => go(i + 1)}>›</button>
          </div>
        )}
      </section>
    </div>
  );
}

const big = (n: number) => n.toLocaleString("en-US");
const face = (id: EmployeeId, px: number) => <img src={portrait(id, px)} width={px} height={px} alt="" />;

function Card({ id, s }: { id: WrappedCardId; s: WrappedStats }) {
  switch (id) {
    case "hello":
      return (
        <div className="wr-card wr-hello">
          <p className="wr-k">{s.nick ? `FOR ${s.nick.toUpperCase()}` : "FOR YOU"}</p>
          <h2>Your {s.year}<br /><em>in the office</em></h2>
          <div className="wr-faces">{TEAM.filter((e) => !e.custom).slice(0, 12).map((e) => <span key={e.id}>{face(e.id, 46)}</span>)}</div>
          <p className="wr-sub">{s.since ? `Since ${fmtDay(s.since)}.` : "From this browser."} Counted from what this browser keeps.</p>
        </div>
      );
    case "work": {
      const rows: [number, string][] = (
        [
          [s.counts.docs, "document"],
          [s.counts.data, "data job"],
          [s.counts.images, "image"],
          [s.counts.sites, "website"],
          [s.counts.apps, "app"],
          [s.games, "game"],
          [s.counts.minutes, "set of meeting notes"],
          [s.counts.translations, "translation"],
        ] as [number, string][]
      )
        .filter(([n]) => n > 0)
        .map(([n, l]) => [n, n === 1 ? l : l === "set of meeting notes" ? "sets of meeting notes" : `${l}s`] as [number, string]);
      return (
        <div className="wr-card">
          <p className="wr-k">WHAT YOU DID</p>
          <h2 className="wr-num">{big(s.counts.tasks)}</h2>
          <p className="wr-lead">{s.counts.tasks === 1 ? "task" : "tasks"} for the team</p>
          <ul className="wr-grid">
            {rows.slice(0, 6).map(([n, l], k) => (
              <li key={l} style={{ animationDelay: `${0.25 + k * 0.12}s` }}><b>{big(n)}</b><span>{l}</span></li>
            ))}
          </ul>
        </div>
      );
    }
    case "favorite": {
      const [a, ...rest] = s.top;
      const e = TEAM_BY_ID[a.id];
      return (
        <div className="wr-card wr-fav">
          <p className="wr-k">YOUR FAVORITE</p>
          <div className="wr-big-face">{face(a.id, 168)}</div>
          <h2>{e.name}</h2>
          <p className="wr-lead">{e.role}</p>
          <p className="wr-sub">{a.tasks} {a.tasks === 1 ? "task" : "tasks"} together</p>
          {rest.length > 0 && (
            <ul className="wr-runners">
              {rest.map((r, k) => <li key={r.id}><span className="wr-rank">{k + 2}</span>{face(r.id, 34)}<b>{TEAM_BY_ID[r.id].name}</b><em>{r.tasks}</em></li>)}
            </ul>
          )}
        </div>
      );
    }
    case "desk":
      return (
        <div className="wr-card">
          <p className="wr-k">YOUR CORNER</p>
          <div className="wr-floor">{s.desk!.floor}F</div>
          <h2>{cap(s.desk!.name)}</h2>
          <p className="wr-lead">{s.desk!.tasks} {s.desk!.tasks === 1 ? "task" : "tasks"} there</p>
          <p className="wr-sub">You worked on {s.floors} of 5 floors.</p>
        </div>
      );
    case "team":
      return <TeamCard s={s} />;
    case "streak": {
      const shown = Math.min(21, Math.max(s.streakBest, 7));
      return (
        <div className="wr-card">
          <p className="wr-k">YOUR BEST STREAK</p>
          <div className="wr-cal">{Array.from({ length: shown }, (_, d) => <i key={d} className={d < s.streakBest ? "on" : ""} style={{ animationDelay: `${0.2 + d * 0.05}s` }}>{d + 1}</i>)}</div>
          <h2 className="wr-num">{s.streakBest} days</h2>
          <p className="wr-lead">in a row</p>
          {s.weeksBest > 1 && <p className="wr-sub">And {s.weeksBest} weeks in a row.</p>}
        </div>
      );
    }
    case "level":
      return <LevelCard s={s} />;
    case "you": {
      const p = PERSONALITIES[s.personality];
      return (
        <div className="wr-card wr-you">
          <p className="wr-k">YOUR OFFICE SELF</p>
          <div className="wr-seal">{p.name.replace(/^The /, "").charAt(0)}</div>
          <h2>{p.name}</h2>
          <p className="wr-lead">{p.line}</p>
          <p className="wr-sub">Picked by code from what you did here.</p>
        </div>
      );
    }
    case "share":
      return <ShareCard s={s} />;
  }
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

function TeamCard({ s }: { s: WrappedStats }) {
  const met = new Set(useProgress.getState().p.employees);
  const all = TEAM.filter((e) => !e.custom);
  const shown = [...all.filter((e) => met.has(e.id)), ...all.filter((e) => !met.has(e.id))].slice(0, 30);
  return (
    <div className="wr-card">
      <p className="wr-k">THE TEAM</p>
      <div className="wr-crowd">{shown.map((e, k) => <span key={e.id} className={met.has(e.id) ? "on" : ""} style={{ animationDelay: `${0.1 + k * 0.03}s` }}>{face(e.id, 36)}</span>)}</div>
      <h2 className="wr-num">{s.met} of {s.teamSize}</h2>
      <p className="wr-lead">people you worked with</p>
    </div>
  );
}

function LevelCard({ s }: { s: WrappedStats }) {
  const earned = useProgress.getState().p.badges;
  const got = BADGES.filter((b) => earned[b.id]);
  return (
    <div className="wr-card">
      <p className="wr-k">YOUR LEVEL</p>
      <h2 className="wr-num">Level {s.level}</h2>
      <p className="wr-lead">{big(s.xp)} XP</p>
      {got.length > 0 && <ul className="wr-badges">{got.map((b, k) => <li key={b.id} style={{ animationDelay: `${0.2 + k * 0.1}s` }}><span>{b.emoji}</span>{b.name}</li>)}</ul>}
      {!got.length && <p className="wr-sub">No badges yet. The first one is one task away.</p>}
    </div>
  );
}

function ShareCard({ s }: { s: WrappedStats }) {
  const visitorId = useStore((x) => x.visitorId);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  if (s.empty)
    return (
      <div className="wr-card">
        <p className="wr-k">NEXT YEAR STARTS NOW</p>
        <h2>Your year is still empty</h2>
        <p className="wr-lead">Give the team a task and come back: the cards fill up as you work.</p>
        <div className="wr-actions"><button type="button" className="wr-btn" onClick={wrappedUi.close}>Give the team a task</button><a className="wr-btn ghost" href="/wrapped" target="_blank" rel="noopener">The office's {s.year}</a></div>
      </div>
    );
  const make = async () => {
    setBusy(true);
    setErr("");
    try {
      const og = await makeWrappedCard(s, s.nick);
      if (!og) throw new Error("The card picture couldn't be drawn in this browser.");
      const res = await api.cardWrapped({ visitorId, stats: toShare(s), og });
      setUrl(res.url);
    } catch (e) {
      setErr(e instanceof ApiFailure || e instanceof Error ? e.message : "Couldn't make the card just now.");
    } finally {
      setBusy(false);
    }
  };
  const copy = () => void navigator.clipboard.writeText(url).then(() => actions.toast("Link copied."), () => actions.toast("Select the link and copy it."));
  return (
    <div className="wr-card wr-share">
      <p className="wr-k">THAT'S A WRAP</p>
      <h2>Thanks for {s.year}</h2>
      <p className="wr-lead">{PERSONALITIES[s.personality].name} · {big(s.counts.tasks)} tasks · {s.met} of the team</p>
      {!url ? (
        <div className="wr-actions">
          <button type="button" className="wr-btn" disabled={busy} onClick={() => void make()}>{busy ? "Making your card…" : "Make my share card"}</button>
          <a className="wr-btn ghost" href="/wrapped" target="_blank" rel="noopener">The office's {s.year}</a>
        </div>
      ) : (
        <div className="wr-actions">
          <a className="wr-btn" href={xIntent(WRAPPED_SHARE_TEXT(s.year), url)} target="_blank" rel="noopener">Post on X</a>
          <a className="wr-btn ghost" href={tgIntent(WRAPPED_SHARE_TEXT(s.year), url)} target="_blank" rel="noopener">Telegram</a>
          <button type="button" className="wr-btn ghost" onClick={copy}>Copy link</button>
          <a className="wr-btn ghost" href={url} target="_blank" rel="noopener">Open the card</a>
        </div>
      )}
      {err && <p className="wr-err">{err}</p>}
      <p className="wr-sub">The card shows the numbers above, your favorite employee and your streak. {s.nick ? "" : "Join the leaderboard to put your nickname on it. "}Making it again updates the same link.</p>
    </div>
  );
}
