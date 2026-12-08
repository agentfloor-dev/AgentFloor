// Legal Desk level 2: from checking contracts to getting them signed and kept on track. A contract sent for
// signing online (one private link per signer, status as they open and sign, the signed PDF with a
// certificate), Declan's redline of Naomi's red and amber clauses as a Word file with real tracked changes
// (and Wesley's email), every reviewed contract in one library with what falls due in 30, 60 and 90 days, a
// live scan of the visitor's website compared with its privacy policy, and the deal room ZIP.
import { SendContracts } from "./Handoffs";
import { useEffect, useMemo, useState } from "react";
import { icsCalendar } from "../../shared/commerce";
import { fillPlaceholders, placeholdersOf, type ContractDoc, type LegalKit } from "../../shared/legal";
import {
  bannerVerdict,
  blanksLeft,
  bucketOf,
  compareScan,
  dueEvents,
  dueList,
  kitPolicy,
  LEGAL2,
  libraryRows,
  paragraphsOf,
  parseRedline,
  placeChanges,
  redlineEmailText,
  scanMarkdown,
  signDocSchema,
  signStage,
  type Bucket,
  type SignRec,
} from "../../shared/legalplus";
import { api, ApiFailure } from "../api";
import { documentText, readAttachment } from "../docs/attach";
import { dealRoomZip, redlineDocx, signedPdf, slugOf } from "../legal/level2";
import { markdownToDocx, downloadBlob } from "../meeting/docx";
import { useProfile } from "../profile/profile";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type Legal = Extract<ResultExtra, { kind: "legal" }>;
const errText = (e: unknown) => (e instanceof ApiFailure ? e.message : (e as Error)?.message || "That didn't work. Please try again.");
const ended = (ex: Legal) => !ex.token || (ex.tokenExp ?? 0) < Date.now();
const ENDED = "This Legal Desk session has ended (sessions last 3 hours). Ask the desk for a new kit to use it again.";
/** Change the kit from its newest copy (a request may finish after another change). */
const saveKit = (id: string, patch: (k: LegalKit) => Partial<LegalKit>) => {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  if (cur?.kind === "legal") actions.updateExtra(id, { ...cur, kit: { ...cur.kit, ...patch(cur.kit) } });
};
const copy = async (t: string, what = "Copied.") => {
  try {
    await navigator.clipboard.writeText(t);
    actions.toast(what);
  } catch {
    actions.toast("Couldn't copy here: select the text and copy it.");
  }
};
const when = (s: number | null) => (s ? new Date(s * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const today = () => new Date().toISOString().slice(0, 10);

// ---- 1 contracts signed online -------------------------------------------------------------------------------

async function fileText(f: File): Promise<string> {
  if (/\.(txt|md)$/i.test(f.name)) return f.text();
  const a = await readAttachment(f);
  if (a.kind !== "doc") throw new Error("Use a PDF, Word (.docx) or text file for a contract.");
  return documentText(a);
}

export function SignTab({ r, ex }: { r: Result; ex: Legal }) {
  const kit = ex.kit;
  const profileName = useProfile((s) => s.profile.name);
  const [src, setSrc] = useState<"draft" | "file">(kit.contract ? "draft" : "file");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [title, setTitle] = useState(kit.contract?.title || "");
  const [from, setFrom] = useState(profileName?.trim() || kit.business || "");
  const [signers, setSigners] = useState([{ role: "You", name: "" }, { role: "Client", name: "" }]);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const keys = useMemo(() => (kit.contract ? placeholdersOf(kit.contract.body) : []), [kit.contract]);
  const body = src === "draft" ? (kit.contract ? fillPlaceholders(kit.contract.body, vals) : "") : file?.text ?? "";
  const left = blanksLeft(body);
  const recs = kit.signs ?? [];
  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = (await fileText(f)).replace(/--- Page \d+[^\n]*---\n?/g, "").trim();
      if (text.length < 200) throw new Error(`${f.name} has almost no text (a scanned contract can't be read yet).`);
      if (text.length > LEGAL2.maxBody) throw new Error(`${f.name} is too long to sign here (${LEGAL2.maxBody.toLocaleString("en-US")} characters at most).`);
      setFile({ name: f.name, text });
      if (!title) setTitle(f.name.replace(/\.[a-z0-9]+$/i, ""));
    } catch (e) {
      actions.toast(errText(e));
    }
  };
  const send = async () => {
    const doc = { title: title.trim(), from: from.trim(), body, signers: signers.map((s) => ({ role: s.role.trim(), name: s.name.trim() })) };
    const p = signDocSchema.safeParse(doc);
    if (!p.success) return actions.toast(p.error.issues[0]?.message ?? "Check the contract.");
    if (left.length) return actions.toast(`Fill in the blanks first: ${left.slice(0, 3).join(", ")}${left.length > 3 ? "…" : ""}`);
    if (!agree) return actions.toast("Tick the box to confirm you can send it.");
    setBusy(true);
    try {
      const res = await api.esignPublish({ visitorId: useStore.getState().visitorId, doc: p.data });
      actions.setQuota(res.quota);
      const rec: SignRec = { id: res.id, token: res.token, title: p.data.title, hash: res.hash, links: res.links, publishedAt: Date.now(), track: res.track };
      saveKit(r.id, (k) => ({ signs: [rec, ...(k.signs ?? [])].slice(0, 30) }));
      actions.toast("Ready to sign: send each person their own link.");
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
        Send a contract to be signed online. Each person gets a private link: they read it, type their name, draw a signature and agree to sign electronically. You see when each one opens and signs, and when everyone has, you get the signed PDF with a certificate (who signed, when, and the document's fingerprint). One publish from today's allowance; the page is checked before it goes online and stays up for {LEGAL2.signDays} days.
      </p>
      <div className="fin-bar">
        {kit.contract && <button type="button" className={`btn small ${src === "draft" ? "primary" : ""}`} onClick={() => setSrc("draft")}>Declan's contract</button>}
        <label className={`btn small ${src === "file" ? "primary" : ""}`} onClick={() => setSrc("file")}>
          {file ? `File: ${file.name}` : "Use your own file"}
          <input type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(e) => { setSrc("file"); void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      {src === "draft" && keys.length > 0 && (
        <>
          <p className="muted small">Fill in Declan's blanks: a contract can't go out for signing with any left.</p>
          <div className="fin-form lgl-form">
            {keys.slice(0, 40).map((k) => (
              <label key={k}>{k} <input value={vals[k] ?? ""} maxLength={160} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} placeholder={`[${k}]`} /></label>
            ))}
          </div>
        </>
      )}
      {src === "file" && file && <p className="muted small">Your file goes online as it is (names and all) for the people you send links to. Check it's the final version.</p>}
      <div className="fin-form lgl2-sendform">
        <label>Title <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Design services agreement" /></label>
        <label>Your business <input value={from} maxLength={80} onChange={(e) => setFrom(e.target.value)} placeholder="Northlight Studio" /></label>
      </div>
      <div className="lgl2-signers">
        {signers.map((s, i) => (
          <div key={i} className="lgl2-signer">
            <input value={s.role} maxLength={40} aria-label="Role" placeholder="Role, like Client" onChange={(e) => setSigners((v) => v.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
            <input value={s.name} maxLength={80} aria-label="Name (optional)" placeholder="Name (optional)" onChange={(e) => setSigners((v) => v.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            {signers.length > 1 && <button type="button" className="icon-btn" aria-label="Remove signer" onClick={() => setSigners((v) => v.filter((_, j) => j !== i))}>×</button>}
          </div>
        ))}
        {signers.length < LEGAL2.maxSigners && <button type="button" className="btn small" onClick={() => setSigners((v) => [...v, { role: "", name: "" }])}>Add a signer</button>}
      </div>
      <label className="small lgl2-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> This contract is mine to send, and the people I send links to have agreed to sign it electronically.</label>
      <div className="fin-bar">
        <button type="button" className="btn small primary" disabled={busy || body.length < 200} onClick={() => void send()}>{busy ? "Checking and sending…" : "Get signing links"}</button>
        {body.length >= 200 && left.length > 0 && <span className="muted small">{left.length} blank{left.length === 1 ? "" : "s"} left</span>}
        {body.length > 0 && body.length < 200 && <span className="muted small">Add a contract first.</span>}
      </div>
      {recs.map((rec) => (
        <SignCard key={rec.id} rec={rec} onChange={(n) => saveKit(r.id, (k) => ({ signs: n ? (k.signs ?? []).map((x) => (x.id === rec.id ? n : x)) : (k.signs ?? []).filter((x) => x.id !== rec.id) }))} />
      ))}
    </section>
  );
}

/** One signing page: who opened and signed, their links, the signed PDF. Also used for People Desk offers. */
export function SignCard({ rec, onChange }: { rec: SignRec; onChange: (next: SignRec | null) => void }) {
  const [busy, setBusy] = useState("");
  const st = signStage(rec.track);
  const setTrack = (track: SignRec["track"] | null) => onChange({ ...rec, track: track ?? { ...rec.track, online: false } });
  const refresh = async (quiet = false) => {
    try {
      const { track } = await api.esignStatus(rec.id, rec.token);
      setTrack(track);
    } catch (e) {
      if (!quiet) actions.toast(errText(e));
    }
  };
  useEffect(() => {
    if (st.stage !== "done" && st.stage !== "void" && rec.track.online) void refresh(true);
    // once when it shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pdf = async () => {
    setBusy("pdf");
    try {
      const { copy } = await api.esignCopy(rec.id, rec.token);
      downloadBlob(await signedPdf(copy, rec.id), `${slugOf(rec.title)}-signed.pdf`);
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy("");
    }
  };
  const cancel = async () => {
    if (!confirm("Cancel this contract? Nobody will be able to sign it.")) return;
    try {
      setTrack((await api.esignVoid(rec.id, rec.token)).track);
    } catch (e) {
      actions.toast(errText(e));
    }
  };
  const remove = async () => {
    if (!confirm("Delete the signing page and everything signed on it? Download the signed PDF first if you need it.")) return;
    try {
      await api.esignDelete(rec.id, rec.token);
    } catch {
      /* gone already */
    }
    onChange(null);
  };
  return (
    <div className="lgl-card lgl2-sign">
      <div className="lgl-head">
        <h4>{rec.title}</h4>
        <span className={`lgl2-stage ${st.stage}`}>{st.label}</span>
      </div>
      <div className="lgl2-steps">
        {(["Sent", "Opened", "Signed", "Done"] as const).map((s, i) => {
          const at = st.stage === "done" ? 4 : st.stage === "signing" ? 3 : st.stage === "opened" ? 2 : 1;
          return <b key={s} className={i < at && st.stage !== "void" ? "on" : ""}>{s}</b>;
        })}
      </div>
      <table className="fin-table">
        <thead><tr><th>Signer</th><th>Status</th><th>Their link</th></tr></thead>
        <tbody>
          {rec.track.signers.map((s, i) => (
            <tr key={i}>
              <td><b>{s.name || s.role}</b>{s.name && <span className="muted small"> · {s.role}</span>}</td>
              <td className="small">{s.signedAt ? <span className="lgl-green">Signed {when(s.signedAt)}</span> : s.openedAt ? `Opened ${when(s.openedAt)}` : <span className="muted">Not opened yet</span>}</td>
              <td>{rec.links[i] && !s.signedAt && st.stage !== "void" ? <button type="button" className="btn small" onClick={() => void copy(rec.links[i].url, `${rec.links[i].role}'s link copied. Send it to them yourself.`)}>Copy link</button> : <span className="muted small">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small lgl2-fp">Fingerprint (SHA-256) {rec.hash.slice(0, 16)}…{rec.hash.slice(-8)}</p>
      <div className="result-actions">
        {st.stage === "done" && <button type="button" className="btn small primary" disabled={busy === "pdf"} onClick={() => void pdf()}>{busy === "pdf" ? "Making the PDF…" : "Signed PDF + certificate"}</button>}
        {st.stage !== "done" && st.stage !== "void" && <button type="button" className="btn small" onClick={() => void refresh()}>Refresh</button>}
        {st.signed > 0 && st.stage !== "done" && <button type="button" className="btn small" disabled={busy === "pdf"} onClick={() => void pdf()}>PDF so far</button>}
        {st.stage !== "done" && st.stage !== "void" && st.stage !== "offline" && <button type="button" className="btn small" onClick={() => void cancel()}>Cancel</button>}
        <button type="button" className="btn small" onClick={() => void remove()}>Delete</button>
      </div>
    </div>
  );
}

// ---- 2 the redline ---------------------------------------------------------------------------------------------

export function RedlineTab({ r, ex }: { r: Result; ex: Legal }) {
  const docs = ex.kit.docs.filter((d) => d.review?.clauses.some((c) => c.level !== "green"));
  if (!ex.kit.docs.some((d) => d.review)) return <p className="muted small fin-empty">Review a contract in the Review tab first. Then Declan rewrites the clauses Naomi marked red and amber, as a Word file with tracked changes the other side can accept.</p>;
  if (!docs.length) return <p className="muted small fin-empty">Naomi didn't mark anything red or amber, so there's nothing to redline.</p>;
  return (
    <section>
      <p className="muted small">Declan rewrites each red and amber clause; code finds the exact words in the contract and puts the change there as a tracked change, with his reason as a comment. Open it in Word to accept or reject each one. Wesley writes the email that sends it. One step of this kit's session per contract.</p>
      {docs.map((d) => <RedlineCard key={d.file} r={r} ex={ex} d={d} />)}
    </section>
  );
}

function RedlineCard({ r, ex, d }: { r: Result; ex: Legal; d: ContractDoc }) {
  const [busy, setBusy] = useState(false);
  const flagged = d.review!.clauses.filter((c) => c.level !== "green");
  const rl = d.redline;
  const placed = useMemo(() => (rl ? placeChanges(paragraphsOf(d.text), rl.changes) : null), [rl, d.text]);
  const run = async () => {
    if (ended(ex)) return actions.toast(ENDED);
    setBusy(true);
    try {
      const res = await api.legalRedline({
        token: ex.token!,
        side: (r.task ?? ex.kit.need).slice(0, 1200),
        text: d.text.slice(0, 20_000),
        clauses: flagged.slice(0, LEGAL2.redlineMax).map((c) => ({ ref: c.ref, topic: c.topic, level: c.level as "red" | "amber", quote: c.quote, means: c.means, ask: c.ask })),
      });
      actions.noteMode(res.mode);
      const red = parseRedline(res.text);
      if (!red) return actions.toast("Declan's changes didn't come through. Try again.");
      saveKit(r.id, (k) => ({ docs: k.docs.map((x) => (x.file === d.file ? { ...x, redline: red } : x)) }));
      actions.log(`Declan redlined ${d.file}: ${red.changes.length} change${red.changes.length === 1 ? "" : "s"}, and Wesley wrote the email.`, "declan");
    } catch (e) {
      if (e instanceof ApiFailure && e.code === "token") actions.toast("This Legal Desk session has run out of steps. Ask the desk for a new kit.");
      else actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const word = () => {
    const out = redlineDocx(d.text, rl!.changes, `Redline: ${d.review!.title || d.file}`);
    downloadBlob(out.blob, `${slugOf(d.file.replace(/\.[a-z0-9]+$/i, ""))}-redline.docx`);
    if (out.unplaced) actions.toast(`${out.unplaced} change${out.unplaced === 1 ? "" : "s"} couldn't be placed word for word: listed at the end of the file.`);
  };
  return (
    <div className="lgl-card">
      <div className="lgl-head">
        <h4>{d.review!.title || d.file}</h4>
        <span className="muted small">{d.file} · {flagged.length} clause{flagged.length === 1 ? "" : "s"} to change</span>
      </div>
      <div className="result-actions">
        <button type="button" className={`btn small ${rl ? "" : "primary"}`} disabled={busy} onClick={() => void run()}>{busy ? "Declan is rewriting…" : rl ? "Redline again" : "Redline with Declan"}</button>
        {rl && <button type="button" className="btn small primary" onClick={word}>Word with tracked changes</button>}
        {rl?.email.body && <button type="button" className="btn small" onClick={() => void copy(redlineEmailText(rl), "Wesley's email copied.")}>Copy Wesley's email</button>}
      </div>
      {rl && placed && (
        <>
          <p className="muted small">{placed.placed.length} of {rl.changes.length} changes found in the contract word for word and tracked in place.{placed.unplaced.length ? " The rest are listed at the end of the Word file to make by hand." : ""} Names show as Naomi saw them ([Client], [party]): put them back in your own copy before sending.</p>
          <ul className="lgl2-changes">
            {rl.changes.map((c, i) => {
              const ok = placed.placed.some((p) => p.quote === c.quote && p.replacement === c.replacement);
              return (
                <li key={i}>
                  <div className="small"><b>{c.ref || "Clause"}</b> <span className={ok ? "lgl-found" : "lgl-lost"}>{ok ? "Tracked in place" : "Make by hand"}</span></div>
                  <p><del>{c.quote}</del> <ins>{c.replacement}</ins></p>
                  {c.why && <p className="muted small">{c.why}</p>}
                </li>
              );
            })}
          </ul>
          {rl.email.body && (
            <details>
              <summary className="small">Wesley's email{rl.email.subject ? `: ${rl.email.subject}` : ""}</summary>
              <pre className="lgl-text">{rl.email.body}</pre>
            </details>
          )}
        </>
      )}
    </div>
  );
}

// ---- 3 the contract library ------------------------------------------------------------------------------------

const BUCKETS: { k: Bucket; label: string }[] = [
  { k: "past", label: "Just passed" },
  { k: "30", label: "Next 30 days" },
  { k: "60", label: "31 to 60 days" },
  { k: "90", label: "61 to 90 days" },
];

export function LibraryTab() {
  const results = useStore((s) => s.results);
  const docs = useMemo(() => {
    const out: ContractDoc[] = [];
    const seen = new Set<string>();
    for (const x of results) {
      if (x.extra?.kind !== "legal") continue;
      for (const d of x.extra.kit.docs) {
        if (!d.review) continue;
        const k = `${d.file}|${d.review.title}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(d);
      }
    }
    return out;
  }, [results]);
  const business = results.reduce((b, x) => b || (x.extra?.kind === "legal" ? x.extra.kit.business ?? "" : ""), "");
  const t = today();
  const rows = useMemo(() => libraryRows(docs, t), [docs, t]);
  const due = useMemo(() => dueList(docs, t), [docs, t]);
  if (!docs.length) return <p className="muted small fin-empty">Every contract Naomi reviews, in every Legal Desk kit in this browser, lands here with what falls due in the next 90 days.</p>;
  const ics = () => {
    const ev = dueEvents(dueList(docs, t, 730));
    if (!ev.length) return actions.toast("No dates ahead to put in a calendar.");
    downloadBlob(new Blob([icsCalendar(ev)], { type: "text/calendar" }), "contract-library.ics");
  };
  const STATUS = { active: "Active", ending: "Ends soon", ended: "Ended", open: "No end date" } as const;
  return (
    <section>
      <p className="muted small">All {docs.length} contract{docs.length === 1 ? "" : "s"} Naomi has reviewed in this browser. When a contract renews on its own, the real end date is rolled on here from its length, and the last day to give notice is worked out from it. Things a side has to do every month or quarter are repeated for you.</p>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={ics}>Everything to my calendar (.ics)</button></div>
      <div className="lgl2-timeline">
        {BUCKETS.map((b) => {
          const items = due.filter((d) => bucketOf(d.days) === b.k);
          return (
            <div key={b.k} className={`lgl2-col b${b.k}`}>
              <h5>{b.label} <i>{items.length}</i></h5>
              {items.length === 0 && <p className="muted small">Nothing</p>}
              {items.map((d, i) => (
                <div key={i} className={`lgl2-due ${d.kind}`}>
                  <b>{d.date}</b>
                  <span>{d.what}{d.who && d.who !== "both" ? <em> · {d.who === "you" ? "you" : "them"}</em> : null}</span>
                  <small>{d.file}{d.computed ? " · worked out" : ""}</small>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <SendContracts docs={docs} business={business} />
      <ul className="lgl2-lib">
        {rows.map((x) => (
          <li key={`${x.file}-${x.title}`}>
            <div className="lgl-head"><b>{x.title}</b><span className={`lgl2-status ${x.status}`}>{STATUS[x.status]}</span></div>
            <div className="muted small">{x.file}</div>
            <div className="lgl-tally">
              <span className="lgl-pill red">{x.counts.red} push back</span>
              <span className="lgl-pill amber">{x.counts.amber} ask</span>
              <span className="lgl-pill green">{x.counts.green} fine</span>
            </div>
            <div className="small">{x.end ? <>Ends <b>{x.end}</b>{x.renews ? " and renews on its own" : ""}</> : "No end date"}{x.notice && <> · notice by <b>{x.notice}</b></>}</div>
            {x.next && <div className="small muted">Next: {x.next.date}, {x.next.what}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- 4 the live privacy scan ---------------------------------------------------------------------------------

export function ScanTab({ r, ex }: { r: Result; ex: Legal }) {
  const s = ex.kit.scan;
  const [url, setUrl] = useState(s?.url ?? "");
  const [busy, setBusy] = useState(false);
  const lorenzo = kitPolicy(ex.kit.terms);
  const [against, setAgainst] = useState<"site" | "lorenzo">(s?.policyText ? "site" : "lorenzo");
  const useSite = against === "site" && !!s?.policyText;
  const policy = useSite ? s!.policyText : lorenzo?.policy ?? "";
  const findings = useMemo(() => (s ? compareScan(s, policy, useSite ? "" : lorenzo?.cookies ?? "") : []), [s, policy, useSite, lorenzo?.cookies]);
  const run = async () => {
    if (ended(ex)) return actions.toast(ENDED);
    if (url.trim().length < 4) return actions.toast("Type your website's address.");
    setBusy(true);
    try {
      const { scan } = await api.legalScan({ token: ex.token!, url: url.trim() });
      saveKit(r.id, () => ({ scan }));
      setAgainst(scan.policyText ? "site" : "lorenzo");
      actions.log(`Lorenzo scanned ${new URL(scan.finalUrl).hostname}: ${scan.trackers.length} tracker${scan.trackers.length === 1 ? "" : "s"} and tools, ${scan.cookies.length} cookie${scan.cookies.length === 1 ? "" : "s"}, ${scan.forms.count} form${scan.forms.count === 1 ? "" : "s"}.`, "lorenzo");
    } catch (e) {
      if (e instanceof ApiFailure && e.code === "token") actions.toast("This Legal Desk session has run out of steps. Ask the desk for a new kit.");
      else actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const label = useSite ? "the site's own privacy page" : lorenzo ? "Lorenzo's privacy policy" : "no policy";
  const b = s ? bannerVerdict(s) : null;
  const report = () => s && downloadBlob(markdownToDocx(`# Privacy scan\n\n${scanMarkdown(s, findings, label)}`), `privacy-scan-${slugOf(new URL(s.finalUrl).hostname)}.docx`);
  return (
    <section>
      <p className="muted small">Lorenzo opens your live website and reads what it really does: the trackers and tools it loads, the cookies it sets, what its forms ask for, whether there's a cookie banner and a link to a privacy policy. Then it's compared with your privacy policy, by code, not AI. One step of this kit's session.</p>
      <div className="fin-bar">
        <input type="text" placeholder="yourshop.com" value={url} maxLength={300} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void run()} />
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void run()}>{busy ? "Scanning…" : s ? "Scan again" : "Scan my site"}</button>
      </div>
      {s && b && (
        <>
          <div className={`lgl2-banner ${b.level}`}><b>Cookie banner</b> {b.text}</div>
          <div className="fin-bar">
            <span className="small">Compared with:</span>
            {s.policyText && <button type="button" className={`btn small ${useSite ? "primary" : ""}`} onClick={() => setAgainst("site")}>Your live privacy page</button>}
            {lorenzo && <button type="button" className={`btn small ${!useSite ? "primary" : ""}`} onClick={() => setAgainst("lorenzo")}>Lorenzo's draft</button>}
            <button type="button" className="btn small" onClick={report}>Report (Word)</button>
          </div>
          <ul className="lgl2-findings">
            {findings.filter((f) => f.text !== b.text).map((f, i) => <li key={i}><span className={`lgl-dot ${f.level}`} /> {f.text}</li>)}
          </ul>
          <div className="lgl2-grid">
            <div className="lgl-card">
              <h4>Trackers and tools ({s.trackers.length})</h4>
              {s.trackers.length ? <ul className="lgl-steps">{s.trackers.map((t) => <li key={t.id}><b>{t.name}</b> <span className="muted small">{t.kind.replace("-", " ")}{t.consent ? " · needs consent" : ""}</span></li>)}</ul> : <p className="muted small">None seen.</p>}
              {s.hidden && <p className="muted small">A tag manager can load more after the page opens: check its container too.</p>}
            </div>
            <div className="lgl-card">
              <h4>Cookies on the first visit ({s.cookies.length})</h4>
              {s.cookies.length ? <ul className="lgl-steps">{s.cookies.map((c) => <li key={c.name}><b>{c.name}</b> <span className="muted small">{c.use} · {c.days === null ? "session" : `${c.days} days`}{c.secure ? "" : " · not Secure"}</span></li>)}</ul> : <p className="muted small">None set by the server. Scripts can still set some later.</p>}
            </div>
            <div className="lgl-card">
              <h4>Forms ({s.forms.count})</h4>
              <p className="small">{s.forms.fields.length ? `Asks for: ${s.forms.fields.join(", ")}.` : "No personal fields."}{s.forms.newsletter ? " Has a newsletter sign-up." : ""}</p>
              <p className="small">Privacy link: {s.privacyLink ? <a href={s.privacyLink} target="_blank" rel="noopener noreferrer">found</a> : <b className="lgl-red">missing</b>} · Terms link: {s.termsLink ? <a href={s.termsLink} target="_blank" rel="noopener noreferrer">found</a> : "missing"}</p>
            </div>
          </div>
          <p className="muted small">Scanned {new Date(s.scannedAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })} from {s.finalUrl}. Only what the first page load shows; general information, not legal advice.</p>
        </>
      )}
    </section>
  );
}

// ---- 5 the deal room -------------------------------------------------------------------------------------------

export function DealRoomTab({ ex }: { ex: Legal }) {
  const [busy, setBusy] = useState(false);
  const k = ex.kit;
  const signed = (k.signs ?? []).filter((s) => signStage(s.track).stage === "done").length;
  const reviewed = k.docs.filter((d) => d.review).length;
  const redlines = k.docs.filter((d) => d.redline).length;
  const dates = dueList(k.docs, today(), 730).length;
  const items: [string, boolean, string][] = [
    ["The contract (Word)", !!k.contract, "Declan's draft"],
    ["Signed PDFs with certificates", signed > 0, `${signed} signed by everyone`],
    ["Contract reviews (Word)", reviewed > 0, `${reviewed} reviewed`],
    ["Redlines with tracked changes, and the emails", redlines > 0, `${redlines} redlined`],
    ["Every date for your calendar (.ics and CSV)", dates > 0, `${dates} date${dates === 1 ? "" : "s"}`],
    ["Privacy scan of your site", !!k.scan, k.scan ? new URL(k.scan.finalUrl).hostname : "not scanned"],
    ["Terms and privacy page (HTML)", !!k.terms, "Lorenzo's page"],
    ["The letter (Word)", !!k.letter, k.letter?.kind ?? ""],
  ];
  const go = async () => {
    setBusy(true);
    try {
      const { blob, files } = await dealRoomZip(k, k.business || "Deal room");
      downloadBlob(blob, `deal-room-${slugOf(k.business || "legal")}.zip`);
      actions.toast(`Deal room ready: ${files.length} files.`);
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <p className="muted small">Everything for this deal in one ZIP, put together here in your browser, with a README that says what each file is.</p>
      <ul className="lgl2-room">
        {items.map(([t, on, note]) => <li key={t} className={on ? "on" : ""}><i>{on ? "✓" : "–"}</i><b>{t}</b><span className="muted small">{note}</span></li>)}
      </ul>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={busy} onClick={() => void go()}>{busy ? "Packing…" : "Download the deal room (ZIP)"}</button></div>
    </section>
  );
}
