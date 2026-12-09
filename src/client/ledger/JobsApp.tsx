// agentfloor.works/jobs: the jobs board. Anyone posts a job, everyone votes, and every day the team does
// the most-voted ones; the finished work is published here (agentfloor.works/jobs/<id>).
import { useCallback, useEffect, useMemo, useState } from "react";
import { JOB_LIMITS, type Job, type JobsRes, type JobWithResult } from "../../shared/community";
import { workSlug } from "../../shared/weekly";
import { api, ApiFailure, getVisitorId, ownerToken } from "../api";
import { renderMarkdown } from "../markdown";
import { PageTop } from "./PageTop";
import "./ledger.css";

const ago = (ms: number) => {
  const m = Math.max(1, Math.round((Date.now() - ms) / 60_000));
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
};
const until = (ms: number) => {
  const m = Math.max(1, Math.round((ms - Date.now()) / 60_000));
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  return `in ${h}h ${m % 60}m`;
};
const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const msg = (err: unknown) => (err instanceof ApiFailure ? err.message : "Something went wrong. Please try again.");
const idFromPath = () => /^\/jobs\/([A-Za-z0-9_-]{4,40})\/?$/.exec(location.pathname)?.[1] ?? null;
const officeLink = (j: Job) => `/office?task=${encodeURIComponent(`${j.title}${j.details ? `\n\n${j.details}` : ""}`.slice(0, 3800))}&from=jobs`;

export function JobsApp() {
  const visitorId = useMemo(() => getVisitorId(), []);
  const [data, setData] = useState<JobsRes | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<"open" | "done">("open");
  const [open, setOpen] = useState<string | null>(idFromPath());
  const [nick, setNick] = useState<string | null | undefined>(undefined);
  const owner = !!ownerToken();

  const load = useCallback(() => {
    api.jobs(visitorId).then(
      (d) => (setData(d), setError(false)),
      () => setError(true),
    );
  }, [visitorId]);
  useEffect(() => {
    load();
    api.leaderboard(visitorId).then((l) => setNick(l.me?.nick ?? null), () => setNick(null));
    const t = window.setInterval(load, 60_000);
    const pop = () => setOpen(idFromPath());
    window.addEventListener("popstate", pop);
    return () => (window.clearInterval(t), window.removeEventListener("popstate", pop));
  }, [load, visitorId]);
  useEffect(() => {
    document.title = open ? "A job · AgentFloor" : "Jobs board · AgentFloor";
  }, [open]);

  const go = (id: string | null) => {
    history.pushState(null, "", id ? `/jobs/${id}` : "/jobs");
    setOpen(id);
    window.scrollTo(0, 0);
  };

  if (open) return <JobPage id={open} onBack={() => go(null)} />;

  const working = data?.open.find((j) => j.status === "working");
  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main">
        <h1>The jobs board</h1>
        <p className="ledger-lead">
          Post work you'd like done and vote for what the team takes next. Every day from {JOB_LIMITS.startHourUtc}:00 UTC, the team does the {data?.today.perDay ?? JOB_LIMITS.perDay} most-voted jobs, and the finished work goes up here for everyone to read and take further.
        </p>
        {data && (
          <p className="jobs-today" role="status">
            {working ? (
              <>
                <span className="jobs-live" /> The team is working on <b>{working.title}</b> right now.
              </>
            ) : data.today.picked >= data.today.perDay ? (
              <>Today's {data.today.perDay} jobs are done. The next ones start {until(data.today.startsAt)}.</>
            ) : new Date().getUTCHours() < JOB_LIMITS.startHourUtc ? (
              <>The team starts on today's jobs {until(data.today.startsAt)}. A job needs {JOB_LIMITS.minVotes} votes to be picked.</>
            ) : (
              <>
                {data.today.picked} of {data.today.perDay} done today. The team takes the next most-voted job with {JOB_LIMITS.minVotes} or more votes.
              </>
            )}
          </p>
        )}

        <PostBox visitorId={visitorId} nick={nick} onPosted={load} />

        <section aria-label="Jobs">
          <div className="jobs-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "open"} className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>
              Open{data ? ` (${data.open.length})` : ""}
            </button>
            <button type="button" role="tab" aria-selected={tab === "done"} className={tab === "done" ? "on" : ""} onClick={() => setTab("done")}>
              Done{data ? ` (${data.done.length})` : ""}
            </button>
          </div>
          {error && <p className="ledger-note">The board couldn't load just now.</p>}
          {!data && !error && <p className="ledger-note">Loading…</p>}
          {data && tab === "open" && (data.open.length ? <ul className="jobs-list">{data.open.map((j) => <OpenJob key={j.id} j={j} visitorId={visitorId} owner={owner} onChange={load} />)}</ul> : <p className="ledger-sub">No open jobs yet. Be the first to post one.</p>)}
          {data && tab === "done" && (data.done.length ? <ul className="jobs-list">{data.done.map((j) => <DoneJob key={j.id} j={j} onOpen={() => go(j.id)} />)}</ul> : <p className="ledger-sub">Nothing done yet. The team starts once a job has {JOB_LIMITS.minVotes} votes.</p>)}
        </section>
        <p className="ledger-foot">
          Text only, no links, and every job is checked before it goes up. Jobs and results are public; don't put personal details in them. Anyone can report a job, and three reports take it down. See who's most active this week on the <a href="/leaderboard">leaderboard</a>.
        </p>
      </main>
    </div>
  );
}

function PostBox({ visitorId, nick, onPosted }: { visitorId: string; nick: string | null | undefined; onPosted: () => void }) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // from a case study's "Post one like it" (/jobs?like=<id>): start from that job
  useEffect(() => {
    const like = new URLSearchParams(location.search).get("like");
    if (!like || !/^[A-Za-z0-9_-]{4,40}$/.test(like)) return;
    api.job(like).then(
      (j) => {
        setDetails(`Something like the case study "${j.title}", but for: `.slice(0, JOB_LIMITS.details));
        setNote({ ok: true, text: "Started from a case study. Write your job in one line above and say what it's for below." });
        document.getElementById("post-h")?.scrollIntoView({ behavior: "smooth" });
      },
      () => undefined,
    );
  }, []);
  const submit = async () => {
    setBusy(true);
    setNote(null);
    try {
      await api.postJob({ visitorId, title: title.trim(), details: details.trim() });
      setTitle("");
      setDetails("");
      setNote({ ok: true, text: "It's on the board. Your vote is already on it: share it so others vote too." });
      onPosted();
    } catch (err) {
      setNote({ ok: false, text: msg(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="post-h">
      <h2 id="post-h">Post a job</h2>
      <p className="ledger-sub">What should the team do? Research, a plan, copy for a website, a week of posts, a pitch, ideas for a logo. Two a day.</p>
      <div className="jobs-form">
        <input value={title} maxLength={JOB_LIMITS.title} placeholder="A week of posts for a small bakery" onChange={(e) => setTitle(e.target.value)} aria-label="The job, in one line" />
        <textarea value={details} maxLength={JOB_LIMITS.details} rows={3} placeholder="Details the team should know (optional): who it's for, the tone, what to include" onChange={(e) => setDetails(e.target.value)} aria-label="Details" />
        <div className="jobs-form-row">
          <span className="ledger-sub">
            {nick ? (
              <>
                Shown as <b>{nick}</b>.
              </>
            ) : (
              <>
                Shown as “a visitor”. <a href="/leaderboard">Pick a nickname</a> to show yours.
              </>
            )}
          </span>
          <button type="button" className="btn primary small" disabled={busy || title.trim().length < 8} onClick={() => void submit()}>
            {busy ? "Checking…" : "Post the job"}
          </button>
        </div>
        {note && <p className={note.ok ? "jobs-ok" : "jobs-err"}>{note.text}</p>}
      </div>
    </section>
  );
}

function OpenJob({ j, visitorId, owner, onChange }: { j: Job; visitorId: string; owner: boolean; onChange: () => void }) {
  const [votes, setVotes] = useState(j.votes);
  const [voted, setVoted] = useState(!!j.voted);
  const [err, setErr] = useState<string | null>(null);
  const [reported, setReported] = useState(false);
  useEffect(() => (setVotes(j.votes), setVoted(!!j.voted)), [j.votes, j.voted]);
  const vote = async () => {
    setErr(null);
    try {
      const r = await api.voteJob(j.id, visitorId);
      setVotes(r.votes);
      setVoted(r.voted);
    } catch (e) {
      setErr(msg(e));
    }
  };
  const working = j.status === "working";
  return (
    <li className={`jobs-card ${working ? "working" : ""}`}>
      <button type="button" className={`jobs-vote ${voted ? "on" : ""}`} disabled={working} aria-pressed={voted} aria-label={voted ? `Take back your vote (${votes} votes)` : `Vote (${votes} votes)`} onClick={() => void vote()}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M12 4 L20 14 H15 V20 H9 V14 H4 Z" fill="currentColor" />
        </svg>
        <b>{votes}</b>
      </button>
      <div className="jobs-body">
        <b className="jobs-title">{j.title}</b>
        {j.details && <p>{j.details}</p>}
        <div className="jobs-meta">
          {working && <span className="jobs-chip live">The team is on it</span>}
          <span>
            by {j.by ?? "a visitor"} · {ago(j.createdAt)}
          </span>
          {j.mine && !working && (
            <button type="button" className="linkish" onClick={() => void api.deleteJob(j.id, visitorId).then(onChange, (e) => setErr(msg(e)))}>
              Take it down
            </button>
          )}
          {!j.mine && (
            <button type="button" className="linkish" disabled={reported} onClick={() => void api.reportJob(j.id).then(() => setReported(true), (e) => setErr(msg(e)))}>
              {reported ? "Reported" : "Report"}
            </button>
          )}
          {owner && !working && (
            <button type="button" className="linkish" onClick={() => void api.runJobNow(j.id).then(() => window.setTimeout(onChange, 1500), (e) => setErr(msg(e)))}>
              Run now (owner)
            </button>
          )}
        </div>
        {err && <p className="jobs-err">{err}</p>}
      </div>
    </li>
  );
}

function DoneJob({ j, onOpen }: { j: Job; onOpen: () => void }) {
  return (
    <li className="jobs-card done">
      <span className="jobs-done-mark" aria-hidden="true">
        ✓
      </span>
      <div className="jobs-body">
        <b className="jobs-title">{j.title}</b>
        <div className="jobs-meta">
          <span>
            {j.votes} votes · done {j.doneAt ? day(j.doneAt) : ""} by {j.team.join(", ") || "the team"}
          </span>
        </div>
        <div className="jobs-actions">
          <a
            className="btn small primary"
            href={`/jobs/${j.id}`}
            onClick={(e) => {
              e.preventDefault();
              onOpen();
            }}
          >
            Read the result
          </a>
          <a className="btn small" href={officeLink(j)}>
            Take it further in your office
          </a>
          <a className="btn small" href={`/work/${workSlug(j.title, j.id)}`}>
            Case study page
          </a>
        </div>
      </div>
    </li>
  );
}

function JobPage({ id, onBack }: { id: string; onBack: () => void }) {
  const [job, setJob] = useState<JobWithResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api.job(id).then(setJob, (e) => setError(msg(e)));
  }, [id]);
  useEffect(() => {
    if (job) document.title = `${job.title} · Jobs board · AgentFloor`;
  }, [job]);
  const html = useMemo(() => (job?.result ? renderMarkdown(job.result) : ""), [job]);
  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main">
        <p>
          <a
            href="/jobs"
            onClick={(e) => {
              e.preventDefault();
              onBack();
            }}
          >
            ← The jobs board
          </a>
        </p>
        {error && <p className="ledger-note">{error}</p>}
        {!job && !error && <p className="ledger-note">Loading…</p>}
        {job && (
          <>
            <h1>{job.title}</h1>
            <p className="ledger-sub">
              Posted by {job.by ?? "a visitor"} · {job.votes} votes
              {job.status === "done" && job.doneAt ? ` · done ${day(job.doneAt)} by ${job.team.join(", ") || "the team"}` : ""}
            </p>
            {job.details && <p className="ledger-lead jobs-details">{job.details}</p>}
            {job.status === "done" && job.result ? (
              <section>
                <div className="jobs-actions top">
                  <a className="btn small primary" href={officeLink(job)}>
                    Take it further in your office
                  </a>
                  <a className="btn small" href={`/work/${workSlug(job.title, job.id)}`}>
                    Case study page
                  </a>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => void navigator.clipboard.writeText(location.href).then(() => (setCopied(true), window.setTimeout(() => setCopied(false), 1500)), () => undefined)}
                  >
                    {copied ? "Link copied" : "Copy link"}
                  </button>
                </div>
                <div className="jobs-result markdown" dangerouslySetInnerHTML={{ __html: html }} />
                <p className="ledger-foot">Written by AI employees at AgentFloor from a public request. Check anything important before you use it.</p>
              </section>
            ) : (
              <section>
                <p>{job.status === "working" ? "The team is working on it right now. Check back in a few minutes." : "This job is still open. Vote for it on the board so the team picks it."}</p>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
