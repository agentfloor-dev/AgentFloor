// Data Desk's kit: the headline numbers and what they say (Marlow), the charts (Anya, drawn from the file in this
// browser), Ask the data (Tariq's query runs here on the rows, and shows which rows), this period against the last
// (Oona), the tidy file and what Dorian fixed, the dashboard to publish at /d/<id> (Rhea: totals only, never a row;
// update it later with a newer file), and the kit as a ZIP. Level 2: the month (Oona's notes, the figures, the
// report as a PDF and slides), customers who came back, the 30/90-day forecast, the odd days with their rows, and a
// second file joined on one column, all worked out here in the browser.
import { useMemo, useState } from "react";
import { chartData, chartSvg, compareMarkdown, dashFrom, fmt, kitMarkdown, kpis, mainMeasure, readTable, compareLast, runQuery, tidyCsv, type ChartData, type DataKit, type Table } from "../../shared/datadesk";
import { bestCsv, cohortSvg, forecastCsv, forecastSvg, joinTables, level2, monthMarkdown, monthName, monthsSvg, oddCsv, oddSvg, retentionCsv, suggestJoin, type Level2 } from "../../shared/datadesk2";
import { monthPdf, monthSlides } from "../datadesk/report";
import { api, ApiFailure } from "../api";
import { savedDash, useSavedDash } from "../datadesk/saved";
import { services } from "../services";
import { readAttachment } from "../docs/attach";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { SendGuests, SendMonthEpisode } from "./Floor5Pass";
import { SendForecast } from "./Floors45Pass";

type Data = Extract<ResultExtra, { kind: "datadesk" }>;
const TABS = ["Overview", "Charts", "Ask", "This week", "Month", "Customers", "Forecast", "Odd days", "Join", "Clean file", "Dashboard", "Kit"] as const;
type Tab = (typeof TABS)[number];

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-+$/, "") || "data";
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
  const l2 = useMemo(() => level2(kit.table), [kit.table]);
  const shows = (t: Tab) => (t === "This week" ? !!kit.compare : t === "Month" ? !!l2.month : t === "Customers" ? !!l2.ret : t === "Forecast" ? !!l2.fc : t === "Odd days" ? !!l2.odd : true);
  return (
    <div className="doc-extras finance-extras data-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.filter(shows).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "This week" && kit.compare ? `This ${kit.compare.period}` : t === "Month" && l2.month ? l2.month.label : t}
            {t === "Ask" && kit.asks.length > 0 && <i className="lgl-count">{kit.asks.length}</i>}
            {t === "Odd days" && !!l2.odd?.days.length && <i className="lgl-count">{l2.odd.days.length}</i>}
          </button>
        ))}
      </div>
      {tab === "Overview" && <OverviewTab kit={kit} />}
      {tab === "Charts" && <ChartsTab kit={kit} />}
      {tab === "Ask" && <AskTab r={r} ex={ex} />}
      {tab === "This week" && <WeekTab kit={kit} />}
      {tab === "Month" && l2.month && <MonthTab r={r} ex={ex} l2={l2} />}
      {tab === "Customers" && l2.ret && <CustomersTab kit={kit} l2={l2} />}
      {tab === "Forecast" && l2.fc && <ForecastTab kit={kit} l2={l2} />}
      {tab === "Odd days" && l2.odd && <OddTab kit={kit} l2={l2} />}
      {tab === "Join" && <JoinTab r={r} ex={ex} />}
      {tab === "Clean file" && <CleanTab kit={kit} />}
      {tab === "Dashboard" && <DashTab r={r} ex={ex} />}
      {tab === "Kit" && <KitTab ex={ex} l2={l2} />}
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

const Svg = ({ svg, title, note }: { svg: string; title: string; note?: string }) => (
  <figure className="dd-chart">
    <figcaption>
      <b>{title}</b>
      {note && <span>{note}</span>}
    </figcaption>
    <div dangerouslySetInnerHTML={{ __html: svg }} />
  </figure>
);
const shortDay = (d: string, year = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: year ? "numeric" : undefined, timeZone: "UTC" });
const pctTxt = (p: number | null) => (p == null ? "new" : `${p > 0 ? "+" : ""}${p}%`);
const csvBlob = (text: string) => new Blob([text], { type: "text/csv" });

function MonthTab({ r, ex, l2 }: { r: Result; ex: Data; l2: Level2 }) {
  const kit = ex.kit, m = l2.month!, n = kit.monthNotes;
  const running = useStore((s) => s.running);
  const [busy, setBusy] = useState<"" | "pdf" | "pptx">("");
  const f = (v: number) => fmt(v, m.unit, m.symbol);
  const ended = !ex.token || (ex.tokenExp ?? 0) < Date.now();
  const svg = useMemo(() => monthsSvg(m), [m]);
  const get = async (kind: "pdf" | "pptx") => {
    setBusy(kind);
    try {
      const blob = kind === "pdf" ? await monthPdf(kit, l2) : await monthSlides(kit, l2);
      downloadBlob(blob, `${slug(kit.name)}-${m.month}-report.${kind}`);
    } catch (err) {
      actions.toast((err as Error).message || "That didn't work. Please try again.");
    } finally {
      setBusy("");
    }
  };
  return (
    <div>
      {n?.headline && <p className="dd-head"><b>{n.headline}</b></p>}
      <div className="dd-kpis">
        <div><span>{m.measure ?? "Rows"} in {m.label}</span><b>{f(m.total)}</b></div>
        <div><span>On {m.prev ? monthName(m.prev) : "the month before"}</span><b>{pctTxt(m.pct)}</b></div>
        {m.newCustomers != null && <div><span>New customers</span><b>{m.newCustomers.toLocaleString("en-US")}</b></div>}
        {m.backCustomers != null && <div><span>Back again</span><b>{m.backCustomers.toLocaleString("en-US")}</b></div>}
        {m.bestDay && <div><span>Best day</span><b>{shortDay(m.bestDay.date)} · {f(m.bestDay.value)}</b></div>}
      </div>
      {n && n.notes.length > 0 && <ul>{n.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      {n && n.next.length > 0 && (
        <>
          <h4>What to do next</h4>
          <ul>{n.next.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </>
      )}
      {!n && <p className="small muted">No notes from Oona for this month yet: the figures below are all there.</p>}
      <p className="dd-btns">
        <button type="button" className="btn" disabled={!!busy} onClick={() => void get("pdf")}>{busy === "pdf" ? "Laying out…" : "Report (PDF)"}</button>
        <button type="button" className="btn" disabled={!!busy} onClick={() => void get("pptx")}>{busy === "pptx" ? "Building…" : "Slides (PowerPoint)"}</button>
        {!ended && <button type="button" className="btn small ghost" disabled={running} onClick={() => void services.docs?.dataMonthly(r.id)}>{running ? "Oona is writing…" : n ? "New notes from Oona" : "Ask Oona for notes"}</button>}
      </p>
      <Svg svg={svg} title="Every month" note={`${m.label} in blue`} />
      {m.by && (
        <table className="ev-table">
          <thead>
            <tr><th>{m.by.col}</th><th>{m.label}</th><th>Change</th></tr>
          </thead>
          <tbody>
            {m.by.items.map((x) => (
              <tr key={x.value}><td>{x.value}</td><td>{f(x.total)}</td><td>{pctTxt(x.pct)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="small muted">Every figure was worked out from your file in this browser. {n?.dropped.length ? `Oona's ${n.dropped.length} line${n.dropped.length === 1 ? "" : "s"} with a number that wasn't in the figures ${n.dropped.length === 1 ? "was" : "were"} taken out. ` : ""}The team saw the month's totals only: no row, and no customer by name.</p>
      <SendMonthEpisode kit={ex.kit} l2={l2} />
    </div>
  );
}

function CustomersTab({ kit, l2 }: { kit: DataKit; l2: Level2 }) {
  const r = l2.ret!;
  const f = (v: number) => fmt(v, r.unit, r.symbol);
  const svg = useMemo(() => cohortSvg(r), [r]);
  return (
    <div>
      <div className="dd-kpis">
        <div><span>Customers</span><b>{r.customers.toLocaleString("en-US")}</b></div>
        <div><span>Came back (2+ days)</span><b>{r.returning.toLocaleString("en-US")} · {r.returningPct}%</b></div>
        <div><span>Orders each</span><b>{r.ordersPerCustomer}</b></div>
        {r.returningSharePct != null && <div><span>Of {r.measure}, from them</span><b>{r.returningSharePct}%</b></div>}
      </div>
      <p className="small">Matched by “{r.customerCol}”, in your browser: a customer who bought on two or more days counts as coming back. Each row below is the month they first bought, and the share who bought again 1 to 5 months later.</p>
      {r.cohorts.length > 0 && <Svg svg={svg} title="Customers who came back" note="By the month they first bought" />}
      {r.best.length > 0 && (
        <>
          <h4>Best customers</h4>
          <div className="dd-rows">
            <table className="ev-table">
              <thead>
                <tr><th>Customer</th><th>Orders</th>{r.measure && <th>{r.measure}</th>}<th>Since</th><th>Last</th></tr>
              </thead>
              <tbody>
                {r.best.map((b) => (
                  <tr key={b.who}><td>{b.who}</td><td>{b.orders}</td>{r.measure && <td>{b.total == null ? "" : f(b.total)}</td>}<td className="nw">{shortDay(b.first, true)}</td><td className="nw">{shortDay(b.last, true)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">The customer list stays in this browser: the team only ever saw how many.</p>
        </>
      )}
      <p className="dd-btns">
        <button type="button" className="btn small" onClick={() => downloadBlob(csvBlob(retentionCsv(r)), `${slug(kit.name)}-came-back.csv`)}>Came back (CSV)</button>
        <button type="button" className="btn small" onClick={() => downloadBlob(csvBlob(bestCsv(r)), `${slug(kit.name)}-best-customers.csv`)}>Best customers (CSV)</button>
      </p>
      <SendGuests kit={kit} />
    </div>
  );
}

function ForecastTab({ kit, l2 }: { kit: DataKit; l2: Level2 }) {
  const fc = l2.fc!;
  const f = (v: number) => fmt(v, fc.unit, fc.symbol);
  const svg = useMemo(() => forecastSvg(fc, l2.d!), [fc, l2.d]);
  return (
    <div>
      <div className="dd-kpis dd-fc">
        <div><span>Last 30 days, as they happened</span><b>{f(fc.last30)}</b></div>
        <div><span>Next 30 days</span><b>{f(fc.next30.total)}</b><em>{f(fc.next30.low)} to {f(fc.next30.high)}</em></div>
        <div><span>Next 90 days</span><b>{f(fc.next90.total)}</b><em>{f(fc.next90.low)} to {f(fc.next90.high)}</em></div>
      </div>
      <Svg svg={svg} title={`${fc.measure ?? "Rows"}: the next 90 days`} note="The last 60 days as they happened, then the forecast with its range" />
      <p className="small">Worked out in code from {fc.historyDays} days ({fc.from} to {fc.to}): the trend plus the usual pattern for each weekday, with the trend eased off further out. Odd days are left out so one big day doesn't bend it. The range would have held about 8 days in 10 in the past: it's a guide, not a promise.</p>
      <button type="button" className="btn small" onClick={() => downloadBlob(csvBlob(forecastCsv(fc)), `${slug(kit.name)}-forecast.csv`)}>Each day ahead (CSV)</button>
      <SendForecast fc={fc} name={kit.name} />
    </div>
  );
}

function OddTab({ kit, l2 }: { kit: DataKit; l2: Level2 }) {
  const odd = l2.odd!, d = l2.d!;
  const [open, setOpen] = useState<string | null>(null);
  const f = (v: number) => fmt(v, d.unit, d.symbol);
  const svg = useMemo(() => oddSvg(d, odd.days), [d, odd]);
  const shown = kit.table.columns.map((c, i) => ({ c, i })).filter(({ c }) => c.kind !== "personal");
  return (
    <div>
      <Svg svg={svg} title="Every day" note={odd.days.length ? "Ringed: far outside the usual for that weekday" : "Nothing stood out"} />
      <p className="small">Each of {odd.checked} days was set against the same weekday in the four weeks either side of it. {odd.days.length ? `${odd.days.length} ${odd.days.length === 1 ? "was" : "were"} far outside the usual:` : "None was far outside the usual."}</p>
      {odd.days.map((o) => (
        <div key={o.date} className="dd-answer dd-odd">
          <b>{o.weekday} {o.date} · {f(o.value)} <i className={o.dir}>{o.value === 0 ? "nothing" : o.ratio != null ? `${o.ratio}×` : o.dir === "up" ? "up" : "down"}</i></b>
          <p>Usually about {f(o.typical)} on a {o.weekday}.{o.rows.length === 0 ? " Not one row that day: worth checking the shop, the payments or the export." : ""}{o.standout ? ` ${o.standout.col} “${o.standout.value}” was ${o.standout.share}% of it (usually ${o.standout.usual}%).` : ""}</p>
          {o.rows.length > 0 && <button type="button" className="btn small ghost" onClick={() => setOpen(open === o.date ? null : o.date)}>{open === o.date ? "Hide the rows" : `Show the rows (${o.rows.length >= 200 ? "first 200" : o.rows.length})`}</button>}
          {open === o.date && (
            <div className="dd-rows">
              <table className="ev-table">
                <thead>
                  <tr>{shown.map(({ c }) => <th key={c.name}>{c.name}</th>)}</tr>
                </thead>
                <tbody>
                  {o.rows.slice(0, 200).map((ri) => (
                    <tr key={ri}>{shown.map(({ c, i: ci }) => <td key={c.name}>{String(kit.table.rows[ri]?.[ci] ?? "")}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
      {odd.days.length > 0 && <button type="button" className="btn small" onClick={() => downloadBlob(csvBlob(oddCsv(odd.days)), `${slug(kit.name)}-odd-days.csv`)}>Odd days (CSV)</button>}
    </div>
  );
}

/** After a join: the charts run again on the joined table, plus one by each group the second file added. */
function rejoin(kit: DataKit, table: Table): Pick<DataKit, "charts" | "compare"> {
  const charts = kit.charts.map((c) => ({ ...c, answer: runQuery(table, c.query) })).filter((c) => !c.answer.error && c.answer.rows.length);
  const mm = mainMeasure(table);
  for (const c of table.columns.slice(kit.table.columns.length).filter((c) => c.kind === "category" && c.distinct >= 2 && c.distinct <= 12).slice(0, 2)) {
    if (charts.some((x) => x.query.by === c.name)) continue;
    const query = { measure: mm?.name ?? null, agg: mm ? ("sum" as const) : ("count" as const), by: c.name, period: null, filters: [], top: 10, sort: "desc" as const };
    const answer = runQuery(table, query);
    if (!answer.error && answer.rows.length) charts.push({ title: `${mm?.name ?? "Rows"} by ${c.name}`, why: `From the second file: which ${c.name.toLowerCase()} matters most.`, kind: c.distinct > 8 ? "hbar" : "bar", query, answer });
  }
  return { charts: charts.slice(0, 8), compare: compareLast(table) };
}

function JoinTab({ r, ex }: { r: Result; ex: Data }) {
  const kit = ex.kit, j = kit.join;
  const [b, setB] = useState<{ name: string; table: Table } | null>(null);
  const [keyA, setKeyA] = useState("");
  const [keyB, setKeyB] = useState("");
  const pick = async (file: File) => {
    try {
      const att = await readAttachment(file);
      if (att.kind !== "sheet") return actions.toast("That isn't a spreadsheet. Pick a CSV or Excel file.");
      const { table } = readTable(att.sheets[0].rows, att.name);
      if (table.rows.length < 1) return actions.toast("That file has no rows after tidying.");
      const s = suggestJoin(kit.table, table);
      setB({ name: att.name, table });
      setKeyA(s?.a ?? kit.table.columns[0]?.name ?? "");
      setKeyB(s?.b ?? table.columns[0]?.name ?? "");
      if (!s) actions.toast("No column matched by itself: pick the two that hold the same thing.");
    } catch (err) {
      actions.toast((err as Error).message || "Couldn't read that file.");
    }
  };
  const go = () => {
    if (!b) return;
    const res = joinTables(kit.table, b.table, keyA, keyB, b.name);
    if (!res) return actions.toast("Pick a column in each file.");
    if (res.report.matched === 0) return actions.toast(`No row matched: “${keyA}” and “${keyB}” don't hold the same values.`);
    const next: DataKit = { ...kit, table: res.table, join: res.report, ...rejoin(kit, res.table) };
    actions.updateExtra(r.id, { ...ex, kit: next });
    actions.updateResult(r.id, kitMarkdown(next));
    actions.log(`Dorian joined ${b.name} to ${kit.file} on “${keyA}” in your browser: ${res.report.matched.toLocaleString("en-US")} of ${res.report.rowsA.toLocaleString("en-US")} rows matched, ${res.report.added.length} columns added.`, "dorian");
    setB(null);
  };
  const preview = useMemo(() => (b && keyA && keyB ? joinTables(kit.table, b.table, keyA, keyB, b.name)?.report ?? null : null), [b, keyA, keyB, kit.table]);
  if (j && !b)
    return (
      <div>
        <p>Joined <b>{j.fileB}</b> to {kit.file} on “{j.keyA}” = “{j.keyB}”, in your browser.</p>
        <div className="dd-kpis">
          <div><span>Rows matched</span><b>{j.matched.toLocaleString("en-US")} of {j.rowsA.toLocaleString("en-US")}</b></div>
          <div><span>No match</span><b>{j.unmatched.toLocaleString("en-US")}</b></div>
          <div><span>In {j.fileB}, never used</span><b>{j.unusedB.toLocaleString("en-US")}</b></div>
          {j.dupKeysB > 0 && <div><span>Repeated in {j.fileB}</span><b>{j.dupKeysB.toLocaleString("en-US")}</b></div>}
        </div>
        <p className="small">Added: {j.added.join(", ") || "no new columns"}. Every tab now works on the joined file: ask Tariq about them, and the charts, the month and the customers use them too.{j.dupKeysB > 0 ? ` Where “${j.keyB}” repeats in ${j.fileB}, the first row was used.` : ""}</p>
        <p className="small muted">The second file was read here too: its personal columns stay in this browser like the first file's.</p>
      </div>
    );
  return (
    <div>
      <p className="small">Add a second file that shares a column with this one, like a customer list next to the orders. Dorian matches the rows here in your browser, and every tab then works on both.</p>
      <label className="btn">
        {b ? `${b.name} · pick another…` : "Pick the second file…"}
        <input type="file" accept=".csv,.xlsx" hidden onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
      </label>
      {b && (
        <div className="dd-join">
          <label>
            In {kit.file}
            <select value={keyA} onChange={(e) => setKeyA(e.target.value)}>{kit.table.columns.map((c) => <option key={c.name}>{c.name}</option>)}</select>
          </label>
          <span>=</span>
          <label>
            In {b.name}
            <select value={keyB} onChange={(e) => setKeyB(e.target.value)}>{b.table.columns.map((c) => <option key={c.name}>{c.name}</option>)}</select>
          </label>
          {preview && <p className="small">{preview.matched.toLocaleString("en-US")} of {preview.rowsA.toLocaleString("en-US")} rows would match ({Math.round((preview.matched / Math.max(1, preview.rowsA)) * 100)}%), adding {preview.added.join(", ")}.</p>}
          <button type="button" className="btn" disabled={!preview?.matched} onClick={go}>Join the files</button>
        </div>
      )}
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

function KitTab({ ex, l2 }: { ex: Data; l2: Level2 }) {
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
      if (l2.month) {
        const mn = `${l2.month.month}-report`;
        z.file(`month/${mn}.md`, monthMarkdown(kit.name, l2, kit.monthNotes));
        z.file(`month/${mn}.pdf`, await monthPdf(kit, l2).then((b) => b.arrayBuffer()));
        z.file(`month/${mn}.pptx`, await monthSlides(kit, l2).then((b) => b.arrayBuffer()));
        z.file("month/every-month.svg", monthsSvg(l2.month));
      }
      if (l2.ret) {
        z.file("customers/came-back.csv", retentionCsv(l2.ret));
        z.file("customers/best-customers.csv", bestCsv(l2.ret));
        z.file("customers/came-back.svg", cohortSvg(l2.ret));
      }
      if (l2.fc && l2.d) {
        z.file("forecast/forecast.csv", forecastCsv(l2.fc));
        z.file("forecast/forecast.svg", forecastSvg(l2.fc, l2.d));
      }
      if (l2.odd && l2.d) {
        z.file("odd-days/odd-days.csv", oddCsv(l2.odd.days));
        z.file("odd-days/every-day.svg", oddSvg(l2.d, l2.odd.days));
      }
      if (kit.compare) z.file(`this-${kit.compare.period}.md`, `${kit.weekly?.headline ? `**${kit.weekly.headline}**\n\n` : ""}${kit.weekly?.notes.map((n) => `- ${n}`).join("\n") ?? ""}\n\n${compareMarkdown(kit.compare)}\n`);
      z.file("README.txt", `${kit.name}: a data kit from Data Desk at AgentFloor (Marlow, Dorian, Anya, Rhea, Tariq and Oona).\nRead in your browser from ${kit.file}: every number was worked out in code; the team saw totals only. The words are AI-written: check them against the figures.\n\n${ex.dash ? `Dashboard: ${ex.dash.url}\n\n` : ""}data-kit.md: the numbers, what they say, the charts as tables, the cleaning notes${kit.asks.length ? " and your questions" : ""}\n${slug(kit.name)}-tidy.csv: the tidy file\ncharts/: each chart as a picture (SVG) and its numbers (CSV)\n${kit.compare ? `this-${kit.compare.period}.md: the latest ${kit.compare.period} against the one before\n` : ""}${l2.month ? `month/: the ${l2.month.label} report as a PDF, slides (PowerPoint) and Markdown\n` : ""}${l2.ret ? "customers/: who came back by the month they first bought, and the best customers (this file names them: it never left your browser)\n" : ""}${l2.fc ? "forecast/: each of the next 90 days with a low and a high\n" : ""}${l2.odd ? "odd-days/: the days far outside the usual for their weekday\n" : ""}${kit.join ? `The tidy file is ${kit.file} joined with ${kit.join.fileB} on “${kit.join.keyA}”.\n` : ""}`);
      downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${slug(kit.name)}-data-kit.zip`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <p className="small">The data kit: the tidy file{kit.join ? " (joined)" : ""}, every chart as a picture and as numbers, what it says{kit.compare ? `, this ${kit.compare.period} against the last` : ""}{l2.month ? `, the ${l2.month.label} report as a PDF and slides` : ""}{l2.ret ? ", customers who came back" : ""}{l2.fc ? ", the forecast" : ""}{l2.odd ? ", the odd days" : ""}{kit.asks.length ? ", and your questions with their answers" : ""}.</p>
      <button type="button" className="btn" disabled={busy} onClick={zip}>{busy ? "Packing…" : "Download the data kit (ZIP)"}</button>
      <p className="small muted">Totals in the kit: {fmt(kit.table.rows.length, "count")} rows, {kit.charts.length} charts.</p>
    </div>
  );
}
