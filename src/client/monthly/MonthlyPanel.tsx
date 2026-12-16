// Your month: pair a finance kit and a data kit for a business, add the month's bank export and sales file once the
// month ends, and Evelyn closes it while Oona makes the monthly report again. A calendar file reminds you on the 1st.
import { useEffect, useMemo, useState } from "react";
import { buildBooks } from "../../shared/finance";
import { level2, monthReport } from "../../shared/datadesk2";
import { matchReceipts, monthClose, transfersOf } from "../../shared/financeplus";
import { addMonth, monthLabel, monthlyIcs, monthToClose, monthWaiting } from "../../shared/monthly";
import { portrait } from "../chatapp/portrait";
import { monthPdf, monthSlides } from "../datadesk/report";
import { closePdf, slugOf } from "../finance/level2";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { leftFor } from "../yearend/yearend";
import { bringKits, monthlyUi, planCoverage, todayStr, useMonthly } from "./monthly";

/** "Finance kit: Tidewell Coffee Roasters' business account, August to…" → "Tidewell Coffee Roasters" */
const cleanName = (s: string) => s.replace(/^(finance|data) kit:\s*/i, "").split(/[,:(…]/)[0].replace(/['’]s?\s+(business\s+)?(bank\s+)?(account|books|bank|statement|transactions?)\b.*$/i, "").replace(/\s+(orders?|sales|export|data|transactions?|customers?|report)$/i, "").trim();
const openResult = (id: string) => {
  useStore.setState({ currentResultId: id, tab: "result", sheetOpen: true });
  monthlyUi.close();
};
const until = (last: string | null) => (last ? `The kit ends on ${last}.` : "The kit has no dates yet.");

function FilePick({ label, busy, onFile }: { label: string; busy: boolean; onFile: (f: File) => void }) {
  return (
    <label className={`btn small ${busy ? "disabled" : ""}`}>
      {busy ? "Reading…" : label}
      <input type="file" accept=".csv,.xlsx,.xls,text/csv" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}

export function MonthlyPanel() {
  const { open, plans, busy } = useMonthly();
  const results = useStore((s) => s.results);
  const running = useStore((s) => s.running);
  const quota = useStore((s) => s.quota);
  const finKits = useMemo(() => results.filter((r) => r.extra?.kind === "finance" && r.extra.kit.txns.length > 0), [results]);
  // the biggest file first: that's usually the sales, not a small export sent over from another desk
  const dataKits = useMemo(() => results.filter((r) => r.extra?.kind === "datadesk" && r.extra.kit.table.columns.some((c) => c.kind === "date")).sort((a, b) => (b.extra?.kind === "datadesk" ? b.extra.kit.table.rows.length : 0) - (a.extra?.kind === "datadesk" ? a.extra.kit.table.rows.length : 0)), [results]);
  const [setup, setSetup] = useState(false);
  const [planId, setPlanId] = useState<string | null>(null);
  const [business, setBusiness] = useState("");
  const [financeId, setFinanceId] = useState("");
  const [dataId, setDataId] = useState("");
  const [account, setAccount] = useState("");
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  const today = todayStr();
  const [month, setMonth] = useState(monthToClose(today));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && monthlyUi.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  // the month to show: the one waiting, or the last one ended
  useEffect(() => {
    if (open && plan) setMonth(monthWaiting(plan.done[0]?.month, today) ?? monthToClose(today));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.id]);
  const startSetup = (edit: boolean) => {
    const f = edit && plan ? results.find((r) => r.id === plan.financeId) : finKits[0];
    const d = edit && plan ? results.find((r) => r.id === plan.dataId) : dataKits[0];
    setFinanceId(f?.id ?? "");
    setDataId(d?.id ?? "");
    setAccount(edit && plan ? plan.account : "");
    setBusiness(edit && plan ? plan.business : f?.extra?.kind === "finance" ? cleanName(f.extra.kit.business) : d?.extra?.kind === "datadesk" ? cleanName(d.extra.kit.name) : "");
    setSetup(true);
  };
  useEffect(() => {
    if (open && !plans.length) startSetup(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  const fin = results.find((r) => r.id === financeId)?.extra;
  const accounts = fin?.kind === "finance" && (fin.kit.accounts?.length ?? 0) > 1 ? fin.kit.accounts!.map((a) => a.name) : [];
  const keep = () => {
    if (!business.trim()) return actions.toast("Name the business first.");
    if (!financeId && !dataId) return actions.toast("Pick a finance kit, a data kit or both.");
    const id = monthlyUi.keep({ id: setup && plan && planId === plan.id ? plan.id : undefined, business: business.trim().slice(0, 60), financeId: financeId || null, dataId: dataId || null, account: accounts.length ? account || accounts[0] : "" });
    setPlanId(id);
    setSetup(false);
  };
  const left = (k: "finance" | "datadesk") => {
    void quota;
    const n = leftFor(k);
    return n === null ? "" : n > 0 ? `${n} left today` : "used today";
  };
  const cov = plan ? planCoverage(plan, month) : null;
  const label = monthLabel(month);
  const canMake = !!cov && (cov.bank === "whole" || cov.bank === "part" || cov.sales === "whole");
  const made = plan?.done.find((d) => d.month === month && results.some((r) => r.id === d.resultId));
  const months = [0, 1, 2].map((k) => addMonth(monthToClose(today), -k));
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && monthlyUi.close()}>
      <section className="card modal biz-modal ye-modal mo-modal" role="dialog" aria-modal="true" aria-label="Your month">
        <header className="modal-head">
          <div>
            <h2>📅 Your month</h2>
            <p className="muted small">Once a month ends, add its bank file and its sales file: Evelyn closes the month and Oona makes the monthly report again, from the kits already in this browser.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={monthlyUi.close}>×</button>
        </header>
        <div className="modal-body">
          {setup || !plan ? (
            <>
              <div className="fin-form hof-grid ye-form">
                <label>The business<input value={business} maxLength={60} placeholder="e.g. Tidewell Coffee Roasters" onChange={(e) => setBusiness(e.target.value)} /></label>
                <label>Finance kit (the bank)
                  <select value={financeId} onChange={(e) => { setFinanceId(e.target.value); setAccount(""); }}>
                    <option value="">None</option>
                    {finKits.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 70)}</option>)}
                  </select>
                </label>
                {accounts.length > 0 && (
                  <label>The bank file goes to
                    <select value={account || accounts[0]} onChange={(e) => setAccount(e.target.value)}>{accounts.map((a) => <option key={a}>{a}</option>)}</select>
                  </label>
                )}
                <label>Data kit (sales by day)
                  <select value={dataId} onChange={(e) => setDataId(e.target.value)}>
                    <option value="">None</option>
                    {dataKits.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 70)}</option>)}
                  </select>
                </label>
              </div>
              {!finKits.length && !dataKits.length && <p className="small">There's no finance kit or data kit in this browser yet. Attach a bank export at Finance Desk (floor 4) or a sales file at Data Desk (floor 5) first.</p>}
              <div className="fin-bar">
                <button type="button" className="btn primary" disabled={!financeId && !dataId} onClick={keep}>Keep this every month</button>
                {plan && <button type="button" className="btn ghost" onClick={() => setSetup(false)}>Back</button>}
              </div>
              <p className="muted small">The files are read in your browser and added to the kits there: only the totals go to the team, as when the kits were made. Closing a month uses one Finance Desk kit and one Data Desk kit from today's allowance.</p>
            </>
          ) : (
            <>
              <div className="fin-bar">
                {plans.length > 1 ? (
                  <select value={plan.id} onChange={(e) => setPlanId(e.target.value)} aria-label="The business">{plans.map((p) => <option key={p.id} value={p.id}>{p.business}</option>)}</select>
                ) : <b>{plan.business}</b>}
                <label className="small">Month <select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
              </div>
              <ol className="biz-steps mo-steps">
                {plan.financeId && (
                  <li className={cov?.bank === "whole" ? "done" : cov?.bank === "part" ? "running" : ""}>
                    <img src={portrait("evelyn", 32)} width={32} height={32} alt="" />
                    <span>
                      <b>The month closed</b><em>Evelyn · Finance Desk · {left("finance") || "floor 4"}</em>
                      <small>{cov?.bank === null ? "The finance kit isn't in this browser any more." : cov?.bank === "whole" ? `All of ${label} is in. ${until(cov.bankLast)}` : cov?.bank === "part" ? `Part of ${label} is in. ${until(cov.bankLast)} Add the rest, or close it with the figures so far.` : `${until(cov?.bankLast ?? null)} Add ${label}'s bank export${plan.account ? ` for ${plan.account}` : ""}.`}</small>
                    </span>
                    {cov?.bank !== null && <FilePick label="Add the bank file" busy={busy === "bank"} onFile={(f) => void monthlyUi.addBank(plan.id, f)} />}
                  </li>
                )}
                {plan.dataId && (
                  <li className={cov?.sales === "whole" ? "done" : cov?.sales === "part" ? "running" : ""}>
                    <img src={portrait("oona", 32)} width={32} height={32} alt="" />
                    <span>
                      <b>The monthly report</b><em>Oona · Data Desk · {left("datadesk") || "floor 5"}</em>
                      <small>{cov?.sales === null ? "The data kit isn't in this browser any more." : cov?.sales === "whole" ? `All of ${label} is in. ${until(cov.salesLast)}` : `${until(cov?.salesLast ?? null)} Add ${label}'s sales file, with the same columns as before: the report needs the whole month.`}</small>
                    </span>
                    {cov?.sales !== null && <FilePick label="Add the sales file" busy={busy === "sales"} onFile={(f) => void monthlyUi.addSales(plan.id, f)} />}
                  </li>
                )}
              </ol>
              <div className="fin-bar">
                <button type="button" className="btn primary" disabled={!canMake || running || busy === "make"} onClick={() => void monthlyUi.make(plan.id, month)}>{made ? `Make ${monthLabel(month).split(" ")[0]} again` : `Close ${monthLabel(month).split(" ")[0]}`}</button>
                {made && <button type="button" className="btn small" onClick={() => openResult(made.resultId)}>Open {label}</button>}
                <button type="button" className="btn small ghost" onClick={() => downloadBlob(new Blob([monthlyIcs(`${location.origin}/office?month`, today, plan.business)], { type: "text/calendar" }), "your-month-reminder.ics")}>Remind me on the 1st (.ics)</button>
              </div>
              {!canMake && <p className="muted small">Add {label}'s files first: the close needs the month's bank lines, the report needs the whole month of sales.</p>}
              {plan.done.length > 0 && (
                <>
                  <h4>Months closed</h4>
                  <ul className="mo-done">
                    {plan.done.map((d) => {
                      const here = results.some((r) => r.id === d.resultId);
                      return <li key={d.month}>{monthLabel(d.month)} {here ? <button type="button" className="link-btn small" onClick={() => openResult(d.resultId)}>Open</button> : <span className="muted small">not in this browser any more</span>}</li>;
                    })}
                  </ul>
                </>
              )}
              <div className="fin-bar">
                <button type="button" className="link-btn small" onClick={() => startSetup(true)}>Change the kits</button>
                <button type="button" className="link-btn small" onClick={() => { setPlanId(null); startSetup(false); }}>Another business</button>
                <button type="button" className="link-btn small" onClick={() => { monthlyUi.remove(plan.id); setPlanId(null); }}>Stop doing this every month</button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

type MO = Extract<ResultExtra, { kind: "monthly" }>;

/** The month's result: the close and the report as files, and the kits they came from. */
export function MonthlyExtras({ ex }: { r: Result; ex: MO }) {
  const results = useStore((s) => s.results);
  const [busy, setBusy] = useState("");
  useEffect(() => void bringKits([ex.financeId, ex.dataId]), [ex.financeId, ex.dataId]);
  const fin = results.find((x) => x.id === ex.financeId)?.extra;
  const dat = results.find((x) => x.id === ex.dataId)?.extra;
  const label = monthLabel(ex.month);
  const closeFile = () => {
    if (fin?.kind !== "finance") return;
    const k = fin.kit;
    const books = buildBooks(k.txns, k.currency, k.endBalance);
    const matched = new Set(matchReceipts(k.receipts ?? [], k.txns).map((m) => m.row).filter((x): x is number => x !== null));
    const c = monthClose(books, ex.month, { matched, invoices: k.invoices, transfers: transfersOf(k.txns) });
    const read = (k.closes ?? []).find((x) => x.month === ex.month)?.read ?? "";
    downloadBlob(closePdf(k.business, c, k.currency, read), `${slugOf(ex.business)}-close-${ex.month}.pdf`);
  };
  const reportFile = async (kind: "pdf" | "pptx") => {
    if (dat?.kind !== "datadesk") return;
    setBusy(kind);
    try {
      // the report for this month, even after later months were added to the kit
      const l2 = { ...level2(dat.kit.table), month: monthReport(dat.kit.table, ex.month) };
      const blob = kind === "pdf" ? await monthPdf(dat.kit, l2) : await monthSlides(dat.kit, l2);
      downloadBlob(blob, `${slugOf(ex.business)}-report-${ex.month}.${kind}`);
    } catch {
      actions.toast("Couldn't make the file in this browser.");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="doc-extras finance-extras mo-kit">
      <div className={`mo-part ${fin?.kind === "finance" ? "done" : "skipped"}`}>
        <img src={portrait("evelyn", 40)} width={40} height={40} alt="" />
        <div>
          <b>{label}, closed</b>
          <em>Evelyn · Finance Desk</em>
          {fin?.kind !== "finance" && <small>{ex.financeId ? "The finance kit isn't in this browser any more." : "Not closed this time."}</small>}
          {fin?.kind === "finance" && (
            <div className="mo-actions">
              <button type="button" className="btn small" onClick={closeFile}>Month close (PDF)</button>
              <button type="button" className="link-btn small" onClick={() => useStore.setState({ currentResultId: ex.financeId! })}>The finance kit</button>
            </div>
          )}
        </div>
      </div>
      <div className={`mo-part ${dat?.kind === "datadesk" ? "done" : "skipped"}`}>
        <img src={portrait("oona", 40)} width={40} height={40} alt="" />
        <div>
          <b>The {label} report</b>
          <em>Oona · Data Desk</em>
          {dat?.kind !== "datadesk" && <small>{ex.dataId ? "The data kit isn't in this browser any more." : "Not made this time."}</small>}
          {dat?.kind === "datadesk" && (
            <div className="mo-actions">
              <button type="button" className="btn small" disabled={!!busy} onClick={() => void reportFile("pdf")}>{busy === "pdf" ? "Making…" : "Report (PDF)"}</button>
              <button type="button" className="btn small" disabled={!!busy} onClick={() => void reportFile("pptx")}>{busy === "pptx" ? "Making…" : "Slides"}</button>
              <button type="button" className="link-btn small" onClick={() => useStore.setState({ currentResultId: ex.dataId! })}>The data kit</button>
            </div>
          )}
        </div>
      </div>
      <div className="fin-bar">
        <button type="button" className="btn small ghost" onClick={() => downloadBlob(new Blob([monthlyIcs(`${location.origin}/office?month`, todayStr(), ex.business)], { type: "text/calendar" }), "your-month-reminder.ics")}>Remind me on the 1st (.ics)</button>
        <button type="button" className="link-btn small" onClick={monthlyUi.open}>Your month</button>
      </div>
    </div>
  );
}
