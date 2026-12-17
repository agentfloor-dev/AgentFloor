// App Studio level 2: from a prototype to an app you can put in the stores. Clara's store listing (every
// limit checked by code), Pablo's icon in every size, the store screenshots from the prototype's real
// screens, the demo video, the published prototype made installable, Ask the code, and the store kit ZIP.
import { useEffect, useMemo, useRef, useState } from "react";
import { APPLE_FIELDS, checkListing, checkRefs, inlineRefs, listingText, pickFiles, pngInfo, PLAY_FIELDS, shortName, STORE_CATEGORIES, STORE_LIMITS, tidyKeywords, type CodeRef, type StoreListing } from "../../shared/appstore";
import { api } from "../api";
import { canRecordVideo } from "../creative/media";
import { downloadBlob } from "../meeting/docx";
import { imagesLeft } from "../images/pablo";
import { actions, useStore, type Result } from "../store";
import {
  DEMO_SIZES,
  errText,
  makeDemo,
  makeIcon,
  makeInstallable,
  makeScreenshots,
  makeStoreKit,
  stopAppJob,
  storeZip,
  storeZipPlan,
  updateListing,
  useAppMedia,
  writeListing,
  ensureIconFiles,
} from "../studio/storekit";
import { projectFiles, type AppBuild } from "../studio/studio";
import { AppFixes } from "./Handoffs";
import { SendPrivacy } from "./FloorsUpPass";

const copy = async (t: string, what = "Copied.") => {
  try {
    await navigator.clipboard.writeText(t);
    actions.toast(what);
  } catch {
    actions.toast("Couldn't copy here: select the text and copy it.");
  }
};

export function AppLevelUp({ r, app, base }: { r: Result; app: AppBuild; base: string }) {
  return (
    <div className="studio-media al2">
      <JobBar id={r.id} />
      <ListingBox r={r} app={app} base={base} />
      <IconBox r={r} app={app} base={base} />
      <ShotsBox r={r} app={app} base={base} />
      <DemoBox r={r} app={app} base={base} />
      <InstallBox r={r} app={app} />
      <AppFixes r={r} app={app} />
      <SendPrivacy app={app.spec.title} pitch={app.spec.pitch} audience={app.spec.audience} html={app.html} files={app.files} />
      <AskBox r={r} app={app} />
      <StoreKitBox r={r} app={app} />
    </div>
  );
}

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, run };
}

function JobBar({ id }: { id: string }) {
  const job = useAppMedia((s) => (s.job?.id === id ? s.job : null));
  const err = useAppMedia((s) => s.err[id]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (job?.canvas && box.current && box.current.firstChild !== job.canvas) {
      job.canvas.className = "draft-canvas";
      box.current.replaceChildren(job.canvas);
    }
    if (!job?.canvas) box.current?.replaceChildren();
  }, [job]);
  if (!job) return err ? <p className="studio-err small">{err}</p> : null;
  return (
    <div className="cl2-job al2-job">
      <div ref={box} className="draft-preview a9x16" />
      <div className="draft-progress">
        <span className="hook-bar">
          <i style={{ width: `${Math.round(job.pct * 100)}%` }} />
        </span>
        <span className="muted small">{job.step || "Working"}… Keep this tab open.</span>
        <button type="button" className="link-btn small" onClick={stopAppJob}>
          Stop
        </button>
      </div>
    </div>
  );
}

// ---- 1. Clara's store listing --------------------------------------------------------------------------

function Count({ len, max, ok }: { len: number; max: number; ok: boolean }) {
  return <span className={`al2-count ${ok ? "ok" : "bad"}`}>{len}/{max}</span>;
}

function ListingBox({ r, app, base }: { r: Result; app: AppBuild; base: string }) {
  const { busy, err, run } = useBusy();
  const [store, setStore] = useState<"apple" | "play">("apple");
  const l = app.listing;
  const check = useMemo(() => (l ? checkListing(l) : null), [l]);
  const set = (next: StoreListing) => updateListing(r.id, next);
  if (!l || !check)
    return (
      <section className="studio-card">
        <header>
          <b>The store listing</b>
          <span className="muted small">Clara writes the App Store and Google Play listing from the spec: name, subtitle, keywords, descriptions and a caption for every screenshot. Every limit is checked by code, field by field.</span>
        </header>
        <div className="result-actions">
          <button type="button" className="btn small primary" disabled={busy} onClick={() => void run(() => writeListing(r.id))}>
            {busy ? "Clara is writing…" : "Write the store listing"}
          </button>
          <span className="muted small">Uses one chat.</span>
        </div>
        {err && <p className="studio-err small">{err}</p>}
      </section>
    );
  const fields = store === "apple" ? APPLE_FIELDS : PLAY_FIELDS;
  const kwFix = tidyKeywords(l.apple.keywords, l.apple.name, l.apple.subtitle);
  return (
    <section className="studio-card">
      <header>
        <b>The store listing</b>
        <span className="muted small">
          Clara's listing, checked by code against each store's limits and rules:{" "}
          {check.problems ? <b className="al2-bad">{check.problems} to fix</b> : <b className="al2-ok">every field passes</b>}. Edit any field and the check runs again.
        </span>
      </header>
      <div className="seg al2-seg" role="group" aria-label="Store">
        <button type="button" className={store === "apple" ? "on" : ""} aria-pressed={store === "apple"} onClick={() => setStore("apple")}>
          App Store
        </button>
        <button type="button" className={store === "play" ? "on" : ""} aria-pressed={store === "play"} onClick={() => setStore("play")}>
          Google Play
        </button>
      </div>
      <div className="al2-fields">
        {fields.map((f) => {
          const value = store === "apple" ? l.apple[f.key as keyof StoreListing["apple"]] : l.play[f.key as keyof StoreListing["play"]];
          const c = store === "apple" ? check.apple[f.key as keyof StoreListing["apple"]] : check.play[f.key as keyof StoreListing["play"]];
          const onChange = (v: string) => set(store === "apple" ? { ...l, apple: { ...l.apple, [f.key]: v } } : { ...l, play: { ...l.play, [f.key]: v } });
          return (
            <label key={f.key} className="al2-field">
              <span className="al2-flabel">
                {f.label} <Count {...c} />
                <button type="button" className="link-btn small" onClick={(e) => (e.preventDefault(), void copy(value, `${f.label} copied.`))}>
                  Copy
                </button>
              </span>
              {f.rows === 1 ? <input value={value} onChange={(e) => onChange(e.target.value)} /> : <textarea rows={f.rows} value={value} onChange={(e) => onChange(e.target.value)} />}
              {c.notes.length > 0 && <span className="al2-notes small">{c.notes.join(" · ")}</span>}
              {store === "apple" && f.key === "keywords" && !c.ok && kwFix && kwFix !== value && (
                <button type="button" className="btn small ghost" onClick={(e) => (e.preventDefault(), set({ ...l, apple: { ...l.apple, keywords: kwFix } }))}>
                  Tidy the keywords
                </button>
              )}
            </label>
          );
        })}
      </div>
      <details className="al2-caps">
        <summary className="small">
          Category <b>{l.category}</b> · {l.captions.length} screenshot captions {check.captions.some((x) => !x.ok) ? <b className="al2-bad">(one is too long)</b> : ""}
        </summary>
        <label className="small">
          Category{" "}
          <select value={l.category} onChange={(e) => set({ ...l, category: e.target.value })}>
            {STORE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {l.captions.map((cap, i) => (
          <label key={cap.screen} className="al2-field">
            <span className="al2-flabel">
              {i + 1}. {app.design.screens.find((s) => s.id === cap.screen)?.name ?? cap.screen} <Count {...check.captions[i]} />
            </span>
            <input value={cap.text} onChange={(e) => set({ ...l, captions: l.captions.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} />
          </label>
        ))}
        <p className="muted small">The captions go on the store screenshots, at most {STORE_LIMITS.caption} characters each.</p>
      </details>
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([listingText(l, app.spec.title)], { type: "text/plain;charset=utf-8" }), `${base}-store-listing.txt`)}>
          Listing (.txt)
        </button>
        <button type="button" className="btn small ghost" disabled={busy} onClick={() => void run(() => writeListing(r.id))}>
          {busy ? "Clara is writing…" : "Write it again"}
        </button>
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 2. the icon in every size ------------------------------------------------------------------------------

function IconBox({ r, app, base }: { r: Result; app: AppBuild; base: string }) {
  const { busy, err, run } = useBusy();
  const icons = useAppMedia((s) => s.media[r.id]?.icons);
  const left = imagesLeft();
  useEffect(() => {
    if (app.icon && !icons) void ensureIconFiles(r.id);
  }, [app.icon, icons, r.id]);
  const big = icons?.files.find((f) => f.path.endsWith("Icon-1024.png"));
  const info = big ? pngInfo(big.data) : null;
  const zip = async () => {
    if (!icons) return;
    const { default: PizZip } = await import("pizzip");
    const z = new PizZip();
    for (const f of icons.files) z.file(f.path, f.data);
    downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${base}-icons.zip`);
  };
  return (
    <section className="studio-card">
      <header>
        <b>An icon in every size</b>
        <span className="muted small">
          Pablo paints the icon, then {icons ? icons.files.length : 29} files are made in your browser: iOS (with Xcode's Contents.json), Android's launcher sizes and the Play Store icon, and the web (favicon.ico, apple-touch-icon, a maskable icon).
        </span>
      </header>
      {app.icon && (
        <div className="al2-icons">
          {[120, 76, 48, 29].map((s) => (
            <figure key={s}>
              <img src={app.icon!.dataUrl} width={s} height={s} alt="" style={{ borderRadius: s * 0.22 }} />
              <figcaption className="muted small">{s} pt</figcaption>
            </figure>
          ))}
          <div className="al2-home" style={{ background: `linear-gradient(160deg, ${app.design.palette?.primary ?? "#4F46E5"}, #0B1020)` }}>
            <img src={app.icon.dataUrl} width={54} height={54} alt="" />
            <span>{shortName(app.listing?.apple.name || app.spec.title)}</span>
          </div>
        </div>
      )}
      {info && (
        <p className="small al2-ok">
          ✓ Icon-1024.png: {info.w} × {info.h}, {info.colorType === 2 ? "RGB with no alpha channel, as App Store Connect asks" : `colour type ${info.colorType}`}
        </p>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy || left === 0} onClick={() => void run(() => makeIcon(r.id, "pablo"))} title="Uses one of today's pictures">
          {busy ? "Working…" : app.icon?.by === "pablo" ? "Paint another" : "Pablo paints the icon"}
        </button>
        <button type="button" className="btn small ghost" disabled={busy} onClick={() => void run(() => makeIcon(r.id, "drawn"))}>
          Draw one from the app's colours
        </button>
        {icons && (
          <button type="button" className="btn small" onClick={() => void zip()}>
            Icons (.zip)
          </button>
        )}
      </div>
      {left === 0 && <p className="muted small">Pablo has painted today's pictures; the drawn icon uses none.</p>}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 3. store screenshots ------------------------------------------------------------------------------------

function ShotsBox({ r, app, base }: { r: Result; app: AppBuild; base: string }) {
  const shots = useAppMedia((s) => s.media[r.id]?.shots);
  const snaps = useAppMedia((s) => s.media[r.id]?.snaps);
  const job = useAppMedia((s) => s.job);
  const zipOf = async (which: "apple" | "play") => {
    if (!shots) return;
    const { default: PizZip } = await import("pizzip");
    const z = new PizZip();
    for (const [k, b] of shots[which].entries()) z.file(`${String(k + 1).padStart(2, "0")}-${snaps?.[k]?.id ?? "screen"}.png`, new Uint8Array(await b.arrayBuffer()));
    downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${base}-${which === "apple" ? "app-store" : "google-play"}-screenshots.zip`);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Store screenshots</b>
        <span className="muted small">
          Aiko photographs the prototype's real screens in a locked sandbox, tapping through the way a new user would, each in a phone with Clara's caption. In both stores' sizes: App Store 1290 × 2796 and Google Play 1080 × 1920, plus Play's 1024 × 500 feature graphic.
          {!app.listing ? " Write the listing first for Clara's captions (else the screen names)." : ""}
        </span>
      </header>
      {shots && (
        <div className="al2-shots">
          {shots.previews.map((p, i) => (
            <img key={i} src={p} alt={`Screenshot ${i + 1}`} />
          ))}
        </div>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={!!job} onClick={() => void makeScreenshots(r.id)}>
          {job?.what === "shots" ? "Photographing…" : shots ? "Make them again" : "Make the screenshots"}
        </button>
        {shots && (
          <>
            <button type="button" className="btn small" onClick={() => void zipOf("apple")}>
              App Store ({shots.apple.length} PNG)
            </button>
            <button type="button" className="btn small" onClick={() => void zipOf("play")}>
              Google Play ({shots.play.length} PNG)
            </button>
            <button type="button" className="btn small" onClick={() => downloadBlob(shots.feature, `${base}-feature-graphic.png`)}>
              Feature graphic (.png)
            </button>
          </>
        )}
      </div>
    </section>
  );
}

// ---- 4. the demo video ------------------------------------------------------------------------------------

function DemoBox({ r, base }: { r: Result; app: AppBuild; base: string }) {
  const m = useAppMedia((s) => s.media[r.id]);
  const job = useAppMedia((s) => s.job);
  const urls = useMemo(() => ({ demo: m?.demo ? URL.createObjectURL(m.demo.blob) : "", preview: m?.preview ? URL.createObjectURL(m.preview.blob) : "" }), [m?.demo, m?.preview]);
  useEffect(() => () => Object.values(urls).forEach((u) => u && URL.revokeObjectURL(u)), [urls]);
  if (!canRecordVideo())
    return (
      <section className="studio-card">
        <header>
          <b>A demo video</b>
          <span className="muted small">This browser can't record video. Open AgentFloor in Chrome or Edge for the demo video.</span>
        </header>
      </section>
    );
  return (
    <section className="studio-card">
      <header>
        <b>A demo video</b>
        <span className="muted small">Mateo strings the real screens together in the order a new user meets them: a tap where they'd tap, a slide to the next screen, a caption for each, and a music bed. Recorded in your browser, so it takes as long as the video (under 30 seconds).</span>
      </header>
      <div className="al2-videos">
        {(["demo", "preview"] as const).map((k) => {
          const v = m?.[k];
          return (
            <figure key={k}>
              {v ? <video className="draft-video a9x16" src={urls[k]} controls playsInline /> : <div className="cl2-short-wait">{DEMO_SIZES[k].label}</div>}
              <figcaption className="small">
                <b>{k === "demo" ? "For posts and your site" : "App Store app preview"}</b>
                <span className="muted">{k === "demo" ? "1080 × 1920, a phone on the app's colours, the name at the start and end" : "886 × 1920, the screen only, as App Store previews must be"}</span>
                <span className="result-actions">
                  <button type="button" className="btn small primary" disabled={!!job} onClick={() => void makeDemo(r.id, k)}>
                    {job?.what === k ? "Recording…" : v ? "Record again" : "Record it"}
                  </button>
                  {v && (
                    <button type="button" className="btn small" onClick={() => downloadBlob(v.blob, `${base}-${k === "demo" ? "demo" : "app-store-preview"}.${v.ext}`)}>
                      {v.seconds} s (.{v.ext})
                    </button>
                  )}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

// ---- 5. installs on your phone --------------------------------------------------------------------------

function InstallBox({ r, app }: { r: Result; app: AppBuild }) {
  const { busy, err, run } = useBusy();
  const pub = app.published;
  return (
    <section className="studio-card">
      <header>
        <b>Installs on your phone</b>
        <span className="muted small">
          Bruno gives the published prototype a name, the icon, the app's colours and an offline worker, so it can go on a home screen and open like an app, even with no connection. The project ZIP gets the same files (manifest.webmanifest, sw.js and the icons) once there's an icon.
        </span>
      </header>
      {!pub ? (
        <p className="muted small">Publish the prototype first (🌍 Publish, above), then make it installable here.</p>
      ) : app.installable ? (
        <>
          <p className="small">
            <span className="live-dot" aria-hidden="true" /> Installable at{" "}
            <a href={app.installable} target="_blank" rel="noopener">
              {app.installable.replace(/^https?:\/\//, "")}
            </a>
          </p>
          <ul className="al2-how small">
            <li>
              <b>iPhone:</b> open the link in Safari, tap Share, then <i>Add to Home Screen</i>.
            </li>
            <li>
              <b>Android:</b> open it in Chrome, tap ⋮, then <i>Install app</i> (or <i>Add to Home screen</i>).
            </li>
          </ul>
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => void copy(app.installable!, "Install link copied.")}>
              Copy link
            </button>
            <button type="button" className="btn small ghost" disabled={busy} onClick={() => void run(() => makeInstallable(r.id))} title="After a new icon or name">
              {busy ? "Updating…" : "Update the name and icon"}
            </button>
          </div>
        </>
      ) : (
        <div className="result-actions">
          <button type="button" className="btn small primary" disabled={busy} onClick={() => void run(() => makeInstallable(r.id))}>
            {busy ? "Making it installable…" : "Make it installable"}
          </button>
          <span className="muted small">{app.icon ? "Uses the icon above." : "No icon yet: one is drawn from the app's colours."}</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 6. Ask the code -----------------------------------------------------------------------------------

interface Answer {
  q: string;
  answer: string;
  refs: ReturnType<typeof checkRefs>;
}

function AskBox({ r, app }: { r: Result; app: AppBuild }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Answer[]>([]);
  const { busy, err, run } = useBusy();
  const files = useMemo(() => projectFiles(app, r.markdown), [app, r.markdown]);
  const box = useRef<HTMLElement>(null);
  // "Ask Ada" on a fix from Support Desk fills the question in
  useEffect(() => {
    const on = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text !== "string") return;
      setQ(text.slice(0, 500));
      box.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => box.current?.querySelector("input")?.focus(), 300);
    };
    window.addEventListener("af-ask-code", on);
    return () => window.removeEventListener("af-ask-code", on);
  }, []);
  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const question = q.trim();
    if (question.length < 3) return;
    void run(async () => {
      const sent = pickFiles(files, question);
      const res = await api.appAsk({ visitorId: useStore.getState().visitorId, title: app.spec.title.slice(0, 80), question, files: sent.map((f) => ({ path: f.path, text: f.content })), tree: files.map((f) => f.path).slice(0, 60) });
      if (res.quota) actions.setQuota(res.quota);
      const refs: CodeRef[] = [...res.refs, ...inlineRefs(res.answer)];
      setList((l) => [{ q: question, answer: res.answer, refs: checkRefs(refs, files) }, ...l].slice(0, 6));
      setQ("");
    });
  };
  return (
    <section className="studio-card" ref={box}>
      <header>
        <b>Ask the code</b>
        <span className="muted small">Ask Ada anything about your app's code: where something happens, how it works, what to change. She points at the file and line, and every place she names is checked against the real files before you see it.</span>
      </header>
      <form className="follow-up" onSubmit={ask}>
        <label htmlFor="al2-ask" className="sr-only">Your question about the code</label>
        <input id="al2-ask" value={q} maxLength={500} placeholder={`e.g. “Where is a new ${app.arch.entities[0]?.name?.replace(/s$/, "") || "item"} saved?”`} onChange={(e) => setQ(e.target.value)} disabled={busy} />
        <button type="submit" className="btn small primary" disabled={busy || q.trim().length < 3}>
          {busy ? "Ada is reading…" : "Ask Ada"}
        </button>
      </form>
      <p className="muted small">Uses one chat per question. Only the files that match your question are sent.</p>
      {err && <p className="studio-err small">{err}</p>}
      {list.map((a, i) => (
        <div key={i} className="al2-answer">
          <p className="small">
            <b>{a.q}</b>
          </p>
          <p className="small al2-a">{a.answer}</p>
          {a.refs.map((ref) => (
            <figure key={`${ref.path}:${ref.line}`} className="al2-ref">
              <figcaption className="small">
                <code>
                  {ref.path}:{ref.line}
                  {ref.end ? `–${ref.end}` : ""}
                </code>{" "}
                {ref.why && <span className="muted">{ref.why}</span>}
              </figcaption>
              <pre>
                {ref.snippet.map((s) => (
                  <span key={s.n} className={s.n >= ref.line && s.n <= (ref.end ?? ref.line) ? "hit" : ""}>
                    <i>{s.n}</i>
                    {s.text}
                    {"\n"}
                  </span>
                ))}
              </pre>
            </figure>
          ))}
          {!a.refs.length && <p className="muted small">No line to show: Ada didn't point at a place that exists in the files.</p>}
        </div>
      ))}
    </section>
  );
}

// ---- 7. the store kit ZIP ---------------------------------------------------------------------------------

function StoreKitBox({ r, app }: { r: Result; app: AppBuild }) {
  const m = useAppMedia((s) => s.media[r.id]);
  const job = useAppMedia((s) => s.job);
  const plan = storeZipPlan(app, m);
  const missing = plan.filter((p) => !p.ready).length;
  return (
    <section className="studio-card al2-kit">
      <header>
        <b>The store kit</b>
        <span className="muted small">Everything for App Store Connect and the Google Play Console in one ZIP, with a README that says what goes where.</span>
      </header>
      <ul className="cl2-zip-list small">
        {plan.map((p) => (
          <li key={p.path} className={p.ready ? "ok" : ""}>
            {p.path}
          </li>
        ))}
      </ul>
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={!!job} onClick={() => void (missing > 1 ? makeStoreKit(r.id) : storeZip(r.id))}>
          {job?.what === "all" || job?.what === "zip" ? "Making the kit…" : missing > 1 ? "Make the rest and download the store kit" : "Download the store kit (.zip)"}
        </button>
        {missing > 1 && <span className="muted small">The listing uses one chat and Pablo's icon one picture; the rest is made in your browser.</span>}
      </div>
    </section>
  );
}
