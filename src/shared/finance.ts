// Finance Desk (floor 4): six people do the money side of a small business from the visitor's own bank or
// payment export. Every number is worked out here, in code, in the visitor's browser: reading the file,
// sorting each transaction, the monthly profit and loss, subscriptions, duplicates, the 13-week cash flow,
// budget vs actual and the answers to "Ask the books". The team only ever sees totals, categories and
// merchant names with the numbers taken out: never an account number or a raw row.
//
// Tomas sorts what the rules couldn't, Caleb writes the monthly report, Malik reads the cash flow, Leila
// writes the payment reminders, Greta the tax prep checklist and deadlines, Evelyn the one-page summary.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const FINANCE_LIMITS = { steps: 16, ttlSeconds: 3 * 3600, maxRows: 5000, maxFacts: 14_000, maxBrief: 30_000, maxSection: 14_000, merchants: 60, weeks: 13 } as const;

export const FINANCE_ROLES = ["books", "report", "cash", "invoices", "tax", "lead"] as const;
export type FinanceRole = (typeof FINANCE_ROLES)[number];

export const FINANCE_SECTIONS: { role: FinanceRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "books", who: "tomas", title: "The books", status: ["Reading the transactions…", "Sorting what the rules missed…", "Checking for odd charges…"] },
  { role: "report", who: "caleb", title: "Monthly report", status: ["Adding up the months…", "Drawing the charts…", "Writing it in plain words…"] },
  { role: "cash", who: "malik", title: "Cash flow", status: ["Looking 13 weeks ahead…", "Trying a few what-ifs…", "Counting the runway…"] },
  { role: "invoices", who: "leila", title: "Invoices and reminders", status: ["Setting the payment terms…", "Writing the reminders…", "Checking the tone…"] },
  { role: "tax", who: "greta", title: "Tax prep", status: ["Listing the records to keep…", "Marking the deadlines…", "Writing the checklist…"] },
  { role: "lead", who: "evelyn", title: "The month in one page", status: ["Reading everyone's work…", "Checking against the budget…", "Writing what to do next…"] },
];

export const financeStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(16_000).optional() });
export const financeStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(16_000).optional(),
  /** the figures, worked out in the browser: totals, categories, merchants without numbers */
  facts: z.string().max(FINANCE_LIMITS.maxFacts).default(""),
  brief: z.string().max(FINANCE_LIMITS.maxBrief).default(""),
  /** for Tomas: merchants the rules couldn't sort, with which way the money went */
  merchants: z.array(z.object({ name: z.string().max(60), dir: z.enum(["in", "out"]), n: z.number().int().min(1).max(10_000) })).max(FINANCE_LIMITS.merchants).optional(),
});
export const financeAskSchema = z.object({
  visitorId: visitorIdSchema,
  question: z.string().trim().min(3).max(300),
  categories: z.array(z.string().max(40)).max(40),
  merchants: z.array(z.string().max(60)).max(200),
  months: z.array(z.string().regex(/^\d{4}-\d{2}$/)).max(36),
});
export interface FinanceStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---- transactions ----------------------------------------------------------------------------------------

export type Cell = string | number | Date | null;
export interface Txn {
  /** row number in the file (1 = the first data row), so answers can point back to it */
  row: number;
  date: string; // YYYY-MM-DD
  desc: string;
  /** the merchant or payer, with numbers and noise taken out (what the team may see) */
  merchant: string;
  amount: number; // money in > 0, money out < 0
  category: string;
  /** where the category came from */
  by: "rule" | "team" | "you";
  /** the account it came from, when the kit has several (level 2) */
  account?: string;
  /** the row of the other side when it's a transfer between your own accounts */
  pair?: number;
}

export const EXPENSE_CATEGORIES = [
  "Payroll & contractors",
  "Rent & utilities",
  "Software & subscriptions",
  "Advertising & marketing",
  "Cost of goods & supplies",
  "Shipping & postage",
  "Travel",
  "Meals",
  "Bank & payment fees",
  "Taxes",
  "Other expenses",
] as const;
export const INCOME_CATEGORIES = ["Sales & income", "Other income"] as const;
/** not profit or loss: money moving between your own accounts, refunds netted where they belong */
export const NEUTRAL_CATEGORIES = ["Transfers", "Refunds"] as const;
export const CATEGORIES: string[] = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES, ...NEUTRAL_CATEGORIES];
const isNeutral = (c: string) => (NEUTRAL_CATEGORIES as readonly string[]).includes(c);

const RULES: [RegExp, string][] = [
  [/\b(transfer|xfer|to savings|from savings|own account|internal|zelle to|wire to self)\b/i, "Transfers"],
  [/\b(refund|chargeback|reversal|returned item)\b/i, "Refunds"],
  [/\b(payroll|salary|salaries|wages|gusto|adp|paychex|deel|remote\.com|upwork|fiverr|contractor|freelanc)/i, "Payroll & contractors"],
  [/\b(rent|lease|landlord|electric|electricity|water bill|gas bill|utility|utilities|internet|broadband|comcast|verizon|at&t|t-mobile|vodafone|wework|regus|coworking)\b/i, "Rent & utilities"],
  [/\b(stripe fee|paypal fee|square fee|bank fee|service charge|monthly fee|overdraft|interest charge|wire fee|fx fee|foreign transaction|maintenance fee)\b/i, "Bank & payment fees"],
  [/\b(aws|amazon web services|google\W{0,3}(workspace|cloud|gsuite|one|storage)|gsuite|microsoft|office 365|adobe|notion|slack|zoom|github|gitlab|figma|shopify|squarespace|wix|godaddy|namecheap|canva|openai|anthropic|dropbox|atlassian|jira|asana|hubspot|quickbooks|xero|vercel|cloudflare|heroku|digitalocean|webflow|calendly|1password|subscription)\b/i, "Software & subscriptions"],
  [/\b(facebook ads|fb ads|meta ads|facebk|google ads|adwords|tiktok ads|linkedin ads|x ads|twitter ads|pinterest ads|mailchimp|klaviyo|sendgrid|semrush|ahrefs|advertis|marketing|sponsor)\b/i, "Advertising & marketing"],
  [/\b(usps|ups|fedex|dhl|royal mail|canada post|shippo|easypost|shipstation|postage|shipping|courier|freight)\b/i, "Shipping & postage"],
  [/\b(supplier|wholesale|inventory|materials|alibaba|aliexpress|packaging|uline|costco|staples|office depot|home depot|printful|printify)\b/i, "Cost of goods & supplies"],
  [/\b(uber(?! ?eats)|lyft|airline|airways|airbnb|hotel|marriott|hilton|delta|united air|american air|ryanair|easyjet|booking\.com|expedia|amtrak|train|rail|parking|toll)\b/i, "Travel"],
  [/\b(restaurant|cafe|café|coffee|starbucks|doordash|uber ?eats|grubhub|deliveroo|just eat|mcdonald|chipotle|pizza|bakery|lunch|dinner)\b/i, "Meals"],
  [/\b(irs|hmrc|tax payment|sales tax|vat|estimated tax|franchise tax|state tax|cra)\b/i, "Taxes"],
  [/\b(stripe|paypal|square|shopify payments|etsy|amazon payments|payout|deposit|invoice|sales|payment from|customer)\b/i, "Sales & income"],
];

/** "AMZN Mktp US*2K4L19 #8891 Seattle WA" → "AMZN Mktp US": numbers, card tails and noise out. */
export function merchantOf(desc: string): string {
  const s = desc
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")
    .replace(/\*[\w-]+/g, " ")
    .replace(/#\s*\w+/g, " ")
    .replace(/\b(?:x{2,}|\*{2,})\d*\b/gi, " ")
    .replace(/\b[a-z]*\d[\w-]*\b/gi, " ")
    .replace(/\b(pos|purchase|debit card|card purchase|ach|ppd|web id|ref|recurring|payment to|payment|online|card)\b/gi, " ")
    .replace(/[^\p{L}\s&'.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.split(" ").slice(0, 4).join(" ").slice(0, 40) || "Unknown";
}

export function categorize(desc: string, amount: number): string {
  for (const [re, cat] of RULES) if (re.test(desc)) {
    // a "sales" word on money going out isn't income (and a fee word on money coming in isn't a fee)
    if (cat === "Sales & income" && amount < 0) continue;
    if (cat !== "Sales & income" && cat !== "Transfers" && cat !== "Refunds" && amount > 0) continue;
    return cat;
  }
  return amount > 0 ? "Other income" : "Other expenses";
}

const MONEY_RE = /^\(?-?[^\d(-]{0,4}\s*-?[\d.,\s']+\)?\s*[^\d]{0,4}$/;
/** "$1,234.56", "(45.00)", "-12,50 €", "1.234,56" → a number; null when it isn't money. */
export function parseMoney(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s || !MONEY_RE.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /-/.test(s.replace(/\d-\d/g, ""));
  s = s.replace(/[^\d.,]/g, "");
  if (!s) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastComma > lastDot && s.length - lastComma - 1 <= 2) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -Math.abs(n) : n;
}

/** A date cell as YYYY-MM-DD; `dmy` says how to read 03/04/2026 (day first or month first). */
export function parseDate(v: Cell, dmy: boolean): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    // a spreadsheet serial date
    if (v > 30_000 && v < 80_000) return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10);
    return null;
  }
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return dmy ? ymd(y, +m[2], +m[1]) : ymd(y, +m[1], +m[2]);
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}
function ymd(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export interface ReadResult {
  txns: Txn[];
  /** what each column was read as, for the visitor to check */
  columns: { date: string; desc: string; amount: string; balance: string | null };
  /** the last balance in the file, when it has one */
  endBalance: number | null;
  currency: string;
  skipped: number;
}

const H = {
  date: /\b(date|posted|booking|created|time)\b/i,
  desc: /\b(description|details|narrative|memo|payee|merchant|name|reference|particulars|transaction)\b/i,
  amount: /\b(net|amount|value|total)\b/i,
  debit: /\b(debit|withdrawal|withdrawals|paid out|money out|out)\b/i,
  credit: /\b(credit|deposit|deposits|paid in|money in|in)\b/i,
  balance: /\bbalance\b/i,
  currency: /\bcurrency\b/i,
};

/** Read a bank or payment export (CSV or sheet rows) into transactions. Throws with a clear message when it can't. */
export function readTransactions(rows: Cell[][]): ReadResult {
  const text = (c: Cell) => (c instanceof Date ? "" : String(c ?? "").trim());
  // the header: the first of the first 10 rows that names a date and an amount (or debit/credit) column
  let hi = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i].map(text);
    if (r.some((c) => H.date.test(c)) && r.some((c) => H.amount.test(c) || H.debit.test(c) || H.credit.test(c))) { hi = i; break; }
  }
  if (hi < 0) throw new Error("Finance Desk couldn't find the columns. Use a bank or payment export with a header row: Date, Description and Amount (or Debit and Credit).");
  const head = rows[hi].map(text);
  const find = (re: RegExp, not?: number[]) => head.findIndex((h, i) => re.test(h) && !not?.includes(i));
  const di = find(H.date);
  // prefer "Net" (payment exports: after fees), then "Amount"
  let ai = head.findIndex((h) => /^net$/i.test(h));
  if (ai < 0) ai = find(H.amount, [di]);
  const dbi = ai < 0 ? find(H.debit, [di]) : -1;
  const cri = ai < 0 ? find(H.credit, [di, dbi]) : -1;
  const bi = find(H.balance, [di, ai, dbi, cri]);
  let si = find(H.desc, [di, ai, dbi, cri, bi]);
  const ci = find(H.currency);
  if (ai < 0 && (dbi < 0 || cri < 0)) throw new Error("Finance Desk found the dates but no amounts. Name the column Amount, or Debit and Credit.");
  const body = rows.slice(hi + 1).filter((r) => r.some((c) => text(c)));
  if (body.length > FINANCE_LIMITS.maxRows) throw new Error(`That file has ${body.length.toLocaleString("en-US")} transactions. Finance Desk reads up to ${FINANCE_LIMITS.maxRows.toLocaleString("en-US")} at a time: export a shorter period.`);
  if (si < 0) {
    // the longest text column that isn't one of the others
    let best = -1, len = 0;
    for (let i = 0; i < head.length; i++) {
      if ([di, ai, dbi, cri, bi].includes(i)) continue;
      const l = body.slice(0, 30).reduce((s, r) => s + text(r[i]).length, 0);
      if (l > len) { len = l; best = i; }
    }
    si = best;
  }
  // day first or month first: any first part over 12 means day first
  const parts = body.map((r) => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(text(r[di]))).filter(Boolean) as RegExpExecArray[];
  const dmy = parts.some((m) => +m[1] > 12);
  const txns: Txn[] = [];
  let skipped = 0, endBalance: number | null = null, endDate = "";
  const cur = new Map<string, number>();
  body.forEach((r, k) => {
    const date = parseDate(r[di] ?? null, dmy);
    let amount: number | null;
    if (ai >= 0) amount = parseMoney(r[ai] ?? null);
    else {
      const d = parseMoney(r[dbi] ?? null), c = parseMoney(r[cri] ?? null);
      amount = d || c ? (c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0) : null;
    }
    if (!date || amount === null || amount === 0) { skipped++; return; }
    const desc = si >= 0 ? text(r[si]).slice(0, 160) : "";
    const merchant = merchantOf(desc);
    txns.push({ row: k + 1, date, desc, merchant, amount: Math.round(amount * 100) / 100, category: categorize(desc, amount), by: "rule" });
    if (bi >= 0) {
      const b = parseMoney(r[bi] ?? null);
      if (b !== null && date >= endDate) { endBalance = b; endDate = date; }
    }
    if (ci >= 0) { const c = text(r[ci]).toUpperCase().slice(0, 3); if (c) cur.set(c, (cur.get(c) ?? 0) + 1); }
    else if (ai >= 0) { const sym = /[$€£¥₹]/.exec(text(r[ai]))?.[0]; if (sym) cur.set(sym, (cur.get(sym) ?? 0) + 1); }
  });
  if (!txns.length) throw new Error("Finance Desk couldn't read any transactions from that file. Check the Date and Amount columns.");
  txns.sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
  const top = [...cur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
  return {
    txns,
    columns: { date: head[di] || "?", desc: si >= 0 ? head[si] || "?" : "(none)", amount: ai >= 0 ? head[ai] : `${head[dbi]} / ${head[cri]}`, balance: bi >= 0 ? head[bi] : null },
    endBalance,
    currency: currencyCode(top),
    skipped,
  };
}
const currencyCode = (c: string) => ({ $: "USD", "€": "EUR", "£": "GBP", "¥": "JPY", "₹": "INR" })[c] ?? (/^[A-Z]{3}$/.test(c) ? c : "USD");
const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", INR: "₹", CAD: "CA$", AUD: "A$" };
export function money(n: number, currency = "USD", cents = true): string {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${n < 0 ? "-" : ""}${SYMBOL[currency] ?? `${currency} `}${s}`;
}
/** $18.4k, $1.2M */
export function moneyShort(n: number, currency = "USD"): string {
  const a = Math.abs(n), sym = SYMBOL[currency] ?? `${currency} `;
  const v = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${(a / 1e3).toFixed(1)}k` : a >= 1e3 ? `${(a / 1e3).toFixed(2)}k` : a.toFixed(0);
  return `${n < 0 ? "-" : ""}${sym}${v}`;
}

// ---- the books ---------------------------------------------------------------------------------------------

export interface MonthRow {
  month: string; // YYYY-MM
  income: number;
  expenses: number; // positive
  net: number;
  byCat: Record<string, number>; // expenses positive, income positive
}
export interface Subscription {
  merchant: string;
  /** typical amount each time (positive) */
  each: number;
  months: number;
  last: string;
  /** about a year of it */
  yearly: number;
  category: string;
}
export interface Books {
  currency: string;
  txns: Txn[];
  months: MonthRow[];
  income: number;
  expenses: number;
  net: number;
  /** expenses by category over the whole period (positive), largest first */
  spend: { category: string; total: number; share: number }[];
  /** where the money went, by merchant (positive), largest first */
  topMerchants: { merchant: string; total: number; n: number }[];
  subscriptions: Subscription[];
  /** groups of the same charge on the same day */
  duplicates: Txn[][];
  /** charges much bigger than the usual one from the same merchant, or the 3 largest ever */
  unusual: Txn[];
  avgMonthlyIncome: number;
  avgMonthlyExpenses: number;
  endBalance: number | null;
  first: string;
  last: string;
}

/** Recurring, but not something you could cancel like a subscription. */
const NOT_SUBSCRIPTIONS = ["Payroll & contractors", "Rent & utilities", "Taxes", "Cost of goods & supplies"];
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildBooks(txns: Txn[], currency = "USD", endBalance: number | null = null): Books {
  const byMonth = new Map<string, MonthRow>();
  let income = 0, expenses = 0;
  const spend = new Map<string, number>();
  const merch = new Map<string, { total: number; n: number }>();
  for (const t of txns) {
    const m = t.date.slice(0, 7);
    const row = byMonth.get(m) ?? { month: m, income: 0, expenses: 0, net: 0, byCat: {} };
    if (!isNeutral(t.category)) {
      if (t.amount > 0) { row.income += t.amount; income += t.amount; }
      else {
        row.expenses -= t.amount;
        expenses -= t.amount;
        spend.set(t.category, (spend.get(t.category) ?? 0) - t.amount);
        const g = merch.get(t.merchant) ?? { total: 0, n: 0 };
        g.total -= t.amount; g.n++;
        merch.set(t.merchant, g);
      }
      row.byCat[t.category] = r2((row.byCat[t.category] ?? 0) + Math.abs(t.amount));
    }
    byMonth.set(m, row);
  }
  const months = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({ ...r, income: r2(r.income), expenses: r2(r.expenses), net: r2(r.income - r.expenses) }));
  // averages over full months (the first and last month of an export are often partial)
  const full = months.length > 2 ? months.slice(1, -1) : months;
  const avgMonthlyIncome = full.length ? r2(full.reduce((s, m) => s + m.income, 0) / full.length) : 0;
  const avgMonthlyExpenses = full.length ? r2(full.reduce((s, m) => s + m.expenses, 0) / full.length) : 0;
  // subscriptions: the same merchant, money out, in two or more months, about the same amount each time
  const outs = new Map<string, Txn[]>();
  for (const t of txns) if (t.amount < 0 && !isNeutral(t.category)) outs.set(t.merchant, [...(outs.get(t.merchant) ?? []), t]);
  const subscriptions: Subscription[] = [];
  for (const [merchant, list] of outs) {
    // payroll, rent, taxes and stock come back every month too, but they aren't subscriptions you could stop
    if (NOT_SUBSCRIPTIONS.includes(list[list.length - 1].category)) continue;
    const ms = new Set(list.map((t) => t.date.slice(0, 7)));
    if (ms.size < 2 || merchant === "Unknown") continue;
    const amounts = list.map((t) => -t.amount), med = median(amounts);
    // a subscription costs the same each time (a little drift for tax or exchange rates, not ads or supplies that vary)
    const steady = amounts.filter((a) => Math.abs(a - med) <= Math.max(0.5, med * 0.05)).length;
    if (steady < Math.max(2, Math.ceil(list.length * 0.9)) || list.length > ms.size * 2) continue;
    subscriptions.push({ merchant, each: r2(med), months: ms.size, last: list[list.length - 1].date, yearly: r2(med * 12), category: list[list.length - 1].category });
  }
  subscriptions.sort((a, b) => b.yearly - a.yearly);
  // duplicates: same day, same amount, same merchant
  const seen = new Map<string, Txn[]>();
  for (const t of txns) if (t.amount < 0) { const k = `${t.date}|${t.amount}|${t.merchant}`; seen.set(k, [...(seen.get(k) ?? []), t]); }
  const duplicates = [...seen.values()].filter((g) => g.length > 1);
  // unusual: more than 3× the merchant's usual charge (with at least 3 of them), plus the 3 largest charges
  const unusual = new Map<number, Txn>();
  for (const list of outs.values()) {
    if (list.length < 3) continue;
    const med = median(list.map((t) => -t.amount));
    for (const t of list) if (-t.amount > med * 3 && -t.amount - med > 50) unusual.set(t.row, t);
  }
  for (const t of txns.filter((t) => t.amount < 0 && !isNeutral(t.category)).sort((a, b) => a.amount - b.amount).slice(0, 3)) unusual.set(t.row, t);
  const totalSpend = [...spend.values()].reduce((s, v) => s + v, 0) || 1;
  return {
    currency,
    txns,
    months,
    income: r2(income),
    expenses: r2(expenses),
    net: r2(income - expenses),
    spend: [...spend.entries()].map(([category, total]) => ({ category, total: r2(total), share: total / totalSpend })).sort((a, b) => b.total - a.total),
    topMerchants: [...merch.entries()].map(([merchant, g]) => ({ merchant, total: r2(g.total), n: g.n })).sort((a, b) => b.total - a.total).slice(0, 12),
    subscriptions,
    duplicates,
    unusual: [...unusual.values()].sort((a, b) => a.amount - b.amount),
    avgMonthlyIncome,
    avgMonthlyExpenses,
    endBalance,
    first: txns[0]?.date ?? "",
    last: txns[txns.length - 1]?.date ?? "",
  };
}

/** Apply categories: the team's for merchants the rules missed, the visitor's own changes on top. */
export function withCategories(txns: Txn[], team: Record<string, string>, mine: Record<number, string>): Txn[] {
  return txns.map((t) => {
    if (mine[t.row] && CATEGORIES.includes(mine[t.row])) return { ...t, category: mine[t.row], by: "you" as const };
    const c = team[t.merchant];
    if (t.by === "rule" && (t.category === "Other expenses" || t.category === "Other income") && c && CATEGORIES.includes(c)) {
      // the team's category has to fit the direction of the money
      const inc = (INCOME_CATEGORIES as readonly string[]).includes(c);
      if (isNeutral(c) || (inc && t.amount > 0) || (!inc && t.amount < 0)) return { ...t, category: c, by: "team" as const };
    }
    return t;
  });
}

/** Merchants the rules couldn't sort, most frequent first (what Tomas gets: names and directions, no amounts). */
export function unsorted(txns: Txn[]): { name: string; dir: "in" | "out"; n: number }[] {
  const m = new Map<string, { dir: "in" | "out"; n: number }>();
  for (const t of txns) {
    if (t.by !== "rule" || (t.category !== "Other expenses" && t.category !== "Other income") || t.merchant === "Unknown") continue;
    const k = `${t.merchant}|${t.amount > 0 ? "in" : "out"}`;
    const g = m.get(k) ?? { dir: t.amount > 0 ? "in" : "out", n: 0 };
    g.n++;
    m.set(k, g);
  }
  return [...m.entries()].map(([k, g]) => ({ name: k.split("|")[0], ...g })).sort((a, b) => b.n - a.n).slice(0, FINANCE_LIMITS.merchants);
}

// ---- cash flow and budgets ---------------------------------------------------------------------------------

export interface Scenario {
  /** sales up or down, in percent */
  salesPct: number;
  /** costs up or down, in percent */
  costPct: number;
  /** a one-off payment out in a given week (1–13), e.g. new equipment */
  oneOff: number;
  oneOffWeek: number;
  /** the cash you start with (the file's last balance, or what you type) */
  start: number;
}
export interface Forecast {
  weeks: { week: number; inflow: number; outflow: number; balance: number }[];
  /** months of cash left at this burn, null when the business isn't burning cash */
  runway: number | null;
  /** the first week the balance goes below zero, null if it doesn't */
  shortWeek: number | null;
  monthlyNet: number;
}

/** planned: money in and out on known dates (a new hire's pay, a contract's fees), per week, on top of the averages */
export function forecast(b: Books, s: Scenario, planned: { inflow: number; outflow: number; sales?: number | null }[] = []): Forecast {
  const up = 1 + s.salesPct / 100;
  const wkIn = (b.avgMonthlyIncome * 12) / 52 * up;
  const wkOut = (b.avgMonthlyExpenses * 12) / 52 * (1 + s.costPct / 100);
  let bal = s.start;
  let shortWeek: number | null = null;
  const weeks = [];
  let netSum = 0;
  for (let w = 1; w <= FINANCE_LIMITS.weeks; w++) {
    const pl = planned[w - 1] ?? { inflow: 0, outflow: 0 };
    // a week Data Desk forecast: its sales stand in for the usual income (the sales slider moves them too)
    const sales = pl.sales ?? null;
    const inn = sales == null ? wkIn + pl.inflow : sales * up + (pl.inflow - sales);
    const out = wkOut + pl.outflow + (w === s.oneOffWeek ? Math.max(0, s.oneOff) : 0);
    bal += inn - out;
    netSum += inn - (wkOut + pl.outflow);
    if (bal < 0 && shortWeek === null) shortWeek = w;
    weeks.push({ week: w, inflow: r2(inn), outflow: r2(out), balance: r2(bal) });
  }
  // the planned money counts in the month too (a new hire's pay is a real cost); the one-off doesn't
  const monthlyNet = r2(((netSum / FINANCE_LIMITS.weeks) * 52) / 12);
  return { weeks, runway: monthlyNet < 0 ? Math.max(0, Math.round((s.start / -monthlyNet) * 10) / 10) : null, shortWeek, monthlyNet };
}

/** A starting budget per expense category: the average of the full months. */
export function defaultBudget(b: Books): Record<string, number> {
  const full = b.months.length > 2 ? b.months.slice(1, -1) : b.months;
  const out: Record<string, number> = {};
  for (const c of EXPENSE_CATEGORIES) {
    const v = full.reduce((s, m) => s + (m.byCat[c] ?? 0), 0) / (full.length || 1);
    if (v > 0) out[c] = Math.round(v);
  }
  return out;
}
export interface BudgetRow { category: string; budget: number; actual: number; diff: number; over: boolean }
/** This month (the last full month in the file) against the budget. */
export function budgetVsActual(b: Books, budget: Record<string, number>, month = b.months.length > 1 ? b.months[b.months.length - 2].month : b.months[0]?.month): BudgetRow[] {
  const m = b.months.find((x) => x.month === month);
  const cats = [...new Set([...Object.keys(budget), ...Object.keys(m?.byCat ?? {}).filter((c) => (EXPENSE_CATEGORIES as readonly string[]).includes(c))])];
  return cats
    .map((category) => {
      const actual = r2(m?.byCat[category] ?? 0), bud = budget[category] ?? 0;
      return { category, budget: bud, actual, diff: r2(actual - bud), over: actual > bud * 1.05 && actual - bud > 5 };
    })
    .sort((a, b2) => b2.actual - a.actual);
}

// ---- what the team sees -------------------------------------------------------------------------------------

/** The figures for the team, as Markdown: totals, months, categories, merchants (names only), subscriptions. */
export function factsMarkdown(b: Books, f: Forecast | null, budget: BudgetRow[] = []): string {
  const $ = (n: number) => money(n, b.currency, false);
  const lines = [
    `Currency: ${b.currency}. Period: ${b.first} to ${b.last} (${b.months.length} months, ${b.txns.length} transactions).`,
    `Total income ${$(b.income)}, total expenses ${$(b.expenses)}, net ${$(b.net)}. Average full month: income ${$(b.avgMonthlyIncome)}, expenses ${$(b.avgMonthlyExpenses)}.`,
    b.endBalance !== null ? `Balance at the end of the file: ${$(b.endBalance)}.` : "No balance column in the file.",
    "",
    "| Month | Income | Expenses | Net |",
    "|---|---:|---:|---:|",
    ...b.months.slice(-12).map((m) => `| ${m.month} | ${$(m.income)} | ${$(m.expenses)} | ${$(m.net)} |`),
    "",
    "Spending by category (whole period):",
    ...b.spend.slice(0, 11).map((s) => `- ${s.category}: ${$(s.total)} (${Math.round(s.share * 100)}%)`),
    "",
    "Largest merchants by spend:",
    ...b.topMerchants.slice(0, 10).map((m) => `- ${m.merchant}: ${$(m.total)} over ${m.n} payments`),
    "",
    b.subscriptions.length ? `Recurring charges (${b.subscriptions.length}), about ${$(b.subscriptions.reduce((s, x) => s + x.yearly, 0))} a year:` : "No recurring charges found.",
    ...b.subscriptions.slice(0, 12).map((s) => `- ${s.merchant}: ${$(s.each)} a month for ${s.months} months (${s.category})`),
    b.duplicates.length ? `Possible duplicate charges: ${b.duplicates.length} (same day, merchant and amount).` : "No duplicate charges found.",
  ];
  if (f) lines.push("", `Cash flow ahead (13 weeks, at the average month): net ${$(f.monthlyNet)} a month, ending at ${$(f.weeks[f.weeks.length - 1].balance)}. ${f.runway !== null ? `Runway about ${f.runway} months.` : "The business isn't burning cash."}${f.shortWeek ? ` The balance goes below zero in week ${f.shortWeek}.` : ""}`);
  if (budget.length) lines.push("", "Last full month against a budget of the average month:", ...budget.slice(0, 8).map((r) => `- ${r.category}: ${$(r.actual)} vs ${$(r.budget)}${r.over ? " (over)" : ""}`));
  return lines.join("\n").slice(0, FINANCE_LIMITS.maxFacts);
}

// ---- the team's answers ---------------------------------------------------------------------------------------

function jsonOf(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  for (const s of [fenced, text]) {
    if (!s) continue;
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      const v = JSON.parse(s.slice(a, b + 1));
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* the next one */
    }
  }
  return null;
}
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").trim().slice(0, max) : "");

/** Tomas: {"categories": {"Merchant": "Category"}, "notes": "…"} */
export function parseBooks(text: string): { categories: Record<string, string>; notes: string } {
  const j = jsonOf(text);
  const categories: Record<string, string> = {};
  const raw = j?.categories && typeof j.categories === "object" ? (j.categories as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(raw)) {
    const c = str(v, 40);
    if (CATEGORIES.includes(c)) categories[str(k, 60)] = c;
  }
  return { categories, notes: typeof j?.notes === "string" ? j.notes.trim().slice(0, 4000) : "" };
}

export interface Reminder { tone: "friendly" | "firm" | "final"; subject: string; body: string }
/** Leila: {"terms": "…", "reminders": [{tone, subject, body}], "tips": ["…"]} */
export function parseInvoices(text: string): { terms: string; reminders: Reminder[]; tips: string[] } {
  const j = jsonOf(text);
  const tones = ["friendly", "firm", "final"] as const;
  const reminders = (Array.isArray(j?.reminders) ? (j!.reminders as Record<string, unknown>[]) : [])
    .map((r, i) => ({ tone: (tones as readonly string[]).includes(str(r?.tone, 10)) ? (str(r.tone, 10) as Reminder["tone"]) : tones[Math.min(i, 2)], subject: str(r?.subject, 140), body: typeof r?.body === "string" ? r.body.trim().slice(0, 2500) : "" }))
    .filter((r) => r.subject && r.body.length > 20)
    .slice(0, 3);
  const tips = (Array.isArray(j?.tips) ? (j!.tips as unknown[]) : []).map((t) => str(t, 240)).filter(Boolean).slice(0, 6);
  return { terms: typeof j?.terms === "string" ? j.terms.trim().slice(0, 1500) : "", reminders, tips };
}

export interface TaxItem { task: string; why: string }
export interface TaxDeadline { date: string; title: string; note: string }
/** Greta: {"region": "…", "items": [{task, why}], "deadlines": [{date, title, note}]} */
export function parseTax(text: string, today = new Date().toISOString().slice(0, 10)): { region: string; items: TaxItem[]; deadlines: TaxDeadline[] } {
  const j = jsonOf(text);
  const items = (Array.isArray(j?.items) ? (j!.items as Record<string, unknown>[]) : []).map((i) => ({ task: str(i?.task, 200), why: str(i?.why, 300) })).filter((i) => i.task).slice(0, 16);
  const yearOut = new Date(Date.parse(`${today}T00:00:00Z`) + 400 * 86_400_000).toISOString().slice(0, 10);
  const deadlines = (Array.isArray(j?.deadlines) ? (j!.deadlines as Record<string, unknown>[]) : [])
    .map((d) => ({ date: str(d?.date, 10), title: str(d?.title, 120), note: str(d?.note, 300) }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.title && d.date >= today && d.date <= yearOut)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 12);
  return { region: str(j?.region, 60) || "General", items, deadlines };
}

// ---- Ask the books ----------------------------------------------------------------------------------------------

/** What the question means, as a query the browser runs on the real transactions (the team never sees amounts). */
export interface BooksQuery {
  op: "sum" | "count" | "average" | "list" | "largest";
  dir: "in" | "out" | "any";
  category?: string;
  merchant?: string;
  months?: string[];
  /** when the question can't be answered from the books */
  none?: string;
}
export function parseQuery(text: string): BooksQuery | null {
  const j = jsonOf(text);
  if (!j) return null;
  const ops = ["sum", "count", "average", "list", "largest"] as const;
  const op = (ops as readonly string[]).includes(str(j.op, 10)) ? (str(j.op, 10) as BooksQuery["op"]) : "sum";
  const dir = ["in", "out", "any"].includes(str(j.dir, 5)) ? (str(j.dir, 5) as BooksQuery["dir"]) : "out";
  const months = (Array.isArray(j.months) ? (j.months as unknown[]) : []).map((m) => str(m, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m));
  const category = CATEGORIES.includes(str(j.category, 40)) ? str(j.category, 40) : undefined;
  return { op, dir, category, merchant: str(j.merchant, 60) || undefined, months: months.length ? months : undefined, none: str(j.none, 200) || undefined };
}
export function runQuery(txns: Txn[], q: BooksQuery, currency = "USD"): { answer: string; rows: Txn[] } {
  if (q.none) return { answer: q.none, rows: [] };
  const rows = txns.filter(
    (t) =>
      (q.dir === "any" || (q.dir === "in" ? t.amount > 0 : t.amount < 0)) &&
      (!q.category || t.category === q.category) &&
      (!q.merchant || t.merchant.toLowerCase().includes(q.merchant.toLowerCase()) || t.desc.toLowerCase().includes(q.merchant.toLowerCase())) &&
      (!q.months || q.months.includes(t.date.slice(0, 7))),
  );
  const what = [q.category, q.merchant && `"${q.merchant}"`].filter(Boolean).join(", ") || (q.dir === "in" ? "money in" : q.dir === "out" ? "money out" : "transactions");
  const when = q.months ? ` in ${q.months.join(", ")}` : "";
  const total = rows.reduce((s, t) => s + Math.abs(t.amount), 0);
  if (!rows.length) return { answer: `No transactions match ${what}${when}.`, rows: [] };
  switch (q.op) {
    case "count": return { answer: `${rows.length} transaction${rows.length === 1 ? "" : "s"}: ${what}${when}.`, rows };
    case "average": return { answer: `On average ${money(total / rows.length, currency)} each, over ${rows.length} transactions (${what}${when}).`, rows };
    case "largest": {
      const top = [...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 10);
      return { answer: `The largest is ${money(Math.abs(top[0].amount), currency)} (${top[0].merchant}, ${top[0].date}).`, rows: top };
    }
    case "list": return { answer: `${rows.length} transaction${rows.length === 1 ? "" : "s"} (${what}${when}), ${money(total, currency)} in all.`, rows };
    default: return { answer: `${money(total, currency)} ${q.dir === "in" ? "came in" : q.dir === "out" ? "went out" : "in all"}: ${what}${when}, over ${rows.length} transaction${rows.length === 1 ? "" : "s"}.`, rows };
  }
}

// ---- the kit --------------------------------------------------------------------------------------------------

export interface FinanceSection {
  role: FinanceRole;
  who: EmployeeId;
  title: string;
  markdown: string;
}
export interface FinanceKit {
  business: string;
  /** null when no file came with the request (the kit is then written from what the visitor typed) */
  file: { name: string; columns: ReadResult["columns"]; skipped: number } | null;
  currency: string;
  /** the transactions with their categories (kept in the visitor's browser only) */
  txns: Txn[];
  endBalance: number | null;
  /** Tomas's categories for merchants the rules missed */
  teamCats: Record<string, string>;
  sections: FinanceSection[];
  reminders: Reminder[];
  terms: string;
  tax: { region: string; items: TaxItem[]; deadlines: TaxDeadline[] };
  // ---- level 2 (all kept in the visitor's browser) ----
  /** the accounts in the ledger, when more than one file was added */
  accounts?: import("./financeplus").AccountInfo[];
  /** pairs you said aren't transfers ("out>in") */
  notPairs?: string[];
  /** what was read off each receipt photo (the photos themselves stay in the tab) */
  receipts?: import("./financeplus").Receipt[];
  /** invoices published for clients to pay */
  invoices?: import("./financeplus").InvoiceRec[];
  /** month closes, newest first */
  closes?: { month: string; markdown: string; read: string; at: number }[];
  // ---- from other desks (handoffs) ----
  /** money on known dates the cash flow counts: a new hire's pay, a contract's fees, pre-orders expected */
  planned?: import("./handoff").PlannedFlow[];
  /** the handoffs already added to this kit */
  handoffs?: string[];
}

// ---- Markdown for the result -------------------------------------------------------------------------------------

export function booksMarkdown(b: Books, notes = ""): string {
  const $ = (n: number) => money(n, b.currency);
  const lines = [
    `${b.txns.length} transactions from ${b.first} to ${b.last}: **${$(b.income)} in, ${$(b.expenses)} out, ${$(b.net)} net.**`,
    "",
    "| Category | Spent | Share |",
    "|---|---:|---:|",
    ...b.spend.map((s) => `| ${s.category} | ${$(s.total)} | ${Math.round(s.share * 100)}% |`),
  ];
  if (b.subscriptions.length) lines.push("", `**Recurring charges** (about ${$(b.subscriptions.reduce((s, x) => s + x.yearly, 0))} a year):`, "", ...b.subscriptions.map((s) => `- ${s.merchant}: ${$(s.each)} a month (${s.months} months, last on ${s.last})`));
  if (b.duplicates.length) lines.push("", `**Possible duplicates** (${b.duplicates.length}):`, "", ...b.duplicates.slice(0, 8).map((g) => `- ${g[0].date} ${g[0].merchant}: ${$(Math.abs(g[0].amount))} × ${g.length}`));
  if (notes) lines.push("", "**Tomas's notes**", "", notes);
  return lines.join("\n");
}
export function invoicesMarkdown(terms: string, reminders: Reminder[], tips: string[] = []): string {
  const lines: string[] = [];
  if (terms) lines.push("**Payment terms**", "", terms, "");
  for (const r of reminders) lines.push(`**${r.tone[0].toUpperCase()}${r.tone.slice(1)} reminder:** ${r.subject}`, "", r.body.split("\n").map((l) => `> ${l}`).join("\n"), "");
  if (tips.length) lines.push("**Getting paid on time**", "", ...tips.map((t) => `- ${t}`));
  return lines.join("\n").trim();
}
export function taxMarkdown(t: { region: string; items: TaxItem[]; deadlines: TaxDeadline[] }): string {
  const lines = [`Region: **${t.region}**.`, "", ...t.items.map((i) => `- [ ] **${i.task}**: ${i.why}`)];
  if (t.deadlines.length) lines.push("", "| Date | Deadline | Note |", "|---|---|---|", ...t.deadlines.map((d) => `| ${d.date} | ${d.title} | ${d.note} |`));
  lines.push("", "*Preparation, not tax advice: confirm every date and rule with an accountant or the tax office.*");
  return lines.join("\n");
}
