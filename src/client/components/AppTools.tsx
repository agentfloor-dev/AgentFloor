// App Studio v2: the tools around a delivered app. Clara's roadmap as GitHub issues, Henrik's
// architecture, Aiko's screen map, Priya's database and demo data, Zoe's tests that run in the
// prototype, and Kofi's one-click security fixes. Pictures and tests run in the browser.
import { useEffect, useMemo, useRef, useState } from "react";
import { APP_LIMITS } from "../../shared/app";
import { roadmapIssues, seedTables, withZoe, zoeChange, zoePlan, type ZoeResult } from "../../shared/appkit";
import { toCsv } from "../../shared/commerce";
import { previewHtml } from "../../shared/site";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { useStore, type Result } from "../store";
import { createIssues, savedToken } from "../studio/github";
import { architectureDiagram, schemaDiagram, screenMap } from "../studio/media";
import type { AppBuild } from "../studio/studio";
import { usePicture } from "./OnchainExtras";

const csvBlob = (text: string) => new Blob([text], { type: "text/csv;charset=utf-8" });
const errText = (e: unknown) => (e as Error)?.message || "That didn't work. Please try again.";

export function AppTools({ r, app, base }: { r: Result; app: AppBuild; base: string }) {
  return (
    <div className="studio-media">
      <Roadmap app={app} base={base} />
      <Architecture app={app} base={base} />
      <Screens app={app} base={base} />
      <Database app={app} base={base} />
      <Tests r={r} app={app} />
      <Security r={r} app={app} />
    </div>
  );
}

// ---- Clara: the roadmap as GitHub issues ----------------------------------------------------------------------
function Roadmap({ app, base }: { app: AppBuild; base: string }) {
  const issues = useMemo(() => roadmapIssues(app), [app]);
  const [repo, setRepo] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  if (!issues.length) return null;
  const csv = () => downloadBlob(csvBlob(toCsv([["Title", "Body", "Labels"], ...issues.map((i) => [i.title, i.body, i.labels.join(", ")])], true)), `${base}-roadmap.csv`);
  const send = async () => {
    setBusy(true);
    setErr("");
    setDone(0);
    try {
      setUrl(await createIssues({ token: savedToken(), repo, issues, onProgress: setDone }));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const counts = issues.reduce<Record<string, number>>((m, i) => ((m[i.labels[0]] = (m[i.labels[0]] ?? 0) + 1), m), {});
  return (
    <section className="studio-card">
      <header>
        <b>Clara's roadmap</b>
        <span className="muted small">
          {issues.length} issues, labelled and ready: {Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(" · ")}. As GitHub issues in your repository, or a CSV for Linear, Jira or Trello.
        </span>
      </header>
      <ul className="app-issues">
        {issues.slice(0, 5).map((i) => (
          <li key={i.title}>
            <span>{i.title}</span>
            {i.labels.slice(0, 2).map((l) => (
              <em key={l}>{l}</em>
            ))}
          </li>
        ))}
        {issues.length > 5 && <li className="muted small">+ {issues.length - 5} more</li>}
      </ul>
      <div className="result-actions">
        <button type="button" className="btn small" onClick={csv}>
          Roadmap (.csv)
        </button>
        <input aria-label="Your GitHub repository" placeholder="owner/repository" value={repo} onChange={(e) => setRepo(e.target.value)} disabled={busy} />
        <button type="button" className="btn small primary" disabled={busy || repo.trim().length < 3} onClick={() => void send()}>
          {busy ? `Creating ${done}/${issues.length}…` : `Create ${issues.length} issues`}
        </button>
      </div>
      {url ? (
        <p className="small">
          Done. <a href={url} target="_blank" rel="noopener noreferrer">Open the issues</a>
        </p>
      ) : (
        <p className="muted small">Uses the GitHub token from “Send to GitHub” above. It goes only to GitHub, never to AgentFloor.</p>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Henrik, Aiko and Priya: the pictures --------------------------------------------------------------------
function Architecture({ app, base }: { app: AppBuild; base: string }) {
  const pic = usePicture(() => architectureDiagram(app), [app.arch, app.design, app.spec]);
  return (
    <section className="studio-card">
      <header>
        <b>The architecture</b>
        <span className="muted small">Henrik's boxes and arrows: the prototype, the {app.arch.api.length} endpoints and the {app.arch.entities.length} tables behind them.</span>
      </header>
      {pic && <img className="frames-sheet" src={pic.url} alt={`Architecture of ${app.spec.title}`} />}
      {pic && (
        <button type="button" className="btn small" onClick={() => downloadBlob(pic.blob, `${base}-architecture.png`)}>
          Architecture (.png)
        </button>
      )}
    </section>
  );
}

function Screens({ app, base }: { app: AppBuild; base: string }) {
  const pic = usePicture(() => screenMap(app), [app.design, app.spec]);
  if (!app.design.screens.length) return null;
  return (
    <section className="studio-card">
      <header>
        <b>Every screen</b>
        <span className="muted small">Aiko's map: each of the {app.design.screens.length} screens in a phone frame, with where it leads.</span>
      </header>
      {pic && <img className="frames-sheet" src={pic.url} alt={`Screen map of ${app.spec.title}`} />}
      {pic && (
        <button type="button" className="btn small" onClick={() => downloadBlob(pic.blob, `${base}-screens.png`)}>
          Screen map (.png)
        </button>
      )}
    </section>
  );
}

function Database({ app, base }: { app: AppBuild; base: string }) {
  const pic = usePicture(() => schemaDiagram(app), [app.arch, app.spec]);
  const tables = useMemo(() => seedTables(app.files.find((f) => f.path === "database/seed.sql")?.content ?? ""), [app.files]);
  const rows = tables.reduce((n, t) => n + t.rows.length, 0);
  const data = async () => {
    if (tables.length === 1) return downloadBlob(csvBlob(toCsv([tables[0].columns, ...tables[0].rows], true)), `${base}-${tables[0].table}.csv`);
    const { default: PizZip } = await import("pizzip");
    const zip = new PizZip();
    for (const t of tables) zip.file(`${t.table}.csv`, toCsv([t.columns, ...t.rows], true));
    downloadBlob(zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${base}-demo-data.zip`);
  };
  if (!app.arch.entities.length) return null;
  return (
    <section className="studio-card">
      <header>
        <b>The database, drawn</b>
        <span className="muted small">
          Priya's tables and the links between them{tables.length ? `, plus the demo data: ${rows} rows in ${tables.length} table${tables.length === 1 ? "" : "s"}` : ""}.
        </span>
      </header>
      {pic && <img className="frames-sheet" src={pic.url} alt={`Database diagram of ${app.spec.title}`} />}
      <div className="result-actions">
        {pic && (
          <button type="button" className="btn small" onClick={() => downloadBlob(pic.blob, `${base}-database.png`)}>
            Database (.png)
          </button>
        )}
        {tables.length > 0 && (
          <button type="button" className="btn small" onClick={() => void data()}>
            Demo data ({tables.length === 1 ? ".csv" : ".zip of CSVs"})
          </button>
        )}
      </div>
    </section>
  );
}

// ---- Zoe: tests that run in the prototype ---------------------------------------------------------------------
function Tests({ r, app }: { r: Result; app: AppBuild }) {
  const [results, setResults] = useState<ZoeResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<string | null>(null);
  const nonce = useRef("");
  const running = useStore((s) => s.running);
  const owner = useStore((s) => s.quota?.owner ?? false);
  const left = owner ? 99 : APP_LIMITS.revisions - app.revisions;
  const plan = useMemo(() => zoePlan(app.arch, app.design), [app.arch, app.design]);

  useEffect(() => {
    if (!busy) return;
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { zoe?: string; results?: ZoeResult[] } | null;
      if (!d || d.zoe !== nonce.current || !Array.isArray(d.results)) return;
      setResults(d.results.slice(0, 40).map((x) => ({ name: String(x.name).slice(0, 120), pass: !!x.pass, detail: String(x.detail ?? "").slice(0, 200) })));
      setBusy(false);
      setDoc(null);
    };
    addEventListener("message", onMsg);
    const t = window.setTimeout(() => {
      setResults((cur) => cur ?? [{ name: "Zoe's test run", pass: false, detail: "the prototype didn't answer within 40 seconds" }]);
      setBusy(false);
      setDoc(null);
    }, 40_000);
    return () => {
      removeEventListener("message", onMsg);
      window.clearTimeout(t);
    };
  }, [busy]);

  // a new version gets a fresh run
  useEffect(() => setResults(null), [app.html]);

  const run = () => {
    nonce.current = `z${Math.random().toString(36).slice(2)}`;
    setResults(null);
    setBusy(true);
    setDoc(previewHtml(withZoe(app.html, plan, nonce.current)));
  };
  const fails = results?.filter((x) => !x.pass) ?? [];
  return (
    <section className="studio-card">
      <header>
        <b>Zoe's tests, run for real</b>
        <span className="muted small">
          She opens the prototype in a locked sandbox, calls {plan.api.length} endpoints of its demo store, tries an empty form and visits {plan.screens.length} screens. Pass or fail, nothing invented.
        </span>
      </header>
      {results && (
        <ul className="zoe-results">
          {results.map((x, i) => (
            <li key={i} className={x.pass ? "pass" : "fail"}>
              <b>{x.pass ? "PASS" : "FAIL"}</b> {x.name}
              {!x.pass && x.detail && <span className="muted small"> · {x.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy} onClick={run}>
          {busy ? "Zoe is testing…" : results ? "Run again" : "Run the tests"}
        </button>
        {results && <span className="muted small">{results.length - fails.length} of {results.length} passed</span>}
        {fails.length > 0 && (
          <button type="button" className="btn small" disabled={running || left <= 0} onClick={() => void services.docs?.reviseApp(r.id, zoeChange(fails))} title="Uses one change">
            Send the failures to Mateo
          </button>
        )}
      </div>
      {doc && <iframe className="zoe-frame" title="Zoe's test run" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={doc} />}
    </section>
  );
}

// ---- Kofi: security fixes in one click -------------------------------------------------------------------------
function Security({ r, app }: { r: Result; app: AppBuild }) {
  const running = useStore((s) => s.running);
  const f = app.security.findings;
  if (!f.length) return null;
  const by = (s: string) => f.filter((x) => x.severity === s).length;
  return (
    <section className="studio-card">
      <header>
        <b>Kofi's security fixes</b>
        <span className="muted small">
          {f.length} finding{f.length === 1 ? "" : "s"}: {by("high")} high, {by("medium")} medium, {by("low")} low. One click sends the list to Mateo (prototype) and Felix (backend). The API stays the same.
        </span>
      </header>
      <ul className="zoe-results">
        {f.slice(0, 6).map((x, i) => (
          <li key={i} className={x.severity === "low" ? "" : "fail"}>
            <b>{x.severity.toUpperCase()}</b> {x.issue}
          </li>
        ))}
      </ul>
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={running || !!app.secFixed} onClick={() => void services.docs?.fixSecurity(r.id)}>
          {app.secFixed ? "Fixed by Mateo and Felix" : "Fix all"}
        </button>
        <span className="muted small">Doesn't use one of your changes. Sign-in stays a next step.</span>
      </div>
    </section>
  );
}
