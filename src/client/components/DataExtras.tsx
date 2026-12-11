// Data Desk's kit: the headline numbers and what they say (Marlow), the charts (Anya, drawn from the file in this
// browser), Ask the data (Tariq's query runs here on the rows, and shows which rows), this period against the last
// (Oona), the tidy file and what Dorian fixed, the dashboard to publish at /d/<id> (Rhea: totals only, never a row;
// update it later with a newer file), and the kit as a ZIP.
import { useMemo, useState } from "react";
import { chartData, chartSvg, compareMarkdown, dashFrom, fmt, kitMarkdown, kpis, readTable, compareLast, runQuery, tidyCsv, type ChartData, type DataKit } from "../../shared/datadesk";
import { api, ApiFailure } from "../api";
import { savedDash, useSavedDash } from "../datadesk/saved";
import { services } from "../services";
import { readAttachment } from "../docs/attach";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type Data = Extract<ResultExtra, { kind: "datadesk" }>;
const TABS = ["Overview", "Charts", "Ask", "This week", "Clean file", "Dashboard", "Kit"] as const;
type Tab = (typeof TABS)[number];

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "data";
const Md = ({ text }: { text: string }) => <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** A chart drawn in code (the SVG escapes every label). */
function ChartBox({ c }: { c: ChartData }) {
  const svg = useMemo(() => chartSvg(c), [c]);
  return (
    <figure className="dd-chart">
      <figcaption>
        <b>{c.title}</b>
        {c.why && <span>{c.why}</span>}
      </figcaption>
      <div dangerouslySetInnerHTML={{ __html: svg }} />
    </figure>
  );
}

export function DataExtras({ r, ex }: { r: Result; ex: Data }) {
  const [tab, setTab] = useState<Tab>("Overview");
  const kit = ex.kit;
  return (
    <div className="doc-extras finance-extras data-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.filter((t) => t !== "This week" || kit.compare).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "This week" && kit.compare ? `This ${kit.compare.period}` : t}
            {t === "Ask" && kit.asks.length > 0 && <i className="lgl-count">{kit.asks.length}</i>}
          </button>
        ))}
      </div>
      {tab === "Overview" && <OverviewTab kit={kit} />}
      {tab === "Charts" && <ChartsTab kit={kit} />}
      {tab === "Ask" && <AskTab r={r} ex={ex} />}
      {tab === "This week" && <WeekTab kit={kit} />}
      {tab === "Clean file" && <CleanTab kit={kit} />}
      {tab === "Dashboard" && <DashTab r={r} ex={ex} />}
      {tab === "Kit" && <KitTab ex={ex} />}
    </div>
  );
}

function OverviewTab({ kit }: { kit: DataKit }) {
  const rd = kit.reading;
  return (
    <div>
      <div className="dd-kpis">
        {kpis(kit).map((k) => (
          <div key={k.label}>
            <span>{k.label}</span>
            <b>{k.value}</b>
          </div>
        ))}
      </div>
      {rd?.about && <p>{rd.about}</p>}
      {rd && rd.findings.length > 0 && (
        <>
          <h4>What it says</h4>
          <ul>{rd.findings.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </>
      )}
      {rd && rd.next.length > 0 && (
        <>
          <h4>What to do next</h4>
          <ul>{rd.next.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </>
      )}
      <p className="small muted">The team saw column totals and counts only, never a row. {rd?.dropped.length ? `Marlow's ${rd.dropped.length} line${rd.dropped.length === 1 ? "" : "s"} with a number that wasn't in the file ${rd.dropped.length === 1 ? "was" : "were"} taken out.` : "Every number above was worked out from your file in this browser."}</p>
    </div>
  );
}

function ChartsTab({ kit }: { kit: DataKit }) {
  if (!kit.charts.length) return <p className="small">No charts this time: the file needs a column of numbers or a column of groups.</p>;
  return (
    <div className="dd-grid">
      {kit.charts.map((c, i) => <ChartBox key={i} c={chartData(c)} />)}
    </div>
  );
}

function AskTab({ r, ex }: { r: Result; ex: Data }) {
  const kit = ex.kit;
  const running = useStore((s) => s.running);
  const [q, setQ] = useState("");
  const [rowsOf, setRowsOf] = useState<number | null>(null);
  const ask = (text: string) => {
    if (text.trim().length < 3) return;
    void services.docs?.dataAsk(r.id, text);
    setQ("");
  };
  const ended = !ex.token || (ex.tokenExp ?? 0) < Date.now();
  const shown = kit.table.columns.map((c, i) => ({ c, i })).filter(({ c }) => c.kind !== "personal");
  return (
    <div>
      <p className="small">Ask in your own words. Tariq turns it into a query, and it runs here on your rows, so the answer comes from the file, not from a guess.</p>
      <form
        className="dd-ask"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <input value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Which region sold the most last month?" disabled={ended} />
        <button type="submit" className="btn small" disabled={running || ended || q.trim().length < 3}>{running ? "Tariq is looking…" : "Ask Tariq"}</button>
      </form>
      {ended && <p className="small muted">This session has ended. Ask Data Desk for a new kit to ask more.</p>}
      {!ended && kit.reading && kit.reading.questions.length > 0 && kit.asks.length === 0 && (
        <p className="dd-suggest">
          {kit.reading.questions.map((x) => (
            <button key={x} type="button" className="btn small ghost" disabled={running} onClick={() => ask(x)}>{x}</button>
          ))}
        </p>
      )}
      {kit.asks.map((a, i) => (
        <div key={i} className="dd-answer">
          <b>{a.q}</b>
          <p>{a.text}</p>
          {a.chart && a.chart.rows.length > 0 && <ChartBox c={a.chart} />}
          {a.rowIdx.length > 0 && (
            <button type="button" className="btn small ghost" onClick={() => setRowsOf(rowsOf === i ? null : i)}>{rowsOf === i ? "Hide the rows" : `Show the rows (${a.rowIdx.length >= 200 ? "first 200" : a.rowIdx.length})`}</button>
          )}
          {rowsOf === i && (
            <div className="dd-rows">
              <table className="ev-table">
                <thead>
                  <tr>{shown.map(({ c }) => <th key={c.name}>{c.name}</th>)}</tr>
                </thead>
                <tbody>
                  {a.rowIdx.slice(0, 200).map((ri) => (
                    <tr key={ri}>{shown.map(({ c, i: ci }) => <td key={c.name}>{String(kit.table.rows[ri]?.[ci] ?? "")}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function WeekTab({ kit }: { kit: DataKit }) {
  const c = kit.compare;
  if (!c) return null;
  const w = kit.weekly;
  return (
    <div>
      {w?.headline && <p><b>{w.headline}</b></p>}
      {w && w.notes.length > 0 && <ul>{w.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      <Md text={compareMarkdown(c)} />
      {w?.watch && <p className="small"><b>Watch:</b> {w.watch}</p>}
      <p className="small muted">Every figure in the table was worked out from your file. Next {c.period}, drop in the newer file on the Dashboard tab and the page updates.</p>
    </div>
  );
}

function CleanTab({ kit }: { kit: DataKit }) {
  const cl = kit.cleaning;
  const personal = kit.table.columns.filter((c) => c.kind === "personal");
  return (
    <div>
      <p>{cl.rowsIn.toLocaleString("en-US")} rows in, <b>{cl.rowsOut.toLocaleString("en-US")}</b> rows out{cl.headerRow > 0 ? ` (the headers were on row ${cl.headerRow + 1})` : ""}.</p>
      {cl.fixes.length ? <ul>{cl.fixes.map((f) => <li key={f.what}>{f.n.toLocaleString("en-US")} {f.what}</li>)}</ul> : <p className="small">Nothing needed fixing.</p>}
      <table className="ev-table">
        <thead>
          <tr><th>Column</th><th>Holds</th><th>Filled</th><th>Empty</th></tr>
        </thead>
        <tbody>
          {kit.table.columns.map((c) => (
            <tr key={c.name}>
              <td>{c.name}</td>
              <td>{c.kind === "personal" ? "personal (stays here)" : c.kind === "number" ? (c.money != null ? "money" : c.pct ? "percent" : "numbers") : c.kind === "date" ? `dates, ${c.from} to ${c.to}` : c.kind === "category" ? `groups (${c.distinct})` : "text"}</td>
              <td>{c.filled.toLocaleString("en-US")}</td>
              <td>{c.missing.toLocaleString("en-US")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {personal.length > 0 && <p className="small muted">Kept in your browser, never sent to the team: {personal.map((c) => c.name).join(", ")}.</p>}
      <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([tidyCsv(kit.table)], { type: "text/csv" }), `${slug(kit.name)}-tidy.csv`)}>Download the tidy file (CSV)</button>
    </div>
  );
}

function DashTab({ r, ex }: { r: Result; ex: Data }) {
  const kit = ex.kit, pub = ex.dash;
  const key = useSavedDash((s) => (pub ? s.list.find((x) => x.id === pub.id)?.key : undefined));
  const [pick, setPick] = useState<boolean[]>(() => kit.charts.map(() => true));
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [views, setViews] = useState<number | null>(null);
  const dash = useMemo(() => dashFrom(kit, today(), pick), [kit, pick]);
  const publish = async () => {
    if (!dash.charts.length) return actions.toast("Pick at least one chart.");
    setBusy(true);
    try {
      if (pub && key) {
        await api.dashUpdate({ id: pub.id, key, dash });
        actions.toast("The dashboard is updated.");
      } else {
        const res = await api.dashPublish({ visitorId: useStore.getState().visitorId, dash });
        actions.setQuota(res.quota);
        savedDash.save({ id: res.id, key: res.key, title: dash.title });
        actions.updateExtra(r.id, { ...ex, dash: { id: res.id, url: res.url } });
        actions.toast("The dashboard is up. It shows totals only.");
      }
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  // a newer file: read and added up here, the same charts run on it, and the page is updated
  const newer = async (file: File) => {
    try {
      const att = await readAttachment(file);
      if (att.kind !== "sheet") return actions.toast("That isn't a spreadsheet. Pick a CSV or Excel file.");
      const { table, cleaning } = readTable(att.sheets[0].rows, att.name);
      const missing = kit.charts.flatMap((c) => [c.query.measure, c.query.by, ...c.query.filters.map((f) => f.col)]).filter((n): n is string => !!n && !table.columns.some((x) => x.name.toLowerCase() === n.toLowerCase()));
      if (missing.length) return actions.toast(`The newer file is missing ${[...new Set(missing)].map((m) => `“${m}”`).join(", ")}.`);
      const charts = kit.charts.map((c) => ({ ...c, answer: runQuery(table, c.query) }));
      const next: DataKit = { ...kit, file: att.name, table, cleaning, charts, compare: compareLast(table), weekly: null, asks: [] };
      actions.updateExtra(r.id, { ...ex, kit: next });
      actions.log(`Rhea ran the same ${charts.length} charts on ${att.name} (${table.rows.length.toLocaleString("en-US")} rows), in your browser.`, "rhea");
      if (pub && key) {
        await api.dashUpdate({ id: pub.id, key, dash: dashFrom(next, today(), pick) });
        actions.toast("The dashboard is updated with the newer file.");
      }
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : (err as Error).message || "Couldn't read that file.");
    }
  };
  const del = async () => {
    if (!pub || !key) return;
    if (!window.confirm("Take the dashboard down? The link stops working.")) return;
    try {
      await api.dashDelete({ id: pub.id, key });
      savedDash.remove(pub.id);
      setGone(true);
      actions.toast("The dashboard is taken down.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    }
  };
  return (
    <div>
      {pub && !gone ? (
        <div className="pod-feed">
          <b>Dashboard</b>
          <code>{pub.url}</code>
          <button type="button" className="btn small" onClick={() => copy(pub.url, "Link copied.")}>Copy</button>
          <a className="btn small" href={pub.url} target="_blank" rel="noopener">Open</a>
          {key && <button type="button" className="btn small ghost" onClick={async () => setViews((await api.dashViews({ id: pub.id, key }).catch(() => null))?.views ?? null)}>{views == null ? "Views" : `${views} views`}</button>}
        </div>
      ) : (
        <p className="small">Pick the charts for the page. It shows the headline numbers, the charts' totals and Marlow's lines: never a row. Check the chart labels before you publish (a group name is shown as it is in your file). It uses one of today's publishes and stays up 90 days after its last update.</p>
      )}
      <div className="dd-pick">
        {kit.charts.map((c, i) => (
          <label key={i}>
            <input type="checkbox" checked={pick[i] !== false} onChange={(e) => setPick((p) => p.map((v, j) => (j === i ? e.target.checked : v)))} /> {c.title}
          </label>
        ))}
      </div>
      {!gone && (
        <p>
          <button type="button" className="btn" disabled={busy} onClick={publish}>{busy ? "Publishing…" : pub && key ? "Update the dashboard" : "Publish the dashboard"}</button>{" "}
          <label className="btn small ghost">
            Newer file…
            <input type="file" accept=".csv,.xlsx" hidden onChange={(e) => e.target.files?.[0] && void newer(e.target.files[0])} />
          </label>
        </p>
      )}
      <div className="dd-kpis">
        {dash.kpis.map((k) => (
          <div key={k.label}>
            <span>{k.label}</span>
            <b>{k.value}</b>
          </div>
        ))}
      </div>
      <div className="dd-grid">{dash.charts.map((c, i) => <ChartBox key={i} c={{ ...c, why: c.why ?? "", symbol: c.symbol ?? "" }} />)}</div>
      {pub && key && !gone && <p className="small pod-danger"><button type="button" className="btn small ghost" onClick={del}>Take the dashboard down</button></p>}
    </div>
  );
}

function KitTab({ ex }: { ex: Data }) {
  const kit = ex.kit;
  const [busy, setBusy] = useState(false);
  const zip = async () => {
    setBusy(true);
    try {
      const { default: PizZip } = await import("pizzip");
      const z = new PizZip();
      z.file("data-kit.md", kitMarkdown(kit));
      z.file(`${slug(kit.name)}-tidy.csv`, tidyCsv(kit.table));
      kit.charts.forEach((c, i) => {
        const d = chartData(c);
        const n = `${String(i + 1).padStart(2, "0")}-${slug(c.title)}`;
        z.file(`charts/${n}.svg`, chartSvg(d));
        z.file(`charts/${n}.csv`, ["label,value", ...d.rows.map((x) => `"${x.label.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}",${x.value}`)].join("\n") + "\n");
      });
      if (kit.compare) z.file(`this-${kit.compare.period}.md`, `${kit.weekly?.headline ? `**${kit.weekly.headline}**\n\n` : ""}${kit.weekly?.notes.map((n) => `- ${n}`).join("\n") ?? ""}\n\n${compareMarkdown(kit.compare)}\n`);
      z.file("README.txt", `${kit.name}: a data kit from Data Desk at AgentFloor (Marlow, Dorian, Anya, Rhea, Tariq and Oona).\nRead in your browser from ${kit.file}: every number was worked out in code; the team saw totals only. The words are AI-written: check them against the figures.\n\n${ex.dash ? `Dashboard: ${ex.dash.url}\n\n` : ""}data-kit.md: the numbers, what they say, the charts as tables, the cleaning notes${kit.asks.length ? " and your questions" : ""}\n${slug(kit.name)}-tidy.csv: the tidy file\ncharts/: each chart as a picture (SVG) and its numbers (CSV)\n${kit.compare ? `this-${kit.compare.period}.md: the latest ${kit.compare.period} against the one before\n` : ""}`);
      downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${slug(kit.name)}-data-kit.zip`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <p className="small">The data kit: the tidy file, every chart as a picture and as numbers, what it says{kit.compare ? `, this ${kit.compare.period} against the last` : ""}{kit.asks.length ? ", and your questions with their answers" : ""}.</p>
      <button type="button" className="btn" disabled={busy} onClick={zip}>{busy ? "Packing…" : "Download the data kit (ZIP)"}</button>
      <p className="small muted">Totals in the kit: {fmt(kit.table.rows.length, "count")} rows, {kit.charts.length} charts.</p>
    </div>
  );
}
