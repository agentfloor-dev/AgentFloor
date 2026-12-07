// Legal Desk's kit: eight tools. Declan's contract with a form for its blanks (PDF and Word), contract review
// (a contract read in the browser with party names, signatures, contacts and account numbers taken out, Naomi's
// review sorted red first, every quote checked against the contract here), compare two versions (in the
// browser, no AI), the key dates with the notice deadline worked out in code (.ics), the site's terms and privacy
// as one page, Wesley's letter with a form for its blanks, the name check with links to the official searches,
// and "Ask the contract".
import { Fragment, useMemo, useState } from "react";
import { icsCalendar } from "../../shared/commerce";
import {
  brandMarkdown,
  contractMarkdown,
  dateEvents,
  diffContracts,
  fillPlaceholders,
  keyDates,
  LEGAL_LIMITS,
  levelCounts,
  NAME_CHECK_SOURCES,
  placeholdersOf,
  redactContract,
  reviewMarkdown,
  sortClauses,
  termsMarkdown,
  termsPageHtml,
  type ContractDoc,
  type Level,
} from "../../shared/legal";
import { api, ApiFailure } from "../api";
import { documentText, readAttachment } from "../docs/attach";
import { downloadPdf, downloadWord } from "../export/branded";
import { markdownToPlainText, renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { DealRoomTab, LibraryTab, RedlineTab, ScanTab, SignTab } from "./LegalLevelUp";

function Markdown({ text }: { text: string }) {
  return <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}

type Legal = Extract<ResultExtra, { kind: "legal" }>;
const TABS = ["Contract", "Sign", "Review", "Redline", "Compare", "Key dates", "Library", "Terms & privacy", "Site scan", "Letter", "Name check", "Ask", "Deal room"] as const;
/** level 2 */
const NEW_TABS: Tab[] = ["Sign", "Redline", "Library", "Site scan", "Deal room"];
type Tab = (typeof TABS)[number];
const LEVEL_LABEL: Record<Level, string> = { red: "Push back", amber: "Ask", green: "Fine" };

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "legal";
const missing = (what: string) => <p className="muted small fin-empty">{what} didn't come through in this kit. Ask Legal Desk for a new kit to get it.</p>;

/** A contract file's text, read here in the browser (PDF, Word or text). */
async function fileText(f: File): Promise<string> {
  if (/\.(txt|md)$/i.test(f.name)) return f.text();
  const a = await readAttachment(f);
  if (a.kind !== "doc") throw new Error("Use a PDF, Word (.docx) or text file for a contract.");
  return documentText(a);
}

export function LegalExtras({ r, ex }: { r: Result; ex: Legal }) {
  const [tab, setTab] = useState<Tab>(ex.kit.docs.some((d) => d.review) ? "Review" : "Contract");
  const reviewed = ex.kit.docs.filter((d) => d.review).length;
  const dates = keyDates(ex.kit.docs).filter((d) => d.date).length;
  return (
    <div className="doc-extras finance-extras legal-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Review" && reviewed > 0 && <i className="lgl-count">{reviewed}</i>}
            {t === "Key dates" && dates > 0 && <i className="lgl-count">{dates}</i>}
            {NEW_TABS.includes(t) && <span className="fin2-new">L2</span>}
          </button>
        ))}
      </div>
      {tab === "Contract" && <ContractTab r={r} ex={ex} />}
      {tab === "Review" && <ReviewTab r={r} ex={ex} />}
      {tab === "Compare" && <CompareTab />}
      {tab === "Key dates" && <DatesTab ex={ex} />}
      {tab === "Terms & privacy" && <TermsTab r={r} ex={ex} />}
      {tab === "Letter" && <LetterTab r={r} ex={ex} />}
      {tab === "Name check" && <NameTab ex={ex} />}
      {tab === "Ask" && <AskTab ex={ex} />}
      {tab === "Sign" && <SignTab r={r} ex={ex} />}
      {tab === "Redline" && <RedlineTab r={r} ex={ex} />}
      {tab === "Library" && <LibraryTab />}
      {tab === "Site scan" && <ScanTab r={r} ex={ex} />}
      {tab === "Deal room" && <DealRoomTab ex={ex} />}
    </div>
  );
}

/** A document with [placeholders]: a form for the blanks, then PDF, Word and copy. */
function FillIn({ r, title, body, notes, notesTitle }: { r: Result; title: string; body: string; notes?: string[]; notesTitle?: string }) {
  const keys = useMemo(() => placeholdersOf(`${title}\n${body}`), [title, body]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const text = fillPlaceholders(body, vals);
  const head = fillPlaceholders(title, vals);
  const left = placeholdersOf(text).length;
  const doc = { ...r, title: head, markdown: `# ${head}\n\n${text}` };
  return (
    <>
      {keys.length > 0 && <p className="muted small">Fill in the blanks and the text updates. Nothing here is sent anywhere.</p>}
      {keys.length > 0 && (
        <div className="fin-form lgl-form">
          {keys.slice(0, 40).map((k) => (
            <label key={k}>{k} <input value={vals[k] ?? ""} maxLength={160} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} placeholder={`[${k}]`} /></label>
          ))}
        </div>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void downloadWord(doc)}>Word</button>
        <button type="button" className="btn small" onClick={() => void downloadPdf(doc)}>PDF</button>
        <button type="button" className="btn small" onClick={() => void copy(`${head}\n\n${markdownToPlainText(text)}`, "Copied.")}>Copy</button>
        {left > 0 && <span className="muted small">{left} blank{left === 1 ? "" : "s"} left</span>}
      </div>
      <div className="lgl-card lgl-paper"><Markdown text={text} /></div>
      {!!notes?.length && (
        <div className="lgl-note">
          <b>{notesTitle ?? "Before anyone signs, have a lawyer where you are check:"}</b>
          <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
    </>
  );
}

function ContractTab({ r, ex }: { r: Result; ex: Legal }) {
  const c = ex.kit.contract;
  if (!c) return missing("The contract");
  return (
    <section>
      {c.kind && <p className="small"><span className="lgl-chip">{c.kind}</span> Declan left a [blank] wherever a name, amount or date wasn't given, instead of guessing one.</p>}
      <FillIn r={r} title={c.title || "Agreement"} body={c.body} notes={c.lawyerNotes} />
    </section>
  );
}

function ReviewTab({ r, ex }: { r: Result; ex: Legal }) {
  const running = useStore((s) => s.running);
  const [pending, setPending] = useState<ContractDoc | null>(null);
  const [reading, setReading] = useState(false);
  const [peek, setPeek] = useState(false);
  const ended = !ex.token || (ex.tokenExp ?? 0) < Date.now();
  const docs = [...ex.kit.docs].reverse();
  const full = ex.kit.docs.filter((d) => d.review).length >= LEGAL_LIMITS.docs;
  const add = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    try {
      const { text, removed } = redactContract(await fileText(f));
      if (text.length < 200) throw new Error(`${f.name} has almost no text (a scanned contract can't be read yet).`);
      if (text.length > LEGAL_LIMITS.docChars) actions.toast(`That's a long one: Naomi reads the first ${LEGAL_LIMITS.docChars.toLocaleString("en-US")} characters.`);
      setPending({ file: f.name, text: text.slice(0, LEGAL_LIMITS.docChars), removed });
      setPeek(false);
    } catch (err) {
      actions.toast((err as Error).message || `${f.name} couldn't be read.`);
    } finally {
      setReading(false);
    }
  };
  const review = () => {
    if (!pending) return;
    const d = pending;
    setPending(null);
    void services.docs?.legalReview(r.id, d);
  };
  return (
    <section>
      <p className="muted small">
        Drop a contract you were sent (PDF, Word or text). It's read here, in your browser, and party names, signature lines, emails, phone numbers, links, bank and account numbers are taken out before Naomi sees it. Amounts, dates and the clauses stay. She marks each clause <b className="lgl-red">red</b> (push back), <b className="lgl-amber">amber</b> (ask) or <b className="lgl-green">green</b> (fine) and quotes the exact words, and every quote is checked against the contract here.
      </p>
      <div className="fin-bar">
        <label className="btn small">
          {reading ? "Reading…" : "Add a contract"}
          <input type="file" accept=".pdf,.docx,.txt,.md" hidden disabled={reading || ended || full} onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <button type="button" className="btn small primary" disabled={!pending || running || ended} onClick={review}>
          {running ? "Naomi is busy…" : "Review it with Naomi"}
        </button>
      </div>
      {ended && <p className="muted small">This kit's session has ended, so it can't review more contracts. Ask Legal Desk for a new kit.</p>}
      {full && !ended && <p className="muted small">Up to {LEGAL_LIMITS.docs} contracts per kit.</p>}
      {pending && (
        <div className="lgl-card">
          <p className="small"><b>{pending.file}</b> · <span className="pos">{pending.removed} name{pending.removed === 1 ? "" : "s"}, contact{pending.removed === 1 ? "" : "s"} and number{pending.removed === 1 ? "" : "s"} taken out</span> · {pending.text.length.toLocaleString("en-US")} characters</p>
          <button type="button" className="btn small" onClick={() => setPeek(!peek)}>{peek ? "Hide" : "What Naomi sees"}</button>
          {peek && <pre className="lgl-text">{pending.text}</pre>}
        </div>
      )}
      {docs.map((d) => <Reviewed key={d.file} r={r} d={d} />)}
    </section>
  );
}

function Reviewed({ r, d }: { r: Result; d: ContractDoc }) {
  const [open, setOpen] = useState<number | null>(null);
  const v = d.review;
  if (!v) return <div className="lgl-card"><p className="small"><b>{d.file}</b>: Naomi couldn't finish reading this one. Add it again to retry.</p></div>;
  const n = levelCounts(v);
  const cs = sortClauses(v.clauses);
  const lost = cs.filter((c) => c.quote && !c.found).length;
  const doc = { ...r, title: `Contract review: ${d.file}`, markdown: `# Contract review: ${d.file}\n\n${reviewMarkdown({ ...v, clauses: cs })}\n\n*Names, contacts and numbers were taken out in the browser before the review. General information, not legal advice.*` };
  return (
    <div className="lgl-card">
      <div className="lgl-head">
        <h4>{v.title || d.file}</h4>
        <span className="muted small">{d.file}</span>
      </div>
      <p className="small">{v.summary}</p>
      <div className="lgl-tally">
        <span className="lgl-pill red">{n.red} push back</span>
        <span className="lgl-pill amber">{n.amber} ask</span>
        <span className="lgl-pill green">{n.green} fine</span>
        {lost > 0 && <span className="muted small">{lost} quote{lost === 1 ? "" : "s"} not found word for word: check {lost === 1 ? "it" : "them"} yourself</span>}
        <button type="button" className="btn small" onClick={() => void downloadWord(doc)}>Review (Word)</button>
      </div>
      <table className="fin-table lgl-clauses">
        <thead><tr><th /><th>Clause</th><th>What it means</th><th>What to ask for</th></tr></thead>
        <tbody>
          {cs.map((c, i) => (
            <Fragment key={`${c.ref}-${c.topic}-${i}`}>
              <tr className={`lvl-${c.level}`} onClick={() => setOpen(open === i ? null : i)}>
                <td><span className={`lgl-dot ${c.level}`} title={LEVEL_LABEL[c.level]} /></td>
                <td><b>{[c.ref, c.topic].filter(Boolean).join(" ")}</b></td>
                <td>{c.means}</td>
                <td>{c.ask || <span className="muted">Fine as it is</span>}</td>
              </tr>
              {open === i && c.quote && (
                <tr className="lgl-quote">
                  <td />
                  <td colSpan={3}>
                    <q>{c.quote}</q> <span className={c.found ? "lgl-found" : "lgl-lost"}>{c.found ? "Found in the contract" : "Not found word for word: check it"}</span>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <p className="muted small">Click a clause to see the words Naomi quoted.</p>
      {v.missing.length > 0 && (
        <div className="lgl-note">
          <b>Not in the contract (and maybe should be):</b>
          <ul>{v.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      <details><summary className="small">What Naomi saw ({d.removed} names, contacts and numbers taken out)</summary><pre className="lgl-text">{d.text}</pre></details>
    </div>
  );
}

function CompareTab() {
  const [a, setA] = useState<{ file: string; text: string } | null>(null);
  const [b, setB] = useState<{ file: string; text: string } | null>(null);
  const [same, setSame] = useState(false);
  const rows = useMemo(() => (a && b ? diffContracts(a.text, b.text) : []), [a, b]);
  const pick = async (f: File | undefined, set: (v: { file: string; text: string }) => void) => {
    if (!f) return;
    try {
      const text = await fileText(f);
      if (text.trim().length < 20) throw new Error(`${f.name} has almost no text.`);
      set({ file: f.name, text });
    } catch (err) {
      actions.toast((err as Error).message || `${f.name} couldn't be read.`);
    }
  };
  const count = (k: string) => rows.filter((x) => x.k === k).length;
  return (
    <section>
      <p className="muted small">Two versions of the same contract, clause by clause: what was added, taken out or changed, and inside a changed clause, word by word. It all happens here in your browser: nothing is sent, and no AI is used.</p>
      <div className="fin-bar">
        <label className="btn small">{a ? `Old: ${a.file}` : "Old version"}<input type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(e) => { void pick(e.target.files?.[0], setA); e.target.value = ""; }} /></label>
        <label className="btn small">{b ? `New: ${b.file}` : "New version"}<input type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(e) => { void pick(e.target.files?.[0], setB); e.target.value = ""; }} /></label>
        {rows.length > 0 && <label className="small"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> Show unchanged clauses</label>}
      </div>
      {rows.length > 0 && (
        <>
          <div className="lgl-tally">
            <span className="lgl-pill amber">{count("changed")} changed</span>
            <span className="lgl-pill green">{count("added")} added</span>
            <span className="lgl-pill red">{count("removed")} taken out</span>
            <span className="muted small">{count("same")} the same</span>
          </div>
          <div className="lgl-diff">
            {rows.map((x, i) =>
              x.k === "same" ? (
                same ? <p key={i} className="lgl-same">{x.a}</p> : null
              ) : x.k === "added" ? (
                <p key={i} className="lgl-add"><b>Added</b> {x.b}</p>
              ) : x.k === "removed" ? (
                <p key={i} className="lgl-del"><b>Taken out</b> {x.a}</p>
              ) : (
                <p key={i} className="lgl-chg"><b>Changed</b> {x.words.map((w, j) => (w.k === "same" ? <span key={j}>{w.t}</span> : w.k === "add" ? <ins key={j}>{w.t}</ins> : <del key={j}>{w.t}</del>))}</p>
              ),
            )}
            {!count("changed") && !count("added") && !count("removed") && <p className="muted small">The two versions say the same thing.</p>}
          </div>
        </>
      )}
    </section>
  );
}

function DatesTab({ ex }: { ex: Legal }) {
  const ds = keyDates(ex.kit.docs);
  if (!ex.kit.docs.some((d) => d.review)) return <p className="muted small fin-empty">Review a contract in the Review tab first: its start, end and notice dates show up here, with the last day to cancel worked out for you.</p>;
  const ics = () => {
    const ev = dateEvents(ds);
    if (!ev.length) return actions.toast("No full dates to put in a calendar.");
    downloadBlob(new Blob([icsCalendar(ev)], { type: "text/calendar" }), "contract-dates.ics");
  };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section>
      <div className="fin-bar">
        <button type="button" className="btn small primary" onClick={ics}>Add to calendar (.ics)</button>
        <span className="muted small">The last day to cancel or give notice is worked out here from the end date and the notice period, not by the AI.</span>
      </div>
      <table className="fin-table">
        <thead><tr><th>Date</th><th>What</th><th>Note</th><th>Contract</th></tr></thead>
        <tbody>
          {ds.map((d, i) => (
            <tr key={`${d.file}-${d.date}-${i}`} className={d.computed ? "lgl-computed" : ""}>
              <td className="num">{d.date ? <b className={d.date < today ? "muted" : ""}>{d.date}</b> : <span className="muted">No fixed date</span>}</td>
              <td>{d.what}{d.computed && <span className="lgl-chip">worked out</span>}</td>
              <td className="small">{d.note}</td>
              <td className="small muted">{d.file}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function TermsTab({ r, ex }: { r: Result; ex: Legal }) {
  const t = ex.kit.terms;
  if (!t) return missing("The terms and privacy policy");
  const md = termsMarkdown(t);
  const doc = { ...r, title: `${ex.kit.business}: terms and privacy`, markdown: `# Terms and privacy\n\n${md}` };
  return (
    <section>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => downloadBlob(new Blob([termsPageHtml(t, ex.kit.business)], { type: "text/html" }), `${slugOf(ex.kit.business)}-terms-privacy.html`)}>Page for your site (.html)</button>
        <button type="button" className="btn small" onClick={() => void downloadWord(doc)}>Word</button>
      </div>
      <p className="muted small">One page with the terms, privacy policy and cookies, ready to link from your site's footer. Fill in every [placeholder] first.</p>
      {t.collects.length > 0 && (
        <p className="small"><b>The policy says your site collects:</b> {t.collects.map((c) => <span key={c} className="lgl-chip">{c}</span>)} If it collects anything else, add it before you publish.</p>
      )}
      <div className="lgl-card"><Markdown text={md} /></div>
    </section>
  );
}

function LetterTab({ r, ex }: { r: Result; ex: Legal }) {
  const l = ex.kit.letter;
  if (!l) return missing("The letter");
  return (
    <section>
      {l.kind && <p className="small"><span className="lgl-chip">{l.kind}</span> Firm and polite, with no threats you can't back up.</p>}
      <FillIn r={r} title={l.subject || l.kind || "Letter"} body={l.body} />
      {l.steps.length > 0 && (
        <div className="lgl-card">
          <h4>If there's no reply</h4>
          <ul className="lgl-steps">{l.steps.map((s) => <li key={`${s.when}-${s.what}`}><b>{s.when}</b> {s.what}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

function NameTab({ ex }: { ex: Legal }) {
  const b = ex.kit.brand;
  if (!b) return missing("The name check");
  return (
    <section>
      <p className="muted small">Adele hasn't searched any register, so nothing here says a name is free or taken. These are the official places to look:</p>
      <ul className="lgl-sources">
        {NAME_CHECK_SOURCES.map((s) => (
          <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> <span className="muted small">{s.what}</span></li>
        ))}
      </ul>
      <div className="lgl-card"><Markdown text={brandMarkdown(b)} /></div>
    </section>
  );
}

function AskTab({ ex }: { ex: Legal }) {
  const visitorId = useStore((s) => s.visitorId);
  const sources = [
    ...ex.kit.docs.map((d) => ({ key: `doc:${d.file}`, label: d.file, text: d.text })),
    ...(ex.kit.contract ? [{ key: "draft", label: `Declan's draft: ${ex.kit.contract.title}`, text: contractMarkdown(ex.kit.contract) }] : []),
  ].filter((s) => s.text.length >= 200);
  const [pick, setPick] = useState(sources[0]?.key ?? "");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ q: string; a: string } | null>(null);
  if (!sources.length) return <p className="muted small fin-empty">Review a contract in the Review tab first, then ask it questions here.</p>;
  const src = sources.find((s) => s.key === pick) ?? sources[0];
  const ask = async (question = q) => {
    if (question.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const res = await api.legalAsk({ visitorId, question: question.trim(), contract: src.text.slice(0, LEGAL_LIMITS.docChars) });
      actions.setQuota(res.quota);
      setOut({ q: question.trim(), a: res.text });
    } catch (err) {
      if (err instanceof ApiFailure) { actions.setQuota(err.quota); actions.toast(err.message); }
      else actions.toast("Couldn't ask just now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  const examples = ["How do I end this contract?", "When do I get paid?", "Who owns the work?", "Does it renew on its own?"];
  const [answer, clause] = (out?.a ?? "").split(/\n\s*Clause:\s*/i);
  return (
    <section>
      <p className="muted small">Naomi answers from the contract only (the version with names and numbers taken out), and tells you which clause it comes from. If the contract doesn't say, she says so. One chat message each.</p>
      <div className="fin-bar">
        {sources.length > 1 && (
          <select value={src.key} onChange={(e) => { setPick(e.target.value); setOut(null); }}>
            {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        )}
        <input type="text" placeholder="e.g. What happens if I pay late?" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void ask()} />
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void ask()}>{busy ? "Asking…" : "Ask"}</button>
      </div>
      <div className="fin-examples">{examples.map((x) => <button key={x} type="button" className="btn small" onClick={() => { setQ(x); void ask(x); }}>{x}</button>)}</div>
      {out && (
        <div className="fin-answer lgl-answer">
          <p className="muted small">{out.q}</p>
          <p><b>{answer.trim()}</b></p>
          {clause && clause.trim().toLowerCase() !== "none" && <p className="muted small">From the contract: {clause.trim()}</p>}
        </div>
      )}
    </section>
  );
}
