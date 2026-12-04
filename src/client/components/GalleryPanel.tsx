import { useEffect, useMemo, useState } from "react";
import { previewHtml } from "../../shared/site";
import { pagesUi, usePages } from "../pages/pages";
import { SandboxPreview, type Device } from "./SiteExtras";
import { contestUi } from "./ContestEnter";
import { rewardsUi } from "./Rewards";

const ago = (t: number) => {
  const s = Date.now() / 1000 - t;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

/** Built on AgentFloor: websites and apps visitors chose to share. Open one, remix the idea. */
export function GalleryPanel() {
  const { open, items, loading, done, viewing, mine, busy } = usePages();
  const [tab, setTab] = useState<"gallery" | "mine">("gallery");
  const [device, setDevice] = useState<Device>("mobile");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (usePages.getState().viewing ? usePages.setState({ viewing: null }) : pagesUi.close());
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => {
    if (viewing) setDevice(viewing.item.kind === "app" ? "mobile" : "desktop");
  }, [viewing]);
  const srcDoc = useMemo(() => (viewing ? previewHtml(viewing.html) : ""), [viewing]);
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && pagesUi.close()}>
      <section className="card modal gallery-modal" role="dialog" aria-modal="true" aria-label="Gallery">
        <header className="modal-head">
          <div>
            <h2>{viewing ? viewing.item.title : "Built on AgentFloor"}</h2>
            <p className="muted small">
              {viewing
                ? `${viewing.item.kind === "app" ? "App by App Studio" : viewing.item.kind === "game" ? "Game by Game Studio" : "Website by Ravi"}${viewing.item.holder ? " · built by a holder" : ""} · ${ago(viewing.item.createdAt)}${viewing.item.remixes ? ` · remixed ${viewing.item.remixes}×` : ""}`
                : "Websites and apps visitors built with the team and chose to share. Open one, then remix the idea into your own."}
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={pagesUi.close}>×</button>
        </header>
        <div className="modal-body">
          {viewing ? (
            <div className="gallery-view">
              {viewing.item.summary && <p>{viewing.item.summary}</p>}
              <div className="site-toolbar">
                <div className="seg" role="group" aria-label="Preview size">
                  {(["mobile", "tablet", "desktop"] as Device[]).map((d) => (
                    <button key={d} type="button" className={device === d ? "on" : ""} aria-pressed={device === d} onClick={() => setDevice(d)}>
                      {d === "desktop" ? "🖥 Desktop" : d === "tablet" ? "Tablet" : "📱 Phone"}
                    </button>
                  ))}
                </div>
              </div>
              <SandboxPreview srcDoc={srcDoc} device={device} height={460} title={viewing.item.title} />
              {viewing.item.task && (
                <p className="muted small">
                  <b>The idea:</b> {viewing.item.task}
                </p>
              )}
              <div className="result-actions">
                <button type="button" className="btn small primary" onClick={() => pagesUi.remix(viewing.item)}>🔁 Remix this idea</button>
                <a className="btn small" href={viewing.item.url} target="_blank" rel="noopener">Open full page</a>
                <a className="btn small ghost" href={`${viewing.item.url}/report`} target="_blank" rel="noopener">Report</a>
                <button type="button" className="btn small ghost" onClick={() => usePages.setState({ viewing: null })}>← Back to the gallery</button>
              </div>
            </div>
          ) : (
            <>
              <div className="seg gallery-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === "gallery"} className={tab === "gallery" ? "on" : ""} onClick={() => setTab("gallery")}>Gallery</button>
                <button type="button" role="tab" aria-selected={tab === "mine"} className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")}>
                  My pages{mine.length ? ` (${mine.length})` : ""}
                </button>
              </div>
              {tab === "gallery" ? (
                <>
                  {!items.length && !loading && <p className="muted">Nothing here yet. Build a website or an app, press Publish, and be the first.</p>}
                  <div className="gallery-grid">
                    {items.map((it) => (
                      <button key={it.slug} type="button" className={`gallery-card gc-${it.kind}`} onClick={() => void pagesUi.view(it.slug)}>
                        <span className="gc-tags">
                          <span className="gc-kind">{it.kind === "app" ? "APP" : it.kind === "game" ? "GAME" : "WEBSITE"}</span>
                          {it.holder && <span className="gc-holder" title="Published by a verified $AGFL holder">Built by a holder</span>}
                        </span>
                        <b>{it.title}</b>
                        <span className="gc-sum">{it.summary || it.task}</span>
                        <span className="muted small">{ago(it.createdAt)}{it.remixes ? ` · ${it.remixes} remix${it.remixes > 1 ? "es" : ""}` : ""}</span>
                      </button>
                    ))}
                  </div>
                  {loading && <p className="muted small">Loading…</p>}
                  {!done && !loading && items.length > 0 && (
                    <button type="button" className="btn small" onClick={() => void pagesUi.load()}>Show more</button>
                  )}
                </>
              ) : (
                <>
                  {!mine.length && <p className="muted">You haven't published anything from this browser yet.</p>}
                  <ul className="my-pages">
                    {mine.map((p) => (
                      <li key={p.slug}>
                        <div>
                          <b>{p.title}</b> <span className="muted small">{p.kind === "app" ? "app" : p.kind === "game" ? "game" : "website"}{p.gallery ? " · in the gallery" : ""} · {Math.max(0, Math.ceil((p.expiresAt - Date.now() / 1000) / 86400))} days left</span>
                          <br />
                          <a className="small" href={p.url} target="_blank" rel="noopener">{p.url.replace(/^https?:\/\//, "")}</a>
                        </div>
                        <span className="result-actions">
                          <button type="button" className="btn small" onClick={() => rewardsUi.cardPage(p.slug, p.token, p.title, p.kind === "app" ? "app" : p.kind === "game" ? "game" : "site")}>📣 Share card</button>
                          {contestUi.open() && (
                            <button type="button" className="btn small primary" onClick={() => contestUi.enterPage(p.slug, p.token, p.title)}>🏆 Enter the contest</button>
                          )}
                          <button type="button" className="btn small danger" disabled={busy} onClick={() => void pagesUi.unpublish(p.slug, p.token)}>Unpublish</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
