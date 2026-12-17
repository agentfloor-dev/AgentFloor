// Desks that pass work: what one desk makes becomes the next desk's input, and every handoff waits for the
// owner's OK. A signed offer's pay goes into Finance's cash flow from the start date (People → Finance),
// pre-orders become income in the ledger or money expected in the cash flow (Commerce → Finance), what the
// contracts make you pay shows up in the cash flow before it's due (Legal → Finance), and what customers keep
// asking becomes App Studio's fix list (Support → App Studio). Every amount and date here is worked out by code.
import type { EmployeeId } from "./team";
import type { ContractDoc } from "./legal";
import { addDays, addMonths, currentEnd, dayNum } from "./legalplus";
import type { PreorderItem, PreorderRow } from "./storefront";
import type { Guest } from "./datadesk2";
import type { Ticket } from "./supportdesk";

export type Desk = "people" | "commerce" | "legal" | "support" | "finance" | "app" | "data" | "podcast" | "events" | "launch" | "creative";
export const DESKS: Record<Desk, { name: string; lead: EmployeeId }> = {
  people: { name: "People Desk", lead: "audrey" },
  commerce: { name: "Commerce Desk", lead: "owen" },
  legal: { name: "Legal Desk", lead: "naomi" },
  support: { name: "Support Desk", lead: "iris" },
  finance: { name: "Finance Desk", lead: "evelyn" },
  app: { name: "App Studio", lead: "ada" },
  data: { name: "Data Desk", lead: "marlow" },
  podcast: { name: "Podcast Studio", lead: "quinn" },
  events: { name: "Events Desk", lead: "sloane" },
  launch: { name: "Launch Studio", lead: "marcus" },
  creative: { name: "Creative Studio", lead: "dante" },
};
/** The desks that take work in their task box (floor 5, and Legal Desk for a guest release or a privacy policy): what the composer is set to for each. */
export const TASK_DESK = { data: "datadesk", podcast: "podcast", events: "events", legal: "legal" } as const;
export type TaskDesk = keyof typeof TASK_DESK;
export const isTaskDesk = (d: Desk): d is TaskDesk => d in TASK_DESK;
export type HandoffKind = "hire" | "preorders" | "contracts" | "fixes" | "month-episode" | "guests" | "series" | "listens" | "books" | "forecast" | "budget" | "release" | "orders" | "launch-event" | "trailer" | "privacy";
/** who carries each kind over, and who takes it */
export const ROUTES: Record<HandoffKind, { from: Desk; to: Desk; by: EmployeeId; for: EmployeeId }> = {
  hire: { from: "people", to: "finance", by: "audrey", for: "malik" },
  preorders: { from: "commerce", to: "finance", by: "owen", for: "tomas" },
  contracts: { from: "legal", to: "finance", by: "naomi", for: "evelyn" },
  fixes: { from: "support", to: "app", by: "iris", for: "ada" },
  // floor 5
  "month-episode": { from: "data", to: "podcast", by: "oona", for: "jude" },
  guests: { from: "data", to: "events", by: "tariq", for: "juno" },
  series: { from: "events", to: "data", by: "ivy", for: "marlow" },
  listens: { from: "podcast", to: "data", by: "quinn", for: "rhea" },
  // between floors 4 and 5
  books: { from: "finance", to: "data", by: "caleb", for: "tariq" },
  forecast: { from: "data", to: "finance", by: "marlow", for: "malik" },
  budget: { from: "events", to: "finance", by: "nico", for: "tomas" },
  release: { from: "podcast", to: "legal", by: "quinn", for: "declan" },
  // from floors 1 and 2 up to floors 4 and 5
  orders: { from: "commerce", to: "data", by: "owen", for: "dorian" },
  "launch-event": { from: "launch", to: "events", by: "marcus", for: "sloane" },
  trailer: { from: "creative", to: "podcast", by: "dante", for: "quinn" },
  privacy: { from: "app", to: "legal", by: "clara", for: "lorenzo" },
};
export const HANDOFF = { keep: 40, keepDays: 90, flows: 60, income: 300, fixes: 20, examples: 3 } as const;

export type Every = "once" | "week" | "two-weeks" | "twice-month" | "month" | "quarter" | "year";
export const PER_YEAR: Record<Every, number> = { once: 1, week: 52, "two-weeks": 26, "twice-month": 24, month: 12, quarter: 4, year: 1 };
export const EVERY_LABEL: Record<Every, string> = { once: "once", week: "every week", "two-weeks": "every two weeks", "twice-month": "twice a month", month: "every month", quarter: "every quarter", year: "every year" };

/** Money on known dates: out < 0, in > 0. */
export interface PlannedFlow {
  id: string;
  label: string;
  amount: number;
  every: Every;
  /** the first (or only) day, YYYY-MM-DD */
  start: string;
  /** the last day it can fall on, when it stops (a contract that doesn't renew) */
  end?: string;
  from: Desk;
  /** a sales forecast (Data Desk): stands in for the usual income in its week instead of adding to it */
  sales?: boolean;
}
export interface IncomeRow {
  date: string;
  desc: string;
  amount: number;
}
export interface FixItem {
  id: string;
  topic: string;
  asked: number;
  upset: number;
  urgent: number;
  examples: string[];
  done?: boolean;
}
export interface Handoff {
  id: string;
  kind: HandoffKind;
  from: Desk;
  to: Desk;
  by: EmployeeId;
  for: EmployeeId;
  business: string;
  /** "Ines Alvarez starts Feb 1" */
  title: string;
  /** "$64,000 a year, paid twice a month" */
  detail: string;
  currency: string;
  createdAt: number;
  status: "waiting" | "added" | "dismissed";
  doneAt?: number;
  /** the result it was added to */
  into?: string;
  flows?: PlannedFlow[];
  income?: IncomeRow[];
  fixes?: FixItem[];
  /** floor 5: what goes into the task box of the desk that takes it, once you say OK */
  task?: TaskPayload;
  /** Data → Events: the best customers with their emails, kept in this browser (the team is told how many) */
  guests?: Guest[];
}
export interface TaskPayload {
  draft: string;
  /** a CSV for Data Desk, or a document for Podcast Studio to make the episode from */
  file?: { name: string; kind: "csv" | "doc"; text: string };
}

const safeDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const r2 = (n: number) => Math.round(n * 100) / 100;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";

/** A day from what people write: "2027-02-01", "Monday, February 1, 2027", "Feb 1, 2027", "1 February 2027". */
export function parseDay(s: string): string {
  const t = (s || "").trim();
  if (safeDay(t)) return t;
  const clean = t.replace(/^(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)[a-z]*,?\s*/i, "").replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
  const ms = Date.parse(`${clean} 12:00 UTC`);
  if (Number.isNaN(ms) || !/\d{4}/.test(clean)) return "";
  const d = new Date(ms).toISOString().slice(0, 10);
  return safeDay(d) ? d : "";
}

/** Pay as written: "$64,000", "$64k a year", "$5,300 a month", "$32/hour". Unit null when it doesn't say. */
export function parsePay(s: string): { amount: number; per: "year" | "month" | "week" | "hour" | null } | null {
  const t = (s || "").toLowerCase().replace(/,/g, "");
  const m = /(\d+(?:\.\d+)?)\s*(k\b)?/.exec(t.replace(/[$€£]/g, ""));
  if (!m) return null;
  const amount = parseFloat(m[1]) * (m[2] ? 1000 : 1);
  if (!(amount > 0) || amount > 1e8) return null;
  const per = /hour|\/h(r)?\b|hourly/.test(t) ? "hour" : /month|\/mo\b|monthly/.test(t) ? "month" : /week|weekly|\/wk\b/.test(t) ? "week" : /year|annual|\/yr\b|salary|per annum/.test(t) ? "year" : null;
  return { amount, per };
}
/** A yearly figure from the pay (hours a week for an hourly rate; a bare number over 1,000 reads as a year). */
export function yearlyPay(s: string, hoursPerWeek = 40): number | null {
  const p = parsePay(s);
  if (!p) return null;
  const per = p.per ?? (p.amount >= 1000 ? "year" : "hour");
  const y = per === "year" ? p.amount : per === "month" ? p.amount * 12 : per === "week" ? p.amount * 52 : p.amount * (hoursPerWeek > 0 ? hoursPerWeek : 40) * 52;
  return r2(y);
}
/** How often pay goes out, from the offer's wording (monthly when it doesn't say). */
export function payEvery(s: string): Every {
  const t = (s || "").toLowerCase();
  if (/two weeks|bi-?weekly|fortnight|every other week/.test(t)) return "two-weeks";
  if (/twice a month|semi-?monthly|1st and (the )?15th|15th and/.test(t)) return "twice-month";
  if (/week/.test(t)) return "week";
  return "month";
}
/** The offer letter's filled-in blanks, read for pay, how often, start date, hours and the person's name. */
export function offerFacts(vals: Record<string, string>): { name: string; pay: string; every: Every; start: string; hours: number } {
  const keys = Object.keys(vals);
  const find = (re: RegExp, not?: RegExp) => keys.find((k) => re.test(k) && !(not && not.test(k)) && vals[k]?.trim());
  const payKey = find(/\b(pay|salary|wage|rate|compensation)\b/i, /schedule|frequency|date|day|period|how often/i);
  const everyKey = find(/(pay (schedule|frequency|period|day)|paid how|how often)/i);
  const startKey = find(/start/i);
  const nameKey = find(/(candidate|employee|new hire|hire's)\s*(full\s*)?name/i) ?? find(/^name$/i);
  const hoursKey = find(/hours/i);
  const hours = parseFloat((hoursKey ? vals[hoursKey] : "").replace(/[^\d.]/g, "")) || 40;
  return { name: nameKey ? vals[nameKey].trim() : "", pay: payKey ? vals[payKey].trim() : "", every: payEvery(everyKey ? vals[everyKey] : ""), start: parseDay(startKey ? vals[startKey] : ""), hours: Math.min(80, Math.max(1, hours)) };
}

/** The new hire's pay before tax, as money out from the start date. */
export function hireFlow(o: { name: string; yearly: number; every: Every; start: string; extra?: number }): PlannedFlow {
  const yearly = o.yearly * (1 + Math.max(0, o.extra ?? 0) / 100);
  return { id: `hire-${slug(o.name)}-${o.start}`, label: `Pay: ${o.name || "new hire"}`, amount: -r2(yearly / PER_YEAR[o.every]), every: o.every, start: o.start, from: "people" };
}

/** Every day a planned payment falls on between two days (inclusive). Twice a month means the 15th and the last day. */
export function flowDates(f: PlannedFlow, from: string, to: string): string[] {
  if (!safeDay(f.start)) return [];
  const stop = f.end && safeDay(f.end) && f.end < to ? f.end : to;
  const out: string[] = [];
  const push = (d: string) => d >= from && d <= stop && d >= f.start && out.push(d);
  if (f.every === "once") push(f.start);
  else if (f.every === "week" || f.every === "two-weeks") {
    const step = f.every === "week" ? 7 : 14;
    let n = Math.max(0, Math.floor((dayNum(from) - dayNum(f.start)) / step));
    for (let d = addDays(f.start, n * step); d <= stop && n < 2000; n++, d = addDays(f.start, n * step)) push(d);
  } else if (f.every === "twice-month") {
    let y = +f.start.slice(0, 4), m = +f.start.slice(5, 7) - 1;
    for (let i = 0; i < 400; i++) {
      const mm = String(m + 1).padStart(2, "0");
      const a = `${y}-${mm}-15`, b = `${y}-${mm}-${String(lastDay(y, m)).padStart(2, "0")}`;
      if (a > stop) break;
      push(a);
      push(b);
      if (++m > 11) (m = 0), y++;
    }
  } else {
    const months = f.every === "month" ? 1 : f.every === "quarter" ? 3 : 12;
    for (let n = 0, d = f.start; d <= stop && n < 600; n++, d = addMonths(f.start, months * n)) push(d);
  }
  return out;
}

export interface PlannedWeek {
  week: number;
  from: string;
  to: string;
  inflow: number;
  outflow: number;
  /** the forecast sales in this week (part of inflow), null when no forecast covers it */
  sales: number | null;
  items: { label: string; amount: number; date: string }[];
}
/** The planned money, week by week from today (week 1 = today and the six days after). */
export function plannedWeeks(flows: PlannedFlow[], today: string, weeks = 13): PlannedWeek[] {
  const out: PlannedWeek[] = [];
  for (let w = 1; w <= weeks; w++) {
    const from = addDays(today, (w - 1) * 7), to = addDays(today, w * 7 - 1);
    const hits = flows.flatMap((f) => flowDates(f, from, to).map((date) => ({ label: f.label, amount: f.amount, date, sales: !!f.sales })));
    const sales = hits.some((i) => i.sales) ? r2(hits.filter((i) => i.sales).reduce((s, i) => s + i.amount, 0)) : null;
    const items = hits.map(({ sales: _s, ...i }) => i);
    out.push({ week: w, from, to, inflow: r2(items.filter((i) => i.amount > 0).reduce((s, i) => s + i.amount, 0)) || 0, outflow: r2(-items.filter((i) => i.amount < 0).reduce((s, i) => s + i.amount, 0)) || 0, sales, items });
  }
  return out;
}

/** Pre-orders as income rows (one per order with a price), for the ledger once they're paid. */
export function preorderIncome(rows: PreorderRow[], items: PreorderItem[]): { income: IncomeRow[]; skipped: number } {
  const income: IncomeRow[] = [];
  let skipped = 0;
  for (const r of rows) {
    const price = items.find((i) => i.name === r.item)?.price ?? null;
    if (!r.item || price == null || !(price > 0)) {
      skipped++;
      continue;
    }
    const qty = r.qty ?? 1;
    income.push({ date: new Date(r.at * 1000).toISOString().slice(0, 10), desc: `Pre-order: ${r.item}${r.variant ? ` (${r.variant})` : ""} × ${qty}`, amount: r2(price * qty) });
  }
  return { income: income.slice(0, HANDOFF.income), skipped };
}

/** A payment's amount written in its text ("Pay the $2,400 monthly fee"). */
export function amountIn(text: string): number | null {
  const m = /[$€£]\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(\s?k\b)?/i.exec(text || "");
  if (!m) return null;
  const n = parseFloat(`${m[1].replace(/,/g, "")}${m[2] ? `.${m[2]}` : ""}`) * (m[3] ? 1000 : 1);
  return n > 0 && n < 1e9 ? n : null;
}
const PAYING = /\b(pay|paid|payment|fee|fees|rent|invoice|charge|deposit|retainer|subscription|licen[cs]e|premium|instal?lment|royalt)/i;
export interface ContractPayment {
  id: string;
  file: string;
  what: string;
  every: Every;
  start: string;
  end: string;
  amount: number | null;
}
/** What the contracts say you pay and when (your obligations that are payments, with a date), the amount from the
 *  review or the text. A contract that doesn't renew stops at its end date. */
export function contractPayments(docs: ContractDoc[], today: string): ContractPayment[] {
  const out: ContractPayment[] = [];
  for (const doc of docs) {
    const r = doc.review;
    if (!r) continue;
    const { end } = currentEnd(r.term, today);
    for (const o of r.obligations ?? []) {
      if (o.who === "them" || !o.date || !PAYING.test(o.what)) continue;
      const every: Every = o.every === "" ? "once" : o.every;
      out.push({ id: `${slug(doc.file)}-${slug(o.what)}`, file: doc.file, what: o.what, every, start: o.date, end: r.term?.renews ? "" : end, amount: o.amount ?? amountIn(o.what) });
    }
  }
  return out.slice(0, HANDOFF.flows);
}
export function paymentFlow(p: ContractPayment, amount: number): PlannedFlow {
  return { id: `contract-${p.id}`, label: `${p.what.slice(0, 70)} (${p.file.slice(0, 40)})`, amount: -Math.abs(r2(amount)), every: p.every, start: p.start, ...(p.end ? { end: p.end } : {}), from: "legal" };
}

/** What customers keep asking, by topic, most asked first (counted from the sorted tickets). */
export function fixList(tickets: Ticket[]): FixItem[] {
  const map = new Map<string, FixItem>();
  for (const t of tickets) {
    const topic = (t.topic || "Other").trim();
    const k = topic.toLowerCase();
    const f = map.get(k) ?? { id: slug(topic), topic, asked: 0, upset: 0, urgent: 0, examples: [] };
    f.asked++;
    if (t.mood === "upset") f.upset++;
    if (t.urgency === "urgent" || t.urgency === "high") f.urgent++;
    if (f.examples.length < HANDOFF.examples && t.summary && !f.examples.includes(t.summary)) f.examples.push(t.summary.slice(0, 200));
    map.set(k, f);
  }
  return [...map.values()].sort((a, b) => b.asked - a.asked || b.upset - a.upset || b.urgent - a.urgent || a.topic.localeCompare(b.topic)).slice(0, HANDOFF.fixes);
}

/** Handoffs older than the keep window that were added or dismissed go; the newest ones stay. */
export function prune(list: Handoff[], now = Date.now()): Handoff[] {
  const cut = now - HANDOFF.keepDays * 86_400_000;
  return list.filter((h) => h.status === "waiting" || (h.doneAt ?? h.createdAt) >= cut).slice(0, HANDOFF.keep);
}
