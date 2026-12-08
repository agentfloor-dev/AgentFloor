import { useState } from "react";
import { approval } from "../trust/approval";
import { pageHtml, pagesUi, usePages } from "../pages/pages";
import { actions, useStore, type Result } from "../store";
import { contestNudge } from "../contestNudge";
import { contestUi } from "./ContestEnter";
import { rewardsUi } from "./Rewards";

/** Put a website or app prototype online (pages.agentfloor.works), and optionally in the gallery. */
export function PublishBox({ r, defaultSummary }: { r: Result; defaultSummary: string }) {
  const ex = r.extra?.kind === "site" || r.extra?.kind === "app" || r.extra?.kind === "game" ? r.extra : null;
  const busy = usePages((s) => s.busy);
  const [form, setForm] = useState(false);
  const [title, setTitle] = useState(r.title.slice(0, 80));
  const [summary, setSummary] = useState(defaultSummary.slice(0, 300));
  const [gallery, setGallery] = useState(true);
  // "Publish and enter": publish, then open the contest entry for the new page
  const [enter, setEnter] = useState(false);
  if (!ex) return null;
  const pub = ex.published;
  const changed = pub ? (pageHtml(r)?.length ?? 0) !== pub.htmlLength : false;

  if (pub) {
    const days = Math.max(0, Math.ceil((pub.expiresAt - Date.now() / 1000) / 86400));
    return (
      <div className="publish-box live">
        <p className="small">
          <span className="live-dot" aria-hidden="true" /> <b>Online</b> at{" "}
          <a href={pub.url} target="_blank" rel="noopener">{pub.url.replace(/^https?:\/\//, "")}</a> · {days} days left
          {pub.gallery ? " · in the gallery" : ""}
        </p>
        <div className="result-actions">
          <button
            type="button"
            className="btn small"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(pub.url);
                actions.toast("Link copied.");
              } catch {
                actions.toast(pub.url);
              }
            }}
          >
            Copy link
          </button>
          {changed && (
            <button type="button" className="btn small primary" disabled={busy} onClick={() => void pagesUi.update(r, { html: true })}>
              Update online version
            </button>
          )}
          <button type="button" className="btn small" disabled={busy} onClick={() => void pagesUi.update(r, { gallery: !pub.gallery })}>
            {pub.gallery ? "Remove from gallery" : "Add to gallery"}
          </button>
          <button type="button" className="btn small primary" onClick={() => rewardsUi.cardPage(pub.slug, pub.token, r.title, r.extra?.kind === "app" ? "app" : r.extra?.kind === "game" ? "game" : "site")} title="A page of its own to post on X or Telegram; you earn points when people open it">
            📣 Share card
          </button>
          {contestNudge.canEnter() && (
            <button type="button" className="btn small primary" onClick={() => contestUi.enterPage(pub.slug, pub.token, r.title.slice(0, 80))} title={`Enter it in the Holiday Build Contest (${contestNudge.label()})`}>
              🏆 Enter the contest
            </button>
          )}
          <button type="button" className="btn small danger" disabled={busy} onClick={() => void pagesUi.unpublish(pub.slug, pub.token, r.id)}>
            Unpublish
          </button>
        </div>
      </div>
    );
  }

  if (!form)
    return (
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => approval.gate(r, "publish it", () => { setEnter(false); setForm(true); })} title="Put it online at its own address, and share it in the gallery if you like">
          🌍 Publish
        </button>
        {contestNudge.canEnter() && (
          <button type="button" className="btn small primary" onClick={() => approval.gate(r, "publish it", () => { setEnter(true); setForm(true); })} title={`Publish it and enter it in the Holiday Build Contest (${contestNudge.label()})`}>
            🏆 Publish and enter the contest
          </button>
        )}
      </div>
    );

  return (
    <form
      className="publish-box"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        void pagesUi.publish(r, { title: title.trim(), summary: summary.trim(), gallery }).then((ok) => {
          if (!ok) return;
          setForm(false);
          if (!enter) return;
          const cur = useStore.getState().results.find((x) => x.id === r.id)?.extra;
          const p = cur && "published" in cur ? cur.published : undefined;
          if (p) contestUi.enterPage(p.slug, p.token, title.trim().slice(0, 80));
        });
      }}
    >
      <label className="small">
        Title
        <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <label className="small">
        One line about it
        <input value={summary} maxLength={300} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <label className="check small">
        <input type="checkbox" checked={gallery} onChange={(e) => setGallery(e.target.checked)} /> Show it in the gallery, where anyone can open it and remix the idea
      </label>
      <p className="muted small">
        It goes online at pages.agentfloor.works for 30 days, in a locked sandbox. A quick safety check runs first. You can update or unpublish it any time from this browser.
      </p>
      <div className="result-actions">
        <button type="submit" className="btn small primary" disabled={busy || !title.trim()}>
          {busy ? "Checking…" : enter ? "Publish, then enter" : "Publish"}
        </button>
        <button type="button" className="btn small" onClick={() => setForm(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
