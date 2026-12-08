// People Desk level 2: from writing the job post to the new hire's first week. The job page people apply on
// (applications come back here, and their CVs are read with names and contacts taken out before Julian
// screens them), panel scorecards (one private link per interviewer, put together in code with the criteria
// where they disagree flagged), the offer sent for signing online, the new hire's welcome page, and the
// hiring pack ZIP.
import { useEffect, useMemo, useState } from "react";
import { blanksLeft, signDocSchema, type SignRec } from "../../shared/legalplus";
import { fallbackScorecard, fillPlaceholders, placeholdersOf, type JobPost, type PeopleKit } from "../../shared/people";
import { SendHire } from "./Handoffs";
import { signStage } from "../../shared/legalplus";
import { HIRE, panelSummary, welcomeFromKit, welcomeItems, welcomeProgress, type AppMeta, type JobRec, type PanelRec, type WelcomeRec } from "../../shared/peopleplus";
import { api, ApiFailure } from "../api";
import { downloadBlob } from "../meeting/docx";
import { appToCandidate, cvRoom, hiringPackZip, panelXlsx, slugOf } from "../people/level2";
import { useProfile } from "../profile/profile";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { SignCard } from "./LegalLevelUp";

type People = Extract<ResultExtra, { kind: "people" }>;
const errText = (e: unknown) => (e instanceof ApiFailure ? e.message : (e as Error)?.message || "That didn't work. Please try again.");
/** Change the kit from its newest copy (a request may finish after another change). */
export const savePeople = (id: string, patch: (k: PeopleKit) => Partial<PeopleKit>) => {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  if (cur?.kind === "people") actions.updateExtra(id, { ...cur, kit: { ...cur.kit, ...patch(cur.kit) } });
};
const copy = async (t: string, what = "Copied.") => {
  try {
    await navigator.clipboard.writeText(t);
    actions.toast(what);
  } catch {
    actions.toast("Couldn't copy here: select the text and copy it.");
  }
};
const when = (s: number | null | undefined) => (s ? new Date(s * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const day = (s: number) => new Date(s * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const missing = (what: string) => <p className="muted small fin-empty">{what} didn't come through in this kit. Ask People Desk for a new kit to get it.</p>;

// ---- 1 the job page -------------------------------------------------------------------------------------------

const fillJob = (j: JobPost, v: Record<string, string>) => {
  const f = (s: string) => fillPlaceholders(s, v);
  return { title: f(j.title), location: f(j.location), type: f(j.type), summary: f(j.summary), about: f(j.about), doing: j.doing.map(f), mustHave: j.mustHave.map(f), niceToHave: j.niceToHave.map(f), offer: j.offer.map(f), pay: f(j.pay) };
};

export function JobPageTab({ r, ex }: { r: Result; ex: People }) {
  const j = ex.kit.job;
  const rec = ex.kit.jobPage;
  if (!j) return missing("The job post");
  return rec ? <JobLive r={r} ex={ex} rec={rec} /> : <JobPublish r={r} ex={ex} j={j} />;
}

function JobPublish({ r, ex, j }: { r: Result; ex: People; j: JobPost }) {
  const all = [j.title, j.location, j.type, j.summary, j.about, ...j.doing, ...j.mustHave, ...j.niceToHave, ...j.offer, j.pay].join("\n");
  const keys = useMemo(() => placeholdersOf(all), [all]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [business, setBusiness] = useState(ex.kit.business || "");
  const [qs, setQs] = useState(["Tell us about a piece of work you're proud of, and what your part in it was."]);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const job = fillJob(j, vals);
  const left = blanksLeft(Object.values(job).flat().join("\n"));
  const publish = async () => {
    if (left.length) return actions.toast(`Fill in the blanks first: ${left.slice(0, 3).join(", ")}${left.length > 3 ? "…" : ""}`);
    if (business.trim().length < 2) return actions.toast("Add your business name.");
    if (!agree) return actions.toast("Tick the box to confirm it's a real job at your business.");
    setBusy(true);
    try {
      const res = await api.hireJobPublish({ visitorId: useStore.getState().visitorId, business: business.trim(), job, questions: qs.map((q) => q.trim()).filter((q) => q.length >= 3) });
      actions.setQuota(res.quota);
      const next: JobRec = { id: res.id, token: res.token, url: res.url, publishedAt: Date.now(), title: job.title, imported: [], track: res.track };
      savePeople(r.id, () => ({ jobPage: next }));
      actions.toast("Your job page is live. Share the link where you post the job.");
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <p className="muted small">
        Put Julian's post online as a real job page with an apply form: name, email, a CV (PDF, Word or text) and up to {HIRE.questions} questions. Applications come back here, only to you. When you add them to the CVs tab, each CV is read in your browser and the name and contacts are taken out before Julian scores it. One publish from today's allowance; the post is checked before it goes online, and the page and every application are deleted after {HIRE.jobDays} days.
      </p>
      {keys.length > 0 && (
        <>
          <p className="muted small">Fill in Julian's blanks: a job page can't go online with any left.</p>
          <div className="fin-form ppl-form">
            {keys.map((k) => (
              <label key={k}>{k} <input value={vals[k] ?? ""} maxLength={120} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} placeholder={`[${k}]`} /></label>
            ))}
          </div>
        </>
      )}
      <div className="fin-form lgl2-sendform">
        <label>Your business <input value={business} maxLength={80} onChange={(e) => setBusiness(e.target.value)} placeholder="Northlight Studio" /></label>
      </div>
      <div className="ppl2-qs">
        <p className="muted small">Questions every applicant answers (optional, the same for everyone):</p>
        {qs.map((q, i) => (
          <div key={i} className="lgl2-signer">
            <input value={q} maxLength={200} aria-label={`Question ${i + 1}`} onChange={(e) => setQs((v) => v.map((x, k) => (k === i ? e.target.value : x)))} />
            <button type="button" className="icon-btn" aria-label="Remove question" onClick={() => setQs((v) => v.filter((_, k) => k !== i))}>×</button>
          </div>
        ))}
        {qs.length < HIRE.questions && <button type="button" className="btn small" onClick={() => setQs((v) => [...v, ""])}>Add a question</button>}
      </div>
      <label className="small lgl2-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> This is a real job at my business, applicants never pay anything, and I'll reply to the people who apply.</label>
      <div className="fin-bar">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void publish()}>{busy ? "Checking and publishing…" : "Publish the job page"}</button>
        {left.length > 0 && <span className="muted small">{left.length} blank{left.length === 1 ? "" : "s"} left</span>}
      </div>
    </section>
  );
}

function JobLive({ r, ex, rec }: { r: Result; ex: People; rec: JobRec }) {
  const running = useStore((s) => s.running);
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const t = rec.track;
  const set = (patch: Partial<JobRec>) => savePeople(r.id, (k) => ({ jobPage: k.jobPage ? { ...k.jobPage, ...patch } : k.jobPage }));
  const refresh = async (quiet = false) => {
    try {
      const { track } = await api.hireJobStatus(rec.id, rec.token);
      set({ track: track ?? (t ? { ...t, online: false } : undefined) });
    } catch (e) {
      if (!quiet) actions.toast(errText(e));
    }
  };
  useEffect(() => {
    void refresh(true);
    // once when it shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ended = !ex.token || (ex.tokenExp ?? 0) < Date.now();
  const fresh = (t?.apps ?? []).filter((a) => !rec.imported.includes(a.n));
  const importApps = async (apps: AppMeta[]) => {
    if (ended) return actions.toast("This kit's session has ended, so it can't screen CVs. Ask People Desk for a new kit.");
    const room = cvRoom(ex.kit);
    if (!room) return actions.toast("This kit has all the CVs it can screen (12).");
    const take = apps.slice(0, room);
    setBusy("import");
    const cands = [];
    const done: number[] = [];
    for (const a of take) {
      try {
        cands.push(await appToCandidate(rec.id, rec.token, a, ex.kit.candidates.length + cands.length));
        done.push(a.n);
      } catch (e) {
        actions.toast(errText(e));
      }
    }
    setBusy("");
    if (!cands.length) return;
    set({ imported: [...rec.imported, ...done] });
    if (apps.length > take.length) actions.toast(`Added ${take.length}: a kit screens up to 12 CVs.`);
    void services.docs?.peopleScreen(r.id, cands);
  };
  const close = async (closed: boolean) => {
    try {
      set({ track: (await api.hireJobClose(rec.id, rec.token, closed)).track });
    } catch (e) {
      actions.toast(errText(e));
    }
  };
  const del = async () => {
    if (!confirm("Delete the job page and every application on it? This can't be undone.")) return;
    try {
      await api.hireJobDelete(rec.id, rec.token);
    } catch {
      /* gone already */
    }
    savePeople(r.id, () => ({ jobPage: undefined }));
  };
  const delApp = async (n: number) => {
    if (!confirm(`Delete application #${n}? Their CV and answers are deleted.`)) return;
    try {
      set({ track: (await api.hireJobAppDelete(rec.id, rec.token, n)).track });
    } catch (e) {
      actions.toast(errText(e));
    }
  };
  const state = !t ? "…" : !t.online ? (t.hidden ? "Hidden after reports" : "Closed for good") : t.closed ? "Not taking applications" : "Taking applications";
  return (
    <section>
      <div className="lgl-card ppl2-job">
        <div className="lgl-head">
          <h4>{rec.title}</h4>
          <span className={`lgl2-stage ${t?.online && !t.closed ? "done" : "void"}`}>{state}</span>
        </div>
        <p className="small ppl2-url"><a href={rec.url} target="_blank" rel="noopener noreferrer">{rec.url}</a></p>
        <div className="result-actions">
          <button type="button" className="btn small primary" onClick={() => void copy(rec.url, "Job page link copied. Post it wherever you share the job.")}>Copy the link</button>
          <button type="button" className="btn small" onClick={() => void refresh()}>Refresh</button>
          {t?.online && <button type="button" className="btn small" onClick={() => void close(!t.closed)}>{t.closed ? "Take applications again" : "Stop applications"}</button>}
          <button type="button" className="btn small" onClick={() => void del()}>Delete</button>
        </div>
        {t && <p className="muted small">{t.count} application{t.count === 1 ? "" : "s"} · up to {HIRE.maxApps} · the page and every application are deleted on {day(t.expiresAt)}.</p>}
      </div>
      {!!t?.apps.length && (
        <>
          <div className="fin-bar">
            <button type="button" className="btn small primary" disabled={!fresh.length || !!busy || running || ended} onClick={() => void importApps(fresh)}>
              {busy === "import" ? "Reading the CVs…" : fresh.length ? `Add ${Math.min(fresh.length, cvRoom(ex.kit))} new to CVs and screen` : "All added to CVs"}
            </button>
            <span className="muted small">Names and contacts are taken out here before Julian sees a CV. The CVs tab shows which application each candidate is: only you see that.</span>
          </div>
          <div className="ppl2-apps">
            {t.apps.map((a) => {
              const c = ex.kit.candidates.find((x) => x.app === a.n);
              return (
                <div key={a.n} className="ppl2-app">
                  <div className="ppl2-app-main">
                    <b>#{a.n} {a.name}</b>
                    <span className="muted small">{a.email} · {when(a.at)}</span>
                    {a.link && <a className="small" href={a.link} target="_blank" rel="noopener noreferrer nofollow">{a.link.replace(/^https?:\/\//, "").slice(0, 50)}</a>}
                    {open === a.n && a.answers.map((x, i) => x && <p key={i} className="small ppl2-ans">{x}</p>)}
                  </div>
                  <div className="ppl2-app-side">
                    {c ? <span className="ppl2-cand">Candidate {c.id}{c.total != null ? ` · ${c.total}/100` : ""}</span> : <span className="muted small">{a.kind.toUpperCase()} · {Math.max(1, Math.round(a.size / 1000))} KB</span>}
                    <span className="ppl2-row-actions">
                      {a.answers.some(Boolean) && <button type="button" className="btn small" onClick={() => setOpen(open === a.n ? null : a.n)}>{open === a.n ? "Hide" : "Answers"}</button>}
                      {!rec.imported.includes(a.n) && <button type="button" className="btn small" disabled={!!busy || running || ended} onClick={() => void importApps([a])}>Screen</button>}
                      <button type="button" className="icon-btn" aria-label={`Delete application ${a.n}`} onClick={() => void delApp(a.n)}>×</button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      {t && !t.apps.length && <p className="muted small fin-empty">No applications yet. Share the link where you post the job: job boards, your site, your socials.</p>}
    </section>
  );
}

// ---- 2 panel scorecards ------------------------------------------------------------------------------------------

export function PanelTab({ r, ex }: { r: Result; ex: People }) {
  const profileName = useProfile((s) => s.profile.name);
  const card = ex.kit.interview?.scorecard.length ? ex.kit.interview.scorecard : fallbackScorecard(ex.kit.job);
  const stages = ex.kit.interview?.stages.map((s) => s.name) ?? [];
  const cands = ex.kit.candidates.map((c) => `Candidate ${c.id}`);
  const [candidate, setCandidate] = useState(cands[0] ?? "Candidate A");
  const [stage, setStage] = useState(stages[1] ?? stages[0] ?? "");
  const [ivs, setIvs] = useState([profileName?.trim() || "", ""]);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const interviewers = ivs.map((n) => n.trim()).filter(Boolean).map((name) => ({ name: name.slice(0, 60) }));
    if (!interviewers.length) return actions.toast("Add who's interviewing.");
    if (!/^candidate\s/i.test(candidate.trim()) && !confirm("Use a label like \"Candidate B\" rather than a name, so the scorecards stay about the work. Create it anyway?")) return;
    setBusy(true);
    try {
      const doc = { business: (ex.kit.business || "Our team").slice(0, 80), role: (ex.kit.job?.title || ex.kit.role).slice(0, 80), candidate: candidate.trim().slice(0, 40), stage: stage.slice(0, 60), criteria: card.slice(0, 8).map((c) => ({ criterion: c.criterion.slice(0, 80), weight: c.weight, poor: c.poor.slice(0, 200), good: c.good.slice(0, 200), great: c.great.slice(0, 200) })), interviewers };
      const res = await api.hirePanelCreate({ visitorId: useStore.getState().visitorId, doc });
      const rec: PanelRec = { id: res.id, token: res.token, candidate: doc.candidate, stage: doc.stage, createdAt: Date.now(), links: res.links, doc, subs: doc.interviewers.map((iv, i) => ({ idx: i, name: iv.name, submittedAt: null, scores: null, notes: [], verdict: null })) };
      savePeople(r.id, (k) => ({ panels: [rec, ...(k.panels ?? [])].slice(0, 20) }));
      actions.toast("Scorecards ready: send each interviewer their own link.");
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <p className="muted small">
        One private scorecard link per interviewer, for one candidate. Each scores Mira's criteria ({card.map((c) => `${c.criterion} ×${c.weight}`).join(", ")}) from 1 to 5 on their own, right after the interview, and can't see the others. Code puts them together: the average on each criterion, the score out of 100, and a flag wherever the scores are {HIRE.spreadFlag} or more apart, to talk over before you decide.
      </p>
      <div className="fin-form lgl2-sendform">
        <label>Candidate
          <input list="ppl2-cands" value={candidate} maxLength={40} onChange={(e) => setCandidate(e.target.value)} />
          <datalist id="ppl2-cands">{cands.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label>Interview
          <input list="ppl2-stages" value={stage} maxLength={60} onChange={(e) => setStage(e.target.value)} placeholder="Skills conversation" />
          <datalist id="ppl2-stages">{stages.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
      </div>
      <div className="lgl2-signers">
        {ivs.map((n, i) => (
          <div key={i} className="lgl2-signer">
            <input value={n} maxLength={60} aria-label={`Interviewer ${i + 1}`} placeholder="Interviewer's name" onChange={(e) => setIvs((v) => v.map((x, k) => (k === i ? e.target.value : x)))} />
            {ivs.length > 1 && <button type="button" className="icon-btn" aria-label="Remove interviewer" onClick={() => setIvs((v) => v.filter((_, k) => k !== i))}>×</button>}
          </div>
        ))}
        {ivs.length < HIRE.maxInterviewers && <button type="button" className="btn small" onClick={() => setIvs((v) => [...v, ""])}>Add an interviewer</button>}
      </div>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={busy} onClick={() => void create()}>{busy ? "Making the links…" : "Get scorecard links"}</button></div>
      {(ex.kit.panels ?? []).map((p) => <PanelCard key={p.id} id={r.id} p={p} />)}
    </section>
  );
}

function PanelCard({ id, p }: { id: string; p: PanelRec }) {
  const set = (patch: Partial<PanelRec> | null) => savePeople(id, (k) => ({ panels: patch ? (k.panels ?? []).map((x) => (x.id === p.id ? { ...x, ...patch } : x)) : (k.panels ?? []).filter((x) => x.id !== p.id) }));
  const refresh = async (quiet = false) => {
    try {
      const st = await api.hirePanelStatus(p.id, p.token);
      if (st.doc && st.subs) set({ doc: st.doc, subs: st.subs });
      else if (!quiet) actions.toast("These scorecards have expired.");
    } catch (e) {
      if (!quiet) actions.toast(errText(e));
    }
  };
  useEffect(() => {
    void refresh(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const s = p.doc && p.subs ? panelSummary(p.doc, p.subs) : null;
  const xlsx = async () => {
    const b = await panelXlsx(p);
    if (b) downloadBlob(b, `panel-${slugOf(p.candidate)}.xlsx`);
  };
  const del = async () => {
    if (!confirm("Delete these scorecards and every score on them?")) return;
    try {
      await api.hirePanelDelete(p.id, p.token);
    } catch {
      /* gone already */
    }
    set(null);
  };
  return (
    <div className="lgl-card ppl2-panel">
      <div className="lgl-head">
        <h4>{p.candidate}{p.stage ? ` · ${p.stage}` : ""}</h4>
        {s && <span className={`lgl2-stage ${s.submitted === s.of ? "done" : "opened"}`}>{s.submitted} of {s.of} sent</span>}
      </div>
      <table className="fin-table">
        <thead><tr><th>Interviewer</th><th>Scorecard</th><th>Their link</th></tr></thead>
        <tbody>
          {p.links.map((l, i) => {
            const sub = p.subs?.[i];
            return (
              <tr key={i}>
                <td><b>{l.name}</b></td>
                <td className="small">{sub?.submittedAt ? <span className="lgl-green">Sent {when(sub.submittedAt)} · {sub.verdict === "yes" ? "Hire" : sub.verdict === "no" ? "Don't hire" : "Not sure"}</span> : <span className="muted">Not yet</span>}</td>
                <td>{sub?.submittedAt ? <span className="muted small">–</span> : <button type="button" className="btn small" onClick={() => void copy(l.url, `${l.name}'s scorecard link copied. Send it to them yourself.`)}>Copy link</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {s && s.submitted > 0 && (
        <>
          <table className="fin-table ppl2-sum">
            <thead><tr><th>Criterion</th><th className="num">Average</th><th>Each</th><th /></tr></thead>
            <tbody>
              {s.rows.map((row) => (
                <tr key={row.criterion} className={row.flag ? "flag" : ""}>
                  <td>{row.criterion} <span className="muted small">×{row.weight}</span></td>
                  <td className="num"><b>{row.mean ?? "–"}</b></td>
                  <td className="small">{row.scores.join(" · ")}</td>
                  <td>{row.flag && <span className="ppl2-talk">Talk it over</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small ppl2-total">
            <b>{s.total}/100</b> from the averages and weights · {s.verdicts.yes} hire · {s.verdicts.unsure} not sure · {s.verdicts.no} don't hire
            {s.flags > 0 && <span className="ppl2-talk">{s.flags} to talk over</span>}
          </p>
          {p.subs?.some((x) => x.notes.some(Boolean)) && (
            <details className="small"><summary>Their notes</summary>
              {p.subs.filter((x) => x.notes.some(Boolean)).map((x) => (
                <p key={x.idx}><b>{x.name}:</b> {x.notes.map((n, i) => (n ? `${p.doc?.criteria[i]?.criterion}: ${n}` : "")).filter(Boolean).join(" · ")}</p>
              ))}
            </details>
          )}
        </>
      )}
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => void refresh()}>Refresh</button>
        {s && s.submitted > 0 && <button type="button" className="btn small" onClick={() => void xlsx()}>Scores (.xlsx)</button>}
        <button type="button" className="btn small" onClick={() => void del()}>Delete</button>
      </div>
    </div>
  );
}

// ---- 3 the offer, signed online ---------------------------------------------------------------------------------

export function OfferSign({ r, ex, subject, body }: { r: Result; ex: People; subject: string; body: string }) {
  const profileName = useProfile((s) => s.profile.name);
  const vals = ex.kit.offerVals ?? {};
  const [from, setFrom] = useState(ex.kit.business || "");
  const [employer, setEmployer] = useState(vals["your name"] || profileName?.trim() || "");
  const [hire, setHire] = useState(vals["candidate name"] || "");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const left = blanksLeft(`${subject}\n${body}`);
  const recs = ex.kit.offerSigns ?? [];
  const send = async () => {
    const doc = { title: (subject || "Offer letter").slice(0, 120), from: from.trim(), body, signers: [{ role: "Employer", name: employer.trim() }, { role: "New hire", name: hire.trim() }] };
    const p = signDocSchema.safeParse(doc);
    if (!p.success) return actions.toast(p.error.issues[0]?.message ?? "Check the letter.");
    if (left.length) return actions.toast(`Fill in the blanks first: ${left.slice(0, 3).join(", ")}${left.length > 3 ? "…" : ""}`);
    if (!agree) return actions.toast("Tick the box to confirm you can send this offer.");
    setBusy(true);
    try {
      const res = await api.esignPublish({ visitorId: useStore.getState().visitorId, doc: p.data });
      actions.setQuota(res.quota);
      const rec: SignRec = { id: res.id, token: res.token, title: p.data.title, hash: res.hash, links: res.links, publishedAt: Date.now(), track: res.track };
      savePeople(r.id, (k) => ({ offerSigns: [rec, ...(k.offerSigns ?? [])].slice(0, 10) }));
      actions.toast("Ready to sign: send the new hire their link, and sign yours.");
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ppl2-sign">
      <h4>Sign it online <span className="fin2-new">L2</span></h4>
      <p className="muted small">Send this letter to be signed online with Legal Desk's signing pages: one private link for you and one for the new hire. Each reads it, types their name, draws a signature and agrees; when both have signed you get the signed PDF with a certificate. One publish from today's allowance. Have it checked by a local employment lawyer first.</p>
      <div className="fin-form lgl2-sendform">
        <label>Your business <input value={from} maxLength={80} onChange={(e) => setFrom(e.target.value)} placeholder="Northlight Studio" /></label>
        <label>Signs for the business <input value={employer} maxLength={80} onChange={(e) => setEmployer(e.target.value)} placeholder="Your name" /></label>
        <label>The new hire <input value={hire} maxLength={80} onChange={(e) => setHire(e.target.value)} placeholder="Their name" /></label>
      </div>
      <label className="small lgl2-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> This is a real offer from my business, and the new hire has agreed to sign it electronically.</label>
      <div className="fin-bar">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void send()}>{busy ? "Checking and sending…" : "Get signing links"}</button>
        {left.length > 0 && <span className="muted small">{left.length} blank{left.length === 1 ? "" : "s"} left in the letter</span>}
      </div>
      {recs.map((rec) => (
        <SignCard key={rec.id} rec={rec} onChange={(n) => savePeople(r.id, (k) => ({ offerSigns: n ? (k.offerSigns ?? []).map((x) => (x.id === rec.id ? n : x)) : (k.offerSigns ?? []).filter((x) => x.id !== rec.id) }))} />
      ))}
      {Object.keys(vals).length > 0 && <SendHire vals={vals} business={ex.kit.business} signed={recs.some((x) => signStage(x.track).stage === "done")} />}
    </div>
  );
}

// ---- 4 the welcome page ------------------------------------------------------------------------------------------

const nextMonday = () => {
  const d = new Date(Date.now() + 14 * 86_400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export function WelcomeTab({ r, ex }: { r: Result; ex: People }) {
  const kit = ex.kit;
  const profileName = useProfile((s) => s.profile.name);
  const vals = kit.offerVals ?? {};
  const [name, setName] = useState((vals["candidate name"] || "").split(/\s+/)[0] || "");
  const [start, setStart] = useState(/^\d{4}-\d{2}-\d{2}$/.test(vals["start date"] ?? "") ? vals["start date"] : nextMonday());
  const [manager, setManager] = useState(vals["manager name"] || profileName?.trim() || "");
  const [buddy, setBuddy] = useState("");
  const [note, setNote] = useState(`We're so glad you're joining us. Here's your first week, so nothing comes as a surprise. Tick things off as you go.`);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!kit.onboarding && !kit.handbook) return missing("The onboarding plan and handbook");
  const doc = welcomeFromKit(kit.onboarding, kit.handbook, { business: (kit.business || "Our team").slice(0, 80), role: (kit.job?.title || kit.role).slice(0, 80), name: name.trim(), start, manager: manager.trim(), buddy: buddy.trim(), note: note.trim() });
  const items = welcomeItems(doc);
  const left = blanksLeft([...items.map((x) => x.text), ...doc.plan.flatMap((p) => p.goals)].join("\n"));
  const make = async () => {
    if (name.trim().length < 1) return actions.toast("Add the new hire's first name.");
    if (!agree) return actions.toast("Tick the box first.");
    setBusy(true);
    try {
      const res = await api.hireWelcomeCreate({ visitorId: useStore.getState().visitorId, doc });
      actions.setQuota(res.quota);
      const rec: WelcomeRec = { id: res.id, token: res.token, url: res.url, name: doc.name, createdAt: Date.now(), doc, track: res.track };
      savePeople(r.id, (k) => ({ welcome: [rec, ...(k.welcome ?? [])].slice(0, 10) }));
      actions.toast(`${doc.name}'s welcome page is ready. Send them the link.`);
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <p className="muted small">
        A private page for the new hire: what you're getting ready for them, Rowan's week one as a checklist they tick off (you see how far they've got), the 30/60/90-day goals, Talia's handbook, and Ask HR answered from that handbook. One publish from today's allowance; it stays up for {HIRE.welcomeDays} days.
      </p>
      <div className="fin-form lgl2-sendform">
        <label>Their first name <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ines" /></label>
        <label>Start date <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>Their manager <input value={manager} maxLength={60} onChange={(e) => setManager(e.target.value)} /></label>
        <label>Their buddy <input value={buddy} maxLength={60} onChange={(e) => setBuddy(e.target.value)} placeholder="Optional" /></label>
      </div>
      <label className="small ppl2-note">A note from you <textarea value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} /></label>
      <p className="muted small">{items.length} things on the checklist{left.length ? ` · ${left.length} [placeholder]${left.length === 1 ? "" : "s"} still in it (fill them in the kit first, or they show as written)` : ""}.</p>
      <label className="small lgl2-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I'm hiring this person at my business, and I'll send the link only to them.</label>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={busy} onClick={() => void make()}>{busy ? "Checking and publishing…" : "Make the welcome page"}</button></div>
      {(kit.welcome ?? []).map((w) => <WelcomeCard key={w.id} id={r.id} w={w} />)}
    </section>
  );
}

function WelcomeCard({ id, w }: { id: string; w: WelcomeRec }) {
  const set = (patch: Partial<WelcomeRec> | null) => savePeople(id, (k) => ({ welcome: patch ? (k.welcome ?? []).map((x) => (x.id === w.id ? { ...x, ...patch } : x)) : (k.welcome ?? []).filter((x) => x.id !== w.id) }));
  const refresh = async (quiet = false) => {
    try {
      const { track } = await api.hireWelcomeStatus(w.id, w.token);
      if (track) set({ track });
      else if (!quiet) actions.toast("This welcome page has expired.");
    } catch (e) {
      if (!quiet) actions.toast(errText(e));
    }
  };
  useEffect(() => {
    void refresh(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const prog = w.doc && w.track ? welcomeProgress(w.doc, w.track.checks) : null;
  const del = async () => {
    if (!confirm(`Delete ${w.name}'s welcome page?`)) return;
    try {
      await api.hireWelcomeDelete(w.id, w.token);
    } catch {
      /* gone already */
    }
    set(null);
  };
  const items = w.doc ? welcomeItems(w.doc) : [];
  const done = new Set(w.track?.checks ?? []);
  return (
    <div className="lgl-card ppl2-welcome">
      <div className="lgl-head">
        <h4>{w.name}'s welcome page</h4>
        <span className={`lgl2-stage ${w.track?.openedAt ? "done" : "opened"}`}>{w.track?.openedAt ? `Opened ${when(w.track.openedAt)}` : "Not opened yet"}</span>
      </div>
      {prog && (
        <>
          <div className="ppl2-bar"><i style={{ width: `${prog.pct}%` }} /></div>
          <p className="small">{prog.done} of {prog.of} done</p>
        </>
      )}
      {items.length > 0 && (
        <details className="small"><summary>The checklist</summary>
          <ul className="ppl-checks">{items.map((x) => <li key={x.id} className={done.has(x.id) ? "lgl-green" : ""}>{done.has(x.id) ? "✓" : "○"} {x.group}: {x.text}</li>)}</ul>
        </details>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void copy(w.url, `${w.name}'s link copied. Send it only to them.`)}>Copy their link</button>
        <button type="button" className="btn small" onClick={() => void refresh()}>Refresh</button>
        <button type="button" className="btn small" onClick={() => void del()}>Delete</button>
      </div>
    </div>
  );
}

// ---- 5 the hiring pack -------------------------------------------------------------------------------------------

export function HiringPackTab({ ex }: { ex: People }) {
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<string[] | null>(null);
  const kit = ex.kit;
  const go = async () => {
    setBusy(true);
    try {
      const { blob, files } = await hiringPackZip(kit);
      setFiles(files);
      downloadBlob(blob, `hiring-pack-${slugOf(kit.job?.title || kit.role || "role")}.zip`);
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const has = [
    ["The job page and post", !!kit.job],
    ["The ranking", kit.candidates.length > 0],
    ["Interview kit and panel scores", !!kit.interview || !!kit.panels?.length],
    ["The offer (signed, if it is)", !!kit.offer || !!kit.offerSigns?.length],
    ["Onboarding, week one and the welcome link", !!kit.onboarding],
    ["Handbook and review kit", !!kit.handbook || !!kit.reviews],
  ] as const;
  return (
    <section>
      <p className="muted small">Everything for this hire in one ZIP, made here in your browser: to keep, or to hand to whoever helps you with HR.</p>
      <ul className="ppl2-has">{has.map(([t, ok]) => <li key={t} className={ok ? "lgl-green" : "muted"}>{ok ? "✓" : "–"} {t}</li>)}</ul>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={busy} onClick={() => void go()}>{busy ? "Packing…" : "Download the hiring pack (.zip)"}</button></div>
      {files && <ul className="small ppl2-files">{files.map((f) => <li key={f}>{f}</li>)}</ul>}
    </section>
  );
}
