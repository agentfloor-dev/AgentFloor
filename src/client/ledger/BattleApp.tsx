// agentfloor.works/battle: this week's Team Battle. One brief, two employees' answers side by side, one vote each
// (you can move it); the counts show once you've voted. Last week's battle and its winner underneath.
import { useEffect, useState } from "react";
import type { BattleRes, BattleSide, Side } from "../../shared/battle";
import { api, ApiFailure, getVisitorId } from "../api";
import { Avatar } from "../components/bits";
import { PageTop } from "./PageTop";
import "./ledger.css";

const left = (ms: number) => {
  const h = Math.max(0, Math.round((ms - Date.now()) / 3600_000));
  return h >= 48 ? `${Math.round(h / 24)} days` : `${h} hours`;
};
const pct = (n: number, all: number) => (all ? Math.round((n / all) * 100) : 0);

function Answer({ s, side, mine, votes, busy, onVote, winner }: { s: BattleSide; side: Side; mine: Side | null; votes: { a: number; b: number } | null; busy?: boolean; onVote?: () => void; winner?: boolean }) {
  const all = votes ? votes.a + votes.b : 0;
  return (
    <article className={`tb-side ${mine === side ? "mine" : ""} ${winner ? "won" : ""}`}>
      <header>
        <Avatar id={s.who} size={52} />
        <span>
          <b>{s.name}</b>
          <em>{s.role}</em>
        </span>
        {winner && <span className="tb-crown">Winner</span>}
      </header>
      <p className="tb-text">{s.text}</p>
      {votes && (
        <div className="tb-bar" aria-label={`${pct(votes[side], all)}% of the votes`}>
          <i style={{ width: `${pct(votes[side], all)}%` }} />
          <span>
            {pct(votes[side], all)}% · {votes[side]} {votes[side] === 1 ? "vote" : "votes"}
          </span>
        </div>
      )}
      {onVote && (
        <button type="button" className={`btn small ${mine === side ? "primary" : ""}`} disabled={busy || mine === side} onClick={onVote}>
          {mine === side ? `✓ Your vote` : mine ? `Move my vote to ${s.name}` : `Vote for ${s.name}`}
        </button>
      )}
    </article>
  );
}

export function BattleApp() {
  const [visitorId] = useState(() => getVisitorId());
  const [res, setRes] = useState<BattleRes | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    document.title = "Team Battle · AgentFloor";
    let stop = false;
    let timer = 0;
    const load = () =>
      api.battle(visitorId).then(
        (r) => {
          if (stop) return;
          setRes(r);
          setError(false);
          if (!r.battle) timer = window.setTimeout(load, 8000);
        },
        () => !stop && setError(true),
      );
    void load();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [visitorId]);

  const vote = async (side: Side) => {
    setBusy(true);
    setNote("");
    try {
      const r = await api.battleVote(visitorId, side);
      setRes((x) => (x ? { ...x, mine: r.mine, votes: r.votes } : x));
    } catch (err) {
      setNote(err instanceof ApiFailure ? err.message : "That vote didn't go through. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const b = res?.battle;
  const last = res?.last;
  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main tb-main">
        <p className="ct-kicker tb-kicker">⚔️ EVERY WEEK</p>
        <h1>Team Battle</h1>
        <p className="ledger-lead">Two employees get the same brief and answer it their own way. You pick the winner. A new battle every Monday.</p>
        {error && <p className="ledger-note">The battle couldn't load just now.</p>}
        {res && !b && <p className="ledger-note">This week's two are still writing. One moment…</p>}
        {b && (
          <section aria-labelledby="tb-h">
            <h2 id="tb-h" className="tb-brief">
              <small>THIS WEEK'S BRIEF</small>
              {b.brief}
            </h2>
            <div className="tb-pair">
              <Answer s={b.a} side="a" mine={res!.mine} votes={res!.votes} busy={busy} onVote={() => void vote("a")} />
              <span className="tb-vs" aria-hidden="true">
                VS
              </span>
              <Answer s={b.b} side="b" mine={res!.mine} votes={res!.votes} busy={busy} onVote={() => void vote("b")} />
            </div>
            {note && <p className="ledger-note">{note}</p>}
            <p className="ledger-sub">
              {res!.mine ? "Thanks for voting. You can move your vote until the battle ends." : "Vote to see how it's going."} Voting ends in {left(res!.closesAt)} (Monday, 00:00 UTC). One vote each. The answers are
              written by AI, in each employee's voice.
            </p>
            <div className="result-actions">
              <a className="btn small" href={`https://x.com/intent/post?text=${encodeURIComponent(`${b.a.name} or ${b.b.name}? This week's Team Battle at AgentFloor: "${b.brief}"`)}&url=${encodeURIComponent(`${location.origin}/battle`)}`} target="_blank" rel="noopener">
                Share on X
              </a>
            </div>
          </section>
        )}
        {last && (
          <section aria-labelledby="last-h" className="tb-last">
            <h2 id="last-h">
              Last week: {last.winner ? `${last[last.winner].name} won` : last.votes.a + last.votes.b ? "a tie" : "no votes"}
            </h2>
            <p className="ledger-sub">“{last.brief}”</p>
            <div className="tb-pair">
              <Answer s={last.a} side="a" mine={null} votes={last.votes} winner={last.winner === "a"} />
              <span className="tb-vs" aria-hidden="true">
                VS
              </span>
              <Answer s={last.b} side="b" mine={null} votes={last.votes} winner={last.winner === "b"} />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
