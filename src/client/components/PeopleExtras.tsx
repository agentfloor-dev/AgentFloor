// People Desk's kit: eight tools. The job post (copy it, or download a one-file job page), the interview kit and
// scorecard (Excel), CV screening (CVs read in the browser with names and contacts taken out, scored by Julian
// against the scorecard, totals worked out here), the offer letter with a form for its blanks (PDF and Word),
// the onboarding plan with week one in a calendar (.ics), the handbook, the review forms, and "Ask HR".
// Level 2 (PeopleLevelUp.tsx): the job page people apply on, panel scorecards, the offer signed online, the
// welcome page and the hiring pack.
import { Fragment, useMemo, useState } from "react";
import { icsCalendar } from "../../shared/commerce";
import {
  candidateId,
  fallbackScorecard,
  fillPlaceholders,
  interviewMarkdown,
  jobMarkdown,
  jobPageHtml,
  onboardingMarkdown,
  PEOPLE_LIMITS,
  placeholdersOf,
  redactCv,
  reviewsMarkdown,
  weekEvents,
  type Candidate,
} from "../../shared/people";
import { api, ApiFailure } from "../api";
import { documentText, readAttachment } from "../docs/attach";
import { tablesToXlsx } from "../docs/workbook";
import { downloadPdf, downloadWord } from "../export/branded";
import { markdownToPlainText, renderMarkdown } from "../markdown";

function Markdown({ text }: { text: string }) {
  return <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}
import { downloadBlob } from "../meeting/docx";
import { HiringPackTab, JobPageTab, OfferSign, PanelTab, savePeople, WelcomeTab } from "./PeopleLevelUp";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type People = Extract<ResultExtra, { kind: "people" }>;
const TABS = ["Job post", "Job page", "Interview", "CVs", "Panel", "Offer", "Onboarding", "Welcome", "Handbook", "Reviews", "Ask HR", "Hiring pack"] as const;
const NEW_TABS: Tab[] = ["Job page", "Panel", "Offer", "Welcome", "Hiring pack"];
type Tab = (typeof TABS)[number];

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "people";
const missing = (what: string) => <p className="muted small fin-empty">{what} didn't come through in this kit. Ask People Desk for a new kit to get it.</p>;

export function PeopleExtras({ r, ex }: { r: Result; ex: People }) {
  const [tab, setTab] = useState<Tab>("Job post");
  return (
    <div className="doc-extras finance-extras people-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "CVs" && ex.kit.candidates.length > 0 && <i className="ppl-count">{ex.kit.candidates.length}</i>}
            {t === "Job page" && !!ex.kit.jobPage?.track?.count && <i className="ppl-count">{ex.kit.jobPage.track.count}</i>}
            {NEW_TABS.includes(t) && <span className="fin2-new">L2</span>}
          </button>
        ))}
      </div>
      {tab === "Job post" && <JobPost r={r} ex={ex} />}
      {tab === "Job page" && <JobPageTab r={r} ex={ex} />}
      {tab === "Interview" && <Interview ex={ex} />}
      {tab === "CVs" && <Cvs r={r} ex={ex} />}
      {tab === "Panel" && <PanelTab r={r} ex={ex} />}
      {tab === "Offer" && <Offer r={r} ex={ex} />}
      {tab === "Onboarding" && <OnboardingTab ex={ex} />}
      {tab === "Welcome" && <WelcomeTab r={r} ex={ex} />}
      {tab === "Handbook" && <Handbook r={r} ex={ex} />}
      {tab === "Reviews" && <ReviewsTab r={r} ex={ex} />}
      {tab === "Ask HR" && <AskHr ex={ex} />}
      {tab === "Hiring pack" && <HiringPackTab ex={ex} />}
    </div>
  );
}

function JobPost({ ex }: { r: Result; ex: People }) {
  const j = ex.kit.job;
  if (!j) return missing("The job post");
  const md = jobMarkdown(j);
  const plain = markdownToPlainText(md);
  return (
    <section>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void copy(plain, "Job post copied.")}>Copy the post</button>
        <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([jobPageHtml(j, ex.kit.business)], { type: "text/html" }), `${slugOf(j.title)}-job.html`)}>Job page (.html)</button>
      </div>
      <p className="muted small">The job page is one file: put it on your site as it is, or paste the text into a job board. Fill in every [placeholder] first.</p>
      <div className="ppl-card"><Markdown text={md} /></div>
    </section>
  );
}

function Interview({ ex }: { ex: People }) {
  const k = ex.kit.interview;
  if (!k) return missing("The interview kit");
  const xlsx = async () => {
    const blob = await tablesToXlsx([
      { title: "Scorecard", columns: ["Criterion", "Weight", "1–2", "3", "5", "Score (1–5)", "Notes"], rows: k.scorecard.map((c) => [c.criterion, c.weight, c.poor, c.good, c.great, null, null]) },
      { title: "Questions", columns: ["Stage", "Minutes", "Question", "Listen for", "Notes"], rows: k.stages.flatMap((s) => s.questions.map((q) => [s.name, s.minutes, q.q, q.lookFor, null])) },
    ]);
    downloadBlob(blob, `${slugOf(ex.kit.role)}-interview-kit.xlsx`);
  };
  return (
    <section>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void xlsx()}>Scorecard and questions (.xlsx)</button>
      </div>
      <p className="muted small">Ask everyone the same questions, and score each criterion on its own right after the interview, before you talk it over.</p>
      <div className="ppl-card"><Markdown text={interviewMarkdown(k)} /></div>
    </section>
  );
}

function Cvs({ r, ex }: { r: Result; ex: People }) {
  const running = useStore((s) => s.running);
  const [queue, setQueue] = useState<Candidate[]>([]);
  const [reading, setReading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const card = ex.kit.interview?.scorecard.length ? ex.kit.interview.scorecard : fallbackScorecard(ex.kit.job);
  const all = ex.kit.candidates;
  const used = all.length + queue.length;
  const ended = !ex.token || (ex.tokenExp ?? 0) < Date.now();
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setReading(true);
    const next: Candidate[] = [];
    for (const f of [...files]) {
      if (used + next.length >= PEOPLE_LIMITS.cvs) {
        actions.toast(`Up to ${PEOPLE_LIMITS.cvs} CVs per kit.`);
        break;
      }
      try {
        let raw = "";
        if (/\.(txt|md)$/i.test(f.name)) raw = await f.text();
        else {
          const a = await readAttachment(f);
          if (a.kind !== "doc") throw new Error("Use a PDF, Word (.docx) or text file for a CV.");
          raw = documentText(a);
        }
        const { text, removed } = redactCv(raw);
        if (text.length < 40) throw new Error(`${f.name} has almost no text (a scanned CV can't be read yet).`);
        next.push({ id: candidateId(used + next.length), file: f.name, text, removed });
      } catch (err) {
        actions.toast((err as Error).message || `${f.name} couldn't be read.`);
      }
    }
    setQueue((q) => [...q, ...next]);
    setReading(false);
  };
  const screen = () => {
    const batch = queue;
    setQueue([]);
    void services.docs?.peopleScreen(r.id, batch);
  };
  const xlsx = async () => {
    const blob = await tablesToXlsx([
      {
        title: "Candidates",
        columns: ["Rank", "Candidate", "File", "Score /100", ...card.map((c) => `${c.criterion} (×${c.weight})`), "Summary", "Strengths", "Gaps", "Ask them"],
        rows: all.map((c, i) => [i + 1, c.id, c.file, c.total ?? null, ...card.map((k) => c.scores?.[k.criterion] ?? null), c.summary ?? "", (c.strengths ?? []).join("; "), (c.gaps ?? []).join("; "), (c.ask ?? []).join(" / ")]),
      },
    ]);
    downloadBlob(blob, `${slugOf(ex.kit.role)}-candidates.xlsx`);
  };
  return (
    <section>
      <p className="muted small">
        Drop up to {PEOPLE_LIMITS.cvs} CVs (PDF, Word or text). They're read here, in your browser, and the name, email, phone, links, address and date of birth are taken out before Julian sees them: he scores <b>Candidate A</b>, not a person. The score out of 100 is worked out here from the scorecard ({card.map((c) => `${c.criterion} ×${c.weight}`).join(", ")}). Use it to choose who to call, not to decide.
      </p>
      <div className="fin-bar">
        <label className="btn small">
          {reading ? "Reading…" : "Add CVs"}
          <input type="file" accept=".pdf,.docx,.txt,.md" multiple hidden disabled={reading || ended} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
        </label>
        <button type="button" className="btn small primary" disabled={!queue.length || running || ended} onClick={screen}>
          {running ? "Julian is busy…" : `Screen ${queue.length || ""} CV${queue.length === 1 ? "" : "s"}`.replace("  ", " ")}
        </button>
        {all.some((c) => c.total != null) && <button type="button" className="btn small" onClick={() => void xlsx()}>Ranking (.xlsx)</button>}
      </div>
      {ended && <p className="muted small">This kit's session has ended, so it can't screen more CVs. Ask People Desk for a new kit.</p>}
      {queue.length > 0 && (
        <ul className="ppl-queue">
          {queue.map((c) => (
            <li key={c.id}>
              <b>Candidate {c.id}</b> · {c.file} · <span className="pos">{c.removed} personal detail{c.removed === 1 ? "" : "s"} taken out</span>
              <button type="button" className="btn small" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "Hide" : "What Julian sees"}</button>
              {open === c.id && <pre className="ppl-cv">{c.text}</pre>}
            </li>
          ))}
        </ul>
      )}
      {all.length > 0 && (
        <table className="fin-table ppl-rank">
          <thead><tr><th>#</th><th>Candidate</th><th>File (only you see this)</th><th className="num">Score</th><th>Summary</th><th /></tr></thead>
          <tbody>
            {all.map((c, i) => (
              <Fragment key={c.id}>
                <tr>
                  <td className="muted">{i + 1}</td>
                  <td><b>{c.id}</b></td>
                  <td>{c.file}</td>
                  <td className="num"><b className={c.total == null ? "muted" : c.total >= 60 ? "pos" : ""}>{c.total ?? "–"}</b></td>
                  <td>{c.summary || <span className="muted">Not scored</span>}</td>
                  <td><button type="button" className="btn small" onClick={() => setOpen(open === `r${c.id}` ? null : `r${c.id}`)}>{open === `r${c.id}` ? "Hide" : "Details"}</button></td>
                </tr>
                {open === `r${c.id}` && (
                  <tr className="ppl-detail">
                    <td colSpan={6}>
                      {c.scores && <p className="small">{card.map((k) => `${k.criterion}: ${c.scores?.[k.criterion] ?? "–"}/5`).join(" · ")}</p>}
                      {!!c.strengths?.length && <p className="small"><b>Strengths:</b> {c.strengths.join("; ")}</p>}
                      {!!c.gaps?.length && <p className="small"><b>Gaps:</b> {c.gaps.join("; ")}</p>}
                      {!!c.ask?.length && <p className="small"><b>Ask them:</b> {c.ask.join(" / ")}</p>}
                      <details><summary className="small">What Julian saw ({c.removed} personal details taken out)</summary><pre className="ppl-cv">{c.text}</pre></details>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Offer({ r, ex }: { r: Result; ex: People }) {
  const o = ex.kit.offer;
  const keys = useMemo(() => (o ? placeholdersOf(`${o.subject}\n${o.body}`) : []), [o]);
  const vals = ex.kit.offerVals ?? {};
  const setVals = (f: (v: Record<string, string>) => Record<string, string>) => savePeople(r.id, (k) => ({ offerVals: f(k.offerVals ?? {}) }));
  if (!o) return missing("The offer letter");
  const body = fillPlaceholders(o.body, vals);
  const subject = fillPlaceholders(o.subject, vals);
  const left = placeholdersOf(body).length;
  const doc = { ...r, title: subject || "Offer letter", markdown: `# ${subject || "Offer letter"}\n\n${body}` };
  return (
    <section>
      <p className="muted small">Fill in the blanks and the letter updates. Nothing here is sent anywhere unless you send it for signing below.</p>
      <div className="fin-form ppl-form">
        {keys.map((k) => (
          <label key={k}>{k} <input value={vals[k] ?? ""} maxLength={120} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} placeholder={`[${k}]`} /></label>
        ))}
      </div>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void downloadPdf(doc)}>PDF</button>
        <button type="button" className="btn small" onClick={() => void downloadWord(doc)}>Word</button>
        <button type="button" className="btn small" onClick={() => void copy(`${subject}\n\n${body}`, "Offer letter copied.")}>Copy</button>
        {left > 0 && <span className="muted small">{left} blank{left === 1 ? "" : "s"} left</span>}
      </div>
      <div className="ppl-card ppl-letter"><Markdown text={body} /></div>
      {o.lawyerNotes.length > 0 && (
        <div className="ppl-note">
          <b>Before you send it, have a local employment lawyer check:</b>
          <ul>{o.lawyerNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
      <OfferSign r={r} ex={ex} subject={subject} body={body} />
    </section>
  );
}

function OnboardingTab({ ex }: { ex: People }) {
  const o = ex.kit.onboarding;
  const [start, setStart] = useState(() => {
    const d = new Date(Date.now() + 14 * 86_400_000);
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [done, setDone] = useState<Record<string, boolean>>({});
  if (!o) return missing("The onboarding plan");
  const ics = () => {
    const ev = weekEvents(o, start, ex.kit.role);
    if (!ev.length) return actions.toast("Pick a start date first.");
    downloadBlob(new Blob([icsCalendar(ev)], { type: "text/calendar" }), `${slugOf(ex.kit.role)}-onboarding.ics`);
  };
  const tick = (k: string) => setDone((d) => ({ ...d, [k]: !d[k] }));
  const all = [...o.before.map((_, i) => `b${i}`), ...o.week.flatMap((d) => d.items.map((_, i) => `d${d.day}-${i}`))];
  const n = all.filter((k) => done[k]).length;
  return (
    <section>
      <div className="fin-bar">
        <label className="small">Start date <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <button type="button" className="btn small primary" onClick={ics}>Week one + check-ins (.ics)</button>
        <span className="muted small">{n}/{all.length} ticked</span>
      </div>
      <p className="muted small">The calendar has one event per working day of week one, then the 30, 60 and 90-day check-ins.</p>
      {o.before.length > 0 && (
        <div className="ppl-card">
          <h4>Before day one</h4>
          <ul className="ppl-checks">{o.before.map((x, i) => <li key={x}><label><input type="checkbox" checked={!!done[`b${i}`]} onChange={() => tick(`b${i}`)} /> {x}</label></li>)}</ul>
        </div>
      )}
      <div className="ppl-week">
        {o.week.map((d) => (
          <div key={d.day} className="ppl-card">
            <h4>Day {d.day}{d.title ? `: ${d.title}` : ""}</h4>
            <ul className="ppl-checks">{d.items.map((x, i) => <li key={x}><label><input type="checkbox" checked={!!done[`d${d.day}-${i}`]} onChange={() => tick(`d${d.day}-${i}`)} /> {x}</label></li>)}</ul>
          </div>
        ))}
      </div>
      <div className="ppl-card"><Markdown text={onboardingMarkdown({ ...o, before: [], week: [] })} /></div>
    </section>
  );
}

function Handbook({ r, ex }: { r: Result; ex: People }) {
  if (!ex.kit.handbook) return missing("The handbook");
  const doc = { ...r, title: `${ex.kit.business}: team handbook`, markdown: `# Team handbook\n\n${ex.kit.handbook}` };
  return (
    <section>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void downloadWord(doc)}>Word</button>
        <button type="button" className="btn small" onClick={() => void downloadPdf(doc)}>PDF</button>
        <button type="button" className="btn small" onClick={() => void copy(ex.kit.handbook, "Handbook copied.")}>Copy</button>
      </div>
      <p className="muted small">A starting point: fill in every [placeholder] and have it checked against local employment law before you share it.</p>
      <div className="ppl-card"><Markdown text={ex.kit.handbook} /></div>
    </section>
  );
}

function ReviewsTab({ r, ex }: { r: Result; ex: People }) {
  const v = ex.kit.reviews;
  if (!v) return missing("The review kit");
  const md = reviewsMarkdown(v);
  const doc = { ...r, title: `${ex.kit.role}: review kit`, markdown: `# Review kit\n\n${md}` };
  return (
    <section>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void downloadWord(doc)}>Review forms (Word)</button>
        <button type="button" className="btn small" onClick={() => void copy(v.selfReview.map((q, i) => `${i + 1}. ${q}`).join("\n"), "Self-review questions copied.")}>Copy the self-review</button>
      </div>
      <div className="ppl-card"><Markdown text={md} /></div>
    </section>
  );
}

function AskHr({ ex }: { ex: People }) {
  const visitorId = useStore((s) => s.visitorId);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ q: string; a: string } | null>(null);
  if (!ex.kit.handbook) return missing("The handbook (which Ask HR answers from)");
  const ask = async (question = q) => {
    if (question.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const res = await api.peopleAsk({ visitorId, question: question.trim(), handbook: ex.kit.handbook.slice(0, 24_000) });
      actions.setQuota(res.quota);
      setOut({ q: question.trim(), a: res.text });
    } catch (err) {
      if (err instanceof ApiFailure) { actions.setQuota(err.quota); actions.toast(err.message); }
      else actions.toast("Couldn't ask just now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  const examples = ["How many days off do I get?", "Can I work from home on Fridays?", "How do I claim an expense?"];
  const [answer, section] = (out?.a ?? "").split(/\n\s*Section:\s*/i);
  return (
    <section>
      <p className="muted small">Questions a new hire would ask, answered by Talia from this kit's handbook only. If the handbook doesn't say, she tells you. One chat message each.</p>
      <div className="fin-bar">
        <input type="text" placeholder="e.g. What's the notice period?" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void ask()} />
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void ask()}>{busy ? "Asking…" : "Ask"}</button>
      </div>
      <div className="fin-examples">{examples.map((x) => <button key={x} type="button" className="btn small" onClick={() => { setQ(x); void ask(x); }}>{x}</button>)}</div>
      {out && (
        <div className="fin-answer ppl-answer">
          <p className="muted small">{out.q}</p>
          <p><b>{answer.trim()}</b></p>
          {section && <p className="muted small">From the handbook: {section.trim()}</p>}
        </div>
      )}
    </section>
  );
}
