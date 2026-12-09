// agentfloor.works/weekly: the Office Weekly (a recap every Monday at 00:00 UTC), the Employee of the
// Week vote and the vote for a second office pet. ?week=YYYY-MM-DD opens an older issue.
import { useCallback, useEffect, useMemo, useState } from "react";
import { PET_KINDS, type EotwRes, type PetKind, type PetPoll, type PetRes, type WeeklyIssue, type WeeklyRes } from "../../shared/weekly";
import { TEAM, type EmployeeId } from "../../shared/team";
import { api, ApiFailure, getVisitorId } from "../api";
import { portrait } from "../chatapp/portrait";
import { drawPet, type OfficePet } from "../office/pet";
import { PageTop } from "./PageTop";
import "./ledger.css";

const msg = (err: unknown) => (err instanceof ApiFailure ? err.message : "Something went wrong. Please try again.");
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const fmt = (s: string, o: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" }) => d(s).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const span = (from: string, to: string) => `${fmt(from)} to ${fmt(new Date(d(to).getTime() - 86400_000).toISOString().slice(0, 10))}`;
const n = (v: number) => v.toLocaleString("en-US");
type Live = WeeklyRes["live"];

export function WeeklyApp() {
  const visitorId = useMemo(() => getVisitorId(), []);
  const [data, setData] = useState<WeeklyRes | null>(null);
  const [old, setOld] = useState<WeeklyIssue | null>(null);
  const [error, setError] = useState(false);
  const asked = new URLSearchParams(location.search).get("week");
  useEffect(() => {
    document.title = "The Office Weekly · AgentFloor";
    api.weekly().then(setData, () => setError(true));
    if (asked && /^\d{4}-\d{2}-\d{2}$/.test(asked)) api.weeklyIssue(asked).then(setOld, () => setOld(null));
  }, [asked]);
  const issue = old ?? data?.latest ?? null;

  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main">
        <div className="wk-mast">
          <span>Every Monday · 00:00 UTC</span>
          <h1>The Office Weekly</h1>
          <span>{issue ? `No. ${issue.number} · ${span(issue.week, issue.to)}` : "The office newsletter"}</span>
        </div>
        {error && <p className="ledger-note">The Weekly couldn't load just now.</p>}
        {!data && !error && <p className="ledger-note">Loading…</p>}
        {issue && <Issue issue={issue} />}
        {data && !issue && (
          <section>
            <h2>The first issue comes out {new Date(data.nextAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</h2>
            <p className="ledger-sub">Every Monday at 00:00 UTC the office looks back on the week: the jobs the team did, the Employee of the Week, the leaderboard, the best moment on the floor and a note from Jason.</p>
          </section>
        )}

        <EotwVote visitorId={visitorId} />
        <PetVote visitorId={visitorId} />

        {data && <SoFar live={data.live} nextAt={data.nextAt} />}

        {data && data.archive.length > 1 && (
          <section aria-labelledby="arch-h">
            <h2 id="arch-h">Past issues</h2>
            <ul className="wk-archive">
              {data.archive.map((a) => (
                <li key={a.week}>
                  <a href={`/weekly?week=${a.week}`}>
                    No. {a.number} · week of {fmt(a.week, { month: "short", day: "numeric", year: "numeric" })}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="ledger-foot">Votes are kept with a code made from your browser's visitor id, nothing else. One vote per person per poll; you can change it until the poll closes.</p>
      </main>
    </div>
  );
}

function Issue({ issue }: { issue: WeeklyIssue }) {
  return (
    <section className="wk-issue" aria-label={`Issue ${issue.number}`}>
      <div className="wk-note">
        <img src={portrait("jason", 56)} width={56} height={56} alt="" />
        <p>
          <b>From Jason:</b> {issue.intro}
        </p>
      </div>
      {issue.contest && (
        <div className="wk-contest">
          <span className="wk-contest-trophy" aria-hidden="true">
            🏆
          </span>
          <p>
            <b>The Holiday Build Contest winner:</b> “{issue.contest.title}” by {issue.contest.nick}, with {n(issue.contest.votes)} {issue.contest.votes === 1 ? "vote" : "votes"}. Jason named it live
            at the year-end party. <a href="/contest">See all the entries</a>
          </p>
        </div>
      )}
      <div className="wk-cols">
        <div className="wk-box wk-star">
          <h3>Employee of the Week</h3>
          {issue.eotw ? (
            <div className="wk-eotw">
              <img src={portrait(issue.eotw.id as EmployeeId, 72)} width={72} height={72} alt="" />
              <div>
                <b>{issue.eotw.name}</b>
                <span>{issue.eotw.role}</span>
                <span className="muted">
                  {n(issue.eotw.votes)} {issue.eotw.votes === 1 ? "vote" : "votes"} · a trophy on their desk all week
                </span>
              </div>
            </div>
          ) : (
            <p className="ledger-sub">Nobody voted this week. Vote below for next week's!</p>
          )}
        </div>
        <div className="wk-box">
          <h3>Job of the week</h3>
          {issue.topJob ? (
            <p>
              <a href={`/work/${issue.topJob.slug}`}>{issue.topJob.title}</a>
              <span className="muted"> · {n(issue.topJob.votes)} votes</span>
            </p>
          ) : (
            <p className="ledger-sub">No jobs done this week.</p>
          )}
          {issue.moment && (
            <>
              <h3>Moment of the week</h3>
              <p>
                {issue.moment.title}, {new Date(issue.moment.at).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} at{" "}
                {new Date(issue.moment.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })} UTC
              </p>
            </>
          )}
        </div>
      </div>
      <Totals t={issue.totals} />
      {issue.jobs.length > 0 && (
        <>
          <h3>What the team did from the jobs board</h3>
          <ol className="wk-jobs">
            {issue.jobs.map((j) => (
              <li key={j.id}>
                <a href={`/work/${j.slug}`}>{j.title}</a>
                <span className="muted">
                  {" "}
                  · {n(j.votes)} votes{j.team.length ? ` · ${j.team.slice(0, 3).join(", ")}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <div className="wk-cols">
        {issue.board.length > 0 && (
          <div className="wk-box">
            <h3>Top of the leaderboard</h3>
            <ol className="wk-board">
              {issue.board.map((b) => (
                <li key={b.nick}>
                  <b>{b.rank}.</b> {b.nick} <span className="muted">{n(b.points)} pts</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {issue.events.length > 0 && (
          <div className="wk-box">
            <h3>On the floor</h3>
            <ul className="wk-events">
              {issue.events.slice(0, 6).map((e) => (
                <li key={e.id}>
                  {e.title}: <b>{e.count}</b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="jobs-actions">
        <button type="button" className="btn small" onClick={() => void shareCard(issue)}>
          Download the share card
        </button>
      </div>
    </section>
  );
}

function Totals({ t }: { t: WeeklyIssue["totals"] }) {
  const tiles: [string, number][] = [
    ["visitors", t.visitors],
    ["tasks", t.tasks],
    ["websites", t.sites],
    ["kits", t.kits],
    ["images", t.images],
    ["meetings", t.meetings],
    ["chats", t.chats],
  ];
  return (
    <div className="ledger-tiles">
      {tiles.map(([label, v]) => (
        <div key={label} className={`ledger-tile ${v ? "" : "zero"}`}>
          <b>{n(v)}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

function SoFar({ live, nextAt }: { live: Live; nextAt: number }) {
  const left = Math.max(0, nextAt - Date.now());
  const days = Math.floor(left / 86400_000), hours = Math.floor((left % 86400_000) / 3600_000);
  return (
    <section aria-labelledby="sofar-h">
      <h2 id="sofar-h">This week so far</h2>
      <p className="ledger-sub">
        {span(live.week, live.to)}. The next issue comes out in {days ? `${days}d ` : ""}
        {hours}h.
      </p>
      <Totals t={live.totals} />
      {live.jobs.length > 0 && (
        <ol className="wk-jobs">
          {live.jobs.slice(0, 5).map((j) => (
            <li key={j.id}>
              <a href={`/work/${j.slug}`}>{j.title}</a>
              <span className="muted"> · {n(j.votes)} votes</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// ---- Employee of the Week ----

function EotwVote({ visitorId }: { visitorId: string }) {
  const [data, setData] = useState<EotwRes | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.eotw(visitorId).then(setData, () => undefined), [visitorId]);
  useEffect(() => void load(), [load]);
  const vote = async (id: EmployeeId) => {
    setBusy(true);
    setErr(null);
    try {
      await api.voteEotw(visitorId, id);
      await load();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  };
  const term = q.trim().toLowerCase();
  const people = TEAM.filter((e) => !term || e.name.toLowerCase().includes(term) || e.role.toLowerCase().includes(term));
  return (
    <section aria-labelledby="eotw-h">
      <h2 id="eotw-h">Vote for the Employee of the Week</h2>
      <p className="ledger-sub">
        Who did great work this week? The winner gets a trophy on their desk and a spot on the lobby screen all next week.{" "}
        {data ? `Voting for ${span(data.week.from, data.week.to)} (UTC).` : ""}
      </p>
      {data && data.winner && (
        <p className="wk-last">
          Last week: <b>{data.winner.name}</b> ({data.winner.role}) with {n(data.winner.votes)} {data.winner.votes === 1 ? "vote" : "votes"}.
        </p>
      )}
      {data && data.top.length > 0 && (
        <ol className="wk-standings">
          {data.top.slice(0, 5).map((s, i) => (
            <li key={s.id}>
              <span className="lb-rank">{i + 1}</span>
              <img src={portrait(s.id, 32)} width={32} height={32} alt="" />
              <span className="lb-nick">{s.name}</span>
              <b className="lb-points">{n(s.votes)}</b>
            </li>
          ))}
        </ol>
      )}
      <input className="wk-search" type="search" placeholder={`Search the team (${TEAM.length} people)`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the team" />
      {err && <p className="jobs-err">{err}</p>}
      <ul className="wk-people">
        {people.map((e) => (
          <li key={e.id}>
            <button type="button" className={data?.mine === e.id ? "on" : ""} disabled={busy} onClick={() => void vote(e.id)} aria-pressed={data?.mine === e.id}>
              <img src={portrait(e.id, 44)} width={44} height={44} alt="" loading="lazy" />
              <b>{e.name}</b>
              <span>{e.role}</span>
              {data?.mine === e.id && <em>Your vote</em>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- the second office pet ----

function PetPic({ kind, size = 96 }: { kind: PetKind; size?: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const dpr = 2, k = size / 30;
    const c = document.createElement("canvas");
    c.width = size * dpr;
    c.height = size * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr * k, 0, 0, dpr * k, (size * dpr) / 2, size * dpr * 0.82);
    const pet = { x: 0, y: 0, dir: 1, mode: "sit", walkPhase: 0, kind } as unknown as OfficePet;
    drawPet(g, pet, 0.3);
    setSrc(c.toDataURL());
  }, [kind, size]);
  return src ? <img src={src} width={size} height={size} alt="" /> : <span style={{ width: size, height: size, display: "inline-block" }} />;
}

function Poll({ poll, kind, onVote, busy, open }: { poll: PetPoll; kind?: PetKind; onVote: (id: string) => void; busy: boolean; open: boolean }) {
  return (
    <ul className="wk-poll">
      {poll.options.map((o) => {
        const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
        return (
          <li key={o.id}>
            <button type="button" className={poll.mine === o.id ? "on" : ""} disabled={busy || !open} onClick={() => onVote(o.id)} aria-pressed={poll.mine === o.id}>
              {!kind && PET_KINDS.some((p) => p.id === o.id) && <PetPic kind={o.id as PetKind} size={72} />}
              <b>{o.label}</b>
              <span className="wk-bar">
                <span style={{ width: `${pct}%` }} />
              </span>
              <span className="muted">
                {n(o.votes)} {o.votes === 1 ? "vote" : "votes"}
                {poll.mine === o.id ? " · your vote" : ""}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function PetVote({ visitorId }: { visitorId: string }) {
  const [data, setData] = useState<PetRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.pet(visitorId).then(setData, () => undefined), [visitorId]);
  useEffect(() => void load(), [load]);
  if (!data) return null;
  const vote = async (poll: "kind" | "name", choice: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api.votePet(visitorId, poll, choice);
      await load();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  };
  const kindLabel = (k: string | null) => PET_KINDS.find((p) => p.id === k)?.label.replace(/^A /, "") ?? "pet";
  return (
    <section aria-labelledby="pet-h">
      <h2 id="pet-h">{data.pet ? `Meet ${data.pet.name}, the office ${kindLabel(data.pet.kind)}` : "A second office pet"}</h2>
      {data.pet ? (
        <div className="wk-pet">
          <PetPic kind={data.pet.kind} size={120} />
          <p className="ledger-sub">
            You picked it, you named it. {data.pet.name} moved in on {fmt(data.dates.arrives)} and wanders floor 1 with Biscuit. <a href="/office">Go say hi</a>.
          </p>
        </div>
      ) : (
        <p className="ledger-sub">
          Biscuit is getting a friend, and you decide who. Vote for the kind of pet until {fmt(data.dates.kindUntil)}, then for its name from {fmt(data.dates.nameFrom)} to{" "}
          {fmt(data.dates.nameUntil)}. It moves in on {fmt(data.dates.arrives)}.
        </p>
      )}
      {err && <p className="jobs-err">{err}</p>}
      {!data.pet && (
        <>
          <h3 className="wk-h3">{data.phase === "kind" ? "What should it be?" : `It's ${kindLabel(data.kind.winner).replace(/^./, (c) => c.toLowerCase())}! The kind vote is closed.`}</h3>
          <Poll poll={data.kind} onVote={(id) => void vote("kind", id)} busy={busy} open={data.phase === "kind"} />
          {data.name && (
            <>
              <h3 className="wk-h3">What should we call it?</h3>
              <Poll poll={data.name} kind={data.kind.winner as PetKind} onVote={(id) => void vote("name", id)} busy={busy} open={data.phase === "name"} />
            </>
          )}
        </>
      )}
    </section>
  );
}

// ---- the share card ----

async function shareCard(issue: WeeklyIssue) {
  await document.fonts.ready;
  const W = 1200, H = 675;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#FBF8F1";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#0F172A";
  g.textBaseline = "alphabetic";
  g.font = '700 22px Inter, sans-serif';
  g.fillText(`NO. ${issue.number}  ·  ${span(issue.week, issue.to).toUpperCase()}`, 60, 70);
  g.textAlign = "right";
  g.fillText("AGENTFLOOR.WORKS/WEEKLY", W - 60, 70);
  g.textAlign = "left";
  g.font = '700 84px "Space Grotesk", Inter, sans-serif';
  g.fillText("The Office Weekly", 60, 165);
  g.fillRect(60, 190, W - 120, 5);
  g.fillRect(60, 201, W - 120, 2);
  // Employee of the Week
  if (issue.eotw) {
    const img = new Image();
    img.src = portrait(issue.eotw.id as EmployeeId, 150);
    await img.decode().catch(() => undefined);
    g.drawImage(img, 60, 240, 150, 150);
    g.font = '800 18px Inter, sans-serif';
    g.fillStyle = "#B45309";
    g.fillText("EMPLOYEE OF THE WEEK", 236, 272);
    g.fillStyle = "#0F172A";
    g.font = '700 52px "Space Grotesk", Inter, sans-serif';
    g.fillText(issue.eotw.name, 236, 330);
    g.font = '500 24px Inter, sans-serif';
    g.fillStyle = "#475569";
    g.fillText(issue.eotw.role, 236, 368);
  }
  // the numbers
  const tiles: [string, number][] = [
    ["jobs done", issue.jobs.length],
    ["tasks", issue.totals.tasks],
    ["visitors", issue.totals.visitors],
    ["websites", issue.totals.sites],
  ];
  tiles.forEach(([label, v], i) => {
    const x = 700 + (i % 2) * 230, y = 260 + Math.floor(i / 2) * 120;
    g.fillStyle = "#0F172A";
    g.font = '700 56px "Space Grotesk", Inter, sans-serif';
    g.fillText(n(v), x, y + 50);
    g.fillStyle = "#64748B";
    g.font = '600 20px Inter, sans-serif';
    g.fillText(label, x, y + 82);
  });
  // job of the week
  g.fillStyle = "#0F172A";
  g.fillRect(60, 450, W - 120, 2);
  g.font = '800 18px Inter, sans-serif';
  g.fillStyle = "#B91C1C";
  g.fillText("JOB OF THE WEEK", 60, 492);
  g.fillStyle = "#0F172A";
  g.font = '700 38px "Space Grotesk", Inter, sans-serif';
  const title = issue.topJob?.title ?? "A quiet week on the jobs board";
  g.fillText(title.length > 52 ? `${title.slice(0, 51)}…` : title, 60, 540);
  g.font = '500 22px Inter, sans-serif';
  g.fillStyle = "#475569";
  const note = issue.intro.length > 120 ? `${issue.intro.slice(0, 119).replace(/\s+\S*$/, "")}…` : issue.intro;
  g.fillText(note, 60, 600);
  g.font = '700 22px "Space Grotesk", Inter, sans-serif';
  g.fillStyle = "#2F5BEA";
  g.fillText("AgentFloor", 60, 645);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = `office-weekly-${issue.number}.png`;
  a.click();
}
