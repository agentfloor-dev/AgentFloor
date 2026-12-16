import { YearEndExtras } from "../yearend/YearEndPanel";
import { MonthlyExtras } from "../monthly/MonthlyPanel";
import { contestUi } from "./ContestEnter";
import { BusinessExtras } from "../business/BusinessPanel";
import { useEffect, useRef, useState } from "react";
import type { ChartConfiguration } from "chart.js";
import { LANGUAGES, type ChartSpec, type DeckSpec, type QueryResult, type Slide } from "../../shared/docs";
import { THEMES, buildDeck } from "../docs/deck";
import { tablesToXlsx } from "../docs/workbook";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result } from "../store";
import type { GeneratedImage } from "../../shared/images";
import { imagesLeft, labeledPng } from "../images/pablo";
import { setWallArt, useProgress } from "../progress/progress";
import { levelFor } from "../progress/xp";
import { AppExtras } from "./AppExtras";
import { LaunchExtras } from "./LaunchExtras";
import { LaunchWeekExtras } from "./LaunchLevelUp";
import { CommerceExtras } from "./CommerceExtras";
import { OnchainExtras } from "./OnchainExtras";
import { AgentExtras } from "./AgentExtras";
import { GameExtras } from "./GameExtras";
import { BoardExtras, ProspectsExtras } from "./TrustExtras";
import { SupportExtras } from "./SupportExtras";
import { FinanceExtras } from "./FinanceExtras";
import { PeopleExtras } from "./PeopleExtras";
import { LegalExtras } from "./LegalExtras";
import { PodcastExtras } from "./PodcastExtras";
import { EventsExtras } from "./EventsExtras";
import { DataExtras } from "./DataExtras";
import { CreativeExtras } from "./CreativeExtras";
import { ReplayExtras } from "./ReplayExtras";
import { SiteExtras } from "./SiteExtras";
import { rewardsUi } from "./Rewards";

const PALETTE = ["#2F5BEA", "#FFB020", "#14B8A6", "#EC4899", "#8B5CF6", "#F97316", "#22C55E", "#64748B"];

export function DocExtras({ r }: { r: Result }) {
  const ex = r.extra;
  if (!ex) return null;
  switch (ex.kind) {
    case "analysis":
      return <AnalysisExtras r={r} results={ex.results} charts={ex.plan.charts} />;
    case "workbook":
      return (
        <div className="doc-extras">
          <div className="result-actions">
            <button type="button" className="btn small primary" onClick={() => downloadBlob(ex.blob, `${slugify(ex.spec.title)}.xlsx`)}>
              Download .xlsx
            </button>
          </div>
          {ex.issues.length > 0 && (
            <p className="notice small">
              {ex.issues.length} formula{ex.issues.length > 1 ? "s" : ""} need a check ({ex.issues.map((i) => `${i.sheet}!${i.cell}`).join(", ")}). They're marked with a comment in the file.
            </p>
          )}
          {ex.spec.sheets.map((s) => (
            <details key={s.name} className="sheet-preview" open={ex.spec.sheets.length === 1}>
              <summary>
                {s.name} <span className="muted small">({s.rows.length} rows)</span>
              </summary>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>{s.columns.map((c) => <th key={c.header}>{c.header}</th>)}</tr>
                  </thead>
                  <tbody>
                    {s.rows.slice(0, 20).map((row, i) => (
                      <tr key={i}>
                        {s.columns.map((_, ci) => {
                          const v = row[ci] ?? "";
                          return <td key={ci} className={v.startsWith("=") ? "formula" : ""}>{v.startsWith("=") ? `ƒ ${v.slice(1)}` : v}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </div>
      );
    case "deck":
      return <DeckExtras r={r} spec={ex.spec} images={ex.images ?? {}} />;
    case "images":
      return <ImagesExtras images={ex.images} title={r.title} request={ex.request} />;
    case "site":
      return <SiteExtras r={r} site={ex} />;
    case "app":
      return <AppExtras r={r} app={ex} />;
    case "launch":
      return <LaunchExtras r={r} kit={ex} />;
    case "launchweek":
      return <LaunchWeekExtras r={r} ex={ex} />;
    case "commerce":
      return <CommerceExtras r={r} kit={ex} />;
    case "onchain":
      return <OnchainExtras r={r} kit={ex} />;
    case "agent":
      return <AgentExtras r={r} kit={ex} />;
    case "game":
      return <GameExtras r={r} kit={ex} />;
    case "support":
      return <SupportExtras r={r} ex={ex} />;
    case "business":
      return <BusinessExtras r={r} ex={ex} />;
    case "yearend":
      return <YearEndExtras r={r} ex={ex} />;
    case "monthly":
      return <MonthlyExtras r={r} ex={ex} />;
    case "finance":
      return <FinanceExtras r={r} ex={ex} />;
    case "people":
      return <PeopleExtras r={r} ex={ex} />;
    case "legal":
      return <LegalExtras r={r} ex={ex} />;
    case "podcast":
      return <PodcastExtras r={r} ex={ex} />;
    case "events":
      return <EventsExtras r={r} ex={ex} />;
    case "datadesk":
      return <DataExtras r={r} ex={ex} />;
    case "prospects":
      return <ProspectsExtras r={r} ex={ex} />;
    case "board":
      return <BoardExtras ex={ex} />;
    case "replay":
      return <ReplayExtras replay={ex} />;
    case "creative":
      return <CreativeExtras r={r} kit={ex} />;
    case "files":
      return (
        <div className="doc-extras">
          <div className="result-actions">
            {ex.files.map((f) => (
              <button key={f.filename} type="button" className="btn small primary" onClick={() => downloadBlob(f.blob, f.filename)}>
                Download {f.label} ({f.filename.split(".").pop()})
              </button>
            ))}
          </div>
        </div>
      );
    case "doc":
      return (
        <div className="doc-extras">
          <div className="result-actions">
            <button
              type="button"
              className="btn small primary"
              onClick={() => useStore.setState({ hanaDoc: { name: ex.name, text: ex.text }, chatWith: "hana" })}
            >
              Ask Hana about {ex.name.length > 28 ? "this document" : ex.name}
            </button>
          </div>
        </div>
      );
  }
}

function AnalysisExtras({ r, results, charts }: { r: Result; results: QueryResult[]; charts: ChartSpec[] }) {
  const [q, setQ] = useState("");
  const running = useStore((s) => s.running);
  return (
    <div className="doc-extras">
      {charts.map((c, i) => {
        const res = results[c.query];
        return res && !res.error && res.rows.length ? <ChartView key={i} spec={c} res={res} /> : null;
      })}
      <div className="result-actions">
        <button
          type="button"
          className="btn small"
          onClick={async () => downloadBlob(await tablesToXlsx(results.filter((x) => !x.error)), `${slugify(r.title)}-results.xlsx`)}
        >
          Results .xlsx
        </button>
      </div>
      {results.map((res, i) => (
        <details key={i} className="sheet-preview">
          <summary>
            {res.title} <span className="muted small">{res.error ? "(couldn't compute)" : `(${res.rows.length} rows)`}</span>
          </summary>
          {res.error ? (
            <p className="muted small">{res.error}</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>{res.columns.map((c) => <th key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {res.rows.slice(0, 50).map((row, ri) => (
                    <tr key={ri}>
                      {row.map((v, ci) => <td key={ci}>{typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v ?? ""}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>
      ))}
      <form
        className="follow-up"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length < 3) return;
          void services.docs?.followUp(r.id, q.trim());
          setQ("");
        }}
      >
        <label htmlFor="followup" className="sr-only">Ask Sofia a follow-up question</label>
        <input id="followup" value={q} maxLength={500} placeholder="Ask Sofia a follow-up, e.g. “Which region grew fastest?”" onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn small primary" disabled={running || q.trim().length < 3}>Ask</button>
      </form>
    </div>
  );
}

function ChartView({ spec, res }: { spec: ChartSpec; res: QueryResult }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const xi = res.columns.indexOf(spec.x);
  const yis = spec.y.map((y) => res.columns.indexOf(y)).filter((i) => i >= 0);
  const usable = spec.type !== "table" && xi >= 0 && yis.length > 0;
  useEffect(() => {
    if (!usable || !ref.current) return;
    let chart: { destroy(): void } | null = null;
    let cancelled = false;
    void import("chart.js/auto").then(({ default: Chart }) => {
      if (cancelled || !ref.current) return;
      chart = new Chart(ref.current, chartConfig(spec, res, xi, yis));
    });
    return () => {
      cancelled = true;
      chart?.destroy();
    };
  }, [spec, res, usable, xi, yis.join(",")]);
  if (!usable) return null;
  const savePng = async () => {
    const box = ref.current?.parentElement;
    try {
      const png = await chartPng(chartConfig(spec, res, xi, yis), spec.title, box?.clientWidth || 640, box?.clientHeight || 220);
      downloadBlob(png, `${slugify(spec.title) || "chart"}.png`);
    } catch (err) {
      console.error(err);
      actions.toast("That chart couldn't be saved. Please try again.");
    }
  };
  return (
    <figure className="chart-card">
      <figcaption>
        <b>{spec.title}</b>
        <button type="button" className="btn ghost small" title="Download this chart as a PNG" onClick={() => void savePng()}>
          PNG
        </button>
      </figcaption>
      <div className="chart-box">
        <canvas ref={ref} role="img" aria-label={spec.title} />
      </div>
    </figure>
  );
}

/** One chart's Chart.js setup, shared by the card on screen and the PNG download. */
function chartConfig(spec: ChartSpec, res: QueryResult, xi: number, yis: number[]): ChartConfiguration<"bar" | "line" | "pie"> {
  const rows = res.rows.slice(0, 40);
  return {
    type: spec.type as "bar" | "line" | "pie",
    data: {
      labels: rows.map((r) => String(r[xi] ?? "")),
      datasets: yis.map((yi, k) => ({
        label: res.columns[yi],
        data: rows.map((r) => (typeof r[yi] === "number" ? (r[yi] as number) : 0)),
        backgroundColor: spec.type === "pie" ? rows.map((_, i) => PALETTE[i % PALETTE.length]) : PALETTE[k % PALETTE.length],
        borderColor: PALETTE[k % PALETTE.length],
        borderWidth: spec.type === "line" ? 2 : 0,
        tension: 0.25,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: yis.length > 1 || spec.type === "pie" }, title: { display: false } },
      scales: spec.type === "pie" ? {} : { y: { beginAtZero: true } },
    },
  };
}

/** Draw a chart again off screen at 2x, on white with its title on top, and return it as a PNG. */
async function chartPng(cfg: ChartConfiguration<"bar" | "line" | "pie">, title: string, width: number, height: number): Promise<Blob> {
  const { default: Chart } = await import("chart.js/auto");
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(320, Math.round(width));
  canvas.height = Math.max(220, Math.round(height)) + 40; // room for the title
  const chart = new Chart(canvas, {
    ...cfg,
    options: {
      ...cfg.options,
      responsive: false,
      animation: false,
      devicePixelRatio: 2,
      layout: { padding: 12 },
      plugins: { ...cfg.options?.plugins, title: { display: true, text: title, color: "#1F2937", font: { size: 15, weight: "bold" } } },
    },
    plugins: [
      {
        id: "whiteBackground",
        beforeDraw: (c) => {
          const ctx = c.ctx;
          ctx.save();
          ctx.globalCompositeOperation = "destination-over";
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.restore();
        },
      },
    ],
  });
  try {
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"));
  } finally {
    chart.destroy();
  }
}

function ImagesExtras({ images, title, request }: { images: GeneratedImage[]; title: string; request?: Extract<NonNullable<Result["extra"]>, { kind: "images" }>["request"] }) {
  const level = useProgress((s) => levelFor(s.p.xp));
  const running = useStore((s) => s.running);
  return (
    <div className="doc-extras image-results">
      {images.map((img, i) => (
        <figure key={i} className="gen-image">
          <div className="gen-image-frame" style={{ aspectRatio: `${img.width} / ${img.height}` }}>
            <img src={img.dataUrl} alt={img.caption ?? img.prompt.slice(0, 160)} />
            <span className="ai-badge">AI-generated</span>
          </div>
          <figcaption>
            {img.caption && <span>{img.caption}</span>}
            <span className="muted small">AI-generated by Pablo · {img.width}×{img.height}</span>
            <span className="result-actions">
              <button
                type="button"
                className="btn small primary"
                onClick={async () => downloadBlob(await labeledPng(img), `${slugify(title).slice(0, 40) || "pablo-image"}${images.length > 1 ? `-${i + 1}` : ""}.png`)}
              >
                Download PNG
              </button>
              <button
                type="button"
                className="btn small"
                disabled={level < 5}
                title={level < 5 ? "Unlocks at office level 5" : "Hang this image in the lounge"}
                onClick={() => void setWallArt(img.dataUrl).then(() => actions.toast("Framed on the lounge wall. Take a look in the office!"))}
              >
                🖼️ Frame on office wall{level < 5 ? " (Lv 5)" : ""}
              </button>
              {img.sig && (
                <button type="button" className="btn small" onClick={() => rewardsUi.cardPoster(img.dataUrl, img.sig!, img.caption || title)} title="A page of its own to post on X or Telegram; you earn points when people open it">
                  📣 Share card
                </button>
              )}
              {img.sig && contestUi.open() && (
                <button type="button" className="btn small" onClick={() => contestUi.enterPoster(img.dataUrl, img.sig!, img.caption || title)} title="Enter this picture in the Holiday Build Contest as a poster">
                  🏆 Enter as a poster
                </button>
              )}
              {request && (
                <button
                  type="button"
                  className="btn small"
                  disabled={running}
                  title="Pablo paints the same request again: a new take (uses one image)"
                  onClick={() => void services.docs?.image(request.prompt, request.size, request.quality, request.style)}
                >
                  Another one
                </button>
              )}
              <details className="prompt-details">
                <summary className="muted small">Prompt</summary>
                <p className="small">{img.prompt}</p>
              </details>
            </span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function DeckExtras({ r, spec, images }: { r: Result; spec: DeckSpec; images: Record<number, GeneratedImage> }) {
  const [theme, setTheme] = useState<DeckSpec["theme"]>(spec.theme);
  const [busy, setBusy] = useState(false);
  const running = useStore((s) => s.running);
  useStore((s) => s.quota);
  const t = THEMES[theme];
  const empty = spec.slides.filter((s, i) => s.layout === "image-placeholder" && !images[i]).length;
  const left = imagesLeft();
  return (
    <div className="doc-extras">
      <div className="result-actions">
        <button
          type="button"
          className="btn small primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              downloadBlob(await buildDeck(spec, theme, images), `${slugify(spec.title)}.pptx`);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Building…" : "Download .pptx"}
        </button>
        <span className="muted small">Theme:</span>
        {(Object.keys(THEMES) as DeckSpec["theme"][]).map((k) => (
          <button key={k} type="button" className={`chip ${k === theme ? "active" : ""}`} onClick={() => setTheme(k)}>
            {THEMES[k].name}
          </button>
        ))}
      </div>
      <div className="slide-grid">
        {spec.slides.map((s, i) => (
          <SlideThumb key={i} s={s} n={i + 1} t={t} image={images[i]} />
        ))}
      </div>
      {empty > 0 && (
        <div className="result-actions">
          <button
            type="button"
            className="btn small"
            disabled={running || left === 0}
            onClick={() => void services.docs?.illustrateDeck(r.id)}
            title={left === 0 ? "Out of images today" : "Uses one image credit per slide"}
          >
            🎨 Let Pablo illustrate the slides
          </button>
          <span className="muted small">
            {left === 0 ? "Out of images today." : `${Math.min(empty, 3, left ?? 3)} slide${Math.min(empty, 3, left ?? 3) > 1 ? "s" : ""}, uses ${Math.min(empty, 3, left ?? 3)} of your ${left ?? "?"} image${left === 1 ? "" : "s"} left today`}
          </span>
        </div>
      )}
    </div>
  );
}

function SlideThumb({ s, n, t, image }: { s: Slide; n: number; t: (typeof THEMES)[keyof typeof THEMES]; image?: GeneratedImage }) {
  const section = s.layout === "section";
  const style = { background: `#${section ? t.sectionBg : t.bg}`, color: `#${t.text}`, fontFamily: t.font };
  const head = { color: `#${section ? t.sectionText : t.title}`, fontFamily: t.headFont };
  return (
    <div className={`slide-thumb layout-${s.layout}`} style={style} title={s.notes ?? ""}>
      {s.layout === "title" && <span className="bar" style={{ background: `#${t.accent}` }} />}
      <b style={head}>{s.title}</b>
      {s.subtitle && <span className="sub">{s.subtitle}</span>}
      {s.bullets && <ul>{s.bullets.slice(0, 4).map((b) => <li key={b}>{b}</li>)}</ul>}
      {s.layout === "two-column" && (
        <div className="cols">
          <ul>{(s.left ?? []).slice(0, 3).map((b) => <li key={b}>{b}</li>)}</ul>
          <ul>{(s.right ?? []).slice(0, 3).map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      {s.quote && <i className="sub">“{s.quote}”</i>}
      {s.stats && (
        <div className="stats">
          {s.stats.map((st) => (
            <span key={st.label} style={{ color: `#${t.accent}` }}>
              <b>{st.value}</b>
              <small>{st.label}</small>
            </span>
          ))}
        </div>
      )}
      {s.layout === "image-placeholder" &&
        (image ? (
          <img className="img-ph filled" src={image.dataUrl} alt={s.imageBrief ?? s.title} />
        ) : (
          <span className="img-ph" style={{ borderColor: `#${t.accent}` }}>Image</span>
        ))}
      <span className="num">{n}</span>
    </div>
  );
}

/** "Translate" for any text result: pick up to 3 languages, Elena does the rest. */
export function TranslateResult({ r }: { r: Result }) {
  const [open, setOpen] = useState(false);
  const [langs, setLangs] = useState<string[]>([]);
  const running = useStore((s) => s.running);
  if (r.extra?.kind === "files") return null;
  return (
    <div className="translate-result">
      <button type="button" className="btn small" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Translate…
      </button>
      {open && (
        <div className="lang-picker">
          {LANGUAGES.map((l) => (
            <label key={l.code} className={`chip ${langs.includes(l.name) ? "active" : ""}`}>
              <input
                type="checkbox"
                checked={langs.includes(l.name)}
                onChange={() =>
                  setLangs((p) => (p.includes(l.name) ? p.filter((x) => x !== l.name) : p.length >= 3 ? p : [...p, l.name]))
                }
              />
              {l.name}
            </label>
          ))}
          <button
            type="button"
            className="btn small primary"
            disabled={!langs.length || running}
            onClick={() => {
              setOpen(false);
              void services.docs?.translateResult(r.id, langs);
              actions.toast(`Elena is translating into ${langs.join(", ")}.`);
              setLangs([]);
            }}
          >
            Translate ({langs.length})
          </button>
        </div>
      )}
    </div>
  );
}
