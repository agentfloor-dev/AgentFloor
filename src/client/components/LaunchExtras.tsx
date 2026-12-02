import { useEffect, useMemo, useRef, useState } from "react";
import { icsCalendar, toCsv } from "../../shared/commerce";
import {
  AD_LIMITS,
  adPlatform,
  adsOf,
  addDays,
  brandOf,
  emailsOf,
  firstTable,
  googleAdsRows,
  LAUNCH_SECTIONS,
  metricsOf,
  outletsOf,
  postsOf,
  seoMeta,
  subjectCheck,
  taglinesOf,
  timelineOf,
  utmLinks,
  type LaunchRole,
} from "../../shared/launch";
import { TEAM_BY_ID } from "../../shared/team";
import { ApiFailure } from "../api";
import { readAttachment } from "../docs/attach";
import { tablesToXlsx } from "../docs/workbook";
import { labeledPng } from "../images/pablo";
import { brandSheet, canvasBlob, CARD_SIZES, emailHtml, emailText, taglineCard, type CardSize } from "../launch/media";
import { slugify } from "../markdown";
import { downloadBlob, markdownToDocx } from "../meeting/docx";
import { services } from "../services";
import { useStore, type Result, type ResultExtra } from "../store";

type Launch = Extract<ResultExtra, { kind: "launch" }>;

const sectionOf = (kit: Launch, role: LaunchRole) => kit.sections.find((s) => s.role === role);
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const csvBlob = (text: string) => new Blob([text], { type: "text/csv;charset=utf-8" });
const isoToday = (plus = 0) => new Date(Date.now() + plus * 86_400_000).toISOString().slice(0, 10);
const count = (n: number, max: number) => <span className={`lim ${n > max ? "over" : n > max * 0.9 ? "near" : ""}`}>{n}/{max}</span>;

/** A launch kit: the studio's tools (page, calendar, posts, ads, emails, press kit, tracking, brand), then changes. */
export function LaunchExtras({ r, kit }: { r: Result; kit: Launch }) {
  const base = slugify(r.title).replace(/-+$/, "") || "launch-kit";
  const brand = useMemo(() => brandOf(sectionOf(kit, "brand")?.markdown ?? "", kit.product), [kit]);
  return (
    <div className="doc-extras launch-extras">
      <div className="launch-chips">
        {kit.sections.map((s) => (
          <button
            key={s.role}
            type="button"
            className="btn small ghost"
            onClick={() => {
              const first = /^##\s+(.+)$/m.exec(s.markdown)?.[1]?.trim() ?? s.title;
              const h = [...document.querySelectorAll("article.markdown h2")].find((x) => (x.textContent || "").trim() === first.replace(/[*_`]/g, ""));
              h?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            title={`By ${TEAM_BY_ID[s.who].name}`}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div className="studio-media">
        <LandingPage kit={kit} brand={brand} />
        <Calendar kit={kit} base={base} />
        <PostImages r={r} kit={kit} base={base} brand={brand} />
        <Ads kit={kit} base={base} name={brand.name} />
        <Emails kit={kit} base={base} brand={brand} />
        <PressKit kit={kit} base={base} brand={brand} />
        <Tracking r={r} kit={kit} base={base} name={brand.name} />
        <BrandKit r={r} kit={kit} base={base} brand={brand} />
      </div>
      <Changes r={r} kit={kit} />
      <p className="muted small">Use PDF or Word above to download the whole kit. AI-generated: check names, dates and any claims before you publish.</p>
    </div>
  );
}

// ---- Sienna and Hugo → Ravi: the landing page -------------------------------------------------------------
function LandingPage({ kit, brand }: { kit: Launch; brand: ReturnType<typeof brandOf> }) {
  const running = useStore((s) => s.running || !!s.meeting);
  const quota = useStore((s) => s.quota);
  const left = quota?.owner ? 1 : quota ? Math.max(0, (quota.limits.site ?? 1) - (quota.used.site ?? 0)) : 1;
  const meta = seoMeta(sectionOf(kit, "seo")?.markdown ?? "");
  const build = () => {
    const ctx = ["plan", "brand", "seo"].map((k) => sectionOf(kit, k as LaunchRole)?.markdown ?? "").join("\n\n").slice(0, 9000);
    const task = [
      `A landing page for ${kit.product}, built from its launch kit.`,
      brand.tagline && `Hero headline: "${brand.tagline}".`,
      meta.title && `Page title: "${meta.title}".`,
      meta.description && `Meta description: "${meta.description}".`,
      "A sign-up form (join the waitlist or get early access), three benefit sections from the messaging pillars, a short FAQ and a footer.",
      brand.colours.length ? `Brand colours: ${brand.colours.map((c) => `${c.hex} ${c.name}`).join(", ")}.` : "",
      brand.fonts.heading ? `Fonts: ${brand.fonts.heading} for headings, ${brand.fonts.body || brand.fonts.heading} for text.` : "",
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 1500);
    void services.docs?.site(task, `<launch_kit>\n${ctx}\n</launch_kit>`);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Landing page</b>
        <span className="muted small">Ravi builds it from the kit: Sienna's tagline and colours, Hugo's title and description, and a sign-up form. Publish it like any website.</span>
      </header>
      {(meta.title || meta.description) && (
        <div className="serp">
          <span className="u">yourdomain.com</span>
          <b>{meta.title || kit.product}</b> {meta.title && count([...meta.title].length, 60)}
          <p>
            {meta.description} {meta.description && count([...meta.description].length, 155)}
          </p>
        </div>
      )}
      <div className="result-actions">
        <button type="button" className="btn primary small" disabled={running || left <= 0} onClick={build} title={left > 0 ? "" : "Today's websites are used"}>
          🌐 Build the landing page (Ravi)
        </button>
        <span className="muted small">Uses one of today's websites.</span>
      </div>
    </section>
  );
}

// ---- Marcus and Freya: the launch calendar --------------------------------------------------------------------
function Calendar({ kit, base }: { kit: Launch; base: string }) {
  const [launch, setLaunch] = useState(isoToday(14));
  const [time, setTime] = useState("09:00");
  const timeline = timelineOf(sectionOf(kit, "plan")?.markdown ?? "");
  const posts = postsOf(sectionOf(kit, "social")?.markdown ?? "");
  const social = sectionOf(kit, "social");
  const table = social ? firstTable(social.markdown) : null;
  if (!timeline.length && !posts.length && !table) return null;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(launch);
  // Freya's "Day 1" is launch day
  const postDate = (day: number) => addDays(launch, day - 1);
  const ics = () => {
    const ev = [
      ...timeline.map((t, i) => ({ date: addDays(launch, t.offset), uid: `${base.slice(0, 20)}-plan-${i}`, title: `${t.what}${t.who ? ` (${t.who})` : ""}`.slice(0, 200), description: `${kit.product} launch plan, ${t.when}.` })),
      ...posts.map((p) => ({ date: postDate(p.day), uid: `${base.slice(0, 20)}-post-${p.day}-${slugify(p.platform)}`, title: `Post on ${p.platform || "social"}: ${p.hook || p.copy}`.slice(0, 200), description: p.copy })),
    ];
    downloadBlob(new Blob([icsCalendar(ev)], { type: "text/calendar;charset=utf-8" }), `${base}-launch-calendar.ics`);
  };
  const buffer = () => {
    const rows = [["Text", "Image URL", "Tags", "Posting Time"], ...posts.map((p) => [p.copy, "", p.platform, `${postDate(p.day)} ${time}`])];
    downloadBlob(csvBlob(toCsv(rows)), `${base}-buffer.csv`);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Launch calendar</b>
        <span className="muted small">
          Marcus's {timeline.length} milestones and Freya's {posts.length} posts on real dates. Freya's day 1 is launch day.
        </span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Launch day <input type="date" value={launch} onChange={(e) => setLaunch(e.target.value)} />
        </label>
        <label className="small">
          Post at <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <div className="result-actions">
        <button type="button" className="btn small" disabled={!valid || (!timeline.length && !posts.length)} onClick={ics}>
          Calendar (.ics)
        </button>
        <button type="button" className="btn small" disabled={!valid || !posts.length} onClick={buffer}>
          Posts for Buffer (.csv)
        </button>
        {table && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx([{ title: "Social calendar", columns: table.columns, rows: table.rows }]), `${base}-calendar.xlsx`)}>
            Social calendar (.xlsx)
          </button>
        )}
      </div>
      <p className="muted small">The .ics opens in Google Calendar, Apple Calendar and Outlook. The Buffer file uses Buffer's bulk-upload columns (Text, Image URL, Tags, Posting Time): check the time format against the template Buffer gives you, and add image links if you have them.</p>
    </section>
  );
}

// ---- Freya and Pablo: images for the posts, and tagline cards -------------------------------------------------------
function PostImages({ r, kit, base, brand }: { r: Result; kit: Launch; base: string; brand: ReturnType<typeof brandOf> }) {
  const posts = postsOf(sectionOf(kit, "social")?.markdown ?? "");
  const lines = useMemo(() => {
    const t = taglinesOf(sectionOf(kit, "brand")?.markdown ?? "");
    return [...t, ...posts.map((p) => p.hook).filter((h) => h && h.length <= 90)].slice(0, 10);
  }, [kit, posts]);
  const running = useStore((s) => s.running || !!s.meeting);
  const [text, setText] = useState(lines[0] ?? kit.product);
  const [size, setSize] = useState<CardSize>("square");
  const [layout, setLayout] = useState<0 | 1 | 2>(0);
  const [bgDay, setBgDay] = useState<string>("");
  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const imgs = kit.postImages ?? {};
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(async () => {
      try {
        let image: HTMLImageElement | null = null;
        const src = bgDay && imgs[bgDay]?.dataUrl;
        if (src) {
          image = new Image();
          image.src = src;
          await image.decode().catch(() => (image = null));
        }
        const cv = await taglineCard({ text: text || kit.product, kicker: brand.name || kit.product, brand, size, layout, image });
        const blob = await canvasBlob(cv, "image/png");
        if (!live) return;
        setCard((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return { url: URL.createObjectURL(blob), blob };
        });
      } catch (e) {
        if (live) setErr(errText(e));
      }
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [text, size, layout, bgDay, brand, kit.product, imgs]);
  if (!posts.length && !lines.length) return null;
  const paintPost = async (day: number) => {
    if (!services.docs) return;
    setBusy(day);
    setErr("");
    const problem = await services.docs.launchPaint(r.id, { day }).catch((e) => errText(e));
    if (problem) setErr(problem);
    else setBgDay(String(day));
    setBusy(null);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Images for the posts</b>
        <span className="muted small">Pablo paints a picture for any of Freya's posts (one of today's images). The cards are made in your browser, in the brand's colours and fonts.</span>
      </header>
      {posts.length > 0 && (
        <ul className="post-list">
          {posts.slice(0, 8).map((p, i) => (
            <li key={`${i}-${p.day}-${p.platform}`}>
              <span className="d">Day {p.day}</span>
              <span className="p">{p.platform}</span>
              <span className="h">{p.hook || p.copy}</span>
              {imgs[String(p.day)] ? (
                <button type="button" className="thumb" onClick={() => setBgDay(String(p.day))} title="Use it on the card">
                  <img src={imgs[String(p.day)].dataUrl} alt={`Pablo's image for day ${p.day}`} />
                </button>
              ) : (
                <button type="button" className="btn small ghost" disabled={busy !== null || running} onClick={() => void paintPost(p.day)}>
                  {busy === p.day ? "Painting…" : "Pablo paints it"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="result-actions commerce-row">
        <select value={text} onChange={(e) => setText(e.target.value)} aria-label="Words on the card">
          {lines.map((l, i) => (
            <option key={`${i}-${l}`} value={l}>
              {l.length > 60 ? `${l.slice(0, 58)}…` : l}
            </option>
          ))}
        </select>
        <select value={size} onChange={(e) => setSize(e.target.value as CardSize)} aria-label="Size">
          {Object.entries(CARD_SIZES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <button type="button" className="btn small ghost" onClick={() => setLayout(((layout + 1) % 3) as 0 | 1 | 2)}>
          Another layout
        </button>
        {Object.keys(imgs).length > 0 && (
          <select value={bgDay} onChange={(e) => setBgDay(e.target.value)} aria-label="Picture">
            <option value="">No picture</option>
            {Object.keys(imgs).map((d) => (
              <option key={d} value={d}>
                Day {d} picture
              </option>
            ))}
          </select>
        )}
      </div>
      {card && (
        <div className="card-preview">
          <img src={card.url} alt="The post card" className={size} />
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => downloadBlob(card.blob, `${base}-card-${size}.png`)}>
              Card (.png)
            </button>
            {bgDay && imgs[bgDay] && (
              <button type="button" className="btn small ghost" onClick={async () => downloadBlob(await labeledPng(imgs[bgDay]), `${base}-day-${bgDay}.png`)}>
                Pablo's picture (.png)
              </button>
            )}
          </div>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Rafael: ads as they will look ------------------------------------------------------------------------------
function Ads({ kit, base, name }: { kit: Launch; base: string; name: string }) {
  const ads = adsOf(sectionOf(kit, "ads")?.markdown ?? "");
  const [url, setUrl] = useState("https://yourdomain.com");
  if (!ads.length) return null;
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return "yourdomain.com";
    }
  })();
  const over = ads.filter((a) => {
    const l = AD_LIMITS[adPlatform(a.platform)];
    return [...a.headline].length > l.headline || [...a.text].length > l.text;
  }).length;
  const google = ads.some((a) => adPlatform(a.platform) === "google");
  return (
    <section className="studio-card">
      <header>
        <b>Ads as they will look</b>
        <span className="muted small">
          Rafael's {ads.length} ads, with each platform's character limits checked by code{over ? `: ${over} over the limit, shorten them or ask for a change` : ": all within the limits"}.
        </span>
      </header>
      <div className="ad-grid">
        {ads.slice(0, 8).map((a, i) => {
          const p = adPlatform(a.platform);
          const l = AD_LIMITS[p];
          return p === "google" ? (
            <div key={i} className="ad-g">
              <small>
                <b>Sponsored</b> · {host}
              </small>
              <div className="t">{a.headline}</div>
              <div className="d">{a.text}</div>
              <div className="lims">
                Headline {count([...a.headline].length, l.headline)} · Description {count([...a.text].length, l.text)}
              </div>
            </div>
          ) : (
            <div key={i} className="ad-s">
              <div className="top">
                <i />
                <b>{name}</b>
                <small>Sponsored · {a.platform}</small>
              </div>
              <p>{a.text}</p>
              <div className="img" />
              <div className="bot">
                <span>{a.headline}</span>
                <em>{a.cta || "Learn more"}</em>
              </div>
              <div className="lims">
                Headline {count([...a.headline].length, l.headline)} · Text {count([...a.text].length, l.text)}
              </div>
            </div>
          );
        })}
      </div>
      {google && (
        <div className="result-actions commerce-row">
          <label className="small">
            Final URL <input value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          <button type="button" className="btn small" onClick={() => downloadBlob(csvBlob(toCsv(googleAdsRows(ads, `${name} launch`, url))), `${base}-google-ads.csv`)}>
            Google Ads Editor (.csv)
          </button>
        </div>
      )}
      <p className="muted small">{Object.values(AD_LIMITS).map((l) => l.label).join(" · ")}. Platforms change their limits: check before you publish. In Google Ads Editor, map the columns when you import.</p>
    </section>
  );
}

// ---- Oscar: emails ready to send -----------------------------------------------------------------------------------
function Emails({ kit, base, brand }: { kit: Launch; base: string; brand: ReturnType<typeof brandOf> }) {
  const emails = emailsOf(sectionOf(kit, "email")?.markdown ?? "");
  const [pick, setPick] = useState(0);
  const [subj, setSubj] = useState(0);
  const [wide, setWide] = useState(true);
  const [copied, setCopied] = useState(false);
  if (!emails.length) return null;
  const e = emails[Math.min(pick, emails.length - 1)];
  const subject = e.subjects[Math.min(subj, e.subjects.length - 1)] ?? "";
  const html = emailHtml(e, brand, { subject });
  const check = subjectCheck(subject, e.preview);
  return (
    <section className="studio-card">
      <header>
        <b>Emails ready to send</b>
        <span className="muted small">Oscar's emails as HTML for Mailchimp, Brevo or any email tool (paste it into a code or HTML block), with a subject line check.</span>
      </header>
      <div className="launch-chips">
        {emails.map((x, i) => (
          <button key={i} type="button" className={`btn small ${i === pick ? "" : "ghost"}`} onClick={() => { setPick(i); setSubj(0); }}>
            {x.name}
          </button>
        ))}
      </div>
      <div className="subjects">
        {e.subjects.map((s, i) => {
          const c = subjectCheck(s, e.preview);
          return (
            <button key={i} type="button" className={`subj ${i === subj ? "on" : ""}`} onClick={() => setSubj(i)}>
              <span>{s}</span>
              <b className={c.score >= 80 ? "good" : c.score >= 60 ? "ok" : "bad"}>{c.score}</b>
            </button>
          );
        })}
      </div>
      <ul className="muted small subj-notes">
        {check.notes.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
      <div className="email-frame">
        <div className="result-actions">
          <button type="button" className={`btn small ${wide ? "" : "ghost"}`} onClick={() => setWide(true)}>Desktop</button>
          <button type="button" className={`btn small ${wide ? "ghost" : ""}`} onClick={() => setWide(false)}>Phone</button>
        </div>
        <iframe title={`Preview: ${e.name}`} sandbox="" srcDoc={html} style={{ width: wide ? "100%" : 375 }} />
      </div>
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([html], { type: "text/html" }), `${base}-${slugify(e.name) || "email"}.html`)}>
          Email (.html)
        </button>
        <button
          type="button"
          className="btn small ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(html).catch(() => {});
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy HTML"}
        </button>
        <button type="button" className="btn small ghost" onClick={() => downloadBlob(new Blob([emailText(e)], { type: "text/plain" }), `${base}-${slugify(e.name) || "email"}.txt`)}>
          Plain text (.txt)
        </button>
      </div>
      <p className="muted small">Fill in the highlighted [placeholders] and your address before sending; email laws ask for a real address and an unsubscribe link.</p>
    </section>
  );
}

// ---- Camille: the press kit ---------------------------------------------------------------------------------------------
function PressKit({ kit, base, brand }: { kit: Launch; base: string; brand: ReturnType<typeof brandOf> }) {
  const pr = sectionOf(kit, "pr");
  if (!pr) return null;
  const outlets = outletsOf(pr.markdown);
  const name = brand.name || kit.product;
  const release = () => {
    const body = pr.markdown.replace(/^##\s+[^\n]*\n/, "");
    const cut = body.search(/\n#{2,4}\s+[^\n]*(pitch|outlets?)|\n\*\*[^*\n]*(pitch|outlets?)[^*\n]*\*\*/i);
    const md = `# ${name}\n\n**FOR IMMEDIATE RELEASE** · [Date]\n\n---\n\n${(cut > 0 ? body.slice(0, cut) : body).trim()}\n\n---\n\n**Press contact:** [Name] · [Email] · [Phone]\n\n###`;
    downloadBlob(markdownToDocx(md), `${base}-press-release.docx`);
  };
  const mediaKit = () => {
    const pillars = sectionOf(kit, "brand")?.markdown.match(/^\s*(?:[-*]|\d+[.)])\s+.+$/gm)?.slice(0, 3) ?? [];
    const md = `# ${name}: media kit\n\n${brand.tagline ? `> ${brand.tagline}\n\n` : ""}## What it is\n\n${brand.positioning || "[One paragraph about the product]"}\n\n${pillars.length ? `## Why it matters\n\n${pillars.join("\n")}\n\n` : ""}## Facts\n\n| | |\n| --- | --- |\n| Launch date | [Date] |\n| Price | [Price] |\n| Available on | [Where] |\n| Website | [URL] |\n| Founder | [Founder name] |\n\n## Brand\n\n${brand.colours.length ? `Colours: ${brand.colours.map((c) => `${c.name || "colour"} ${c.hex}`).join(", ")}\n\n` : ""}${brand.fonts.heading ? `Fonts: ${brand.fonts.heading} / ${brand.fonts.body}\n\n` : ""}Logo and product images: [link to the press folder]\n\n## Press contact\n\n[Name] · [Email] · [Phone]`;
    downloadBlob(markdownToDocx(md), `${base}-media-kit.docx`);
  };
  const pitchSheet = async () => {
    const rows = (outlets.length ? outlets : ["[Kind of outlet]"]).map((o) => {
      const [kind, ...angle] = o.split(/\s[—–-]\s|:\s/);
      return [kind.trim(), angle.join(": ").trim(), "[Name]", "[Email or handle]", "Not contacted", "", ""];
    });
    downloadBlob(await tablesToXlsx([{ title: "Pitch tracker", columns: ["Kind of outlet", "Angle", "Contact", "Email or handle", "Status", "Pitched on", "Follow up on"], rows }]), `${base}-pitch-tracker.xlsx`);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Press kit</b>
        <span className="muted small">Camille's release on a letterhead, a one-page media kit, and a sheet to track who you pitched{outlets.length ? ` (${outlets.length} kinds of outlets)` : ""}.</span>
      </header>
      <div className="result-actions">
        <button type="button" className="btn small" onClick={release}>
          Press release (.docx)
        </button>
        <button type="button" className="btn small" onClick={mediaKit}>
          Media kit (.docx)
        </button>
        <button type="button" className="btn small" onClick={() => void pitchSheet()}>
          Pitch tracker (.xlsx)
        </button>
      </div>
      <p className="muted small">Fill in the [placeholders]; the founder's quote is a draft for the founder to approve.</p>
    </section>
  );
}

// ---- Jonas: tracking links, the weekly sheet, and this week's numbers --------------------------------------------------
function Tracking({ r, kit, base, name }: { r: Result; kit: Launch; base: string; name: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const metrics = metricsOf(sectionOf(kit, "metrics")?.markdown ?? "");
  const [url, setUrl] = useState("https://yourdomain.com");
  const [campaign, setCampaign] = useState(`${slugify(name).slice(0, 30) || "product"}_launch`);
  const [numbers, setNumbers] = useState("");
  const [copied, setCopied] = useState(-1);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const links = utmLinks(url, campaign);
  const weekly = async () => {
    const rows = (metrics.length ? metrics : [{ metric: "[Metric]", target: "", where: "" }]).map((m) => [m.metric, m.target, "", "", "", "", m.where]);
    downloadBlob(await tablesToXlsx([{ title: "Weekly numbers", columns: ["Metric", "Target (day 30)", "Week 1", "Week 2", "Week 3", "Week 4", "Where to see it"], rows }]), `${base}-weekly-numbers.xlsx`);
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      const att = await readAttachment(f);
      if (att.kind !== "sheet") throw new Error("Use a spreadsheet (.xlsx or .csv).");
      const rows = att.sheets[0].rows.filter((row) => row.some((c) => String(c ?? "").trim())).slice(0, 60);
      const md = rows.map((row, i) => `| ${row.map((c) => String(c ?? "").replace(/\|/g, "/")).join(" | ")} |${i === 0 ? `\n|${row.map(() => " --- |").join("")}` : ""}`).join("\n");
      setNumbers(`From ${att.name}:\n\n${md}`.slice(0, 12_000));
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Links you can track</b>
        <span className="muted small">A UTM link for every channel, built by code with one naming rule, and a sheet for the weekly numbers{metrics.length ? ` (Jonas's ${metrics.length} metrics)` : ""}.</span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Page <input value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="small">
          Campaign <input value={campaign} maxLength={60} onChange={(e) => setCampaign(e.target.value)} />
        </label>
      </div>
      {links.length > 0 ? (
        <ul className="utm-list">
          {links.map((l, i) => (
            <li key={`${i}-${l.source}`}>
              <span>{l.source}</span>
              <code>{l.url}</code>
              <button
                type="button"
                className="btn small ghost"
                onClick={async () => {
                  await navigator.clipboard.writeText(l.url).catch(() => {});
                  setCopied(i);
                  window.setTimeout(() => setCopied(-1), 1200);
                }}
              >
                {copied === i ? "Copied" : "Copy"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="studio-err small">That page address isn't a valid link.</p>
      )}
      <div className="result-actions">
        <button type="button" className="btn small" disabled={!links.length} onClick={() => downloadBlob(csvBlob(toCsv([["Channel", "Medium", "Link"], ...links.map((l) => [l.source, l.medium, l.url])], true)), `${base}-utm-links.csv`)}>
          Links (.csv)
        </button>
        <button type="button" className="btn small" onClick={() => void weekly()}>
          Weekly numbers sheet (.xlsx)
        </button>
      </div>
      <div className="week-vs">
        <b className="small">This week's numbers</b>
        <span className="muted small">Paste them or add the filled-in sheet; Jonas reads them against the kit's targets and says what to do next (a team task).</span>
        <textarea className="commerce-text" rows={3} value={numbers} maxLength={12_000} onChange={(e) => setNumbers(e.target.value)} placeholder={"e.g. Waitlist sign-ups: 340\nInstagram followers: 1,200\nEmail open rate: 41%"} aria-label="This week's numbers" />
        <div className="result-actions">
          <input ref={file} type="file" accept=".csv,.xlsx" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
          <button type="button" className="btn small ghost" onClick={() => file.current?.click()}>
            From a sheet (.xlsx, .csv)
          </button>
          <button
            type="button"
            className="btn primary small"
            disabled={busy || numbers.trim().length < 5}
            onClick={() => {
              void services.docs?.launchReview(r.id, numbers.trim(), /^From (.+?):/.exec(numbers)?.[1] ?? "the numbers you pasted");
              setNumbers("");
            }}
          >
            Jonas reads them
          </button>
        </div>
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Sienna: the brand kit and Pablo's moodboard -----------------------------------------------------------------------
function BrandKit({ r, kit, base, brand }: { r: Result; kit: Launch; base: string; brand: ReturnType<typeof brandOf> }) {
  const running = useStore((s) => s.running || !!s.meeting);
  const [sheet, setSheet] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    void brandSheet(brand)
      .then((cv) => canvasBlob(cv, "image/png"))
      .then((blob) => {
        if (!live) return;
        setSheet((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return { url: URL.createObjectURL(blob), blob };
        });
      })
      .catch((e) => live && setErr(errText(e)));
    return () => {
      live = false;
    };
  }, [brand]);
  if (!sectionOf(kit, "brand")) return null;
  const paint = async () => {
    if (!services.docs) return;
    setBusy(true);
    setErr("");
    const problem = await services.docs.launchPaint(r.id, "moodboard").catch((e) => errText(e));
    if (problem) setErr(problem);
    setBusy(false);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Brand kit</b>
        <span className="muted small">Sienna's colours, fonts, voice and tagline on one sheet{brand.colours.length ? "" : " (no colours in her section yet: change the brand to get them)"}, and a moodboard by Pablo.</span>
      </header>
      {sheet && <img className="frames-sheet" src={sheet.url} alt={`Brand kit for ${brand.name}`} />}
      {kit.moodboard && <img className="frames-sheet" src={kit.moodboard.dataUrl} alt="Moodboard painted by Pablo" />}
      <div className="result-actions">
        {sheet && (
          <button type="button" className="btn small" onClick={() => downloadBlob(sheet.blob, `${base}-brand-kit.png`)}>
            Brand kit (.png)
          </button>
        )}
        {kit.moodboard ? (
          <button type="button" className="btn small ghost" onClick={async () => downloadBlob(await labeledPng(kit.moodboard!), `${base}-moodboard.png`)}>
            Moodboard (.png)
          </button>
        ) : (
          <>
            <button type="button" className="btn small" disabled={busy || running} onClick={paint}>
              {busy ? "Pablo is painting…" : "Pablo paints a moodboard"}
            </button>
            <span className="muted small">Uses one of today's images.</span>
          </>
        )}
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- change one part ----------------------------------------------------------------------------------------------------
function Changes({ r, kit }: { r: Result; kit: Launch }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const [role, setRole] = useState<LaunchRole>("brand");
  const [change, setChange] = useState("");
  const follows: Partial<Record<LaunchRole, string>> = { brand: "Freya's posts, Rafael's ads and Oscar's emails follow", plan: "the posts, ads, emails and metrics follow" };
  return (
    <section className="studio-card">
      <header>
        <b>Change one part</b>
        <span className="muted small">A team task: its owner rewrites it, the parts that depend on it follow, and you get a new version of the kit.</span>
      </header>
      <form
        className="result-actions change-part"
        onSubmit={(e) => {
          e.preventDefault();
          if (!change.trim()) return;
          void services.docs?.launchChange(r.id, role, change.trim().slice(0, 800));
          setChange("");
        }}
      >
        <select value={role} onChange={(e) => setRole(e.target.value as LaunchRole)} aria-label="Part to change">
          {LAUNCH_SECTIONS.filter((s) => kit.sections.some((k) => k.role === s.role)).map((s) => (
            <option key={s.role} value={s.role}>
              {s.title} ({TEAM_BY_ID[s.who].name})
            </option>
          ))}
        </select>
        <input value={change} maxLength={800} onChange={(e) => setChange(e.target.value)} placeholder={role === "brand" ? "e.g. Use the second tagline, and a warmer palette" : "What should change?"} aria-label="What to change" />
        <button type="submit" className="btn small" disabled={busy || !change.trim()}>
          Change
        </button>
      </form>
      {follows[role] && <p className="muted small">{follows[role]}.</p>}
    </section>
  );
}
