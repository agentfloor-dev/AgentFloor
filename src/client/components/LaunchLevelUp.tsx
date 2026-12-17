// Launch Studio level 2: from a launch kit to the launch itself. The trailer (recorded in the browser), the
// Product Hunt and Show HN kit (Camille writes it, code checks every limit and rule, the gallery is drawn
// here), a real waitlist on the published landing page, Marcus's launch-day board, and the one-week report
// (the numbers against Jonas's targets, worked out by code, then Jonas's read, as a PDF).
import { useEffect, useMemo, useRef, useState } from "react";
import { checkHN, checkPH, dayIcs, launchDayPlan, parseNumbers, pillarsOf, PH_LIMITS, HN_LIMITS, waitlistCsv, weekRows, weekTable, type CommunityKit, type WaitlistRes, type WeekRow } from "../../shared/launchday";
import { emailsOf, metricsOf, postsOf, timelineOf, type brandOf, type LaunchRole } from "../../shared/launch";
import { api, ApiFailure } from "../api";
import { canRecordVideo } from "../creative/media";
import { readAttachment } from "../docs/attach";
import { imagesToPdf } from "../export/branded";
import { SendLaunchEvent } from "./FloorsUpPass";
import { communityZip, makeTrailer, phGallery, phThumbnail, stopLaunchJob, TRAILER_SIZES, useLaunchMedia, type TrailerSize } from "../launch/level2";
import { downloadBlob } from "../meeting/docx";
import { slugify } from "../markdown";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type Launch = Extract<ResultExtra, { kind: "launch" }>;
type Brand = ReturnType<typeof brandOf>;
const sectionOf = (kit: Launch, role: LaunchRole) => kit.sections.find((s) => s.role === role)?.markdown ?? "";
const errText = (e: unknown) => (e instanceof ApiFailure ? e.message : (e as Error)?.message || "That didn't work. Please try again.");
const isoToday = (plus = 0) => new Date(Date.now() + plus * 86_400_000).toISOString().slice(0, 10);
const textBlob = (t: string, type = "text/plain") => new Blob([t], { type: `${type};charset=utf-8` });
const copy = async (t: string, what = "Copied.") => {
  try {
    await navigator.clipboard.writeText(t);
    actions.toast(what);
  } catch {
    actions.toast("Couldn't copy here: select the text and copy it.");
  }
};
const save = (id: string, patch: Partial<Launch>) => {
  const cur = useStore.getState().results.find((x) => x.id === id);
  if (cur?.extra?.kind === "launch") actions.updateExtra(id, { ...cur.extra, ...patch });
};

/** The published websites the visitor can put a waitlist on (newest first). */
function usePublishedSites() {
  const results = useStore((s) => s.results);
  return useMemo(
    () =>
      results
        .filter((x): x is Result & { extra: Extract<ResultExtra, { kind: "site" }> } => x.extra?.kind === "site" && !!x.extra.published && x.extra.published.expiresAt * 1000 > Date.now())
        .sort((a, b) => b.createdAt - a.createdAt),
    [results],
  );
}

export function LaunchLevelUp({ r, kit, brand, base: kitBase }: { r: Result; kit: Launch; brand: Brand; base: string }) {
  // files named after the product ("simmer-trailer-9x16.mp4"), not the kit's long title
  const base = slugify(brand.name).replace(/-+$/, "").slice(0, 40) || kitBase;
  const sites = usePublishedSites();
  const site = sites.find((s) => s.extra.published!.slug === kit.waitlistSlug) ?? null;
  const pageUrl = site?.extra.published?.url ?? "";
  return (
    <>
      <h4 className="ll2-h">Level 2 · the launch itself</h4>
      <div className="studio-media al2 ll2">
        <TrailerBox r={r} kit={kit} brand={brand} base={base} url={pageUrl} />
        <CommunityBox r={r} kit={kit} brand={brand} base={base} url={pageUrl} />
        <WaitlistBox r={r} kit={kit} brand={brand} base={base} sites={sites} />
        <LaunchDayBox r={r} kit={kit} brand={brand} base={base} />
        <SendLaunchEvent facts={{ product: brand.name, tagline: brand.tagline, positioning: brand.positioning, date: kit.day?.date ?? isoToday(14), time: kit.day?.time ?? "09:00", tz: kit.day?.tz ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"), ph: kit.day?.ph ?? true, hn: kit.day?.hn ?? !!kit.community?.tryable, waitlist: !!kit.waitlistSlug }} />
        <WeekBox r={r} kit={kit} />
      </div>
    </>
  );
}

function Count({ len, max, ok }: { len: number; max: number; ok: boolean }) {
  return <span className={`al2-count ${ok ? "ok" : "bad"}`}>{len}/{max}</span>;
}

// ---- 1. the launch trailer ------------------------------------------------------------------------------------

function TrailerBox({ r, kit, brand, base, url }: { r: Result; kit: Launch; brand: Brand; base: string; url: string }) {
  const job = useLaunchMedia((s) => s.job);
  const mine = job?.id === r.id ? job : null;
  const clips = useLaunchMedia((s) => s.trailers[r.id]);
  const err = useLaunchMedia((s) => s.err[r.id]);
  const pillars = useMemo(() => pillarsOf(sectionOf(kit, "brand")), [kit]);
  const [cta, setCta] = useState(kit.waitlistSlug ? "Join the waitlist" : "Try it now");
  const [link, setLink] = useState(url);
  useEffect(() => setLink((l) => l || url), [url]);
  const picture = kit.moodboard?.dataUrl ?? Object.values(kit.postImages ?? {})[0]?.dataUrl ?? null;
  const box = useRef<HTMLCanvasElement>(null);
  const can = canRecordVideo();
  const record = (size: TrailerSize) =>
    void makeTrailer(r.id, { brand, pillars, cta, url: link, picture }, size, (cv) => {
      const c = box.current;
      if (!c) return;
      c.width = cv.width / 4;
      c.height = cv.height / 4;
      c.getContext("2d")!.drawImage(cv, 0, 0, c.width, c.height);
    });
  return (
    <section className="studio-card">
      <header>
        <b>Launch trailer</b>
        <span className="muted small">
          A {pillars.length ? 7 + Math.round(pillars.length * 2.3) : 9}-second trailer in Sienna's colours and fonts: the name, the tagline word by word over {picture ? "Pablo's picture" : "the brand's colours (add Pablo's moodboard below for a picture)"}, {pillars.length ? `a beat for each of her ${pillars.length} pillars` : "the pillars when the brand has them"}, and a closing card with your button and link. An original music bed. Recorded in your browser.
        </span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Button <input value={cta} maxLength={28} onChange={(e) => setCta(e.target.value)} />
        </label>
        <label className="small">
          Link <input value={link} maxLength={120} placeholder="yourdomain.com" onChange={(e) => setLink(e.target.value)} />
        </label>
      </div>
      {mine && (
        <div className="cl2-job al2-job">
          <canvas ref={box} className="ll2-live" />
          <div className="draft-progress">
            <span className="hook-bar">
              <i style={{ width: `${mine.pct}%` }} />
            </span>
            <span className="muted small">{mine.what} Keep this tab open.</span>
            <button type="button" className="link-btn small" onClick={stopLaunchJob}>
              Stop
            </button>
          </div>
        </div>
      )}
      {clips && (
        <div className="al2-videos ll2-videos">
          {(Object.keys(TRAILER_SIZES) as TrailerSize[]).map((k) =>
            clips[k] ? (
              <figure key={k}>
                <video src={clips[k]!.url} controls playsInline className={k === "tall" ? "tall" : "wide"} />
                <figcaption>
                  <span className="small">
                    {TRAILER_SIZES[k].label} · {clips[k]!.seconds} s
                  </span>
                  <button type="button" className="btn small" onClick={() => downloadBlob(clips[k]!.blob, `${base}-trailer-${k === "tall" ? "9x16" : "16x9"}.${clips[k]!.ext}`)}>
                    Download (.{clips[k]!.ext})
                  </button>
                </figcaption>
              </figure>
            ) : null,
          )}
        </div>
      )}
      <div className="result-actions">
        {(Object.keys(TRAILER_SIZES) as TrailerSize[]).map((k) => (
          <button key={k} type="button" className={`btn small ${k === "tall" ? "primary" : ""}`} disabled={!can || !!job} onClick={() => record(k)}>
            {clips?.[k] ? "Record again" : "Record"} {k === "tall" ? "9:16" : "16:9"}
          </button>
        ))}
        <span className="muted small">{can ? "Uses nothing. It takes as long as the trailer runs." : "This browser can't record video. Try Chrome or Edge."}</span>
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 2. Product Hunt and Show HN -----------------------------------------------------------------------------

function CommunityBox({ r, kit, brand, base, url }: { r: Result; kit: Launch; brand: Brand; base: string; url: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const c = kit.community;
  const [tryable, setTryable] = useState(c?.tryable ?? false);
  const [link, setLink] = useState(c?.url || url);
  const [gallery, setGallery] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const pillars = useMemo(() => pillarsOf(sectionOf(kit, "brand")), [kit]);
  const picture = kit.moodboard?.dataUrl ?? Object.values(kit.postImages ?? {})[0]?.dataUrl ?? null;
  const ph = c ? checkPH(c.kit.ph) : null;
  const hn = c ? checkHN(c.kit.hn, { tryable: c.tryable, url: c.url }) : null;
  const set = (next: CommunityKit, o?: Partial<{ tryable: boolean; url: string }>) => save(r.id, { community: { kit: next, tryable: o?.tryable ?? c!.tryable, url: o?.url ?? c!.url } });
  useEffect(() => {
    let live = true;
    void phGallery(brand, pillars, picture, c?.kit.ph.description).then((cvs) => live && setGallery(cvs.map((cv) => cv.toDataURL("image/jpeg", 0.8))));
    return () => {
      live = false;
    };
  }, [brand, pillars, picture, c?.kit.ph.description]);
  const zip = async () => {
    if (!c) return;
    setMaking(true);
    try {
      const cvs = await phGallery(brand, pillars, picture, c.kit.ph.description);
      downloadBlob(await communityZip(c.kit, { tryable: c.tryable, url: c.url }, cvs, await phThumbnail(brand, null)), `${base}-product-hunt-kit.zip`);
    } finally {
      setMaking(false);
    }
  };
  const write = () => void services.docs?.launchCommunity(r.id, tryable, link.trim());
  const F = ({ label, value, check, rows = 1, onChange }: { label: string; value: string; check: { len: number; max: number; ok: boolean; notes: string[] }; rows?: number; onChange: (v: string) => void }) => (
    <label key={label} className="al2-field">
      <span className="al2-flabel">
        {label} <Count {...check} />
        <button type="button" className="link-btn small" onClick={(e) => (e.preventDefault(), void copy(value, `${label} copied.`))}>
          Copy
        </button>
      </span>
      {rows === 1 ? <input value={value} onChange={(e) => onChange(e.target.value)} /> : <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />}
      {check.notes.length > 0 && <span className="al2-notes small">{check.notes.join(" · ")}</span>}
    </label>
  );
  return (
    <section className="studio-card">
      <header>
        <b>Product Hunt + Show HN</b>
        <span className="muted small">
          Camille writes both posts from the kit. Code checks Product Hunt's limits (name {PH_LIMITS.name}, tagline {PH_LIMITS.tagline}, description {PH_LIMITS.description}, {PH_LIMITS.topics} topics) and Hacker News's title rules ("Show HN: ", {HN_LIMITS.title} characters, no hype or emphasis), and whether it can be a Show HN at all. The gallery is drawn here at {PH_LIMITS.gallery.w} × {PH_LIMITS.gallery.h}.
        </span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small ll2-check">
          <input type="checkbox" checked={tryable} onChange={(e) => setTryable(e.target.checked)} /> People can try it today
        </label>
        {tryable && (
          <label className="small">
            Link to try it <input value={link} maxLength={300} placeholder="https://…" onChange={(e) => setLink(e.target.value)} />
          </label>
        )}
      </div>
      {c && ph && hn && (
        <>
          <p className="small">
            Product Hunt: {ph.problems ? <b className="al2-bad">{ph.problems} to fix</b> : <b className="al2-ok">every field passes</b>} · Show HN: {hn.problems ? <b className="al2-bad">{hn.problems} to fix</b> : <b className="al2-ok">ready</b>}. Edit any field and the check runs again.
          </p>
          <div className="al2-fields">
            {F({ label: "Name", value: c.kit.ph.name, check: ph.name, onChange: (v) => set({ ...c.kit, ph: { ...c.kit.ph, name: v } }) })}
            {F({ label: "Tagline", value: c.kit.ph.tagline, check: ph.tagline, onChange: (v) => set({ ...c.kit, ph: { ...c.kit.ph, tagline: v } }) })}
            {F({ label: "Description", value: c.kit.ph.description, check: ph.description, rows: 3, onChange: (v) => set({ ...c.kit, ph: { ...c.kit.ph, description: v } }) })}
            {F({ label: "Topics", value: c.kit.ph.topics.join(", "), check: ph.topics, onChange: (v) => set({ ...c.kit, ph: { ...c.kit.ph, topics: v.split(",").map((x) => x.replace(/^\s+/, "")) } }) })}
            {F({ label: "Maker's first comment", value: c.kit.ph.firstComment, check: ph.firstComment, rows: 6, onChange: (v) => set({ ...c.kit, ph: { ...c.kit.ph, firstComment: v } }) })}
          </div>
          {gallery.length > 0 && (
            <div className="al2-shots ll2-gallery">
              {gallery.map((g, i) => (
                <img key={i} src={g} alt={`Gallery image ${i + 1}`} />
              ))}
            </div>
          )}
          <h5 className="ll2-sub">Show HN</h5>
          <div className="al2-fields">
            {F({ label: "Title", value: c.kit.hn.title, check: hn.title, onChange: (v) => set({ ...c.kit, hn: { ...c.kit.hn, title: v } }) })}
            {F({ label: "Text", value: c.kit.hn.text, check: hn.text, rows: 5, onChange: (v) => set({ ...c.kit, hn: { ...c.kit.hn, text: v } }) })}
          </div>
          {hn.fit.length > 0 && <p className="al2-notes small">{hn.fit.join(" ")}</p>}
        </>
      )}
      <div className="result-actions">
        <button type="button" className={`btn small ${c ? "ghost" : "primary"}`} disabled={busy} onClick={write}>
          {c ? "Camille writes it again" : "Camille writes both posts"}
        </button>
        {c && (
          <button type="button" className="btn small" disabled={making} onClick={() => void zip()}>
            {making ? "Packing…" : "Product Hunt kit (.zip)"}
          </button>
        )}
        <span className="muted small">A team task. The ZIP has both posts with their counts, the gallery and the {PH_LIMITS.thumbnail} × {PH_LIMITS.thumbnail} thumbnail.</span>
      </div>
    </section>
  );
}

// ---- 3. the waitlist ---------------------------------------------------------------------------------------

function WaitlistBox({ r, kit, brand, base, sites }: { r: Result; kit: Launch; brand: Brand; base: string; sites: ReturnType<typeof usePublishedSites> }) {
  const [slug, setSlug] = useState(kit.waitlistSlug ?? sites[0]?.extra.published?.slug ?? "");
  const site = sites.find((s) => s.extra.published!.slug === slug) ?? null;
  const [list, setList] = useState<WaitlistRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!slug && sites[0]) setSlug(sites[0].extra.published!.slug);
  }, [sites, slug]);
  const token = site?.extra.published?.token ?? "";
  const run = async (fn: () => Promise<WaitlistRes>) => {
    setBusy(true);
    setErr("");
    try {
      setList(await fn());
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setList(null);
    if (site && token) void run(() => api.waitlistList(site.extra.published!.slug, token));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, token]);
  if (!sites.length)
    return (
      <section className="studio-card">
        <header>
          <b>A real waitlist</b>
          <span className="muted small">Build the landing page above and publish it: its sign-up form then saves real emails, with a clear yes from each person. You see the list here and download it for your email tool.</span>
        </header>
        <p className="muted small">No published website yet.</p>
      </section>
    );
  const on = !!list?.on;
  return (
    <section className="studio-card">
      <header>
        <b>A real waitlist</b>
        <span className="muted small">
          The sign-up form on your published page saves real emails. Each person says yes in a box of ours (the page can't skip it) and can take their email off again. The list stays with the page: it goes when the page goes, and after 180 days at the latest.
        </span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Page{" "}
          <select
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              save(r.id, { waitlistSlug: e.target.value });
            }}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.extra.published!.slug}>
                {s.title.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
        {site && (
          <a className="small" href={site.extra.published!.url} target="_blank" rel="noopener noreferrer">
            Open the page
          </a>
        )}
      </div>
      {list && (
        <div className="ll2-wl">
          <div className="ll2-wl-count">
            <b>{list.count}</b>
            <span className="small">{on ? "on the list" : "on the list · the waitlist is off"}</span>
          </div>
          {list.rows.length > 0 && (
            <ul className="ll2-wl-rows">
              {list.rows.slice(-8).reverse().map((x) => (
                <li key={x.email}>
                  <span>{x.email}</span>
                  <span className="muted small">{new Date(x.at * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                  <button type="button" className="link-btn small" disabled={busy} onClick={() => void run(() => api.waitlistRemove(slug, token, x.email))} aria-label={`Remove ${x.email}`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="result-actions">
        <button
          type="button"
          className={`btn small ${on ? "ghost" : "primary"}`}
          disabled={busy || !site}
          onClick={() => {
            save(r.id, { waitlistSlug: slug });
            void run(() => api.waitlistSet(slug, { token, on: !on, name: (brand.name || kit.product).slice(0, 60) }));
          }}
        >
          {on ? "Turn the waitlist off" : "Turn the waitlist on"}
        </button>
        <button type="button" className="btn small" disabled={!list?.rows.length} onClick={() => list && downloadBlob(textBlob(waitlistCsv(list.rows), "text/csv"), `${base}-waitlist.csv`)}>
          waitlist.csv
        </button>
        <button type="button" className="btn small ghost" disabled={busy || !site} onClick={() => void run(() => api.waitlistList(slug, token))}>
          Refresh
        </button>
        {!!list?.rows.length && (
          <button type="button" className="btn small ghost" disabled={busy} onClick={() => window.confirm(`Delete all ${list.count} emails on this list?`) && void run(() => api.waitlistClear(slug, token))}>
            Clear the list
          </button>
        )}
      </div>
      <p className="muted small">On the day, import waitlist.csv into Mailchimp, Brevo or any email tool and send Oscar's launch email (above, as HTML). Only you see the list: it's tied to the page's private link. Changes to the page can take a minute to show.</p>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 4. the launch-day board ------------------------------------------------------------------------------

const ZONES = ["America/Los_Angeles", "America/New_York", "Europe/London", "Europe/Berlin", "Asia/Tokyo", "Australia/Sydney", "UTC"];
function hms(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d ? `${d} day${d === 1 ? "" : "s"} ` : ""}${p(h)}:${p(m)}:${p(x)}`;
}

function LaunchDayBox({ r, kit, brand, base }: { r: Result; kit: Launch; brand: Brand; base: string }) {
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const day = kit.day ?? { date: isoToday(14), time: "09:00", tz: own, ph: true, hn: !!kit.community?.tryable, done: [] };
  const setDay = (p: Partial<typeof day>) => save(r.id, { day: { ...day, ...p } });
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const items = useMemo(() => {
    const posts = postsOf(sectionOf(kit, "social")).filter((p) => p.day === 1).map((p) => ({ platform: p.platform, hook: p.hook || p.copy }));
    const planned = timelineOf(sectionOf(kit, "plan")).filter((t) => t.offset === 0).map((t) => ({ what: t.what, who: t.who }));
    const email = emailsOf(sectionOf(kit, "email")).find((e) => /launch/i.test(e.name))?.name ?? "";
    return launchDayPlan({ date: day.date, time: day.time, tz: day.tz, ph: day.ph, hn: day.hn, waitlist: !!kit.waitlistSlug, posts, planned, email, press: !!sectionOf(kit, "pr"), trailer: true });
  }, [kit, day.date, day.time, day.tz, day.ph, day.hn]);
  const board = useRef<HTMLDivElement>(null);
  const fmt = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: day.tz, hour: "2-digit", minute: "2-digit", weekday: "short" }).format(new Date(ms));
  const launchAt = items.find((i) => i.id === "email")?.at ?? items.find((i) => i.id === "check")?.at ?? 0;
  const nextId = items.find((i) => i.at > now && !day.done.includes(i.id))?.id;
  const toggle = (id: string) => setDay({ done: day.done.includes(id) ? day.done.filter((x) => x !== id) : [...day.done, id] });
  const asText = () => items.map((i) => `${fmt(i.at)}  ${day.done.includes(i.id) ? "[x]" : "[ ]"} ${i.what} (${i.who})${i.detail ? ` · ${i.detail}` : ""}`).join("\n");
  return (
    <section className="studio-card">
      <header>
        <b>Launch-day board</b>
        <span className="muted small">Marcus's day, hour by hour, built by code from the kit: Product Hunt's day starts at 00:01 Pacific time, a Show HN goes up on a US morning, and the rest hangs off your launch time. Tick things off as you go; it counts down to the launch.</span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Day <input type="date" value={day.date} onChange={(e) => setDay({ date: e.target.value })} />
        </label>
        <label className="small">
          Launch time <input type="time" value={day.time} onChange={(e) => setDay({ time: e.target.value })} />
        </label>
        <label className="small">
          Time zone{" "}
          <select value={day.tz} onChange={(e) => setDay({ tz: e.target.value })}>
            {[...new Set([own, ...ZONES])].map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="small ll2-check">
          <input type="checkbox" checked={day.ph} onChange={(e) => setDay({ ph: e.target.checked })} /> Product Hunt
        </label>
        <label className="small ll2-check">
          <input type="checkbox" checked={day.hn} onChange={(e) => setDay({ hn: e.target.checked })} /> Show HN
        </label>
      </div>
      <div ref={board} className="ll2-board">
        <div className="ll2-board-top">
          <span className="ll2-live-dot" />
          <b>{(brand.name || kit.product).slice(0, 40)}</b>
          <span className="ll2-cd">{launchAt > now ? `Launch in ${hms(launchAt - now)}` : launchAt ? "Launch day" : ""}</span>
        </div>
        <ol>
          {items.map((i) => (
            <li key={i.id} className={`${day.done.includes(i.id) ? "done" : ""} ${i.id === nextId ? "now" : ""}`}>
              <label>
                <input type="checkbox" checked={day.done.includes(i.id)} onChange={() => toggle(i.id)} />
                <time>{fmt(i.at)}</time>
                <span>
                  {i.what}
                  {i.detail && <small>{i.detail}</small>}
                </span>
                <em>{i.who}</em>
              </label>
            </li>
          ))}
        </ol>
      </div>
      <div className="result-actions">
        <button type="button" className="btn small" disabled={!items.length} onClick={() => downloadBlob(textBlob(dayIcs(items, brand.name || kit.product), "text/calendar"), `${base}-launch-day.ics`)}>
          Reminders (.ics)
        </button>
        <button type="button" className="btn small ghost" disabled={!items.length} onClick={() => void board.current?.requestFullscreen?.().catch(() => {})}>
          Full screen
        </button>
        <button type="button" className="btn small ghost" disabled={!items.length} onClick={() => void copy(asText(), "The day is copied.")}>
          Copy as text
        </button>
        <span className="muted small">Uses nothing. Each reminder comes 10 minutes before.</span>
      </div>
    </section>
  );
}

// ---- 5. the one-week report --------------------------------------------------------------------------------

function WeekBox({ r, kit }: { r: Result; kit: Launch }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const metrics = useMemo(() => metricsOf(sectionOf(kit, "metrics")), [kit]);
  const [numbers, setNumbers] = useState("");
  const [days, setDays] = useState(7);
  const [err, setErr] = useState("");
  const [wl, setWl] = useState<number | undefined>(undefined);
  const file = useRef<HTMLInputElement>(null);
  const sites = usePublishedSites();
  const site = sites.find((s) => s.extra.published!.slug === kit.waitlistSlug);
  const rows = useMemo(() => weekRows(parseNumbers(numbers), metrics, days), [numbers, metrics, days]);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      const att = await readAttachment(f);
      if (att.kind !== "sheet") throw new Error("Use a spreadsheet (.xlsx or .csv).");
      const rs = att.sheets[0].rows.filter((row) => row.some((c) => String(c ?? "").trim())).slice(0, 60);
      setNumbers(rs.map((row, i) => `| ${row.map((c) => String(c ?? "").replace(/\|/g, "/")).join(" | ")} |${i === 0 ? `\n|${row.map(() => " --- |").join("")}` : ""}`).join("\n").slice(0, 12_000));
    } catch (e) {
      setErr(errText(e));
    }
  };
  const addWaitlist = async () => {
    if (!site) return;
    try {
      const l = await api.waitlistList(site.extra.published!.slug, site.extra.published!.token);
      setWl(l.count);
      setNumbers((n) => `${n.replace(/\n?Waitlist sign-ups: \d+$/m, "").trimEnd()}${n.trim() ? "\n" : ""}Waitlist sign-ups: ${l.count}`);
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>One-week report</b>
        <span className="muted small">
          Paste the numbers or add the filled-in weekly sheet. Code puts each one against {metrics.length ? `Jonas's ${metrics.length} day-30 targets` : "the kit's targets"} and works out the pace (a straight line to day 30; rates are held, not summed). Then Jonas writes what worked and what to change, and you get it as a PDF.
        </span>
      </header>
      <textarea className="commerce-text" rows={4} value={numbers} maxLength={12_000} onChange={(e) => setNumbers(e.target.value)} placeholder={"e.g. Waitlist sign-ups: 340\nInstagram followers: 1,200\nEmail open rate: 41%"} aria-label="The week's numbers" />
      <div className="result-actions commerce-row">
        <label className="small">
          Days since launch <input type="number" min={1} max={30} value={days} onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 7)))} style={{ width: 64 }} />
        </label>
        <input ref={file} type="file" accept=".csv,.xlsx" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        <button type="button" className="btn small ghost" onClick={() => file.current?.click()}>
          From a sheet (.xlsx, .csv)
        </button>
        {site && (
          <button type="button" className="btn small ghost" onClick={() => void addWaitlist()}>
            Add the waitlist's real count
          </button>
        )}
      </div>
      {rows.length > 0 && <WeekTable rows={rows} />}
      <div className="result-actions">
        <button
          type="button"
          className="btn primary small"
          disabled={busy || rows.length === 0}
          onClick={() => {
            void services.docs?.launchReview(r.id, numbers.trim(), "the week's numbers", { rows, days, table: weekTable(rows, days), waitlist: wl });
            setNumbers("");
          }}
        >
          Jonas writes the report
        </button>
        <span className="muted small">{rows.length ? "A team task." : "Numbers like “Sign-ups: 340”, one per line, or a table."}</span>
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

const fmtN = (n: number | null) => (n === null ? "" : Math.abs(n) >= 100 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
function WeekTable({ rows }: { rows: WeekRow[] }) {
  return (
    <div className="ll2-week">
      <table>
        <thead>
          <tr>
            <th>Metric</th>
            <th>Now</th>
            <th>Day-30 target</th>
            <th>By now</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={i}>
              <td>{x.metric}</td>
              <td>{x.raw || fmtN(x.value)}</td>
              <td>{x.targetRaw || "no target"}</td>
              <td>{fmtN(x.expected)}</td>
              <td>
                <span className={`ll2-st ${x.status.replace(" ", "-")}`}>{x.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The one-week report's result: the table, a chart of the pace, and the whole report as a PDF. */
export function LaunchWeekExtras({ r, ex }: { r: Result; ex: Extract<ResultExtra, { kind: "launchweek" }> }) {
  const chart = useMemo(() => paceChart(ex.rows), [ex.rows]);
  return (
    <div className="doc-extras">
      <WeekTable rows={ex.rows} />
      {chart && <img className="ll2-chart" src={chart.toDataURL("image/png")} alt="Each number against where it should be by now" />}
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => downloadBlob(weekPdf(r, ex), `${r.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "one-week-report"}.pdf`)}>
          Report (.pdf)
        </button>
        {chart && (
          <button type="button" className="btn small" onClick={() => chart.toBlob((b) => b && downloadBlob(b, "launch-pace.png"))}>
            Chart (.png)
          </button>
        )}
        {ex.waitlist !== undefined && <span className="muted small">Waitlist when the report was made: {ex.waitlist}, counted on the page.</span>}
      </div>
    </div>
  );
}

const ST_COLOUR: Record<WeekRow["status"], string> = { ahead: "#16A34A", "on track": "#0EA5E9", behind: "#DC2626", "no target": "#94A3B8" };
/** Bars: each number as a share of where it should be by now (100% = on the line to the target). */
function paceChart(rows: WeekRow[], W = 1200): HTMLCanvasElement | null {
  const rs = rows.filter((x) => x.expected);
  if (!rs.length) return null;
  const H = 120 + rs.length * 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#0F172A";
  g.font = "700 28px Inter, system-ui, sans-serif";
  g.fillText("Where each number is, against where it should be by now", 40, 54);
  const x0 = 380, x1 = W - 120, max = 2;
  const xs = (v: number) => x0 + (Math.min(max, v) / max) * (x1 - x0);
  rs.forEach((x, i) => {
    const y = 100 + i * 64;
    const pace = x.value / x.expected!;
    g.fillStyle = "#334155";
    g.font = "600 20px Inter, system-ui, sans-serif";
    g.fillText(x.metric.slice(0, 30), 40, y + 26);
    g.fillStyle = "#EEF2F7";
    g.fillRect(x0, y + 6, x1 - x0, 30);
    g.fillStyle = ST_COLOUR[x.status];
    g.fillRect(x0, y + 6, xs(pace) - x0, 30);
    g.fillStyle = "#0F172A";
    g.font = "700 18px Inter, system-ui, sans-serif";
    g.fillText(`${Math.round(pace * 100)}%`, Math.min(xs(pace) + 10, x1 + 12), y + 28);
  });
  g.strokeStyle = "#0F172A";
  g.setLineDash([8, 6]);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(xs(1), 84);
  g.lineTo(xs(1), H - 20);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "#0F172A";
  g.font = "600 16px Inter, system-ui, sans-serif";
  g.fillText("on the line", xs(1) - 40, 80);
  return c;
}

/** The report as A4 pages: the title, the table, the chart, then Jonas's read. */
function weekPdf(r: Result, ex: Extract<ResultExtra, { kind: "launchweek" }>): Blob {
  const W = 1240, H = 1754, M = 90;
  const pages: HTMLCanvasElement[] = [];
  let g!: CanvasRenderingContext2D, y = 0;
  const page = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#94A3B8";
    g.font = "500 16px Inter, system-ui, sans-serif";
    g.fillText("Launch Studio at AgentFloor · numbers worked out by code from what you gave; Jonas's read is AI-generated, check it before you act on it.", M, H - 50);
    pages.push(c);
    y = M;
  };
  const need = (h: number) => y + h > H - 100 && page();
  page();
  g.fillStyle = "#EA580C";
  g.font = "800 18px Inter, system-ui, sans-serif";
  g.fillText(`LAUNCH STUDIO · DAY ${ex.days}`, M, y);
  y += 56;
  g.fillStyle = "#0F172A";
  g.font = "700 46px Inter, system-ui, sans-serif";
  const clip = (t: string, max: number) => {
    if (g.measureText(t).width <= max) return t;
    let s = t;
    while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  };
  g.fillText(clip(r.title, W - 2 * M), M, y);
  y += 50;
  g.fillStyle = "#475569";
  g.font = "500 20px Inter, system-ui, sans-serif";
  g.fillText(new Date(r.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) + (ex.waitlist !== undefined ? ` · waitlist: ${ex.waitlist}` : ""), M, y);
  y += 50;
  // the table
  const cols = [M, M + 380, M + 560, M + 790, M + 950];
  g.font = "700 18px Inter, system-ui, sans-serif";
  g.fillStyle = "#0F172A";
  ["Metric", "Now", "Day-30 target", "By now", "Status"].forEach((h, i) => g.fillText(h, cols[i], y));
  y += 14;
  g.fillStyle = "#E2E8F0";
  g.fillRect(M, y, W - 2 * M, 2);
  y += 34;
  for (const x of ex.rows) {
    need(40);
    g.font = "500 18px Inter, system-ui, sans-serif";
    g.fillStyle = "#0F172A";
    [x.metric, x.raw || fmtN(x.value), x.targetRaw || "no target", fmtN(x.expected)].forEach((v, i) => g.fillText(clip(v, cols[i + 1] - cols[i] - 16), cols[i], y));
    g.fillStyle = ST_COLOUR[x.status];
    g.font = "700 18px Inter, system-ui, sans-serif";
    g.fillText(x.status, cols[4], y);
    y += 36;
  }
  y += 20;
  const chart = paceChart(ex.rows, W - 2 * M);
  if (chart) {
    need(chart.height);
    g.drawImage(chart, M, y);
    y += chart.height + 30;
  }
  // Jonas's read: the result's text after the table, as plain lines
  const md = r.markdown.split(/\n(?=##\s)/).slice(1).join("\n") || r.markdown;
  const lines = md
    .split("\n")
    .filter((l) => !/^\s*\|/.test(l))
    .map((l) => l.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"));
  for (const raw of lines) {
    const headL = /^#{1,4}\s+(.+)/.exec(raw);
    const text = headL ? headL[1] : raw.replace(/^\s*[-*]\s+/, "• ");
    if (!text.trim()) {
      y += 12;
      continue;
    }
    g.font = headL ? "700 26px Inter, system-ui, sans-serif" : "500 19px Inter, system-ui, sans-serif";
    g.fillStyle = "#0F172A";
    const words = text.split(/\s+/);
    let line = "";
    const lh = headL ? 40 : 30;
    if (headL) y += 14;
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(t).width > W - 2 * M && line) {
        need(lh);
        g.fillText(line, M, y);
        y += lh;
        line = w;
      } else line = t;
    }
    if (line) {
      need(lh);
      g.fillText(line, M, y);
      y += lh;
    }
  }
  return imagesToPdf(pages);
}

