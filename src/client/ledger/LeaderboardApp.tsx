// agentfloor.works/leaderboard: the most active people in the office this week (opt-in, nicknames only).
import { useCallback, useEffect, useMemo, useState } from "react";
import { NICK, PICKED_POINTS, POINTS, type LeaderboardRes } from "../../shared/community";
import { PRIZE_LABEL, REWARDS } from "../../shared/rewards";
import { api, ApiFailure, getVisitorId } from "../api";
import { PageTop } from "./PageTop";
import "./ledger.css";

const msg = (err: unknown) => (err instanceof ApiFailure ? err.message : "Something went wrong. Please try again.");
const span = (from: string, to: string) => {
  const f = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const last = new Date(new Date(`${to}T00:00:00Z`).getTime() - 86400_000).toISOString().slice(0, 10);
  return `${f(from)} to ${f(last)}`;
};

export function LeaderboardApp() {
  const visitorId = useMemo(() => getVisitorId(), []);
  const [data, setData] = useState<LeaderboardRes | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    api.leaderboard(visitorId).then(
      (d) => (setData(d), setError(false)),
      () => setError(true),
    );
  }, [visitorId]);
  useEffect(() => {
    document.title = "Leaderboard · AgentFloor";
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main">
        <h1>This week on the floor</h1>
        <p className="ledger-lead">
          The most active people in the office this week{data ? ` (${span(data.week.from, data.week.to)}, UTC)` : ""}. It's opt-in: only people who picked a nickname are on it, and only the nickname and points are shown.
        </p>

        <JoinBox visitorId={visitorId} me={data?.me ?? null} loaded={!!data} onChange={load} />

        <section aria-labelledby="board-h">
          <h2 id="board-h">The board</h2>
          {error && <p className="ledger-note">The leaderboard couldn't load just now.</p>}
          {!data && !error && <p className="ledger-note">Loading…</p>}
          {data && data.rows.length === 0 && <p className="ledger-sub">Nobody has points yet this week. Join, then give the team a task.</p>}
          {data && data.rows.length > 0 && (
            <ol className="lb-list">
              {data.rows.map((r) => (
                <li key={r.nick} className={`${r.rank <= 3 ? `top top${r.rank}` : ""} ${data.me?.nick === r.nick ? "me" : ""}`}>
                  <span className="lb-rank">{r.rank}</span>
                  <span className="lb-nick">
                    {r.nick}
                    {r.holder && <span className="lb-holder" title="A verified $AGFL holder">Holder</span>}
                    {r.winner && (
                      <a className="lb-winner" href="/contest" title="Won the Holiday Build Contest">
                        🏆 Contest winner
                      </a>
                    )}
                    {r.prize && (
                      <span className="lb-prize" title={`Finished ${PRIZE_LABEL[r.prize]} last week: double limits this week`}>
                        {["", "🥇", "🥈", "🥉"][r.prize]} Last week's {PRIZE_LABEL[r.prize]}
                      </span>
                    )}
                    {r.streak && (
                      <span className="lb-streak" title={`Used the office ${r.streak} days in a row`}>
                        🔥 {r.streak}-day streak
                      </span>
                    )}
                    {data.me?.nick === r.nick && <span className="lb-you">you</span>}
                  </span>
                  <b className="lb-points">{r.points.toLocaleString("en-US")}</b>
                </li>
              ))}
            </ol>
          )}
          {data && <p className="ledger-sub">{data.players.toLocaleString("en-US")} {data.players === 1 ? "person has" : "people have"} joined. It starts over every Monday at 00:00 UTC.</p>}
        </section>

        {data && data.lastWeek.length > 0 && (
          <section aria-labelledby="last-h">
            <h2 id="last-h">Last week's top</h2>
            <ol className="lb-list small">
              {data.lastWeek.map((r) => (
                <li key={r.nick} className={`top top${r.rank}`}>
                  <span className="lb-rank">{r.rank}</span>
                  <span className="lb-nick">
                    {r.nick}
                    {r.holder && <span className="lb-holder">Holder</span>}
                  </span>
                  <b className="lb-points">{r.points.toLocaleString("en-US")}</b>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section aria-labelledby="points-h">
          <h2 id="points-h">How points work</h2>
          <p className="ledger-sub">Everything you do in the office counts, and each one is already capped by the daily limits, so there's no way to farm it.</p>
          <ul className="lb-points-list">
            {POINTS.map((p) => (
              <li key={p.kind}>
                <span>{p.label}</span>
                <b>{p.points}</b>
              </li>
            ))}
            <li>
              <span>
                The team does a job you posted on the <a href="/jobs">jobs board</a>
              </span>
              <b>{PICKED_POINTS}</b>
            </li>
            <li>
              <span>Someone opens a share card you posted (one a day from each network, {REWARDS.viewsPerDay} a day count)</span>
              <b>{REWARDS.viewPoints}</b>
            </li>
            <li>
              <span>Every {REWARDS.streakDays} days in a row you use the office (your streak)</span>
              <b>{REWARDS.streakPoints}</b>
            </li>
            <li>
              <span>A week you use the office on {REWARDS.weekDays} of its days (your weekly streak: more for each week in a row)</span>
              <b>
                {REWARDS.weekPoints}–{REWARDS.weekPoints * REWARDS.weekMaxTimes}
              </b>
            </li>
            <li>
              <span>Someone you invited gives the team their first task ({REWARDS.refPerDay} a day count)</span>
              <b>{REWARDS.refPoints}</b>
            </li>
          </ul>
        </section>

        <section aria-labelledby="prizes-h">
          <h2 id="prizes-h">Weekly prizes</h2>
          <p className="ledger-sub">
            When the week ends on Monday at 00:00 UTC, the top {REWARDS.prizePlaces} get a prize for the whole next week: double limits on tasks, images and the studios, a medal next to their name here,
            and two pieces of decor only top-three finishers can place in their office (the winner's podium and a gold tree, theirs to keep). A streak of {REWARDS.streakDays} days or more shows a 🔥 badge next to your name.
          </p>
        </section>
        <p className="ledger-foot">Your nickname is kept with a code made from your browser's visitor id, nothing else. Leave any time and it's deleted, also from past weeks' top lists.</p>
      </main>
    </div>
  );
}

function JoinBox({ visitorId, me, loaded, onChange }: { visitorId: string; me: LeaderboardRes["me"]; loaded: boolean; onChange: () => void }) {
  const [nick, setNick] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const join = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.joinBoard(visitorId, nick.trim());
      setEditing(false);
      setNick("");
      onChange();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  };
  if (!loaded) return null;
  if (me && !editing) {
    return (
      <section className="lb-me">
        <div>
          <span className="ledger-sub">You're on the board as</span>
          <b className="lb-me-nick">{me.nick}</b>
        </div>
        <div className="lb-me-stats">
          <span>
            <b>{me.points.toLocaleString("en-US")}</b> points
          </span>
          <span>{me.rank ? <><b>#{me.rank}</b> this week</> : "No points yet this week"}</span>
        </div>
        <div className="jobs-actions">
          <button type="button" className="btn small" onClick={() => (setEditing(true), setNick(me.nick))}>
            Change nickname
          </button>
          <button type="button" className="btn small" onClick={() => void api.leaveBoard(visitorId).then(onChange, (e) => setErr(msg(e)))}>
            Leave the leaderboard
          </button>
        </div>
        {err && <p className="jobs-err">{err}</p>}
      </section>
    );
  }
  return (
    <section aria-labelledby="join-h">
      <h2 id="join-h">{me ? "Change your nickname" : "Join the leaderboard"}</h2>
      <p className="ledger-sub">Pick a nickname ({NICK.min} to {NICK.max} letters or numbers). It's also how your jobs on the jobs board are signed. Don't use your real name.</p>
      <div className="jobs-form-row join">
        <input value={nick} maxLength={NICK.max} placeholder="pixelfox" onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === "Enter" && nick.trim().length >= NICK.min && void join()} aria-label="Nickname" />
        <button type="button" className="btn primary small" disabled={busy || nick.trim().length < NICK.min} onClick={() => void join()}>
          {me ? "Save" : "Join"}
        </button>
        {me && (
          <button type="button" className="btn small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        )}
      </div>
      {err && <p className="jobs-err">{err}</p>}
    </section>
  );
}
