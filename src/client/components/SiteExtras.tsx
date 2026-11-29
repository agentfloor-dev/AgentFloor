import { useMemo, useState } from "react";
import { HERO_SRC, previewHtml, SITE_LIMITS } from "../../shared/site";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { useStore, type Result, type ResultExtra } from "../store";
import { PublishBox } from "./PublishBox";
import { LaunchItButton } from "./LaunchItButton";

type Site = Extract<ResultExtra, { kind: "site" }>;
export type Device = "desktop" | "tablet" | "mobile";
const WIDTH: Record<Device, number> = { desktop: 1280, tablet: 768, mobile: 390 };

function dataUrlBytes(url: string): Uint8Array {
  const bin = atob(url.split(",")[1] ?? "");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * The generated page runs only inside a sandboxed iframe (scripts allowed, but no same-origin
 * access, no popups, no navigation of the app, no form posts) plus a strict CSP in the document.
 */
function Preview({ site, device, height }: { site: Site; device: Device; height: number }) {
  const srcDoc = useMemo(() => previewHtml(site.html, site.hero?.dataUrl), [site.html, site.hero]);
  return <SandboxPreview srcDoc={srcDoc} device={device} height={height} title="Website preview" />;
}

/** A generated page in a locked-down iframe, scaled to fit the panel at the chosen device width. */
export function SandboxPreview({ srcDoc, device, height, title }: { srcDoc: string; device: Device; height: number; title: string }) {
  const [box, setBox] = useState(0);
  const w = WIDTH[device];
  const scale = box ? Math.min(1, box / w) : 1;
  return (
    <div className="site-stage" ref={(el) => {
        if (el && el.clientWidth !== box) setBox(el.clientWidth);
      }} style={{ height }}>
      <div className="site-frame" style={{ width: w, height: height / scale, transform: `scale(${scale})` }}>
        <iframe title={title} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={srcDoc} />
      </div>
    </div>
  );
}

export function SiteExtras({ r, site }: { r: Result; site: Site }) {
  const [device, setDevice] = useState<Device>("desktop");
  const [full, setFull] = useState(false);
  const [change, setChange] = useState("");
  const running = useStore((s) => s.running);
  const owner = useStore((s) => s.quota?.owner ?? false);
  const base = slugify(site.plan.title || r.title) || "website";
  const left = owner ? 99 : SITE_LIMITS.revisions - site.revisions;

  const downloadHtml = () => {
    const html = site.hero ? site.html.split(HERO_SRC).join(site.hero.dataUrl) : site.html;
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${base}.html`);
  };
  const downloadZip = async () => {
    const { default: PizZip } = await import("pizzip");
    const zip = new PizZip();
    zip.file("index.html", site.html);
    if (site.hero) zip.file(HERO_SRC, dataUrlBytes(site.hero.dataUrl));
    zip.file(
      "README.txt",
      `${site.plan.title}\n\nBuilt by Ravi at AgentFloor.\n\nOpen index.html in a browser to view it. To put it online, upload this folder to any static host (for example Cloudflare Pages, Netlify or GitHub Pages).\n${site.hero ? "\nThe hero image (assets/hero.jpg) is AI-generated.\n" : ""}`,
    );
    downloadBlob(zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${base}.zip`);
  };
  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (change.trim().length < 3) return;
    void services.docs?.reviseSite(r.id, change.trim());
    setChange("");
  };

  const toolbar = (
    <div className="site-toolbar">
      <div className="seg" role="group" aria-label="Preview size">
        {(["desktop", "tablet", "mobile"] as Device[]).map((d) => (
          <button key={d} type="button" className={device === d ? "on" : ""} aria-pressed={device === d} onClick={() => setDevice(d)}>
            {d === "desktop" ? "🖥 Desktop" : d === "tablet" ? "Tablet" : "📱 Mobile"}
          </button>
        ))}
      </div>
      <button type="button" className="btn small" onClick={() => setFull((v) => !v)}>
        {full ? "Close full screen" : "⛶ Full screen"}
      </button>
    </div>
  );

  return (
    <div className="doc-extras site-extras">
      {toolbar}
      <Preview site={site} device={device} height={420} />
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => void downloadZip()}>Download .zip</button>
        <button type="button" className="btn small" onClick={downloadHtml}>Download .html</button>
      </div>
      <PublishBox r={r} defaultSummary={site.plan.summary} />
      <LaunchItButton r={r} what={`${site.plan.title}: ${site.plan.summary}`} context={`<product>\n${JSON.stringify({ title: site.plan.title, summary: site.plan.summary, sections: site.plan.sections.map((x) => ({ heading: x.heading, body: x.body.slice(0, 300) })) }).slice(0, 6000)}\n</product>`} />
      <form className="follow-up" onSubmit={ask}>
        <label htmlFor="site-change" className="sr-only">Ask Ravi for a change</label>
        <input
          id="site-change"
          value={change}
          maxLength={1000}
          disabled={left <= 0}
          placeholder={left > 0 ? "Ask Ravi for a change, e.g. “Make the header dark blue and add a pricing section”" : "No changes left for this website"}
          onChange={(e) => setChange(e.target.value)}
        />
        <button type="submit" className="btn small primary" disabled={running || left <= 0 || change.trim().length < 3}>
          Ask Ravi
        </button>
      </form>
      <p className="muted small">
        {owner ? "Owner mode: unlimited changes" : `${left} of ${SITE_LIMITS.revisions} changes left`} · The preview runs in a locked sandbox. Download the files to put the site online anywhere.
        {site.hero ? " The hero image is AI-generated." : ""}
      </p>
      {site.fixes.length > 0 && <p className="muted small">Omar's check: {site.fixes.join(" · ")}.</p>}
      <details className="sheet-preview">
        <summary>View code <span className="muted small">({Math.round(site.html.length / 1024)} KB)</span></summary>
        <pre className="site-code">{site.html}</pre>
      </details>

      {full && (
        <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && setFull(false)}>
          <section className="card modal site-modal" role="dialog" aria-modal="true" aria-label="Website preview">
            <header className="modal-head">
              <div>
                <h2>{site.plan.title}</h2>
                <p className="muted small">Preview · built by Ravi</p>
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setFull(false)}>×</button>
            </header>
            <div className="modal-body">
              {toolbar}
              <Preview site={site} device={device} height={Math.max(360, window.innerHeight - 190)} />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
