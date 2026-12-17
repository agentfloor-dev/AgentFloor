// Desks that pass work, in the browser: the "Send to …" boxes on the desks that make something (People's signed
// offer, Commerce's pre-orders, Legal's contract payments, Support's inbox), the tray on the desks that take it
// (Finance, App Studio) where each one waits for the owner's OK, and the handoff board.
import { useEffect, useMemo, useState } from "react";
import { money, type FinanceKit, type Txn } from "../../shared/finance";
import {
  contractPayments,
  DESKS,
  isTaskDesk,
  TASK_DESK,
  EVERY_LABEL,
  fixList,
  HANDOFF,
  hireFlow,
  offerFacts,
  parseDay,
  paymentFlow,
  PER_YEAR,
  preorderIncome,
  yearlyPay,
  type Every,
  type FixItem,
  type Handoff,
  type HandoffKind,
  type PlannedFlow,
} from "../../shared/handoff";
import type { ContractDoc } from "../../shared/legal";
import type { PreorderItem, PreorderRow } from "../../shared/storefront";
import type { Ticket } from "../../shared/supportdesk";
import { TEAM_BY_ID } from "../../shared/team";
import { handoffs, useHandoffs } from "../handoffs";
import { actions, useStore, type Result } from "../store";
import type { AppBuild } from "../studio/studio";

const name = (id: string) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]?.name ?? id;
const today = () => new Date().toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
const EVERY_OPTS: Every[] = ["week", "two-weeks", "twice-month", "month"];

export function Sent({ kind, title }: { kind: HandoffKind; title?: string }) {
  const list = useHandoffs((s) => s.list);
  const h = list.find((x) => x.kind === kind && (!title || x.title === title));
  if (!h) return null;
  return (
    <p className={`small hof-sent ${h.status}`}>
      {h.status === "waiting" ? `Waiting at ${DESKS[h.to].name} for your OK` : h.status === "added" ? `Added at ${DESKS[h.to].name}` : `${DESKS[h.to].name} said not now`} · {new Date(h.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
    </p>
  );
}

// ---- senders ------------------------------------------------------------------------------------------------

/** People → Finance: the new hire's pay, from the offer letter's blanks (each can be changed). */
export function SendHire({ vals, business, signed }: { vals: Record<string, string>; business: string; signed: boolean }) {
  const facts = useMemo(() => offerFacts(vals), [vals]);
  const [who, setWho] = useState(facts.name);
  const [yearly, setYearly] = useState(() => yearlyPay(facts.pay, facts.hours) ?? 0);
  const [every, setEvery] = useState<Every>(facts.every);
  const [start, setStart] = useState(facts.start);
  const [extra, setExtra] = useState(0);
  useEffect(() => {
    setWho(facts.name);
    setYearly(yearlyPay(facts.pay, facts.hours) ?? 0);
    setEvery(facts.every);
    setStart(facts.start);
  }, [facts]);
  const ok = yearly > 0 && !!parseDay(start) && who.trim().length > 0;
  const each = ok ? r2((yearly * (1 + extra / 100)) / PER_YEAR[every]) : 0;
  const send = () => {
    if (!ok) return actions.toast("Add their name, the pay and a start date first.");
    const flow = hireFlow({ name: who.trim(), yearly, every, start: parseDay(start), extra });
    const title = `${who.trim()} starts ${new Date(`${flow.start}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
    handoffs.send("hire", { business, title, detail: `${money(yearly, "USD", false)} a year${extra ? ` + ${extra}% employer costs` : ""}, ${money(each)} ${EVERY_LABEL[every]}`, currency: "USD", flows: [flow] }, `A new hire for you: ${who.trim().split(" ")[0]}, ${money(yearly, "USD", false)} a year.`, title);
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Finance Desk</b>
        <span className="muted small">{signed ? "Signed by both. " : ""}Audrey takes the pay to Malik: it goes into the 13-week cash flow from the start date, once you add it there.</span>
      </div>
      <div className="fin-form lgl2-sendform hof-grid">
        <label>Who<input value={who} maxLength={60} onChange={(e) => setWho(e.target.value)} /></label>
        <label>Pay a year, before tax<input type="number" min={0} step={500} value={yearly || ""} onChange={(e) => setYearly(Math.max(0, +e.target.value || 0))} /></label>
        <label>Paid<select value={every} onChange={(e) => setEvery(e.target.value as Every)}>{EVERY_OPTS.map((x) => <option key={x} value={x}>{EVERY_LABEL[x]}</option>)}</select></label>
        <label>Starts<input value={start} placeholder="YYYY-MM-DD" maxLength={10} onChange={(e) => setStart(e.target.value)} /></label>
        <label>Employer costs on top (%)<input type="number" min={0} max={60} step={1} value={extra || ""} placeholder="0" onChange={(e) => setExtra(Math.min(60, Math.max(0, +e.target.value || 0)))} /></label>
      </div>
      <p className="small">{ok ? <>That's <b>{money(each)}</b> {EVERY_LABEL[every]} from <b>{parseDay(start)}</b>.</> : <span className="muted">Fill in the pay and the start date (YYYY-MM-DD).</span>}</p>
      <div className="fin-bar">
        <button type="button" className="btn small primary" disabled={!ok} onClick={send}>Send to Finance Desk</button>
      </div>
      <Sent kind="hire" />
    </div>
  );
}

/** Commerce → Finance: pre-orders, as income (once paid) or as money expected on a day. */
export function SendPreorders({ rows, items, currency, business }: { rows: PreorderRow[]; items: PreorderItem[]; currency: string; business: string }) {
  const { income, skipped } = useMemo(() => preorderIncome(rows, items), [rows, items]);
  const total = r2(income.reduce((s, i) => s + i.amount, 0));
  const [mode, setMode] = useState<"paid" | "expected">("paid");
  const [when, setWhen] = useState(() => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  if (!rows.length) return null;
  const send = () => {
    if (!income.length) return actions.toast("Give the products a price in the settings first.");
    const title = `${income.length} pre-order${income.length === 1 ? "" : "s"} from ${business}`;
    if (mode === "paid") handoffs.send("preorders", { business, title, detail: `${money(total, currency)} paid, ${income.length} order${income.length === 1 ? "" : "s"}: into the ledger as income`, currency, income }, `${income.length} paid pre-orders for the ledger: ${money(total, currency)}.`, title);
    else {
      const d = parseDay(when);
      if (!d) return actions.toast("Pick the day you expect the money (YYYY-MM-DD).");
      const flow: PlannedFlow = { id: `preorders-${d}-${income.length}`, label: `Pre-orders (${income.length})`, amount: total, every: "once", start: d, from: "commerce" };
      handoffs.send("preorders", { business, title, detail: `${money(total, currency)} expected on ${d}: into the cash flow`, currency, flows: [flow] }, `${income.length} pre-orders, ${money(total, currency)} expected on ${d}.`, title);
    }
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Finance Desk</b>
        <span className="muted small">Owen takes the pre-orders to Tomas. We never take payments: say whether the money has come in on your checkout.</span>
      </div>
      <p className="small">
        <b>{income.length}</b> order{income.length === 1 ? "" : "s"} with a price, <b>{money(total, currency)}</b>{skipped ? <span className="muted"> · {skipped} without a price left out</span> : null}
      </p>
      <div className="hof-radio">
        <label><input type="radio" checked={mode === "paid"} onChange={() => setMode("paid")} /> They've paid: add them to the ledger as income</label>
        <label><input type="radio" checked={mode === "expected"} onChange={() => setMode("expected")} /> Not yet: I expect the money on <input className="hof-day" value={when} maxLength={10} onChange={(e) => setWhen(e.target.value)} disabled={mode !== "expected"} /></label>
      </div>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={!income.length} onClick={send}>Send to Finance Desk</button></div>
      <Sent kind="preorders" />
    </div>
  );
}

/** Legal → Finance: what the contracts say you pay, with the amount (from the review or typed in). */
export function SendContracts({ docs, business }: { docs: ContractDoc[]; business: string }) {
  const t = today();
  const pays = useMemo(() => contractPayments(docs, t), [docs, t]);
  const [amt, setAmt] = useState<Record<string, number>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  if (!pays.length) return null;
  const value = (id: string, fallback: number | null) => amt[id] ?? fallback ?? 0;
  const picked = pays.filter((p) => !off[p.id] && value(p.id, p.amount) > 0);
  const send = () => {
    if (!picked.length) return actions.toast("Add the amount for at least one payment.");
    const flows = picked.map((p) => paymentFlow(p, value(p.id, p.amount)));
    const monthly = r2(flows.reduce((s, f) => s + (f.every === "once" ? 0 : (-f.amount * PER_YEAR[f.every]) / 12), 0));
    const title = `${flows.length} contract payment${flows.length === 1 ? "" : "s"}`;
    handoffs.send("contracts", { business, title, detail: `${monthly ? `about ${money(monthly)} a month` : "one-off payments"} from ${new Set(picked.map((p) => p.file)).size} contract${new Set(picked.map((p) => p.file)).size === 1 ? "" : "s"}: into the cash flow`, currency: "USD", flows }, `What the contracts make you pay: ${flows.length} payment${flows.length === 1 ? "" : "s"}.`, title);
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send payments to Finance Desk</b>
        <span className="muted small">Naomi takes what your contracts say you pay to Evelyn, so it shows up in the cash flow before it's due. Check each amount: the ones Naomi didn't find in the contract are empty.</span>
      </div>
      <table className="hof-table">
        <thead><tr><th></th><th>Payment</th><th>When</th><th>Amount</th></tr></thead>
        <tbody>
          {pays.map((p) => (
            <tr key={p.id} className={off[p.id] ? "off" : ""}>
              <td><input type="checkbox" checked={!off[p.id]} aria-label={`Send ${p.what}`} onChange={(e) => setOff((o) => ({ ...o, [p.id]: !e.target.checked }))} /></td>
              <td>{p.what}<div className="muted small">{p.file}</div></td>
              <td className="small">{p.every === "once" ? p.start : `${EVERY_LABEL[p.every]} from ${p.start}`}{p.end ? <div className="muted">until {p.end}</div> : null}</td>
              <td><input type="number" min={0} step={10} className="hof-amt" value={value(p.id, p.amount) || ""} placeholder="$" onChange={(e) => setAmt((a) => ({ ...a, [p.id]: Math.max(0, +e.target.value || 0) }))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={!picked.length} onClick={send}>Send {picked.length || ""} to Finance Desk</button></div>
      <Sent kind="contracts" />
    </div>
  );
}

/** Support → App Studio: what customers keep asking, counted from the inbox. */
export function SendFixes({ tickets, business }: { tickets: Ticket[]; business: string }) {
  const list = useMemo(() => fixList(tickets), [tickets]);
  const [off, setOff] = useState<Record<string, boolean>>({});
  if (!list.length) return null;
  const picked = list.filter((f) => !off[f.id]);
  const send = () => {
    if (!picked.length) return actions.toast("Tick at least one thing to fix.");
    const title = `${picked.length} thing${picked.length === 1 ? "" : "s"} customers keep asking about`;
    handoffs.send("fixes", { business, title, detail: `${picked.reduce((s, f) => s + f.asked, 0)} messages, most asked: ${picked[0].topic} (${picked[0].asked})`, currency: "USD", fixes: picked }, `Customers keep asking about ${picked[0].topic.toLowerCase()}: ${picked[0].asked} of them.`, title);
  };
  return (
    <section className="hof-send">
      <div className="hof-head">
        <b>Send a fix list to App Studio</b>
        <span className="muted small">Iris takes what customers keep asking to Ada, counted from this inbox. Untick what isn't about the product.</span>
      </div>
      <ul className="hof-fixes">
        {list.map((f) => (
          <li key={f.id} className={off[f.id] ? "off" : ""}>
            <label>
              <input type="checkbox" checked={!off[f.id]} onChange={(e) => setOff((o) => ({ ...o, [f.id]: !e.target.checked }))} />
              <b>{f.topic}</b> <span className="muted small">asked by {f.asked}{f.upset ? ` · ${f.upset} upset` : ""}{f.urgent ? ` · ${f.urgent} urgent` : ""}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={!picked.length} onClick={send}>Send {picked.length} to App Studio</button></div>
      <Sent kind="fixes" />
    </section>
  );
}

// ---- takers -------------------------------------------------------------------------------------------------

/** Add a handoff to a Finance kit: planned money into the cash flow, paid pre-orders into the ledger. */
export function addToFinance(id: string, h: Handoff): boolean {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  if (cur?.kind !== "finance") return false;
  const k: FinanceKit = cur.kit;
  // a new sales forecast replaces the one before it
  const newSales = (h.flows ?? []).some((f) => f.sales);
  const planned = [...(k.planned ?? []).filter((f) => !(newSales && f.sales) && !(h.flows ?? []).some((n) => n.id === f.id)), ...(h.flows ?? [])].slice(-HANDOFF.flows);
  let txns = k.txns;
  if (h.income?.length) {
    const have = new Set(k.txns.map((t) => `${t.date}|${t.desc}|${t.amount}`));
    let row = k.txns.reduce((m, t) => Math.max(m, t.row), 0);
    const add: Txn[] = h.income.filter((i) => !have.has(`${i.date}|${i.desc}|${i.amount}`)).map((i) => ({ row: ++row, date: i.date, desc: i.desc, merchant: "Pre-orders", amount: i.amount, category: "Sales & income", by: "you", ...(k.accounts?.length ? { account: "Pre-orders" } : {}) }));
    txns = [...k.txns, ...add].sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
  }
  actions.updateExtra(id, { ...cur, kit: { ...k, planned, txns, handoffs: [...new Set([...(k.handoffs ?? []), h.id])] } });
  handoffs.done(h.id, "added", id);
  return true;
}

function HandoffCard({ h, onAdd, addLabel }: { h: Handoff; onAdd: () => void; addLabel: string }) {
  return (
    <article className="hof-card">
      <div className="hof-route">
        <span className={`hof-desk d-${h.from}`}>{DESKS[h.from].name}</span>
        <b>{name(h.by)}</b> <i>→</i> <b>{name(h.for)}</b>
        <span className={`hof-desk d-${h.to}`}>{DESKS[h.to].name}</span>
      </div>
      <h5>{h.title}</h5>
      <p className="small">{h.detail}</p>
      {h.flows && h.flows.length > 1 && (
        <ul className="small hof-lines">
          {h.flows.slice(0, 6).map((f) => <li key={f.id}>{f.label}: <b>{money(Math.abs(f.amount), h.currency)}</b> {EVERY_LABEL[f.every]}{f.every === "once" ? ` on ${f.start}` : ` from ${f.start}`}{f.end ? ` until ${f.end}` : ""}</li>)}
          {h.flows.length > 6 && <li className="muted">and {h.flows.length - 6} more</li>}
        </ul>
      )}
      {h.income && <p className="muted small">{h.income.length} line{h.income.length === 1 ? "" : "s"} for the ledger, from {h.income[0]?.date} to {h.income[h.income.length - 1]?.date}. Ones already there aren't added twice.</p>}
      {h.fixes && <ul className="small hof-lines">{h.fixes.slice(0, 5).map((f) => <li key={f.id}><b>{f.topic}</b>: asked by {f.asked}</li>)}</ul>}
      <div className="fin-bar">
        <button type="button" className="btn small primary" onClick={onAdd}>{addLabel}</button>
        <button type="button" className="btn small ghost" onClick={() => handoffs.done(h.id, "dismissed")}>Not now</button>
      </div>
    </article>
  );
}

/** The tray on a Finance kit: what other desks sent, waiting for your OK. */
export function FinanceTray({ r }: { r: Result }) {
  const list = useHandoffs((s) => s.list);
  const waiting = list.filter((h) => h.to === "finance" && h.status === "waiting");
  if (!waiting.length) return null;
  return (
    <section className="hof-tray">
      <h4>From other desks <span className="hof-count">{waiting.length}</span></h4>
      {waiting.map((h) => (
        <HandoffCard key={h.id} h={h} addLabel={h.income ? "Add to the ledger" : "Add to the cash flow"} onAdd={() => addToFinance(r.id, h) && actions.toast(h.income ? "Added to the ledger." : "Added to the cash flow: see Cash flow.")} />
      ))}
    </section>
  );
}

/** Planned money in a Finance kit, with a way to take one out. */
export function PlannedList({ r, flows }: { r: Result; flows: PlannedFlow[] }) {
  if (!flows.length) return null;
  const remove = (id: string) => {
    const cur = useStore.getState().results.find((x) => x.id === r.id)?.extra;
    if (cur?.kind === "finance") actions.updateExtra(r.id, { ...cur, kit: { ...cur.kit, planned: (cur.kit.planned ?? []).filter((f) => f.id !== id) } });
  };
  return (
    <div className="hof-planned">
      <b className="small">From other desks, on their dates</b>
      <ul>
        {flows.map((f) => (
          <li key={f.id} className="small">
            <span className={`hof-dot d-${f.from}`} />
            <span>{f.label}</span>
            <b className={f.amount < 0 ? "neg" : "pos"}>{f.amount < 0 ? "−" : "+"}{money(Math.abs(f.amount))}</b>
            <span className="muted">{f.every === "once" ? `on ${f.start}` : `${EVERY_LABEL[f.every]} from ${f.start}`}{f.end ? ` until ${f.end}` : ""}</span>
            <button type="button" className="link-btn small" aria-label={`Take out ${f.label}`} onClick={() => remove(f.id)}>×</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const saveApp = (id: string, fixes: FixItem[]) => {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  if (cur?.kind === "app") actions.updateExtra(id, { ...cur, fixes });
};
/** App Studio's fix list from Support Desk: tick off what's fixed, or ask Ada where in the code it lives. */
export function AppFixes({ r, app }: { r: Result; app: AppBuild }) {
  const list = useHandoffs((s) => s.list);
  const waiting = list.filter((h) => h.to === "app" && h.status === "waiting");
  const fixes = app.fixes ?? [];
  if (!waiting.length && !fixes.length) return null;
  const add = (h: Handoff) => {
    const merged = [...fixes];
    for (const f of h.fixes ?? []) {
      const i = merged.findIndex((x) => x.id === f.id);
      if (i >= 0) merged[i] = { ...f, done: merged[i].done };
      else merged.push(f);
    }
    saveApp(r.id, merged.sort((a, b) => Number(!!a.done) - Number(!!b.done) || b.asked - a.asked));
    handoffs.done(h.id, "added", r.id);
    actions.toast("On the fix list.");
  };
  const ask = (f: FixItem) => {
    window.dispatchEvent(new CustomEvent("af-ask-code", { detail: `Customers keep asking about "${f.topic}" (for example: ${f.examples[0] ?? f.topic}). Where in the code does this happen, and what would fix it?` }));
  };
  return (
    <section className="studio-card hof-tray">
      <header>
        <b>Fix list from Support Desk</b>
        <span className="muted small">What customers keep asking, counted from Iris's inbox. Ask Ada where each one lives in the code.</span>
      </header>
      {waiting.map((h) => <HandoffCard key={h.id} h={h} addLabel="Add to the fix list" onAdd={() => add(h)} />)}
      {fixes.length > 0 && (
        <ul className="hof-fixlist">
          {fixes.map((f) => (
            <li key={f.id} className={f.done ? "done" : ""}>
              <label>
                <input type="checkbox" checked={!!f.done} onChange={(e) => saveApp(r.id, fixes.map((x) => (x.id === f.id ? { ...x, done: e.target.checked } : x)))} />
                <b>{f.topic}</b> <span className="muted small">asked by {f.asked}{f.upset ? ` · ${f.upset} upset` : ""}</span>
              </label>
              {f.examples[0] && <span className="muted small hof-ex">“{f.examples[0]}”</span>}
              {!f.done && <button type="button" className="btn small ghost" onClick={() => ask(f)}>Ask Ada</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---- the handoff board ----------------------------------------------------------------------------------------

export function HandoffsPanel() {
  const { open, list } = useHandoffs();
  const results = useStore((s) => s.results);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && handoffs.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  const openKit = (h: Handoff) => {
    if (isTaskDesk(h.to)) {
      // floor 5: the composer switches to that desk, where it waits above the task box
      useStore.setState({ outputKind: TASK_DESK[h.to] });
      handoffs.close();
      setTimeout(() => document.querySelector(".hof-tasktray")?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
      return;
    }
    const kind = h.to === "finance" ? "finance" : "app";
    const target = (h.into && results.find((x) => x.id === h.into)) || results.find((x) => x.extra?.kind === kind);
    if (!target) return actions.toast(h.to === "finance" ? "Ask Finance Desk for a kit first: it waits there." : "Build an app with App Studio first: it waits there.");
    useStore.setState({ currentResultId: target.id, tab: "result" });
    handoffs.close();
  };
  const STATUS = { waiting: "Waiting for your OK", added: "Added", dismissed: "Not now" } as const;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && handoffs.close()}>
      <section className="card modal hof-modal" role="dialog" aria-modal="true" aria-label="Handoffs">
        <header className="modal-head">
          <div>
            <h2>Handoffs</h2>
            <p className="muted small">What one desk made and passed to the next. Nothing is added until you say so; it stays in this browser.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={handoffs.close}>×</button>
        </header>
        <div className="modal-body">
          {!list.length && <p className="muted">No handoffs yet. Sign an offer at People Desk, take pre-orders at Commerce Desk, review a contract at Legal Desk or import an inbox at Support Desk; on floor 5, send on a monthly report, your best customers, an event series or a show's listens; between floors 4 and 5, send the books, a sales forecast, an event's budget or ask for a guest release; from floors 1 and 2, send your shop's orders, make launch day an event, make a video idea a podcast trailer or ask for an app's privacy policy.</p>}
          {list.map((h) => (
            <article key={h.id} className={`hof-row ${h.status}`}>
              <div className="hof-route">
                <span className={`hof-desk d-${h.from}`}>{DESKS[h.from].name}</span>
                <b>{name(h.by)}</b> <i>→</i> <b>{name(h.for)}</b>
                <span className={`hof-desk d-${h.to}`}>{DESKS[h.to].name}</span>
              </div>
              <div className="hof-row-main">
                <div>
                  <b>{h.title}</b>
                  <div className="muted small">{h.detail}</div>
                </div>
                <div className="hof-row-side">
                  <span className={`hof-status ${h.status}`}>{STATUS[h.status]}</span>
                  {h.status === "waiting" ? (
                    <button type="button" className="btn small" onClick={() => openKit(h)}>Open {DESKS[h.to].name}</button>
                  ) : h.status === "dismissed" ? (
                    <button type="button" className="link-btn small" onClick={() => handoffs.reopen(h.id)}>Bring it back</button>
                  ) : null}
                  <button type="button" className="link-btn small" aria-label="Delete" onClick={() => handoffs.remove(h.id)}>×</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
