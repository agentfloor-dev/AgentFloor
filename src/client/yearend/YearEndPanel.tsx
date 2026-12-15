// Close the year: pick the kits the office works from (a finance kit, a data kit, the contracts Naomi reviewed),
// the episode and the night, watch each desk do its part, and the year-end kit at the end: the year on one page,
// every month side by side, next year's renewals, the episode and the night, and one ZIP.
import { useEffect, useMemo, useState } from "react";
import { icsCalendar } from "../../shared/commerce";
import { fmt } from "../../shared/datadesk";
import { defaultNight, monthName, moneyCsv, numbersCsv, renewalsCsv } from "../../shared/yearend";
import { TEAM_BY_ID } from "../../shared/team";
import { portrait } from "../chatapp/portrait";
import { downloadBlob } from "../meeting/docx";
import { useShows } from "../podcast/shows";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { leftFor, reviewedContracts, STEP_BY_ID, useYearEnd, YEAR_STEPS, yearEndUi, type YearStepId } from "./yearend";

const name = (id: string) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]?.name ?? id;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "year";
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** "Tidewell Coffee Roasters' business account, August to…" → "Tidewell Coffee Roasters" */
const cleanName = (s: string) => s.replace(/^(finance|data) kit:\s*/i, "").split(/[,:(…]/)[0].replace(/['’]s?\s+(business\s+)?(bank\s+)?(account|books|bank|statement|transactions?)\b.*$/i, "").replace(/\s+(orders?|sales|export|data|transactions?|customers?|report)$/i, "").trim();

export function YearEndPanel() {
  const { open, runs, active } = useYearEnd();
  const results = useStore((s) => s.results);
  const running = useStore((s) => s.running);
  const quota = useStore((s) => s.quota);
  const shows = useShows((s) => s.shows);
  // in January it's still last year that needs closing
  const year = new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();
  const finKits = useMemo(() => results.filter((r) => r.extra?.kind === "finance" && r.extra.kit.txns.some((t) => t.date.startsWith(`${year}-`))), [results, year]);
  // the biggest file first: that's usually the sales, not a small export sent over from another desk
  const dataKits = useMemo(() => results.filter((r) => r.extra?.kind === "datadesk" && !!r.extra.kit.table.rows.length).sort((a, b) => (b.extra?.kind === "datadesk" ? b.extra.kit.table.rows.length : 0) - (a.extra?.kind === "datadesk" ? a.extra.kit.table.rows.length : 0)), [results]);
  const contracts = useMemo(() => reviewedContracts(results).length, [results]);
  const [setup, setSetup] = useState(false);
  const [financeId, setFinanceId] = useState("");
  const [dataId, setDataId] = useState("");
  const [business, setBusiness] = useState("");
  const [showId, setShowId] = useState("");
  const [nightDate, setNightDate] = useState(defaultNight(todayStr(), year));
  const [guests, setGuests] = useState(20);
  const [on, setOn] = useState<Record<YearStepId, boolean>>({ money: true, numbers: true, contracts: true, episode: true, night: true });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && yearEndUi.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => {
    if (!open || (runs.length && !setup)) return;
    const f = finKits[0], d = dataKits[0];
    setFinanceId(f?.id ?? "");
    setDataId(d?.id ?? "");
    setShowId(shows[0]?.id ?? "");
    const n = f?.extra?.kind === "finance" ? cleanName(f.extra.kit.business) : d?.extra?.kind === "datadesk" ? cleanName(d.extra.kit.name) : "";
    setBusiness(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, setup]);
  if (!open) return null;
  const run = active ? runs.find((r) => r.id === active) : runs[0];
  const showSetup = setup || !run;
  const left = (k: "podcast" | "events") => {
    void quota;
    const n = leftFor(k);
    return n === null ? "" : n > 0 ? `${n} left today` : "used today";
  };
  const can: Record<YearStepId, boolean> = { money: !!financeId, numbers: !!dataId, contracts: contracts > 0, episode: !!financeId || !!dataId, night: true };
  const picked = YEAR_STEPS.filter((s) => on[s.id] && can[s.id]).map((s) => s.id);
  const start = () => {
    if (!business.trim()) return actions.toast("Name the business first.");
    if (!picked.length) return actions.toast("Pick at least one part.");
    setSetup(false);
    void yearEndUi.start({ business: business.trim().slice(0, 60), year, financeId: financeId || null, dataId: dataId || null, showId, nightDate, guests }, picked);
  };
  const why: Partial<Record<YearStepId, string>> = {
    money: finKits.length ? undefined : `Needs a finance kit with ${year} transactions (attach a bank export at Finance Desk).`,
    numbers: dataKits.length ? undefined : "Needs a data kit (attach a sales file at Data Desk).",
    contracts: contracts ? `${contracts} reviewed contract${contracts === 1 ? "" : "s"} in this browser` : "Needs a contract reviewed at Legal Desk.",
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && yearEndUi.close()}>
      <section className="card modal biz-modal ye-modal" role="dialog" aria-modal="true" aria-label="Close the year">
        <header className="modal-head">
          <div>
            <h2>🎆 Close {year}</h2>
            <p className="muted small">Each desk does its part of the year-end from the kits already in this browser, one after the other, and it all comes back as one year-end kit. Keep this tab open while they work.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={yearEndUi.close}>×</button>
        </header>
        <div className="modal-body">
          {showSetup ? (
            <>
              <div className="fin-form hof-grid ye-form">
                <label>The business<input value={business} maxLength={60} placeholder="e.g. Tidewell Coffee Roasters" onChange={(e) => setBusiness(e.target.value)} /></label>
                <label>Finance kit (the books)
                  <select value={financeId} onChange={(e) => setFinanceId(e.target.value)}>
                    <option value="">None</option>
                    {finKits.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 70)}</option>)}
                  </select>
                </label>
                <label>Data kit (sales by day)
                  <select value={dataId} onChange={(e) => setDataId(e.target.value)}>
                    <option value="">None</option>
                    {dataKits.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 70)}</option>)}
                  </select>
                </label>
                <label>The episode goes to
                  <select value={showId} onChange={(e) => setShowId(e.target.value)}>
                    <option value="">A new show</option>
                    {shows.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                  </select>
                </label>
                <label>The night<input value={nightDate} maxLength={10} placeholder="YYYY-MM-DD" onChange={(e) => setNightDate(e.target.value)} /></label>
                <label>Guests<input type="number" min={2} max={300} value={guests} onChange={(e) => setGuests(Math.max(2, Math.min(300, +e.target.value || 2)))} /></label>
              </div>
              <ul className="biz-parts">
                {YEAR_STEPS.map((s) => {
                  const l = s.id === "episode" ? left("podcast") : s.id === "night" ? left("events") : "";
                  return (
                    <li key={s.id} className={on[s.id] && can[s.id] ? "on" : ""}>
                      <label>
                        <input type="checkbox" checked={on[s.id] && can[s.id]} disabled={!can[s.id]} onChange={(e) => setOn((o) => ({ ...o, [s.id]: e.target.checked }))} />
                        <img src={portrait(s.by as never, 32)} width={32} height={32} alt="" />
                        <span><b>{s.label}</b><em>{name(s.by)} · {s.desk}{s.ai ? "" : " · worked out in code"}</em>{why[s.id] && <small>{why[s.id]}</small>}</span>
                        {l && <small className={l === "used today" ? "neg" : ""}>{l}</small>}
                      </label>
                    </li>
                  );
                })}
              </ul>
              <div className="fin-bar">
                <button type="button" className="btn primary" disabled={running || !!active || !picked.length} onClick={start}>Close {year}: {picked.length} part{picked.length === 1 ? "" : "s"}</button>
                {run && <button type="button" className="btn ghost" onClick={() => setSetup(false)}>Back</button>}
              </div>
              <p className="muted small">The money, the months and the renewals are worked out in your browser: the books and the rows never leave it. The episode uses Podcast Studio's daily allowance and the night uses Events Desk's. The night's budget goes on to Finance Desk, where it waits for your OK.</p>
            </>
          ) : (
            <>
              <p className="biz-idea"><b>{run.business}</b> · closing {run.year}</p>
              <ol className="biz-steps">
                {run.steps.map((p) => {
                  const d = STEP_BY_ID[p.id];
                  return (
                    <li key={p.id} className={p.state}>
                      <img src={portrait(d.by as never, 32)} width={32} height={32} alt="" />
                      <span><b>{d.label}</b><em>{name(d.by)} · {d.desk}</em>{p.note && <small>{p.note}</small>}</span>
                      <i className="biz-state">{p.state === "done" ? "Ready" : p.state === "running" ? "Working…" : p.state === "skipped" ? "Skipped" : "Waiting"}</i>
                      {p.resultId && <button type="button" className="link-btn small" onClick={() => { useStore.setState({ currentResultId: p.resultId!, tab: "result" }); yearEndUi.close(); }}>Open</button>}
                    </li>
                  );
                })}
              </ol>
              <div className="fin-bar">
                {active === run.id ? (
                  <button type="button" className="btn ghost small" onClick={yearEndUi.stop}>Stop after this part</button>
                ) : run.steps.some((p) => p.state === "todo" || (p.state === "skipped" && STEP_BY_ID[p.id].ai && !p.note?.startsWith("Today"))) ? (
                  <button type="button" className="btn primary small" disabled={running} onClick={() => yearEndUi.retry(run.id)}>Continue</button>
                ) : run.kitId ? (
                  <button type="button" className="btn primary small" onClick={() => { useStore.setState({ currentResultId: run.kitId!, tab: "result" }); yearEndUi.close(); }}>Open the year-end kit</button>
                ) : null}
                {active !== run.id && <button type="button" className="btn small" onClick={() => setSetup(true)}>Close another year-end</button>}
                {active !== run.id && <button type="button" className="link-btn small" onClick={() => yearEndUi.remove(run.id)}>Remove from this list</button>}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

type YE = Extract<ResultExtra, { kind: "yearend" }>;
const TABS = ["The year", "Money", "Numbers", "Contracts", "Kit"] as const;

/** The year-end kit: the year on one page, every month, next year's renewals, the episode and the night. */
export function YearEndExtras({ ex }: { r: Result; ex: YE }) {
  const results = useStore((s) => s.results);
  const [tab, setTab] = useState<(typeof TABS)[number]>("The year");
  const [busy, setBusy] = useState(false);
  const m = ex.money, n = ex.numbers;
  const cur = m?.currency ?? "USD";
  const $ = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: cur, maximumFractionDigits: 0 });
  const f = (v: number) => (n ? fmt(v, n.unit, n.symbol) : String(v));
  const part = (id: YearStepId) => ex.steps.find((s) => s.id === id);
  const open = (id?: string) => id && results.some((x) => x.id === id) && useStore.setState({ currentResultId: id });
  const ics = () => icsCalendar(ex.renew.map((x, i) => ({ date: x.date, title: `${x.what}: ${x.title}`, description: `${x.file}${x.note ? `. ${x.note}` : ""}`, uid: `ye-${ex.year}-${i}-${slug(x.file)}@agentfloor.works` })));
  const zip = async () => {
    setBusy(true);
    try {
      const { default: PizZip } = await import("pizzip");
      const z = new PizZip();
      const base = `${slug(ex.business)}-${ex.year}`;
      z.file("README.txt", `${ex.business}: ${ex.year}, closed\n\nMade at AgentFloor (agentfloor.works). The money, the months and the renewals were worked out in your browser from your own kits; the episode and the night are AI-written: check them before you use them.\n`);
      z.file(`${base}-in-review.md`, ex.report);
      if (m) z.file("money-by-month.csv", moneyCsv(m));
      if (n) z.file("sales-by-month.csv", numbersCsv(n));
      if (ex.renew.length) {
        z.file(`renewals-${ex.year + 1}.csv`, renewalsCsv(ex.renew));
        z.file(`renewals-${ex.year + 1}.ics`, ics());
      }
      for (const id of ["episode", "night"] as const) {
        const r = results.find((x) => x.id === part(id)?.resultId);
        if (r) z.file(`${id === "episode" ? "episode" : "the-night"}/${slug(r.title)}.md`, r.markdown);
      }
      downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${base}-year-end-kit.zip`);
    } catch {
      actions.toast("Couldn't make the ZIP in this browser.");
    } finally {
      setBusy(false);
    }
  };
  const maxNet = Math.max(1, ...(m?.months ?? []).map((x) => Math.abs(x.net)));
  const maxN = Math.max(1, ...(n?.months ?? []).map((x) => Math.abs(x.total)));
  const ep = results.find((x) => x.id === part("episode")?.resultId);
  const night = results.find((x) => x.id === part("night")?.resultId);
  return (
    <div className="doc-extras finance-extras ye-kit">
      <div className="fin-tabs" role="tablist">
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "The year" && (
        <section>
          <div className="fin-kpis">
            {m && <div><span>Money in, {ex.year}</span><b>{$(m.income)}</b></div>}
            {m && <div><span>Left</span><b className={m.net < 0 ? "neg" : "pos"}>{$(m.net)}</b></div>}
            {n && <div><span>{n.measure ?? "Total"}, {ex.year}</span><b>{f(n.total)}</b></div>}
            {ex.renew.length > 0 && <div><span>Renew or end in {ex.year + 1}</span><b>{new Set(ex.renew.map((x) => x.file)).size}</b></div>}
          </div>
          <ul className="biz-steps">
            {ex.steps.map((p) => {
              const d = STEP_BY_ID[p.id];
              const r = results.find((x) => x.id === p.resultId);
              const ok = p.resultId ? !!r : !p.note;
              return (
                <li key={p.id} className={ok ? "done" : "skipped"}>
                  <img src={portrait(d.by as never, 32)} width={32} height={32} alt="" />
                  <span><b>{d.label}</b><em>{name(d.by)} · {d.desk}</em>{!ok && <small>{p.note ?? "Not in this browser any more."}</small>}</span>
                  {r && <button type="button" className="btn small" onClick={() => open(r.id)}>Open</button>}
                  {!p.resultId && ok && <button type="button" className="btn small" onClick={() => setTab(p.id === "money" ? "Money" : p.id === "numbers" ? "Numbers" : "Contracts")}>See it</button>}
                </li>
              );
            })}
          </ul>
          {(ep || night) && <p className="muted small">{ep ? `The episode: “${ep.title}”. ` : ""}{night ? `The night: ${night.title}. Its budget went to Finance Desk, where it waits for your OK.` : ""}</p>}
        </section>
      )}
      {tab === "Money" && (m ? (
        <section>
          <p className="small">From {m.first} to {m.last}: <b>{$(m.income)}</b> in, <b>{$(m.expenses)}</b> out, <b>{$(m.net)}</b> left. Transfers and refunds left out.</p>
          <div className="ye-bars">{m.months.map((x) => <div key={x.month} title={`${monthName(x.month)}: ${$(x.net)}`}><i className={x.net < 0 ? "neg" : ""} style={{ height: `${(Math.abs(x.net) / maxNet) * 100}%` }} /><span>{monthName(x.month).slice(0, 3)}{x.whole ? "" : "*"}</span></div>)}</div>
          <table className="fin-table">
            <thead><tr><th>Month</th><th className="num">In</th><th className="num">Out</th><th className="num">Left</th></tr></thead>
            <tbody>{m.months.map((x) => <tr key={x.month}><td>{monthName(x.month)}{x.whole ? "" : " (so far)"}</td><td className="num">{$(x.income)}</td><td className="num">{$(x.expenses)}</td><td className={`num ${x.net < 0 ? "neg" : ""}`}>{$(x.net)}</td></tr>)}</tbody>
          </table>
          <ul className="small">
            {m.best && <li>Best month: <b>{monthName(m.best.month)}</b>, {$(m.best.net)} left.</li>}
            {m.worst && <li>Hardest month: <b>{monthName(m.worst.month)}</b>, {$(m.worst.net)} left.</li>}
            {m.closed && <li>Closed: <b>{monthName(m.closed.month)}</b>, {$(m.closed.income)} in, {$(m.closed.expenses)} out{m.closed.vsPrev != null ? `, ${m.closed.vsPrev >= 0 ? "up" : "down"} ${$(Math.abs(m.closed.vsPrev))} on the month before` : ""}.</li>}
            {m.spend.length > 0 && <li>Where it went: {m.spend.slice(0, 4).map((s) => `${s.category} ${$(s.total)}`).join(" · ")}</li>}
          </ul>
          <p className="muted small">* part of a month so far. Worked out in your browser from the finance kit's books.</p>
        </section>
      ) : <p className="muted small">No finance kit was picked for this year.</p>)}
      {tab === "Numbers" && (n ? (
        <section>
          <p className="small">{n.measure ?? "Rows"} by month, <b>{f(n.total)}</b> in {ex.year}.</p>
          <div className="ye-bars">{n.months.map((x) => <div key={x.month} title={`${monthName(x.month)}: ${f(x.total)}`}><i style={{ height: `${(Math.abs(x.total) / maxN) * 100}%` }} /><span>{monthName(x.month).slice(0, 3)}{x.whole ? "" : "*"}</span></div>)}</div>
          <ul className="small">
            {n.best && <li>Best month: <b>{monthName(n.best.month)}</b>, {f(n.best.total)}.</li>}
            {n.slowest && <li>Slowest month: <b>{monthName(n.slowest.month)}</b>, {f(n.slowest.total)}.</li>}
            {n.change?.pct != null && <li>From {monthName(n.change.from)} to {monthName(n.change.to)}: <b>{n.change.pct > 0 ? "+" : ""}{n.change.pct}%</b>.</li>}
            {n.odd > 0 && <li>{n.odd} odd day{n.odd === 1 ? "" : "s"} this year.</li>}
            {n.quarter && <li>The next 90 days: <b>{f(n.quarter.total)}</b> (likely {f(n.quarter.low)} to {f(n.quarter.high)}).</li>}
          </ul>
          <p className="muted small">* part of a month so far. The same figures Data Desk shows, worked out in your browser.</p>
        </section>
      ) : <p className="muted small">No data kit was picked for this year.</p>)}
      {tab === "Contracts" && (ex.renew.length ? (
        <section>
          <table className="fin-table">
            <thead><tr><th>When</th><th>What</th><th>Contract</th></tr></thead>
            <tbody>{ex.renew.map((x, i) => <tr key={i} className={x.kind === "notice" ? "ye-notice" : ""}><td className="nw">{x.date}</td><td>{x.what}{x.note && <div className="muted small">{x.note}</div>}</td><td><b>{x.file}</b><div className="muted small" title={x.title}>{x.title.length > 70 ? `${x.title.slice(0, 68).replace(/\s+\S*$/, "")}…` : x.title}</div></td></tr>)}</tbody>
          </table>
          <button type="button" className="btn small primary" onClick={() => downloadBlob(new Blob([ics()], { type: "text/calendar" }), `renewals-${ex.year + 1}.ics`)}>To my calendar (.ics)</button>
        </section>
      ) : <p className="muted small">No reviewed contract renews or ends in {ex.year + 1}.</p>)}
      {tab === "Kit" && (
        <section>
          <p className="small">The year in review (Markdown), the money and the sales by month (CSV), next year's renewals (CSV and calendar), and the episode's and the night's documents.</p>
          <button type="button" className="btn small primary" disabled={busy} onClick={() => void zip()}>{busy ? "Packing…" : "Download the year-end kit (.zip)"}</button>
        </section>
      )}
    </div>
  );
}

