// Finance Desk's kit: eight tools over the visitor's own transactions, all worked out in the browser. The
// ledger (sort any line yourself, download the workbook), the monthly report (with a PDF), the 13-week cash
// flow with what-if sliders, an invoice maker and Leila's reminders, the subscriptions, budget vs actual,
// Greta's tax prep checklist and deadlines (.ics), and "Ask the books".
import { useMemo, useState } from "react";
import { icsCalendar } from "../../shared/commerce";
import {
  budgetVsActual,
  buildBooks,
  CATEGORIES,
  defaultBudget,
  EXPENSE_CATEGORIES,
  forecast,
  money,
  moneyShort,
  parseQuery,
  runQuery,
  type Books,
  type Txn,
} from "../../shared/finance";
import type { PlannedFlow } from "../../shared/handoff";
import { api, ApiFailure } from "../api";
import { tablesToXlsx } from "../docs/workbook";
import { imagesToPdf } from "../export/branded";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { Accounts, InvoiceTracker, MonthCloseTab, Pack, publishInvoice, Receipts } from "./FinanceLevelUp";
import { reportPdf } from "../finance/level2";
import { PAY_SERVICES, payLinkOk } from "../../shared/storefront";
import { plannedWeeks } from "../../shared/handoff";
import { FinanceTray, PlannedList } from "./Handoffs";
import { SendBooks } from "./Floors45Pass";

type Finance = Extract<ResultExtra, { kind: "finance" }>;
const TABS = ["Ledger", "Report", "Cash flow", "Invoices", "Subscriptions", "Budget", "Tax", "Ask", "Accounts", "Receipts", "Close", "Pack"] as const;
/** level 2 */
const NEW_TABS: Tab[] = ["Accounts", "Receipts", "Close", "Pack"];
type Tab = (typeof TABS)[number];

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "finance";

export function FinanceExtras({ r, ex }: { r: Result; ex: Finance }) {
  const kit = ex.kit;
  const [tab, setTab] = useState<Tab>(kit.txns.length ? "Report" : "Invoices");
  const books = useMemo(() => buildBooks(kit.txns, kit.currency, kit.endBalance), [kit.txns, kit.currency, kit.endBalance]);
  const has = kit.txns.length > 0;
  const needFile = (
    <p className="muted small fin-empty">
      This kit was written from what you typed. Pick <b>Finance kit</b>, attach a bank or payment export (CSV or Excel, with Date, Description and Amount), and this tool runs on your real numbers. The file is read in your browser.
    </p>
  );
  return (
    <div className="doc-extras finance-extras">
      {kit.file && (
        <p className="muted small fin-file">
          Read from <b>{kit.file.name}</b> in your browser: {kit.txns.length} transactions ({kit.file.columns.date} · {kit.file.columns.desc} · {kit.file.columns.amount}
          {kit.file.columns.balance ? ` · ${kit.file.columns.balance}` : ""}){kit.file.skipped ? `, ${kit.file.skipped} rows skipped` : ""}. The team saw totals, categories and merchant names only.
        </p>
      )}
      <FinanceTray r={r} />
      <div className="fin-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {NEW_TABS.includes(t) && <span className="fin2-new">L2</span>}
          </button>
        ))}
      </div>
      {tab === "Ledger" && (has ? <Ledger r={r} ex={ex} books={books} /> : needFile)}
      {tab === "Report" && (has ? <Report kit={ex.kit} books={books} /> : needFile)}
      {tab === "Cash flow" && (has || kit.planned?.length ? <CashFlow r={r} books={books} planned={kit.planned ?? []} /> : needFile)}
      {tab === "Invoices" && <Invoices r={r} ex={ex} />}
      {tab === "Subscriptions" && (has ? <Subscriptions books={books} /> : needFile)}
      {tab === "Budget" && (has ? <Budget books={books} /> : needFile)}
      {tab === "Tax" && <Tax ex={ex} />}
      {tab === "Ask" && (has ? <Ask kit={ex.kit} /> : needFile)}
      {tab === "Accounts" && (has ? <Accounts r={r} ex={ex} /> : needFile)}
      {tab === "Receipts" && (has ? <Receipts r={r} ex={ex} /> : needFile)}
      {tab === "Close" && (has ? <MonthCloseTab r={r} ex={ex} books={books} /> : needFile)}
      {tab === "Pack" && (has ? <Pack ex={ex} /> : needFile)}
    </div>
  );
}

// ---- 1 the ledger -------------------------------------------------------------------------------------------------

function Ledger({ r, ex, books }: { r: Result; ex: Finance; books: Books }) {
  const kit = ex.kit;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [shown, setShown] = useState(100);
  const rows = kit.txns.filter((t) => (!cat || t.category === cat) && (!q || `${t.desc} ${t.merchant}`.toLowerCase().includes(q.toLowerCase())));
  const setCategory = (row: number, category: string) => {
    const cur = useStore.getState().results.find((x) => x.id === r.id)?.extra;
    if (cur?.kind !== "finance") return;
    // the same merchant gets the same category everywhere it hasn't been set by hand
    const target = cur.kit.txns.find((t) => t.row === row);
    const txns = cur.kit.txns.map((t) => (t.row === row || (target && t.merchant === target.merchant && t.by !== "you" && Math.sign(t.amount) === Math.sign(target.amount)) ? { ...t, category, by: "you" as const } : t));
    actions.updateExtra(r.id, { ...cur, kit: { ...cur.kit, txns } });
  };
  const download = async () => {
    const $ = (n: number) => Math.round(n * 100) / 100;
    const blob = await tablesToXlsx([
      { title: "Ledger", columns: ["Date", "Description", "Merchant", "Category", "Amount"], rows: kit.txns.map((t) => [t.date, t.desc, t.merchant, t.category, $(t.amount)]) },
      { title: "By month", columns: ["Month", "Income", "Expenses", "Net"], rows: books.months.map((m) => [m.month, $(m.income), $(m.expenses), $(m.net)]) },
      { title: "By category", columns: ["Category", "Spent", "Share %"], rows: books.spend.map((s) => [s.category, $(s.total), Math.round(s.share * 1000) / 10]) },
      { title: "Subscriptions", columns: ["Merchant", "Each month", "Months", "A year", "Category"], rows: books.subscriptions.map((s) => [s.merchant, s.each, s.months, s.yearly, s.category]) },
    ]);
    downloadBlob(blob, `${slugOf(kit.business)}-books.xlsx`);
  };
  return (
    <section>
      <div className="fin-bar">
        <input type="search" placeholder="Search transactions" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className="btn small primary" onClick={() => void download()}>Download workbook (.xlsx)</button>
      </div>
      <p className="muted small">Change a category and every line from the same merchant follows. Your changes win over the rules and the team's.</p>
      <div className="fin-table-wrap">
        <table className="fin-table">
          <thead><tr><th>Date</th><th>Merchant</th><th className="num">Amount</th><th>Category</th></tr></thead>
          <tbody>
            {rows.slice(0, shown).map((t) => (
              <tr key={t.row} title={t.desc}>
                <td>{t.date}</td>
                <td>{t.merchant}{t.by === "team" && <span className="fin-tag">Tomas</span>}{t.by === "you" && <span className="fin-tag you">you</span>}</td>
                <td className={`num ${t.amount > 0 ? "in" : ""}`}>{money(t.amount, kit.currency)}</td>
                <td>
                  <select value={t.category} onChange={(e) => setCategory(t.row, e.target.value)} aria-label={`Category for ${t.merchant} on ${t.date}`}>
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && <button type="button" className="btn small" onClick={() => setShown((n) => n + 200)}>Show more ({rows.length - shown} left)</button>}
    </section>
  );
}

// ---- 2 the monthly report -------------------------------------------------------------------------------------------

function Bars({ books }: { books: Books }) {
  const ms = books.months.slice(-12);
  const top = Math.max(1, ...ms.flatMap((m) => [m.income, m.expenses]));
  const W = 560, H = 180, bw = Math.min(36, (W - 40) / ms.length / 2.4);
  return (
    <svg className="fin-chart" viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label="Income and expenses by month">
      {ms.map((m, i) => {
        const x = 30 + i * ((W - 40) / ms.length);
        const hi = (m.income / top) * H, he = (m.expenses / top) * H;
        return (
          <g key={m.month}>
            <rect x={x} y={H - hi} width={bw} height={hi} rx={3} fill="#16A34A"><title>{`${m.month} income ${money(m.income, books.currency)}`}</title></rect>
            <rect x={x + bw + 3} y={H - he} width={bw} height={he} rx={3} fill="#F97316"><title>{`${m.month} expenses ${money(m.expenses, books.currency)}`}</title></rect>
            <text x={x + bw} y={H + 16} textAnchor="middle" fontSize="11" fill="#64748B">{m.month.slice(2)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Report({ kit, books }: { kit: Finance["kit"]; books: Books }) {
  const $ = (n: number) => money(n, books.currency);
  const pdf = () => downloadBlob(reportPdf(kit, books), `${slugOf(kit.business)}-monthly-report.pdf`);
  return (
    <section>
      <div className="fin-kpis">
        <div><span>Income</span><b>{moneyShort(books.income, books.currency)}</b></div>
        <div><span>Expenses</span><b>{moneyShort(books.expenses, books.currency)}</b></div>
        <div><span>Net</span><b className={books.net < 0 ? "neg" : "pos"}>{moneyShort(books.net, books.currency)}</b></div>
        <div><span>Average month out</span><b>{moneyShort(books.avgMonthlyExpenses, books.currency)}</b></div>
      </div>
      <Bars books={books} />
      <p className="muted small"><span className="fin-dot in" /> Income <span className="fin-dot out" /> Expenses (transfers and refunds left out)</p>
      <table className="fin-table">
        <thead><tr><th>Month</th><th className="num">Income</th><th className="num">Expenses</th><th className="num">Net</th></tr></thead>
        <tbody>{books.months.map((m) => <tr key={m.month}><td>{m.month}</td><td className="num">{$(m.income)}</td><td className="num">{$(m.expenses)}</td><td className={`num ${m.net < 0 ? "neg" : ""}`}>{$(m.net)}</td></tr>)}</tbody>
      </table>
      <button type="button" className="btn small primary" onClick={pdf}>Download the report (PDF)</button>
      <SendBooks kit={kit} />
    </section>
  );
}

// ---- 3 cash flow ----------------------------------------------------------------------------------------------------

function CashFlow({ r, books, planned }: { r: Result; books: Books; planned: PlannedFlow[] }) {
  const [sales, setSales] = useState(0);
  const [costs, setCosts] = useState(0);
  const [oneOff, setOneOff] = useState(0);
  const [week, setWeek] = useState(4);
  const [start, setStart] = useState(books.endBalance ?? 0);
  const weeks = useMemo(() => plannedWeeks(planned, new Date().toISOString().slice(0, 10)), [planned]);
  const f = forecast(books, { salesPct: sales, costPct: costs, oneOff, oneOffWeek: week, start }, weeks);
  const salesWeeks = weeks.filter((w) => w.sales != null).length;
  const pts = [start, ...f.weeks.map((w) => w.balance)];
  const lo = Math.min(0, ...pts), hi = Math.max(1, ...pts), W = 560, H = 170;
  const xy = (v: number, i: number) => `${20 + (i * (W - 40)) / (pts.length - 1)},${10 + (1 - (v - lo) / (hi - lo)) * H}`;
  const zero = 10 + (1 - (0 - lo) / (hi - lo)) * H;
  return (
    <section>
      <div className="fin-kpis">
        <div><span>Each month</span><b className={f.monthlyNet < 0 ? "neg" : "pos"}>{moneyShort(f.monthlyNet, books.currency)}</b></div>
        <div><span>In 13 weeks</span><b className={f.weeks[12].balance < 0 ? "neg" : ""}>{moneyShort(f.weeks[12].balance, books.currency)}</b></div>
        <div><span>Runway</span><b>{f.runway === null ? "Not burning" : `${f.runway} months`}</b></div>
        <div><span>Below zero</span><b className={f.shortWeek ? "neg" : "pos"}>{f.shortWeek ? `Week ${f.shortWeek}` : "Never"}</b></div>
      </div>
      <svg className="fin-chart" viewBox={`0 0 ${W} ${H + 30}`} role="img" aria-label="Cash balance, 13 weeks ahead">
        <line x1="20" x2={W - 20} y1={zero} y2={zero} stroke="#CBD5E1" strokeDasharray="4 4" />
        <polyline points={pts.map(xy).join(" ")} fill="none" stroke={f.shortWeek ? "#DC2626" : "#16A34A"} strokeWidth="3" />
        {pts.map((_, i) => i % 2 === 0 && <text key={i} x={20 + (i * (W - 40)) / (pts.length - 1)} y={H + 26} textAnchor="middle" fontSize="11" fill="#64748B">{i === 0 ? "now" : `w${i}`}</text>)}
      </svg>
      <div className="fin-sliders">
        <label>Sales <b>{sales > 0 ? "+" : ""}{sales}%</b><input type="range" min={-60} max={60} step={5} value={sales} onChange={(e) => setSales(+e.target.value)} /></label>
        <label>Costs <b>{costs > 0 ? "+" : ""}{costs}%</b><input type="range" min={-40} max={60} step={5} value={costs} onChange={(e) => setCosts(+e.target.value)} /></label>
        <label>A one-off payment <input type="number" min={0} step={100} value={oneOff} onChange={(e) => setOneOff(Math.max(0, +e.target.value || 0))} /> in week <input type="number" min={1} max={13} value={week} onChange={(e) => setWeek(Math.min(13, Math.max(1, +e.target.value || 1)))} /></label>
        <label>Cash today <input type="number" step={100} value={start} onChange={(e) => setStart(+e.target.value || 0)} />{books.endBalance !== null && <span className="muted small"> (your file ends at {money(books.endBalance, books.currency)})</span>}</label>
      </div>
      {books.txns.length > 0 ? (
        <p className="muted small">Based on the average full month in your file: {money(books.avgMonthlyIncome, books.currency)} in and {money(books.avgMonthlyExpenses, books.currency)} out{planned.length ? ", plus what other desks sent, on their dates" : ""}.{salesWeeks ? ` In ${salesWeeks} week${salesWeeks === 1 ? "" : "s"}, Data Desk's sales forecast stands in for the average income.` : ""}</p>
      ) : (
        <p className="muted small">Only what other desks sent so far. Attach a bank export to the Finance kit and your usual month goes in too.</p>
      )}
      <PlannedList r={r} flows={planned} />
    </section>
  );
}

// ---- 4 invoices -------------------------------------------------------------------------------------------------------

interface Line { desc: string; qty: number; price: number }
function Invoices({ r, ex }: { r: Result; ex: Finance }) {
  const kit = ex.kit;
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(kit.business);
  const [to, setTo] = useState("");
  const [num, setNum] = useState(`INV-${today.slice(0, 7).replace("-", "")}-001`);
  const [due, setDue] = useState(14);
  const [currency, setCurrency] = useState(kit.currency);
  const [lines, setLines] = useState<Line[]>([{ desc: "", qty: 1, price: 0 }]);
  const [terms, setTerms] = useState(kit.terms);
  const [issued, setIssued] = useState(today);
  const [pay, setPay] = useState("");
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [publishing, setPublishing] = useState(false);
  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const dueDate = new Date(Date.parse(`${issued || today}T00:00:00Z`) + due * 86_400_000).toISOString().slice(0, 10);
  const publish = async () => {
    if (pay.trim() && !payLinkOk(pay.trim())) return actions.toast(`The payment link has to be an https link to ${PAY_SERVICES}.`);
    setPublishing(true);
    const ok = await publishInvoice(r.id, { number: num, from, to, issued: issued || today, due: dueDate, currency, lines: lines.filter((l) => l.desc.trim()).map((l) => ({ desc: l.desc.trim().slice(0, 120), qty: l.qty, price: l.price })), terms: terms.trim().slice(0, 1500), note: note.trim().slice(0, 300), pay: pay.trim() }, email);
    setPublishing(false);
    if (ok) setNum((n) => n.replace(/(\d+)$/, (d) => String(+d + 1).padStart(d.length, "0")));
  };
  const set = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const pdf = () => {
    if (!to.trim() || !lines.some((l) => l.desc.trim() && l.price > 0)) return actions.toast("Add who the invoice is for and at least one line with a price.");
    const cv = document.createElement("canvas");
    cv.width = 1240; cv.height = 1754;
    const c = cv.getContext("2d")!;
    c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = "#1E3A8A"; c.fillRect(0, 0, cv.width, 18);
    c.fillStyle = "#0F172A"; c.font = "800 56px Inter, sans-serif"; c.fillText("INVOICE", 90, 170);
    c.font = "600 24px Inter, sans-serif"; c.fillStyle = "#475569";
    c.fillText(`No. ${num}`, 90, 220); c.fillText(`Date ${issued || today}`, 90, 256); c.fillText(`Due ${dueDate}`, 90, 292);
    c.textAlign = "right"; c.fillStyle = "#0F172A"; c.font = "700 30px Inter, sans-serif"; c.fillText(from || "Your business", 1150, 170); c.textAlign = "left";
    c.fillStyle = "#64748B"; c.font = "700 20px Inter, sans-serif"; c.fillText("BILL TO", 90, 380);
    c.fillStyle = "#0F172A"; c.font = "600 28px Inter, sans-serif"; c.fillText(to, 90, 420);
    let y = 520;
    c.fillStyle = "#F1F5F9"; c.fillRect(80, y - 40, 1080, 56);
    c.fillStyle = "#475569"; c.font = "700 20px Inter, sans-serif";
    c.fillText("Description", 100, y); c.textAlign = "right"; c.fillText("Qty", 820, y); c.fillText("Price", 980, y); c.fillText("Amount", 1140, y); c.textAlign = "left";
    c.font = "500 22px Inter, sans-serif"; c.fillStyle = "#0F172A";
    for (const l of lines.filter((x) => x.desc.trim())) {
      y += 52;
      c.fillText(l.desc.slice(0, 60), 100, y);
      c.textAlign = "right"; c.fillText(String(l.qty), 820, y); c.fillText(money(l.price, currency), 980, y); c.fillText(money(l.qty * l.price, currency), 1140, y); c.textAlign = "left";
    }
    y += 70;
    c.fillStyle = "#E2E8F0"; c.fillRect(700, y - 44, 460, 2);
    c.fillStyle = "#0F172A"; c.font = "800 32px Inter, sans-serif"; c.textAlign = "right"; c.fillText(`Total ${money(total, currency)}`, 1140, y); c.textAlign = "left";
    if (terms.trim()) {
      y += 90;
      c.fillStyle = "#64748B"; c.font = "700 20px Inter, sans-serif"; c.fillText("PAYMENT TERMS", 90, y);
      c.fillStyle = "#334155"; c.font = "500 21px Inter, sans-serif";
      const words = terms.split(/\s+/); let line = "";
      for (const w of words) { if (c.measureText(`${line} ${w}`).width > 1060) { y += 34; c.fillText(line, 90, y); line = w; } else line = line ? `${line} ${w}` : w; }
      if (line) { y += 34; c.fillText(line, 90, y); }
    }
    downloadBlob(imagesToPdf([cv]), `${num}.pdf`);
  };
  return (
    <section>
      <div className="fin-form">
        <label>From <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Your business" /></label>
        <label>Bill to <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Client name" /></label>
        <label>Invoice no. <input value={num} onChange={(e) => setNum(e.target.value.slice(0, 30))} /></label>
        <label>Date <input type="date" value={issued} onChange={(e) => setIssued(e.target.value)} /></label>
        <label>Due in <input type="number" min={0} max={120} value={due} onChange={(e) => setDue(Math.max(0, +e.target.value || 0))} /> days</label>
        <label>Currency <select value={currency} onChange={(e) => setCurrency(e.target.value)}>{["USD", "EUR", "GBP", "CAD", "AUD"].map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>
      <table className="fin-table fin-lines">
        <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th><th /></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td><input value={l.desc} onChange={(e) => set(i, { desc: e.target.value })} placeholder="What you did or sold" /></td>
              <td className="num"><input type="number" min={0} value={l.qty} onChange={(e) => set(i, { qty: Math.max(0, +e.target.value || 0) })} /></td>
              <td className="num"><input type="number" min={0} step={0.01} value={l.price} onChange={(e) => set(i, { price: Math.max(0, +e.target.value || 0) })} /></td>
              <td className="num">{money(l.qty * l.price, currency)}</td>
              <td>{lines.length > 1 && <button type="button" className="icon-btn" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>×</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="fin-bar">
        <button type="button" className="btn small" onClick={() => setLines((ls) => [...ls, { desc: "", qty: 1, price: 0 }])}>Add a line</button>
        <b>Total {money(total, currency)}</b>
      </div>
      <label className="fin-terms">Payment terms <textarea rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} /></label>
      <button type="button" className="btn small primary" onClick={pdf}>Download the invoice (PDF)</button>
      <div className="fin2-publish">
        <h4>Send it as a page your client can pay <span className="fin2-new">L2</span></h4>
        <p className="muted small">Your client opens the invoice and presses <b>Pay now</b> on your own checkout: {PAY_SERVICES}. AgentFloor never takes payments. You see when it was opened, and Leila tells you which reminder to send and when.</p>
        <div className="fin-form">
          <label>Pay link <input value={pay} onChange={(e) => setPay(e.target.value.slice(0, 500))} placeholder="https://buy.stripe.com/… (optional)" /></label>
          <label>Client's email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="For the reminders (stays here)" /></label>
          <label>Note <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Thanks for your business! (optional)" /></label>
        </div>
        <button type="button" className="btn small primary" disabled={publishing} onClick={() => void publish()}>{publishing ? "Checking and publishing…" : "Publish the invoice"}</button>
        <span className="muted small"> Uses one of today's publishes. Due {dueDate}.</span>
      </div>
      <InvoiceTracker r={r} ex={ex} />
      {kit.reminders.length > 0 && (
        <>
          <h4>Leila's reminders</h4>
          <ul className="fin-reminders">
            {kit.reminders.map((m) => (
              <li key={m.tone}>
                <details>
                  <summary><span className={`fin-tone ${m.tone}`}>{m.tone}</span> {m.subject}</summary>
                  <pre className="small">{m.body}</pre>
                  <button type="button" className="btn small" onClick={() => void copy(`Subject: ${m.subject}\n\n${m.body}`, "Reminder copied.")}>Copy</button>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ---- 5 subscriptions ------------------------------------------------------------------------------------------------

function Subscriptions({ books }: { books: Books }) {
  const [cut, setCut] = useState<Record<string, boolean>>({});
  const saved = books.subscriptions.filter((s) => cut[s.merchant]).reduce((t, s) => t + s.yearly, 0);
  if (!books.subscriptions.length) return <p className="muted small">No recurring charges found: no merchant charged about the same amount in two or more months.</p>;
  return (
    <section>
      <p className="small">
        {books.subscriptions.length} recurring charges, about <b>{money(books.subscriptions.reduce((t, s) => t + s.yearly, 0), books.currency)} a year</b>. Tick the ones you'd stop:
        {saved > 0 && <> you'd keep <b className="pos">{money(saved, books.currency)} a year</b>.</>}
      </p>
      <ul className="fin-subs">
        {books.subscriptions.map((s) => (
          <li key={s.merchant}>
            <label>
              <input type="checkbox" checked={!!cut[s.merchant]} onChange={(e) => setCut((c) => ({ ...c, [s.merchant]: e.target.checked }))} />
              <b>{s.merchant}</b> <span className="muted small">· {s.category} · {s.months} months, last {s.last}</span>
            </label>
            <span className="num">{money(s.each, books.currency)}/mo · {money(s.yearly, books.currency)}/yr</span>
          </li>
        ))}
      </ul>
      {books.duplicates.length > 0 && (
        <>
          <h4>Possible duplicates</h4>
          <ul className="fin-subs">
            {books.duplicates.slice(0, 10).map((g) => <li key={`${g[0].date}${g[0].merchant}${g[0].amount}`}><span>{g[0].date} · <b>{g[0].merchant}</b> charged {g.length} times</span><span className="num neg">{money(Math.abs(g[0].amount), books.currency)} each</span></li>)}
          </ul>
        </>
      )}
    </section>
  );
}

// ---- 6 budget vs actual -----------------------------------------------------------------------------------------------

function Budget({ books }: { books: Books }) {
  const [budget, setBudget] = useState<Record<string, number>>(() => defaultBudget(books));
  const months = books.months.map((m) => m.month);
  const [month, setMonth] = useState(months.length > 1 ? months[months.length - 2] : months[0]);
  const rows = budgetVsActual(books, budget, month).filter((x) => (EXPENSE_CATEGORIES as readonly string[]).includes(x.category));
  const top = Math.max(1, ...rows.flatMap((x) => [x.actual, x.budget]));
  return (
    <section>
      <div className="fin-bar">
        <label className="small">Month <select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m}>{m}</option>)}</select></label>
        <span className="muted small">The budget starts at your average full month. Change any amount.</span>
      </div>
      <ul className="fin-budget">
        {rows.map((x) => (
          <li key={x.category} className={x.over ? "over" : ""}>
            <span className="fb-cat">{x.category}</span>
            <span className="fb-bar"><i style={{ width: `${(x.actual / top) * 100}%` }} /><s style={{ left: `${(x.budget / top) * 100}%` }} /></span>
            <span className="num">{money(x.actual, books.currency, false)}</span>
            <input type="number" min={0} step={10} value={budget[x.category] ?? 0} aria-label={`Budget for ${x.category}`} onChange={(e) => setBudget((b) => ({ ...b, [x.category]: Math.max(0, +e.target.value || 0) }))} />
          </li>
        ))}
      </ul>
      <p className="muted small">Bar: spent in {month}. Line: the budget. Red: more than 5% over.</p>
    </section>
  );
}

// ---- 7 tax prep -------------------------------------------------------------------------------------------------------

function Tax({ ex }: { ex: Finance }) {
  const t = ex.kit.tax;
  const [done, setDone] = useState<Record<number, boolean>>({});
  const ics = () => {
    const file = icsCalendar(t.deadlines.map((d, i) => ({ date: d.date, title: d.title, description: `${d.note} (Finance Desk at AgentFloor: confirm with an accountant.)`, uid: `tax-${i}-${d.date}` })));
    downloadBlob(new Blob([file], { type: "text/calendar" }), "tax-deadlines.ics");
  };
  return (
    <section>
      <p className="small">Greta's checklist for <b>{t.region}</b>. Preparation, not tax advice: confirm each rule and date with an accountant.</p>
      {t.items.length === 0 && <p className="muted small">No checklist this time.</p>}
      <ul className="fin-check">
        {t.items.map((i, k) => (
          <li key={k}>
            <label><input type="checkbox" checked={!!done[k]} onChange={(e) => setDone((d) => ({ ...d, [k]: e.target.checked }))} /> <b>{i.task}</b></label>
            <span className="muted small">{i.why}</span>
          </li>
        ))}
      </ul>
      {t.deadlines.length > 0 && (
        <>
          <h4>Deadlines</h4>
          <table className="fin-table"><tbody>{t.deadlines.map((d) => <tr key={d.date + d.title}><td>{d.date}</td><td><b>{d.title}</b><div className="muted small">{d.note}</div></td></tr>)}</tbody></table>
          <button type="button" className="btn small primary" onClick={ics}>Add to your calendar (.ics)</button>
        </>
      )}
    </section>
  );
}

// ---- 8 Ask the books ---------------------------------------------------------------------------------------------------

function Ask({ kit }: { kit: Finance["kit"] }) {
  const visitorId = useStore((s) => s.visitorId);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ answer: string; rows: Txn[] } | null>(null);
  const ask = async (question = q) => {
    if (question.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const months = [...new Set(kit.txns.map((t) => t.date.slice(0, 7)))];
      const merchants = [...new Set(kit.txns.map((t) => t.merchant))].slice(0, 200);
      const res = await api.financeAsk({ visitorId, question: question.trim(), categories: CATEGORIES, merchants, months });
      actions.setQuota(res.quota);
      const query = parseQuery(res.text);
      setOut(query ? runQuery(kit.txns, query, kit.currency) : { answer: "That question didn't turn into something the books can answer. Try naming a category, a merchant or a month.", rows: [] });
    } catch (err) {
      if (err instanceof ApiFailure) { actions.setQuota(err.quota); actions.toast(err.message); }
      else actions.toast("Couldn't ask just now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  const examples = ["How much did I spend on software?", "What was my biggest expense?", "How many payments came in last month?"];
  return (
    <section>
      <p className="muted small">Your question is turned into a search that runs here, on your own numbers. The team never sees an amount. One chat message each.</p>
      <div className="fin-bar">
        <input type="text" placeholder="e.g. How much did I spend on ads in March?" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void ask()} />
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void ask()}>{busy ? "Asking…" : "Ask"}</button>
      </div>
      <div className="fin-examples">{examples.map((x) => <button key={x} type="button" className="btn small" onClick={() => { setQ(x); void ask(x); }}>{x}</button>)}</div>
      {out && (
        <div className="fin-answer">
          <p><b>{out.answer}</b></p>
          {out.rows.length > 0 && (
            <table className="fin-table">
              <thead><tr><th>Row</th><th>Date</th><th>Merchant</th><th>Category</th><th className="num">Amount</th></tr></thead>
              <tbody>{out.rows.slice(0, 20).map((t) => <tr key={t.row}><td className="muted">#{t.row}</td><td>{t.date}</td><td>{t.merchant}</td><td>{t.category}</td><td className={`num ${t.amount > 0 ? "in" : ""}`}>{money(t.amount, kit.currency)}</td></tr>)}</tbody>
            </table>
          )}
          {out.rows.length > 20 && <p className="muted small">And {out.rows.length - 20} more.</p>}
        </div>
      )}
    </section>
  );
}
