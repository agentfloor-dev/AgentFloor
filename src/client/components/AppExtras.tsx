import { useMemo, useState } from "react";
import { APP_LIMITS } from "../../shared/app";
import { previewHtml } from "../../shared/site";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { useStore, type Result } from "../store";
import { projectFiles, slug, type AppBuild } from "../studio/studio";
import { SandboxPreview, type Device } from "./SiteExtras";
import { PublishBox } from "./PublishBox";
import { GitHubBox } from "./GitHubBox";
import { LaunchItButton } from "./LaunchItButton";
import { AppTools } from "./AppTools";
import { AppLevelUp } from "./AppLevelUp";
import { projectZipFull } from "../studio/storekit";

/** An App Studio build: the clickable prototype, the project download, its files, and changes. */
export function AppExtras({ r, app }: { r: Result; app: AppBuild }) {
  const [device, setDevice] = useState<Device>("mobile");
  const [full, setFull] = useState(false);
  const [change, setChange] = useState("");
  const [area, setArea] = useState<"frontend" | "backend">("frontend");
  const [open, setOpen] = useState<string | null>(null);
  const running = useStore((s) => s.running);
  const owner = useStore((s) => s.quota?.owner ?? false);
  const srcDoc = useMemo(() => previewHtml(app.html), [app.html]);
  const files = useMemo(() => projectFiles(app, r.markdown), [app, r.markdown]);
  const left = owner ? 99 : APP_LIMITS.revisions - app.revisions;
  const base = slug(app.spec.title);
  const kb = Math.max(1, Math.round(files.reduce((n, f) => n + f.content.length, 0) / 1024));

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (change.trim().length < 3) return;
    void services.docs?.reviseApp(r.id, change.trim(), area);
    setChange("");
  };

  const toolbar = (
    <div className="site-toolbar">
      <div className="seg" role="group" aria-label="Preview size">
        {(["mobile", "tablet", "desktop"] as Device[]).map((d) => (
          <button key={d} type="button" className={device === d ? "on" : ""} aria-pressed={device === d} onClick={() => setDevice(d)}>
            {d === "desktop" ? "🖥 Desktop" : d === "tablet" ? "Tablet" : "📱 Phone"}
          </button>
        ))}
      </div>
      <button type="button" className="btn small" onClick={() => setFull((v) => !v)}>
        {full ? "Close full screen" : "⛶ Full screen"}
      </button>
    </div>
  );

  return (
    <div className="doc-extras site-extras app-extras">
      <div className="app-verdict">
        <span className={`stamp ${app.review.verdict}`}>{app.review.verdict === "approved" ? "Approved" : "Needs more work"}</span>
        <span className="muted small">
          {app.spec.features.length} features · {app.design.screens.length} screens · {app.arch.api.length} endpoints · {app.qa.bugs.length} bugs found · {app.security.findings.length} security notes
          {app.firstVerdict === "revise" ? " · one fix round" : ""}
        </span>
      </div>
      {toolbar}
      <SandboxPreview srcDoc={srcDoc} device={device} height={460} title="App prototype" />
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void projectZipFull(r.id, r.markdown).then((b) => downloadBlob(b, `${base}.zip`))}>
          Download project (.zip)
        </button>
        <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([app.html], { type: "text/html;charset=utf-8" }), `${base}-prototype.html`)}>
          Prototype (.html)
        </button>
      </div>
      <PublishBox r={r} defaultSummary={app.spec.pitch} />
      <LaunchItButton r={r} what={`${app.spec.title}: ${app.spec.pitch}`} context={`<product>\n${r.markdown.slice(0, 6000)}\n</product>`} />
      <GitHubBox name={base} description={app.spec.pitch || app.spec.title} files={() => projectFiles(app, r.markdown)} />
      <AppTools r={r} app={app} base={base} />
      <AppLevelUp r={r} app={app} base={base} />
      <form className="follow-up" onSubmit={ask}>
        <label htmlFor="app-part" className="sr-only">Which part to change</label>
        <select id="app-part" value={area} onChange={(e) => setArea(e.target.value as "frontend" | "backend")} disabled={left <= 0} title="Mateo changes a screen, Felix changes the backend. The rest stays as it is.">
          <option value="frontend">A screen (Mateo)</option>
          <option value="backend">The backend (Felix)</option>
        </select>
        <label htmlFor="app-change" className="sr-only">Describe the change</label>
        <input
          id="app-change"
          value={change}
          maxLength={1000}
          disabled={left <= 0}
          placeholder={
            left <= 0
              ? "No changes left for this app"
              : area === "backend"
                ? "Change one endpoint or rule, e.g. “Return recipes newest first”"
                : "Change one screen, e.g. “Add a cooking timer to the recipe screen”"
          }
          onChange={(e) => setChange(e.target.value)}
        />
        <button type="submit" className="btn small primary" disabled={running || left <= 0 || change.trim().length < 3}>
          Ask {area === "backend" ? "Felix" : "Mateo"}
        </button>
      </form>
      {!!app.history?.length && (
        <div className="app-versions">
          <ol>
            <li>
              <b>v1</b> <span className="muted small">Built by App Studio</span>
            </li>
            {app.history.map((h) => (
              <li key={h.v}>
                <b>v{h.v}</b> {h.who}: {h.what}{" "}
                <span className="muted small">
                  · {h.changes.length ? h.changes.map((c) => `${c.path} +${c.plus} −${c.minus}`).join(", ") : "no file changed"}
                </span>
              </li>
            ))}
          </ol>
          {app.prev && (
            <button type="button" className="btn small ghost" disabled={running} onClick={() => services.docs?.undoApp(r.id)}>
              Back to v{app.history.length}
            </button>
          )}
        </div>
      )}
      <p className="muted small">
        {owner ? "Owner mode: unlimited changes" : `${left} of ${APP_LIMITS.revisions} changes left`} · The prototype runs in a locked sandbox with demo data. The download has the backend, database, tests and deploy files too. AI-generated code: review and test it before real use.
      </p>
      <details className="sheet-preview app-files">
        <summary>
          Project files <span className="muted small">({files.length} files, {kb} KB)</span>
        </summary>
        <ul className="app-tree">
          {files.map((f) => (
            <li key={f.path}>
              <button type="button" className={`linkish ${open === f.path ? "on" : ""}`} onClick={() => setOpen(open === f.path ? null : f.path)}>
                {f.path}
              </button>
              <span className="muted small"> {Math.max(1, Math.round(f.content.length / 1024))} KB</span>
              {open === f.path && <pre className="site-code">{f.content}</pre>}
            </li>
          ))}
        </ul>
      </details>

      {full && (
        <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && setFull(false)}>
          <section className="card modal site-modal" role="dialog" aria-modal="true" aria-label="App prototype">
            <header className="modal-head">
              <div>
                <h2>{app.spec.title}</h2>
                <p className="muted small">Prototype · built by App Studio</p>
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setFull(false)}>×</button>
            </header>
            <div className="modal-body">
              {toolbar}
              <SandboxPreview srcDoc={srcDoc} device={device} height={Math.max(360, window.innerHeight - 190)} title="App prototype" />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
