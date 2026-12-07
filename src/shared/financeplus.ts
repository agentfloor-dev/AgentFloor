// Finance Desk level 2: from a finance kit to books an accountant can close. Everything here is worked out
// by code: an invoice's status and how late it is, which reminder is due, which bank line a receipt belongs
// to, transfers between the visitor's own accounts, what changed in a month, and the import files for
// QuickBooks and Xero (with their columns checked). The AI only reads receipt photos and writes Evelyn's
// read of the month; it never changes a number.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { categorize, CATEGORIES, money, withCategories, type Books, type Reminder, type Txn } from "./finance";
import { PAY_SERVICES, payLinkOk } from "./storefront";

export const FIN2 = {
  /** a published invoice stays online this long (updating it starts the clock again) */
  invoiceDays: 120,
  lines: 20,
  /** receipts read in one go (one team task) */
  receiptsPerRead: 6,
  receiptsMax: 60,
  /** longest side of a receipt photo sent to be read */
  receiptSide: 1400,
  /** expenses this big or bigger should have a receipt */
  noReceiptOver: 75,
  accounts: 6,
  transferDays: 4,
  reportsToHide: 3,
  maxFigures: 14_000,
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY_MS = 86_400_000;
export const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** a real calendar day: Date.parse rolls 2026-02-31 over to March, so check it comes back the same */
const realDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const isoDate = z.string().refine(realDay, "Not a date.");

// ---- 1 invoices clients can pay ------------------------------------------------------------------------------

export const invoiceLineSchema = z.object({
  desc: z.string().trim().min(1).max(120),
  qty: z.number().min(0).max(1_000_000),
  price: z.number().min(0).max(100_000_000),
});
export const invoiceDataSchema = z
  .object({
    number: z.string().trim().min(1).max(30),
    from: z.string().trim().min(1).max(80),
    to: z.string().trim().min(1).max(80),
    issued: isoDate,
    due: isoDate,
    currency: z.string().regex(/^[A-Z]{3}$/),
    lines: z.array(invoiceLineSchema).min(1).max(FIN2.lines),
    terms: z.string().trim().max(1500).default(""),
    note: z.string().trim().max(300).default(""),
    /** the owner's own checkout link; we never take payments */
    pay: z
      .string()
      .trim()
      .max(500)
      .default("")
      .refine((s) => !s || payLinkOk(s), { message: `The payment link has to be an https link to ${PAY_SERVICES}.` }),
  })
  .refine((d) => d.due >= d.issued, { message: "The due date can't be before the invoice date.", path: ["due"] })
  .refine((d) => d.lines.some((l) => l.qty * l.price > 0), { message: "Add at least one line with a price.", path: ["lines"] });
export type InvoiceData = z.infer<typeof invoiceDataSchema>;
export type InvoiceLine = z.infer<typeof invoiceLineSchema>;

export const invoiceIdSchema = z.string().regex(/^[0-9a-f]{16}$/);
export const invoiceTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);
export const invoicePublishSchema = z.object({ visitorId: visitorIdSchema, invoice: invoiceDataSchema });
export const invoiceUpdateSchema = z.object({ token: invoiceTokenSchema, invoice: invoiceDataSchema });
export const invoiceOwnerSchema = z.object({ token: invoiceTokenSchema });
export const invoicePaidSchema = z.object({ token: invoiceTokenSchema, paid: z.boolean() });

export const invoiceTotal = (lines: InvoiceLine[]) => r2(lines.reduce((s, l) => s + l.qty * l.price, 0));

/** What the owner's browser learns about a published invoice (times in seconds). */
export interface InvoiceTrack {
  online: boolean;
  hidden: boolean;
  views: number;
  viewedAt: number | null;
  payClickedAt: number | null;
  paidAt: number | null;
  expiresAt: number;
}
export type InvoiceStatus = "draft" | "sent" | "viewed" | "paid" | "late";
export interface InvoiceRec {
  id: string;
  url: string;
  token: string;
  data: InvoiceData;
  /** the client's email, kept in this browser only (for the reminder's To: line) */
  email: string;
  publishedAt: number;
  track: InvoiceTrack | null;
  /** marked paid here before the page knew (or the page has expired) */
  paidLocal?: string;
}

/** sent → viewed → paid, or late (with how many days) when the due date has passed unpaid. */
export function invoiceStatus(due: string, t: { viewedAt: number | null; paidAt: number | null } | null, today: string, paidLocal?: string): { status: InvoiceStatus; daysLate: number } {
  if (t?.paidAt || paidLocal) return { status: "paid", daysLate: 0 };
  const daysLate = Math.max(0, dayNum(today) - dayNum(due));
  if (daysLate > 0) return { status: "late", daysLate };
  return { status: t?.viewedAt ? "viewed" : "sent", daysLate: 0 };
}

/** Leila's three reminders go out a set number of days after the due date. */
export const REMINDER_DAYS: Record<Reminder["tone"], number> = { friendly: 3, firm: 14, final: 30 };
export interface ReminderStep {
  tone: Reminder["tone"];
  date: string;
  /** past: its day has gone; today: send it today; next: the next one coming; later */
  when: "past" | "today" | "next" | "later";
}
export function reminderPlan(due: string, today: string, paid: boolean): ReminderStep[] {
  if (paid) return [];
  let nextSet = false;
  return (Object.keys(REMINDER_DAYS) as Reminder["tone"][]).map((tone) => {
    const date = addDays(due, REMINDER_DAYS[tone]);
    let when: ReminderStep["when"] = date < today ? "past" : date === today ? "today" : "later";
    if (when === "later" && !nextSet) {
      when = "next";
      nextSet = true;
    }
    return { tone, date, when };
  });
}
/** The reminder to send now: today's, or the latest whose day has passed (null before the first one). */
export function reminderDue(plan: ReminderStep[]): ReminderStep | null {
  const today = plan.find((s) => s.when === "today");
  if (today) return today;
  const past = plan.filter((s) => s.when === "past");
  return past[past.length - 1] ?? null;
}

/** Leila's placeholders filled in from the invoice; the page link is added when the email doesn't have it. */
export function fillReminder(r: Pick<Reminder, "subject" | "body">, v: { client: string; number: string; amount: string; due: string; link: string; name: string }): { subject: string; body: string } {
  const fill = (s: string) =>
    s
      .replace(/\[client(?: name)?\]/gi, v.client)
      .replace(/\[invoice(?: number| no\.?| #)?\]/gi, v.number)
      .replace(/\[amount(?: due)?\]/gi, v.amount)
      .replace(/\[due date\]/gi, v.due)
      .replace(/\[(?:payment )?link\]/gi, v.link)
      .replace(/\[your (?:name|business)\]/gi, v.name);
  let body = fill(r.body);
  if (v.link && !body.includes(v.link)) {
    const lines = body.trimEnd().split("\n");
    // above the sign-off when there is one
    const sign = lines.findIndex((l, i) => i >= lines.length - 4 && /^(thanks|thank you|best|regards|kind regards|cheers|sincerely)/i.test(l.trim()));
    const add = ["", `View and pay the invoice: ${v.link}`, ""];
    if (sign > 0) lines.splice(sign, 0, ...add);
    else lines.push(...add);
    body = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return { subject: fill(r.subject), body };
}

// ---- 2 receipts --------------------------------------------------------------------------------------------

export const receiptReadSchema = z.object({
  token: z.string().min(10).max(300),
  currency: z.string().regex(/^[A-Z]{3}$/),
  images: z
    .array(z.string().max(1_000_000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/))
    .min(1)
    .max(FIN2.receiptsPerRead),
});
export interface Receipt {
  id: string;
  name: string;
  /** YYYY-MM-DD, or "" when the photo didn't show one */
  date: string;
  merchant: string;
  total: number;
  currency: string;
  tax: number | null;
  /** false when the photo couldn't be read as a receipt */
  ok: boolean;
}
/** The reader's JSON: {"receipts": [{"i": 1, "date": "YYYY-MM-DD", "merchant": "…", "total": 12.34, "currency": "USD", "tax": 1.02}]} */
export function parseReceipts(text: string, n: number, fallbackCurrency: string): Omit<Receipt, "id" | "name">[] {
  const out: Omit<Receipt, "id" | "name">[] = Array.from({ length: n }, () => ({ date: "", merchant: "", total: 0, currency: fallbackCurrency, tax: null, ok: false }));
  const j = jsonObject(text);
  const list = Array.isArray(j?.receipts) ? (j!.receipts as Record<string, unknown>[]) : [];
  list.forEach((x, k) => {
    const i = typeof x?.i === "number" && x.i >= 1 && x.i <= n ? Math.floor(x.i) - 1 : k;
    if (i >= n) return;
    const total = typeof x.total === "number" ? x.total : typeof x.total === "string" ? Number(String(x.total).replace(/[^\d.-]/g, "")) : NaN;
    const tax = typeof x.tax === "number" && Number.isFinite(x.tax) && x.tax >= 0 ? r2(x.tax) : null;
    const date = typeof x.date === "string" && realDay(x.date) ? x.date : "";
    const cur = typeof x.currency === "string" && /^[A-Z]{3}$/.test(x.currency) ? x.currency : fallbackCurrency;
    const merchant = typeof x.merchant === "string" ? x.merchant.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    const ok = Number.isFinite(total) && total > 0 && total < 10_000_000;
    out[i] = { date, merchant, total: ok ? r2(total) : 0, currency: cur, tax: ok ? tax : null, ok };
  });
  return out;
}

export interface ReceiptMatch {
  receipt: string;
  row: number | null;
  /** exact: same amount within 5 days; close: a tip, a rounding or a few days more, same merchant */
  how: "exact" | "close" | null;
}
const words = (s: string) => new Set(s.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !["the", "and", "inc", "llc", "ltd", "store", "shop", "com"].includes(w)));
const sameMerchant = (a: string, b: string) => {
  const A = words(a);
  for (const w of words(b)) if (A.has(w)) return true;
  return false;
};
/** Each receipt to at most one bank line (money out), each line to at most one receipt; best pairs first. */
export function matchReceipts(receipts: Receipt[], txns: Txn[]): ReceiptMatch[] {
  const outs = txns.filter((t) => t.amount < 0);
  const pairs: { r: number; t: Txn; exact: boolean; score: number }[] = [];
  receipts.forEach((rc, ri) => {
    if (!rc.ok || rc.total <= 0) return;
    for (const t of outs) {
      const amt = -t.amount, diff = Math.abs(amt - rc.total);
      const days = rc.date ? Math.abs(dayNum(t.date) - dayNum(rc.date)) : 999;
      const named = !!rc.merchant && sameMerchant(rc.merchant, `${t.merchant} ${t.desc}`);
      let exact = false, ok = false;
      if (diff <= 0.01 && (days <= 5 || (!rc.date && named))) exact = ok = true;
      // a tip on top (up to 25%), a few cents of rounding, or a card posting late: needs the merchant's name too
      else if (named && days <= 7 && amt >= rc.total - 0.05 && amt <= rc.total * 1.25 + 0.05) ok = true;
      else if (named && diff <= 0.01 && days <= 12) ok = true;
      if (ok) pairs.push({ r: ri, t, exact, score: (exact ? 0 : 1000) + Math.min(days, 99) * 10 + diff + (named ? 0 : 5) });
    }
  });
  pairs.sort((a, b) => a.score - b.score);
  const usedR = new Set<number>(), usedT = new Set<number>();
  const res: ReceiptMatch[] = receipts.map((rc) => ({ receipt: rc.id, row: null, how: null }));
  for (const p of pairs) {
    if (usedR.has(p.r) || usedT.has(p.t.row)) continue;
    usedR.add(p.r);
    usedT.add(p.t.row);
    res[p.r] = { receipt: receipts[p.r].id, row: p.t.row, how: p.exact ? "exact" : "close" };
  }
  return res;
}

/** Costs that usually need a receipt: money out, the size the threshold says, not transfers, refunds, taxes, payroll or bank fees. */
const NO_RECEIPT_NEEDED = ["Transfers", "Refunds", "Taxes", "Payroll & contractors", "Bank & payment fees"];
export function missingReceipts(txns: Txn[], matched: Set<number>, over: number = FIN2.noReceiptOver, month?: string): Txn[] {
  return txns
    .filter((t) => t.amount <= -over && !NO_RECEIPT_NEEDED.includes(t.category) && !matched.has(t.row) && (!month || t.date.startsWith(month)))
    .sort((a, b) => a.amount - b.amount);
}

// ---- 4 several accounts and the transfers between them ----------------------------------------------------------

export interface AccountInfo {
  name: string;
  file: string;
  n: number;
  first: string;
  last: string;
  endBalance: number | null;
  currency: string;
  /** added to each row number, so every line keeps its own number across files */
  base: number;
}
export const ACCOUNT_BASE = 100_000;

/** Transactions from another account's file, numbered after the others and tagged with the account. */
export function tagAccount(txns: Txn[], account: string, base: number): Txn[] {
  return txns.map((t) => ({ ...t, row: base + t.row, account }));
}

export interface Transfer {
  out: number;
  in: number;
  amount: number;
  from: string;
  to: string;
  date: string;
  /** sure: one side says it's a transfer; likely: same amount within two days, nothing else to go on */
  sure: boolean;
}
const TRANSFER_WORDS = /\b(transfer|xfer|trf|tfr|to sav|from sav|to chk|from chk|savings|checking|own account|internal|sweep|move money|between accounts)\b/i;
/** Money that left one of the visitor's accounts and arrived in another: same amount, a few days apart. */
export function findTransfers(txns: Txn[], notPairs: string[] = [], days: number = FIN2.transferDays): Transfer[] {
  const no = new Set(notPairs);
  const ins = txns.filter((t) => t.amount > 0 && t.category !== "Refunds");
  const used = new Set<number>();
  const found: Transfer[] = [];
  const outs = txns.filter((t) => t.amount < 0 && t.category !== "Refunds").sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
  for (const o of outs) {
    const amount = -o.amount;
    let best: Txn | null = null, bestDays = 99, bestSure = false;
    for (const i of ins) {
      if (used.has(i.row) || (i.account ?? "") === (o.account ?? "") || Math.abs(i.amount - amount) > 0.005 || no.has(pairKey(o.row, i.row))) continue;
      const d = Math.abs(dayNum(i.date) - dayNum(o.date));
      if (d > days) continue;
      const sure = o.category === "Transfers" || i.category === "Transfers" || TRANSFER_WORDS.test(o.desc) || TRANSFER_WORDS.test(i.desc);
      // without a word that says so, only the same amount within two days, and not small change
      if (!sure && (d > 2 || amount < 20)) continue;
      if (!best || (sure && !bestSure) || (sure === bestSure && d < bestDays)) { best = i; bestDays = d; bestSure = sure; }
    }
    if (best) {
      used.add(best.row);
      found.push({ out: o.row, in: best.row, amount: r2(amount), from: o.account ?? "", to: best.account ?? "", date: o.date, sure: bestSure });
    }
  }
  return found;
}
export const pairKey = (out: number, inn: number) => `${out}>${inn}`;

/** Both sides of each transfer become "Transfers" (left out of income and expenses), unless you set the line yourself. */
export function applyTransfers(txns: Txn[], transfers: Transfer[]): Txn[] {
  const other = new Map<number, number>();
  for (const t of transfers) { other.set(t.out, t.in); other.set(t.in, t.out); }
  return txns.map((t) => {
    const p = other.get(t.row);
    if (p === undefined) return t.pair !== undefined ? { ...t, pair: undefined } : t;
    return t.by === "you" ? { ...t, pair: p } : { ...t, category: "Transfers", pair: p };
  });
}

/** After adding an account or saying "not a transfer": undo the old pairs (back to the rules' and Tomas's categories) and find them again. */
export function relinkTransfers(txns: Txn[], team: Record<string, string>, notPairs: string[] = []): { txns: Txn[]; transfers: Transfer[] } {
  const reset = txns.map((t) => (t.pair === undefined ? t : t.by === "you" ? { ...t, pair: undefined } : { ...t, category: categorize(t.desc, t.amount), by: "rule" as const, pair: undefined }));
  const base = withCategories(reset, team, {});
  const transfers = findTransfers(base, notPairs);
  return { txns: applyTransfers(base, transfers), transfers };
}
/** The transfers already marked in the ledger. */
export function transfersOf(txns: Txn[]): Transfer[] {
  const byRow = new Map(txns.map((t) => [t.row, t]));
  return txns
    .filter((t) => t.amount < 0 && t.pair !== undefined && byRow.has(t.pair))
    .map((o) => {
      const i = byRow.get(o.pair!)!;
      return { out: o.row, in: i.row, amount: r2(-o.amount), from: o.account ?? "", to: i.account ?? "", date: o.date, sure: TRANSFER_WORDS.test(o.desc) || TRANSFER_WORDS.test(i.desc) };
    });
}

// ---- 5 month close ------------------------------------------------------------------------------------------

export interface CloseRow { category: string; now: number; before: number; diff: number; pct: number | null }
export interface MonthClose {
  month: string;
  prev: string | null;
  /** the file ends before the month does */
  partial: boolean;
  now: { income: number; expenses: number; net: number; n: number };
  before: { income: number; expenses: number; net: number } | null;
  cats: CloseRow[];
  newMerchants: { merchant: string; total: number }[];
  stopped: { merchant: string; each: number }[];
  priceChanges: { merchant: string; before: number; now: number }[];
  unusual: Txn[];
  duplicates: Txn[][];
  transfers: { n: number; amount: number };
  receipts: { matched: number; missing: Txn[] };
  lateInvoices: { number: string; to: string; amount: number; currency: string; daysLate: number }[];
  paidInvoices: number;
}
/** the first day of the month after */
const nextMonth = (m: string) => addDays(`${m}-01`, 40).slice(0, 7) + "-01";

export function monthClose(b: Books, month: string, o: { matched?: Set<number>; invoices?: InvoiceRec[]; transfers?: Transfer[] } = {}): MonthClose {
  const idx = b.months.findIndex((m) => m.month === month);
  const cur = b.months[idx];
  const prev = idx > 0 ? b.months[idx - 1] : null;
  const inMonth = b.txns.filter((t) => t.date.startsWith(month));
  const before = b.txns.filter((t) => t.date < `${month}-01`);
  const cats = [...new Set([...Object.keys(cur?.byCat ?? {}), ...Object.keys(prev?.byCat ?? {})])]
    .filter((c) => c !== "Sales & income" && c !== "Other income")
    .map((category) => {
      const now = r2(cur?.byCat[category] ?? 0), was = r2(prev?.byCat[category] ?? 0);
      return { category, now, before: was, diff: r2(now - was), pct: was > 0 ? Math.round(((now - was) / was) * 100) : null };
    })
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
  // merchants paid this month that were never paid before (only when there is a "before" to compare with)
  const seen = new Set(before.filter((t) => t.amount < 0).map((t) => t.merchant));
  const fresh = new Map<string, number>();
  if (before.length) for (const t of inMonth) if (t.amount < 0 && t.category !== "Transfers" && !seen.has(t.merchant) && t.merchant !== "Unknown") fresh.set(t.merchant, (fresh.get(t.merchant) ?? 0) - t.amount);
  // recurring charges: the ones that stopped, and the ones whose price changed since last month
  const stopped: MonthClose["stopped"] = [], priceChanges: MonthClose["priceChanges"] = [];
  if (prev) {
    for (const s of b.subscriptions) {
      const was = b.txns.filter((t) => t.merchant === s.merchant && t.amount < 0 && t.date.startsWith(prev.month));
      const now = inMonth.filter((t) => t.merchant === s.merchant && t.amount < 0);
      if (was.length && !now.length && nextMonth(month) <= addDays(b.last, 1)) stopped.push({ merchant: s.merchant, each: s.each });
      if (was.length && now.length) {
        const a = r2(-was[was.length - 1].amount), z2 = r2(-now[now.length - 1].amount);
        if (Math.abs(z2 - a) >= 0.5) priceChanges.push({ merchant: s.merchant, before: a, now: z2 });
      }
    }
  }
  const tr = (o.transfers ?? []).filter((t) => t.date.startsWith(month));
  const matched = o.matched ?? new Set<number>();
  const monthEnd = addDays(nextMonth(month), -1);
  const late: MonthClose["lateInvoices"] = [];
  let paidInvoices = 0;
  for (const inv of o.invoices ?? []) {
    const paidAt = inv.track?.paidAt ? new Date(inv.track.paidAt * 1000).toISOString().slice(0, 10) : inv.paidLocal;
    if (paidAt && paidAt.startsWith(month)) paidInvoices++;
    if (paidAt && paidAt <= monthEnd) continue;
    if (inv.data.issued > monthEnd) continue;
    const st = invoiceStatus(inv.data.due, null, monthEnd);
    if (st.status === "late") late.push({ number: inv.data.number, to: inv.data.to, amount: invoiceTotal(inv.data.lines), currency: inv.data.currency, daysLate: st.daysLate });
  }
  return {
    month,
    prev: prev?.month ?? null,
    partial: b.last < monthEnd,
    now: { income: cur?.income ?? 0, expenses: cur?.expenses ?? 0, net: cur?.net ?? 0, n: inMonth.length },
    before: prev ? { income: prev.income, expenses: prev.expenses, net: prev.net } : null,
    cats,
    newMerchants: [...fresh.entries()].map(([merchant, total]) => ({ merchant, total: r2(total) })).sort((x, y) => y.total - x.total).slice(0, 10),
    stopped,
    priceChanges,
    unusual: b.unusual.filter((t) => t.date.startsWith(month)),
    duplicates: b.duplicates.filter((g) => g[0].date.startsWith(month)),
    transfers: { n: tr.length, amount: r2(tr.reduce((s, t) => s + t.amount, 0)) },
    receipts: { matched: inMonth.filter((t) => matched.has(t.row)).length, missing: missingReceipts(inMonth, matched) },
    lateInvoices: late.sort((x, y) => y.daysLate - x.daysLate),
    paidInvoices,
  };
}

const pctText = (p: number | null) => (p === null ? "new" : `${p > 0 ? "+" : ""}${p}%`);
const signed = (n: number, cur: string) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${money(Math.abs(n), cur, false)}`;

/** The month's figures for Evelyn (and the PDF): what changed, worked out above. */
export function closeFacts(c: MonthClose, currency: string): string {
  const $ = (n: number) => money(n, currency, false);
  const L = [
    `Month: ${c.month}${c.partial ? " (the file ends before the month does: figures so far)" : ""}. ${c.now.n} transactions.`,
    `Income ${$(c.now.income)}, expenses ${$(c.now.expenses)}, net ${$(c.now.net)}.`,
  ];
  if (c.before && c.prev) L.push(`Last month (${c.prev}): income ${$(c.before.income)}, expenses ${$(c.before.expenses)}, net ${$(c.before.net)}. Change: income ${signed(c.now.income - c.before.income, currency)}, expenses ${signed(c.now.expenses - c.before.expenses, currency)}, net ${signed(c.now.net - c.before.net, currency)}.`);
  else L.push("No month before it in the file to compare with.");
  if (c.cats.length) L.push("", "Spending by category, this month vs last:", ...c.cats.slice(0, 10).map((r) => `- ${r.category}: ${$(r.now)} vs ${$(r.before)} (${signed(r.diff, currency)}, ${pctText(r.pct)})`));
  if (c.newMerchants.length) L.push("", "Paid for the first time this month:", ...c.newMerchants.map((m) => `- ${m.merchant}: ${$(m.total)}`));
  if (c.priceChanges.length) L.push("", "Recurring charges that changed price:", ...c.priceChanges.map((p) => `- ${p.merchant}: ${$(p.before)} to ${$(p.now)}`));
  if (c.stopped.length) L.push("", "Recurring charges that didn't come this month:", ...c.stopped.map((s) => `- ${s.merchant} (${$(s.each)} a month)`));
  if (c.unusual.length) L.push("", `Unusual charges: ${c.unusual.map((t) => `${t.merchant} ${$(-t.amount)} on ${t.date}`).join("; ")}.`);
  if (c.duplicates.length) L.push(`Possible duplicate charges: ${c.duplicates.length}.`);
  if (c.transfers.n) L.push(`Transfers between your own accounts: ${c.transfers.n}, ${$(c.transfers.amount)} moved (left out of income and expenses).`);
  L.push(`Receipts matched to bank lines: ${c.receipts.matched}. Expenses of ${$(FIN2.noReceiptOver)} or more with no receipt: ${c.receipts.missing.length}${c.receipts.missing.length ? ` (${c.receipts.missing.slice(0, 6).map((t) => `${t.merchant} ${$(-t.amount)}`).join(", ")})` : ""}.`);
  if (c.lateInvoices.length) L.push(`Unpaid invoices late at the month's end: ${c.lateInvoices.map((i) => `${i.number} to ${i.to}, ${money(i.amount, i.currency, false)}, ${i.daysLate} days late`).join("; ")}.`);
  if (c.paidInvoices) L.push(`Invoices paid this month: ${c.paidInvoices}.`);
  return L.join("\n").slice(0, FIN2.maxFigures);
}

/** The close as Markdown for the result: the figures as tables, then Evelyn's read. */
export function closeMarkdown(c: MonthClose, currency: string, read = ""): string {
  const $ = (n: number) => money(n, currency, false);
  const L = [`## Month close: ${c.month}`, ""];
  if (c.partial) L.push("*The file ends before the month does: these are the figures so far.*", "");
  L.push("| | This month | Last month | Change |", "|---|---:|---:|---:|");
  for (const [k, now, was] of [["Income", c.now.income, c.before?.income], ["Expenses", c.now.expenses, c.before?.expenses], ["Net", c.now.net, c.before?.net]] as const) L.push(`| ${k} | ${$(now)} | ${was === undefined ? "–" : $(was)} | ${was === undefined ? "–" : signed(now - was, currency)} |`);
  if (c.cats.length) L.push("", "| Category | This month | Last month | Change |", "|---|---:|---:|---:|", ...c.cats.slice(0, 10).map((r) => `| ${r.category} | ${$(r.now)} | ${$(r.before)} | ${signed(r.diff, currency)} (${pctText(r.pct)}) |`));
  const notes = [
    ...c.newMerchants.slice(0, 5).map((m) => `New: **${m.merchant}** (${$(m.total)})`),
    ...c.priceChanges.map((p) => `Price change: **${p.merchant}** ${$(p.before)} → ${$(p.now)}`),
    ...c.stopped.map((s) => `Didn't come: **${s.merchant}** (${$(s.each)} a month)`),
    ...c.duplicates.map((g) => `Possible duplicate: **${g[0].merchant}** ${$(-g[0].amount)} × ${g.length} on ${g[0].date}`),
    c.transfers.n ? `${c.transfers.n} transfers between your accounts (${$(c.transfers.amount)}), not counted as income or expenses` : "",
    `${c.receipts.matched} receipts matched; ${c.receipts.missing.length} expenses of ${$(FIN2.noReceiptOver)}+ without one`,
    ...c.lateInvoices.map((i) => `Late: invoice **${i.number}** to ${i.to}, ${money(i.amount, i.currency, false)}, ${i.daysLate} days`),
  ].filter(Boolean);
  if (notes.length) L.push("", "**What changed**", "", ...notes.map((n) => `- ${n}`));
  if (read.trim()) L.push("", read.trim());
  return L.join("\n");
}

/** A calendar file that reminds the owner to close the month, every month on the given day. */
export function monthlyCloseIcs(day: number, url: string, start: string, stamp = new Date()): string {
  const d = Math.min(28, Math.max(1, Math.round(day)));
  const first = `${start.slice(0, 7)}-${String(d).padStart(2, "0")}`;
  const begin = first > start ? first : `${addDays(`${start.slice(0, 7)}-01`, 40).slice(0, 7)}-${String(d).padStart(2, "0")}`;
  const ts = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const ymd = begin.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AgentFloor//Finance Desk//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:month-close-${d}@agentfloor.works`,
    `DTSTAMP:${ts}`,
    `DTSTART;VALUE=DATE:${ymd}`,
    `DTEND;VALUE=DATE:${addDays(begin, 1).replace(/-/g, "")}`,
    `RRULE:FREQ=MONTHLY;BYMONTHDAY=${d}`,
    "SUMMARY:Close last month with Finance Desk",
    `DESCRIPTION:Export last month from each bank account\\, add your receipts\\, and run the month close: ${url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Close last month with Finance Desk",
    "TRIGGER:PT9H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

// ---- 3 the accountant pack ----------------------------------------------------------------------------------

export type DateFormat = "mdy" | "dmy";
export const fmtDate = (d: string, f: DateFormat) => (f === "mdy" ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` : `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`);
/** A CSV cell: quoted when it needs to be, and a text cell can't start like a spreadsheet formula. */
export function csvCell(v: string | number | null | undefined, text = true): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const amt = (n: number) => n.toFixed(2);
const clean = (s: string) => s.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
const csv = (head: string[], rows: (string | number | null)[][], numeric: number[] = []) =>
  [head.join(","), ...rows.map((r) => r.map((v, i) => csvCell(v, !numeric.includes(i))).join(","))].join("\r\n") + "\r\n";

export const QUICKBOOKS_COLUMNS = ["Date", "Description", "Amount"];
export const XERO_COLUMNS = ["*Date", "*Amount", "Payee", "Description", "Reference"];

/** QuickBooks Online bank upload, three columns: Date, Description, Amount (money out negative). */
export function quickbooksCsv(txns: Txn[], f: DateFormat): string {
  return csv(QUICKBOOKS_COLUMNS, txns.map((t) => [fmtDate(t.date, f), clean(t.desc || t.merchant).slice(0, 100) || t.merchant, amt(t.amount)]), [2]);
}
/** Xero bank statement import: *Date, *Amount, Payee, Description, Reference. */
export function xeroCsv(txns: Txn[], f: DateFormat): string {
  return csv(XERO_COLUMNS, txns.map((t) => [fmtDate(t.date, f), amt(t.amount), t.merchant.slice(0, 60), clean(t.desc).slice(0, 200), `${t.category}`.slice(0, 40)]), [1]);
}

/** A small CSV reader for checking our own files. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export interface ImportCheck { label: string; ok: boolean; detail: string }
/** What QuickBooks or Xero will refuse, checked before the file leaves: the columns, every date, every amount. */
export function checkImportCsv(kind: "quickbooks" | "xero", text: string, f: DateFormat): { ok: boolean; rows: number; checks: ImportCheck[] } {
  const want = kind === "quickbooks" ? QUICKBOOKS_COLUMNS : XERO_COLUMNS;
  const all = readCsv(text);
  const head = all[0] ?? [];
  const body = all.slice(1);
  const di = 0, ai = kind === "quickbooks" ? 2 : 1, si = kind === "quickbooks" ? 1 : 3;
  const dateRe = /^(\d{2})\/(\d{2})\/(\d{4})$/;
  const badDate = body.filter((r) => {
    const m = dateRe.exec(r[di] ?? "");
    if (!m) return true;
    const [mo, d] = f === "mdy" ? [+m[1], +m[2]] : [+m[2], +m[1]];
    const iso = `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return mo < 1 || mo > 12 || d < 1 || d > 31 || Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) || new Date(`${iso}T00:00:00Z`).getUTCDate() !== d;
  }).length;
  const badAmount = body.filter((r) => !/^-?\d+\.\d{2}$/.test(r[ai] ?? "") || Number(r[ai]) === 0).length;
  const badWidth = body.filter((r) => r.length !== want.length).length;
  const emptyText = body.filter((r) => !(r[si] ?? "").trim() && !(kind === "xero" && (r[2] ?? "").trim())).length;
  const formula = body.filter((r) => r.some((c, i) => i !== ai && /^[=+\-@]/.test(c))).length;
  const checks: ImportCheck[] = [
    { label: "Columns", ok: head.length === want.length && want.every((w, i) => head[i] === w), detail: want.join(", ") },
    { label: "Rows", ok: body.length > 0 && badWidth === 0, detail: badWidth ? `${badWidth} rows with the wrong number of columns` : `${body.length} transactions, each with ${want.length} columns` },
    { label: "Dates", ok: badDate === 0, detail: badDate ? `${badDate} dates aren't ${f === "mdy" ? "MM/DD/YYYY" : "DD/MM/YYYY"}` : `all ${f === "mdy" ? "MM/DD/YYYY" : "DD/MM/YYYY"}` },
    { label: "Amounts", ok: badAmount === 0, detail: badAmount ? `${badAmount} amounts aren't a plain number with 2 decimals` : "plain numbers, 2 decimals, money out negative, no currency signs or thousands separators" },
    { label: "Descriptions", ok: emptyText === 0, detail: emptyText ? `${emptyText} lines without a description` : "every line has one" },
    { label: "Safe to open", ok: formula === 0, detail: formula ? `${formula} cells start like a formula` : "no cell starts like a spreadsheet formula" },
  ];
  return { ok: checks.every((c) => c.ok), rows: body.length, checks };
}

export function ledgerCsv(txns: Txn[], currency: string, receiptOf: Map<number, string> = new Map()): string {
  return csv(
    ["Date", "Account", "Description", "Merchant", "Category", "Amount", "Currency", "Receipt", "Transfer pair"],
    txns.map((t) => [t.date, t.account ?? "", clean(t.desc), t.merchant, t.category, amt(t.amount), currency, receiptOf.get(t.row) ?? "", t.pair !== undefined ? `#${t.pair}` : ""]),
    [5],
  );
}
export function pnlCsv(b: Books): string {
  const cats = [...new Set(b.months.flatMap((m) => Object.keys(m.byCat)))].filter((c) => CATEGORIES.includes(c));
  return csv(
    ["Month", "Income", "Expenses", "Net", ...cats],
    b.months.map((m) => [m.month, amt(m.income), amt(m.expenses), amt(m.net), ...cats.map((c) => amt(m.byCat[c] ?? 0))]),
    [1, 2, 3, ...cats.map((_, i) => 4 + i)],
  );
}
export function receiptsCsv(receipts: Receipt[], matches: ReceiptMatch[], txns: Txn[], file: (r: Receipt) => string): string {
  const byRow = new Map(txns.map((t) => [t.row, t]));
  return csv(
    ["File", "Date", "Merchant", "Total", "Tax", "Currency", "Matched bank line", "Bank date", "Bank amount", "Match"],
    receipts.map((r, i) => {
      const m = matches[i], t = m?.row != null ? byRow.get(m.row) : undefined;
      return [file(r), r.date, r.merchant, r.ok ? amt(r.total) : "", r.tax !== null ? amt(r.tax) : "", r.currency, t ? clean(t.desc || t.merchant) : "", t?.date ?? "", t ? amt(t.amount) : "", m?.how ?? (r.ok ? "no match" : "couldn't read")];
    }),
    [3, 4, 8],
  );
}
export function missingCsv(list: Txn[]): string {
  return csv(["Date", "Account", "Merchant", "Description", "Category", "Amount"], list.map((t) => [t.date, t.account ?? "", t.merchant, clean(t.desc), t.category, amt(t.amount)]), [5]);
}
export function transfersCsv(list: Transfer[], txns: Txn[]): string {
  const byRow = new Map(txns.map((t) => [t.row, t]));
  return csv(
    ["Date out", "From account", "Date in", "To account", "Amount", "Certainty"],
    list.map((t) => [byRow.get(t.out)?.date ?? t.date, t.from || "main", byRow.get(t.in)?.date ?? "", t.to || "main", amt(t.amount), t.sure ? "says transfer" : "same amount, 2 days"]),
    [4],
  );
}

// ---- the AI's answers ------------------------------------------------------------------------------------------

function jsonObject(text: string): Record<string, unknown> | null {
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

export const closeReadSchema = z.object({
  token: z.string().min(10).max(300),
  business: z.string().trim().max(200).default(""),
  figures: z.string().min(20).max(FIN2.maxFigures),
  brief: z.string().max(6000).default(""),
});
