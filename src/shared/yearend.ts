// Close the year with the whole office: Finance Desk puts the year's money on one page and closes the last whole
// month (Evelyn), Data Desk puts every month's sales side by side with the best, the slowest and the quarter ahead
// (Marlow), Legal Desk lists what renews or ends next year with the last day to say no (Naomi), Podcast Studio makes
// a year-in-review episode from those figures (Quinn), and Events Desk plans a night to close the year (Sloane).
// Every figure here is worked out in code, in the browser, from the kits already in it.
import { buildBooks, type Txn } from "./finance";
import type { Level2 } from "./datadesk2";
import type { Unit } from "./datadesk";
import type { ContractDoc } from "./legal";
import { addDays, dayNum, dueList, type Due } from "./legalplus";
import { toCsv } from "./floor5";

export const YEAR_END = { keep: 6, categories: 6, reportChars: 12_000 } as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const lastOf = (ym: string) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
export const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
const usd = (n: number, cur = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: cur, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${cur} ${n.toFixed(2)}`;
  }
};

// ---- Finance Desk: the year's money on one page ------------------------------------------------------------------

export interface YearMoney {
  year: number;
  currency: string;
  /** the months of the year in the books, oldest first */
  months: { month: string; income: number; expenses: number; net: number; whole: boolean }[];
  income: number;
  expenses: number;
  net: number;
  /** whole months only */
  best: { month: string; net: number } | null;
  worst: { month: string; net: number } | null;
  /** money out by category over the year, largest first */
  spend: { category: string; total: number; share: number }[];
  /** the last whole month, closed */
  closed: { month: string; income: number; expenses: number; net: number; vsPrev: number | null } | null;
  first: string;
  last: string;
}

/** The year's money from the books: transfers and refunds left out, like the rest of Finance Desk. A month counts as
 *  whole when the books run to within three days of its end, or past it. Null when the year isn't in the books. */
export function yearMoney(txns: Txn[], currency: string, year: number): YearMoney | null {
  const inYear = txns.filter((t) => t.date.startsWith(`${year}-`));
  if (!inYear.length) return null;
  const books = buildBooks(inYear, currency);
  const last = books.last;
  const whole = (m: string) => m < last.slice(0, 7) || dayNum(last) >= dayNum(lastOf(m)) - 3;
  const months = books.months.map((m) => ({ month: m.month, income: m.income, expenses: m.expenses, net: m.net, whole: whole(m.month) }));
  const full = months.filter((m) => m.whole);
  const by = (f: (a: (typeof months)[number], b: (typeof months)[number]) => number) => (full.length ? full.slice().sort(f)[0] : null);
  const best = by((a, b) => b.net - a.net || a.month.localeCompare(b.month));
  const worst = by((a, b) => a.net - b.net || a.month.localeCompare(b.month));
  const c = full[full.length - 1] ?? null;
  const prev = c ? full[full.length - 2] ?? null : null;
  return {
    year,
    currency,
    months,
    income: books.income,
    expenses: books.expenses,
    net: books.net,
    best: best && { month: best.month, net: best.net },
    worst: worst && full.length > 1 ? { month: worst.month, net: worst.net } : null,
    spend: books.spend.slice(0, YEAR_END.categories),
    closed: c && { month: c.month, income: c.income, expenses: c.expenses, net: c.net, vsPrev: prev ? r2(c.net - prev.net) : null },
    first: books.first,
    last,
  };
}

// ---- Data Desk: the year in numbers ------------------------------------------------------------------------------

export interface YearNumbers {
  year: number;
  measure: string | null;
  unit: Unit;
  symbol: string;
  months: { month: string; total: number; rows: number; whole: boolean }[];
  total: number;
  /** whole months only */
  best: { month: string; total: number } | null;
  slowest: { month: string; total: number } | null;
  /** the first whole month against the last whole month */
  change: { from: string; to: string; pct: number | null } | null;
  /** days far outside the usual for their weekday, this year */
  odd: number;
  /** the next 90 days from the forecast */
  quarter: { total: number; low: number; high: number } | null;
}

/** Every month of the year from a data kit's figures (the same ones Data Desk shows), the best and slowest whole
 *  month, the odd days and the quarter ahead. Null when the kit has no dates in that year. */
export function yearNumbers(l2: Level2, year: number): YearNumbers | null {
  const m = l2.month;
  if (!m) return null;
  const months = m.months.filter((x) => x.month.startsWith(`${year}-`)).map((x) => ({ ...x, whole: x.month <= m.month }));
  if (!months.length) return null;
  const full = months.filter((x) => x.whole);
  const best = full.length ? full.slice().sort((a, b) => b.total - a.total || a.month.localeCompare(b.month))[0] : null;
  const slowest = full.length > 1 ? full.slice().sort((a, b) => a.total - b.total || a.month.localeCompare(b.month))[0] : null;
  const a = full[0], z = full[full.length - 1];
  return {
    year,
    measure: m.measure,
    unit: m.unit,
    symbol: m.symbol,
    months,
    total: r2(months.reduce((s, x) => s + x.total, 0)),
    best: best && { month: best.month, total: best.total },
    slowest: slowest && { month: slowest.month, total: slowest.total },
    change: a && z && a !== z ? { from: a.month, to: z.month, pct: a.total ? Math.round(((z.total - a.total) / Math.abs(a.total)) * 1000) / 10 : null } : null,
    odd: (l2.odd?.days ?? []).filter((d) => d.date.startsWith(`${year}-`)).length,
    quarter: l2.fc ? { total: l2.fc.next90.total, low: l2.fc.next90.low, high: l2.fc.next90.high } : null,
  };
}

// ---- Legal Desk: what renews or ends next year -------------------------------------------------------------------

export interface Renewal {
  file: string;
  title: string;
  date: string;
  what: string;
  note: string;
  kind: "end" | "notice";
}

/** Each contract's end (rolled on when it renews by itself) and the last day to give notice, when they fall in the
 *  year, from the reviews in this browser. Sorted by date. */
export function renewals(docs: ContractDoc[], today: string, year: number): Renewal[] {
  if (!isDay(today)) return [];
  const horizon = dayNum(`${year}-12-31`) - dayNum(today);
  if (horizon < 0) return [];
  const titles = new Map(docs.map((d) => [d.file, d.review?.title || d.file]));
  return dueList(docs, today, horizon)
    .filter((d: Due) => (d.kind === "end" || d.kind === "notice") && d.date.startsWith(`${year}-`))
    .map((d) => ({ file: d.file, title: titles.get(d.file) ?? d.file, date: d.date, what: d.what, note: d.note, kind: d.kind as "end" | "notice" }));
}

// ---- the report the episode is made from, and the files ----------------------------------------------------------

const fmtN = (v: number, unit: Unit, symbol: string) => (unit === "money" ? `${symbol || "$"}${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : unit === "pct" ? `${v}%` : v.toLocaleString("en-US"));

/** The year in one document: what Podcast Studio makes the episode from. Figures only, no customer and no party to
 *  a contract named. */
export function yearReport(o: { business: string; year: number; money: YearMoney | null; numbers: YearNumbers | null; renew: Renewal[] }): string {
  const out: string[] = [`# ${o.business}: ${o.year} in review`, `*Worked out in code from ${o.business}'s own books and figures. Nothing here is estimated by AI.*`];
  const mo = o.money;
  if (mo) {
    out.push(
      `## The money (Finance Desk)`,
      `From ${mo.first} to ${mo.last}: ${usd(mo.income, mo.currency)} in, ${usd(mo.expenses, mo.currency)} out, ${usd(mo.net, mo.currency)} left (transfers and refunds left out).`,
      `| Month | In | Out | Left |\n|---|---|---|---|\n${mo.months.map((m) => `| ${monthName(m.month)}${m.whole ? "" : " (so far)"} | ${usd(m.income, mo.currency)} | ${usd(m.expenses, mo.currency)} | ${usd(m.net, mo.currency)} |`).join("\n")}`,
    );
    if (mo.best) out.push(`- Best month: ${monthName(mo.best.month)}, ${usd(mo.best.net, mo.currency)} left.`);
    if (mo.worst) out.push(`- Hardest month: ${monthName(mo.worst.month)}, ${usd(mo.worst.net, mo.currency)} left.`);
    if (mo.spend.length) out.push(`- Where the money went: ${mo.spend.slice(0, 4).map((s) => `${s.category} ${usd(s.total, mo.currency)} (${Math.round(s.share * 100)}%)`).join(", ")}.`);
    if (mo.closed) out.push(`- The last whole month, ${monthName(mo.closed.month)}, closed at ${usd(mo.closed.net, mo.currency)} left${mo.closed.vsPrev != null ? `, ${mo.closed.vsPrev >= 0 ? "up" : "down"} ${usd(Math.abs(mo.closed.vsPrev), mo.currency)} on the month before` : ""}.`);
  }
  const nu = o.numbers;
  if (nu) {
    const f = (v: number) => fmtN(v, nu.unit, nu.symbol);
    out.push(
      `## The year in numbers (Data Desk)`,
      `${nu.measure ?? "Rows"} by month, ${f(nu.total)} in all:`,
      `| Month | ${nu.measure ?? "Total"} |\n|---|---|\n${nu.months.map((m) => `| ${monthName(m.month)}${m.whole ? "" : " (so far)"} | ${f(m.total)} |`).join("\n")}`,
    );
    if (nu.best) out.push(`- Best month: ${monthName(nu.best.month)}, ${f(nu.best.total)}.`);
    if (nu.slowest) out.push(`- Slowest month: ${monthName(nu.slowest.month)}, ${f(nu.slowest.total)}.`);
    if (nu.change && nu.change.pct != null) out.push(`- From ${monthName(nu.change.from)} to ${monthName(nu.change.to)}: ${nu.change.pct > 0 ? "+" : ""}${nu.change.pct}%.`);
    if (nu.odd) out.push(`- ${nu.odd} day${nu.odd === 1 ? "" : "s"} far outside the usual for their weekday.`);
    if (nu.quarter) out.push(`- The next 90 days, forecast: ${f(nu.quarter.total)} (likely between ${f(nu.quarter.low)} and ${f(nu.quarter.high)}).`);
  }
  if (o.renew.length) {
    const notices = o.renew.filter((r) => r.kind === "notice");
    out.push(`## Next year's contracts (Legal Desk)`, `${new Set(o.renew.map((r) => r.file)).size} contract${new Set(o.renew.map((r) => r.file)).size === 1 ? "" : "s"} renew or end in ${o.year + 1}.${notices.length ? ` The first last day to say no is ${notices[0].date}.` : ""}`);
  }
  return out.join("\n\n").slice(0, YEAR_END.reportChars);
}

export const moneyCsv = (m: YearMoney) => toCsv([["month", "money_in", "money_out", "left", "whole_month"], ...m.months.map((x) => [x.month, x.income, x.expenses, x.net, x.whole ? "yes" : "so far"])]);
export const numbersCsv = (n: YearNumbers) => toCsv([["month", (n.measure ?? "total").toLowerCase().replace(/[^a-z0-9]+/g, "_"), "rows", "whole_month"], ...n.months.map((x) => [x.month, x.total, x.rows, x.whole ? "yes" : "so far"])]);
export const renewalsCsv = (r: Renewal[]) => toCsv([["date", "what", "contract", "file", "note"], ...r.map((x) => [x.date, x.what, x.title, x.file, x.note])]);

/** The task Podcast Studio gets, with the report as its file. */
export function episodeTask(business: string, year: number): string {
  return `A year-in-review episode for ${business}: ${year} in numbers. What the year's money and sales say, the best and the hardest months, what changed, and what to watch next year. Every number comes from the year's report in the file: say where each one comes from, round nothing up and add no number that isn't there. No customer is named.`;
}
/** The task Events Desk gets. */
export function nightTask(business: string, year: number, date: string, guests: number): string {
  const when = isDay(date) ? new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "an evening at the end of the year";
  return `A small evening to close ${year} for ${business}, on ${when}, 6 to 8 pm: thank the team and the people who helped this year, look back on the year in a few minutes, and raise a glass to ${year + 1}. About ${guests} guests, a modest budget.`;
}

/** The night's date to start from: the 30th of December, or a week from today when that's already gone. */
export function defaultNight(today: string, year: number): string {
  const d = `${year}-12-30`;
  return isDay(today) && today <= addDays(d, -3) ? d : addDays(today, 7);
}
