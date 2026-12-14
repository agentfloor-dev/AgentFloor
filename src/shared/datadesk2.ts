// Data Desk level 2 (floor 5), all worked out in code in the visitor's browser: joining a second file on one column
// (orders and customers), who comes back (monthly cohorts and the best customers, by a customer column that stays in
// the browser), a 30 and 90-day forecast with a low and a high, the odd days (outside the usual pattern for that
// weekday, with the rows behind them), and the month in figures for the monthly report. The team only ever gets
// the totals from monthFacts(); customers are counted, never named. Shared by browser and tests.
import { BLUE, checkNumbers, clip, dateColumn, fmt, GRID, INK, mainMeasure, MUTED, PALE, profile, xmlEsc, type Column, type Table, type Unit, type Val } from "./datadesk";

export const DATA2_LIMITS = {
  cohorts: 12,
  cohortMonths: 6,
  best: 10,
  /** a forecast needs this many days of history */
  forecastMinDays: 28,
  forecastHistory: 120,
  odd: 8,
  oddMinDays: 21,
  notesChars: 260,
};

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1] ?? ym.slice(5, 7)} ${ym.slice(0, 4)}`;
const shortMonth = (ym: string) => `${(MONTHS[+ym.slice(5, 7) - 1] ?? "").slice(0, 3)} ${ym.slice(2, 4) ? `'${ym.slice(2, 4)}` : ""}`.trim();
const addMonths = (ym: string, k: number) => {
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k;
  return `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, "0")}`;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const norm = (v: Val) => (v == null ? "" : typeof v === "number" ? String(v) : v.replace(/\s+/g, " ").trim().toLowerCase());
const unitOf = (m: Column | null): { unit: Unit; symbol: string } => (m ? (m.money != null ? { unit: "money", symbol: m.money } : { unit: "number", symbol: "" }) : { unit: "count", symbol: "" });

// ---- joining a second file -----------------------------------------------------------------------------------

export interface JoinPick {
  a: string;
  b: string;
  /** share of the first file's rows that find a match */
  matchShare: number;
}

/** The pair of columns most likely to link two files: the most rows matched, a key that's unique in the second file. */
export function suggestJoin(a: Table, b: Table): JoinPick | null {
  let best: (JoinPick & { score: number }) | null = null;
  const aRows = a.rows.slice(0, 3000), bRows = b.rows.slice(0, 5000);
  for (let j = 0; j < b.columns.length; j++) {
    const cb = b.columns[j];
    if (cb.kind === "date" || cb.filled < 2) continue;
    const vals = new Set<string>();
    for (const r of bRows) {
      const k = norm(r[j]);
      if (k) vals.add(k);
    }
    const unique = vals.size / Math.max(1, cb.filled);
    if (unique < 0.6) continue;
    for (let i = 0; i < a.columns.length; i++) {
      const ca = a.columns[i];
      if (ca.kind === "date" || (ca.kind === "number") !== (cb.kind === "number")) continue;
      let hit = 0, filled = 0;
      for (const r of aRows) {
        const k = norm(r[i]);
        if (!k) continue;
        filled++;
        if (vals.has(k)) hit++;
      }
      if (!filled) continue;
      const share = hit / filled;
      if (share < 0.3) continue;
      const score = share + unique * 0.2 + (ca.name.toLowerCase() === cb.name.toLowerCase() ? 0.2 : 0);
      if (!best || score > best.score) best = { a: ca.name, b: cb.name, matchShare: r2(share), score };
    }
  }
  return best ? { a: best.a, b: best.b, matchShare: best.matchShare } : null;
}

export interface JoinReport {
  fileB: string;
  keyA: string;
  keyB: string;
  rowsA: number;
  matched: number;
  unmatched: number;
  rowsB: number;
  /** second-file keys that appear more than once (the first one is used) */
  dupKeysB: number;
  /** second-file rows no first-file row points at */
  unusedB: number;
  added: string[];
}

/** Every row of the first file, with the matching second-file row's columns added (the first match, by the key). */
export function joinTables(a: Table, b: Table, keyA: string, keyB: string, fileB: string): { table: Table; report: JoinReport } | null {
  const ia = a.columns.findIndex((c) => c.name === keyA), ib = b.columns.findIndex((c) => c.name === keyB);
  if (ia < 0 || ib < 0) return null;
  const index = new Map<string, number>();
  let dup = 0;
  b.rows.forEach((r, k) => {
    const key = norm(r[ib]);
    if (!key) return;
    if (index.has(key)) dup++;
    else index.set(key, k);
  });
  const stem = fileB.replace(/\.[a-z0-9]+$/i, "").slice(0, 24) || "file 2";
  const taken = new Set(a.columns.map((c) => c.name.toLowerCase()));
  const bCols = b.columns.map((c, j) => ({ c, j })).filter((x) => x.j !== ib);
  const names = bCols.map(({ c }) => {
    let n = c.name;
    if (taken.has(n.toLowerCase())) n = `${n} (${stem})`;
    taken.add(n.toLowerCase());
    return n;
  });
  const used = new Set<number>();
  let matched = 0;
  const rows: Val[][] = a.rows.map((r) => {
    const k = index.get(norm(r[ia]));
    if (k == null) return [...r, ...bCols.map(() => null)];
    matched++;
    used.add(k);
    const br = b.rows[k];
    return [...r, ...bCols.map(({ j }) => br[j] ?? null)];
  });
  const columns = [
    ...a.columns.map((c, i) => profile(c.name, c.kind, rows.map((r) => r[i]), c.money ?? "-", !!c.pct)),
    ...bCols.map(({ c }, k) => profile(names[k], c.kind, rows.map((r) => r[a.columns.length + k]), c.money ?? "-", !!c.pct)),
  ];
  return {
    table: { columns, rows },
    report: { fileB, keyA, keyB, rowsA: a.rows.length, matched, unmatched: a.rows.length - matched, rowsB: b.rows.length, dupKeysB: dup, unusedB: index.size - used.size, added: names },
  };
}

// ---- who comes back --------------------------------------------------------------------------------------------

const CUSTOMER_HEAD = /(customer|client|buyer|member|user|account|shopper|patron|e-?mail)/i;

/** The column that says who bought: an email or a customer id that repeats across rows. */
export function customerColumn(t: Table): Column | null {
  const ok = (c: Column) => c.kind !== "number" && c.kind !== "date" && c.distinct >= 3 && c.distinct < c.filled && c.filled >= t.rows.length * 0.6;
  return t.columns.find((c) => CUSTOMER_HEAD.test(c.name) && /e-?mail|id\b/i.test(c.name) && ok(c)) ?? t.columns.find((c) => CUSTOMER_HEAD.test(c.name) && ok(c)) ?? null;
}

export interface Cohort {
  month: string;
  size: number;
  /** share of the month's new customers who bought again 1, 2, … months later (null: not that far in the data yet) */
  back: (number | null)[];
}
export interface BestCustomer {
  who: string;
  orders: number;
  total: number | null;
  first: string;
  last: string;
}
export interface Retention {
  customerCol: string;
  dateCol: string;
  measure: string | null;
  unit: Unit;
  symbol: string;
  customers: number;
  /** customers with orders on two or more days */
  returning: number;
  returningPct: number;
  ordersPerCustomer: number;
  /** share of the measure from returning customers */
  returningSharePct: number | null;
  cohorts: Cohort[];
  best: BestCustomer[];
}

export function retention(t: Table, custName?: string, bestN: number = DATA2_LIMITS.best): Retention | null {
  const cc = custName ? t.columns.find((c) => c.name === custName) ?? null : customerColumn(t);
  const dc = dateColumn(t);
  if (!cc || !dc) return null;
  const ic = t.columns.indexOf(cc), id = t.columns.indexOf(dc);
  const mm = mainMeasure(t);
  const im = mm ? t.columns.indexOf(mm) : -1;
  const by = new Map<string, { label: string; days: Set<string>; months: Set<string>; total: number; orders: number; first: string; last: string }>();
  for (const r of t.rows) {
    const k = norm(r[ic]), d = r[id];
    if (!k || typeof d !== "string") continue;
    const g = by.get(k) ?? { label: String(r[ic]).trim(), days: new Set(), months: new Set(), total: 0, orders: 0, first: d, last: d };
    g.days.add(d);
    g.months.add(d.slice(0, 7));
    g.orders++;
    if (im >= 0 && typeof r[im] === "number") g.total += r[im] as number;
    if (d < g.first) g.first = d;
    if (d > g.last) g.last = d;
    by.set(k, g);
  }
  if (by.size < 3) return null;
  const all = [...by.values()];
  const returning = all.filter((g) => g.days.size >= 2);
  const totalAll = all.reduce((a, g) => a + g.total, 0);
  const lastMonth = dc.to!.slice(0, 7);
  // a month the file ends part-way through can't say who came back in it yet
  const partial = dc.to! < isoDay(dayMs(`${addMonths(lastMonth, 1)}-01`) - DAY);
  const firsts = new Map<string, typeof all>();
  for (const g of all) {
    const m = g.first.slice(0, 7);
    firsts.set(m, [...(firsts.get(m) ?? []), g]);
  }
  const cohorts: Cohort[] = [...firsts.keys()]
    .sort()
    .slice(-DATA2_LIMITS.cohorts)
    .map((m) => {
      const gs = firsts.get(m)!;
      const back = Array.from({ length: DATA2_LIMITS.cohortMonths - 1 }, (_, k) => {
        const later = addMonths(m, k + 1);
        if (later > lastMonth || (partial && later === lastMonth)) return null;
        return Math.round((gs.filter((g) => g.months.has(later)).length / gs.length) * 100);
      });
      return { month: m, size: gs.length, back };
    });
  const { unit, symbol } = unitOf(mm);
  const best = all
    .slice()
    .sort((x, y) => (im >= 0 ? y.total - x.total : 0) || y.orders - x.orders || x.label.localeCompare(y.label))
    .slice(0, Math.max(1, Math.min(100, bestN)))
    .map((g) => ({ who: g.label, orders: g.orders, total: im >= 0 ? r2(g.total) : null, first: g.first, last: g.last }));
  return {
    customerCol: cc.name,
    dateCol: dc.name,
    measure: mm?.name ?? null,
    unit,
    symbol,
    customers: all.length,
    returning: returning.length,
    returningPct: Math.round((returning.length / all.length) * 100),
    ordersPerCustomer: r2(all.reduce((a, g) => a + g.orders, 0) / all.length),
    returningSharePct: im >= 0 && totalAll > 0 ? Math.round((returning.reduce((a, g) => a + g.total, 0) / totalAll) * 100) : null,
    cohorts,
    best,
  };
}

// ---- the best customers as a guest list (Data Desk → Events Desk) -----------------------------------------------

export interface Guest {
  who: string;
  /** their email when the file has one (the customer column itself, or an email column on the same rows) */
  email: string | null;
  orders: number;
  total: number | null;
  last: string;
}
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i;
export const isEmail = (v: unknown) => typeof v === "string" && EMAIL.test(v.trim());

/** The best n customers with their email, worked out in the browser. Never sent anywhere: the guest list for a
 *  thank-you night stays in this browser, and the team is only told how many. */
export function guestList(t: Table, n = 20): { guests: Guest[]; customerCol: string; emailCol: string | null; measure: string | null; unit: Unit; symbol: string } | null {
  const r = retention(t, undefined, n);
  if (!r) return null;
  const ic = t.columns.findIndex((c) => c.name === r.customerCol);
  let emailCol: string | null = null;
  const map = new Map<string, string>();
  const own = r.best.filter((b) => isEmail(b.who)).length >= Math.ceil(r.best.length / 2);
  if (own) emailCol = r.customerCol;
  else {
    const ie = t.columns.findIndex((c, i) => i !== ic && /e-?mail/i.test(c.name) && t.rows.some((row) => isEmail(row[i])));
    if (ie >= 0) {
      emailCol = t.columns[ie].name;
      for (const row of t.rows) {
        const k = norm(row[ic]), e = row[ie];
        if (k && isEmail(e) && !map.has(k)) map.set(k, String(e).trim());
      }
    }
  }
  const guests = r.best.map((b) => ({ who: b.who, email: own ? (isEmail(b.who) ? b.who.trim() : null) : map.get(norm(b.who)) ?? null, orders: b.orders, total: b.total, last: b.last }));
  return { guests, customerCol: r.customerCol, emailCol, measure: r.measure, unit: r.unit, symbol: r.symbol };
}

// ---- day by day ------------------------------------------------------------------------------------------------

export interface Daily {
  measure: string | null;
  unit: Unit;
  symbol: string;
  days: { date: string; value: number; rows: number[] }[];
}

/** The main figure for every day from the first date to the last (days with no rows count as 0). */
export function daily(t: Table): Daily | null {
  const dc = dateColumn(t);
  if (!dc?.from || !dc.to) return null;
  const mm = mainMeasure(t);
  const id = t.columns.indexOf(dc), im = mm ? t.columns.indexOf(mm) : -1;
  const n = Math.round((dayMs(dc.to) - dayMs(dc.from)) / DAY) + 1;
  if (n < 2 || n > 3700) return null;
  const days = Array.from({ length: n }, (_, k) => ({ date: isoDay(dayMs(dc.from!) + k * DAY), value: 0, rows: [] as number[] }));
  t.rows.forEach((r, k) => {
    const d = r[id];
    if (typeof d !== "string") return;
    const i = Math.round((dayMs(d) - dayMs(dc.from!)) / DAY);
    if (i < 0 || i >= n) return;
    days[i].value += im >= 0 ? (typeof r[im] === "number" ? (r[im] as number) : 0) : 1;
    days[i].rows.push(k);
  });
  for (const d of days) d.value = r2(d.value);
  return { measure: mm?.name ?? null, ...unitOf(mm), days };
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ---- odd days --------------------------------------------------------------------------------------------------

export interface OddDay {
  date: string;
  weekday: string;
  value: number;
  /** the usual figure for that weekday (the median of the same weekday in the four weeks either side) */
  typical: number;
  /** value ÷ typical */
  ratio: number | null;
  dir: "up" | "down";
  rows: number[];
  /** what stood out in those rows: the category with the biggest share that day, and its usual share */
  standout: { col: string; value: string; share: number; usual: number } | null;
}

/** Days far outside the usual for their weekday nearby (robust: medians, not averages, so one odd day can't hide another). */
export function oddDays(t: Table, d = daily(t)): { days: OddDay[]; checked: number } | null {
  if (!d || d.days.length < DATA2_LIMITS.oddMinDays) return null;
  // the last day may be part-way through: leave it out. Each day is set against the same weekday in the four weeks
  // before and after it (so a growing or shrinking business doesn't make every recent day look odd).
  const hist = d.days.slice(0, -1);
  const near = hist.map((_, i) => {
    const xs: number[] = [];
    for (let k = 1; k <= 4; k++) for (const j of [i - 7 * k, i + 7 * k]) if (j >= 0 && j < hist.length) xs.push(hist[j].value);
    const med = median(xs);
    return { med, mad: median(xs.map((x) => Math.abs(x - med))), n: xs.length };
  });
  const dayMed = median(hist.map((x) => x.value));
  const allMad = median(near.map((x) => x.mad).filter((x) => x > 0)) || median(hist.map((x) => x.value)) * 0.2 || 1;
  const cats = t.columns.map((c, i) => ({ c, i })).filter((x) => x.c.kind === "category" && x.c.distinct >= 2 && x.c.distinct <= 40);
  const mm = mainMeasure(t), im = mm ? t.columns.indexOf(mm) : -1;
  const weight = (r: Val[]) => (im >= 0 ? (typeof r[im] === "number" ? (r[im] as number) : 0) : 1);
  const totalW = t.rows.reduce((a, r) => a + weight(r), 0) || 1;
  const out: (OddDay & { score: number })[] = [];
  hist.forEach((x, i) => {
    const s = near[i];
    if (s.n < 3) return;
    const scale = 1.4826 * Math.max(s.mad, allMad * 0.5);
    const z = (x.value - s.med) / scale;
    // far from the usual by the spread of nearby weeks, or simply almost nothing (or three times as much) on a day
    // that usually counts for something
    const extreme = s.med > 0 && s.med >= dayMed * 0.25 && (x.value <= s.med * 0.15 || x.value >= s.med * 3);
    if (!extreme && (Math.abs(z) < 3.5 || Math.abs(x.value - s.med) < Math.max(s.med * 0.5, 1e-9))) return;
    let standout: OddDay["standout"] = null;
    if (x.rows.length) {
      const dayW = x.rows.reduce((a, k) => a + weight(t.rows[k]), 0) || 1;
      let lift = 0;
      for (const { c, i } of cats) {
        const dayBy = new Map<string, number>(), allBy = new Map<string, number>();
        for (const k of x.rows) { const v = t.rows[k][i]; if (v != null) dayBy.set(String(v), (dayBy.get(String(v)) ?? 0) + weight(t.rows[k])); }
        for (const r of t.rows) { const v = r[i]; if (v != null) allBy.set(String(v), (allBy.get(String(v)) ?? 0) + weight(r)); }
        for (const [v, w] of dayBy) {
          const share = w / dayW, usual = (allBy.get(v) ?? 0) / totalW;
          if (share - usual > lift && share >= 0.3) {
            lift = share - usual;
            standout = { col: c.name, value: v, share: Math.round(share * 100), usual: Math.round(usual * 100) };
          }
        }
      }
      if (lift < 0.15) standout = null;
    }
    out.push({ date: x.date, weekday: DOW[dow(x.date)], value: x.value, typical: r2(s.med), ratio: s.med > 0 ? r1(x.value / s.med) : null, dir: x.value > s.med ? "up" : "down", rows: x.rows, standout, score: Math.max(Math.abs(z), extreme ? 3.5 : 0) });
  });
  return {
    days: out.sort((p, q) => q.score - p.score).slice(0, DATA2_LIMITS.odd).sort((p, q) => p.date.localeCompare(q.date)).map(({ score: _s, ...o }) => o),
    checked: hist.length,
  };
}

// ---- the forecast ----------------------------------------------------------------------------------------------

export interface Forecast {
  measure: string | null;
  unit: Unit;
  symbol: string;
  /** the history it learned from */
  from: string;
  to: string;
  historyDays: number;
  /** the last 30 days as they happened, for comparison */
  last30: number;
  next30: { total: number; low: number; high: number };
  next90: { total: number; low: number; high: number };
  /** each day ahead (90), with an 80% range */
  path: { date: string; value: number; low: number; high: number }[];
  /** the change per day the trend found (before it is eased off) */
  perDay: number;
}

/**
 * A plain forecast: the trend over the last months plus the usual weekday pattern, with the trend eased off the
 * further out it goes, and a range that would have held about 8 days in 10 in the past. Odd days are left out of
 * the fit so one big day doesn't bend it. Part-way last days are left out too.
 */
export function forecast(t: Table, d = daily(t), odd = oddDays(t, d)): Forecast | null {
  if (!d) return null;
  const hist0 = d.days.slice(0, -1).slice(-DATA2_LIMITS.forecastHistory);
  if (hist0.length < DATA2_LIMITS.forecastMinDays || hist0.filter((x) => x.value !== 0).length < DATA2_LIMITS.forecastMinDays / 2) return null;
  const skip = new Set((odd?.days ?? []).map((x) => x.date));
  const hist = hist0.filter((x) => !skip.has(x.date));
  const n0 = dayMs(hist0[0].date);
  const xs = hist.map((x) => (dayMs(x.date) - n0) / DAY), ys = hist.map((x) => x.value);
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  // the weekday pattern: each weekday's average against the overall average
  const eff = Array(7).fill(0), cnt = Array(7).fill(0);
  hist.forEach((x, k) => { eff[dow(x.date)] += ys[k] - mean; cnt[dow(x.date)]++; });
  for (let k = 0; k < 7; k++) eff[k] = cnt[k] ? eff[k] / cnt[k] : 0;
  // the trend, on the figures with the weekday pattern taken out
  const zs = hist.map((x, k) => ys[k] - eff[dow(x.date)]);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, mz = zs.reduce((a, b) => a + b, 0) / zs.length;
  let sxx = 0, sxz = 0;
  xs.forEach((x, k) => { sxx += (x - mx) ** 2; sxz += (x - mx) * (zs[k] - mz); });
  const b = sxx ? sxz / sxx : 0;
  const a = mz - b * mx;
  const res = hist.map((x, k) => ys[k] - (a + b * xs[k] + eff[dow(x.date)]));
  const sigma = Math.sqrt(res.reduce((s, e) => s + e * e, 0) / Math.max(1, res.length - 3));
  const nonNeg = d.days.every((x) => x.value >= 0);
  const lastX = (dayMs(hist0[hist0.length - 1].date) - n0) / DAY;
  const PHI = 0.97;
  const Z = 1.2816;
  let damp = 0;
  const path = Array.from({ length: 90 }, (_, h0) => {
    const h = h0 + 1;
    damp += PHI ** h;
    const date = isoDay(dayMs(hist0[hist0.length - 1].date) + h * DAY);
    let v = a + b * lastX + b * damp + eff[dow(date)];
    if (nonNeg) v = Math.max(0, v);
    const w = Z * sigma * (1 + h / 90);
    return { date, value: r2(v), low: r2(nonNeg ? Math.max(0, v - w) : v - w), high: r2(v + w) };
  });
  const tot = (n: number) => {
    const total = path.slice(0, n).reduce((s, p) => s + p.value, 0);
    const w = Z * sigma * Math.sqrt(n) * (1 + n / 180);
    return { total: r2(total), low: r2(nonNeg ? Math.max(0, total - w) : total - w), high: r2(total + w) };
  };
  // the 30 days before the day the forecast starts (part-way days left out, like the fit)
  const last30 = r2(hist0.slice(-30).reduce((s, x) => s + x.value, 0));
  return { measure: d.measure, unit: d.unit, symbol: d.symbol, from: hist0[0].date, to: hist0[hist0.length - 1].date, historyDays: hist0.length, last30, next30: tot(30), next90: tot(90), path, perDay: r2(b) };
}

// ---- the month in figures --------------------------------------------------------------------------------------

export interface MonthReport {
  month: string;
  label: string;
  prev: string | null;
  measure: string | null;
  unit: Unit;
  symbol: string;
  total: number;
  prevTotal: number | null;
  pct: number | null;
  rows: number;
  prevRows: number | null;
  /** every month in the file, for the chart */
  months: { month: string; total: number; rows: number }[];
  /** the biggest category column: this month against the last, per value */
  by: { col: string; items: { value: string; total: number; prev: number | null; pct: number | null }[] } | null;
  bestDay: { date: string; value: number } | null;
  /** customers new this month, and customers who bought before and came back this month */
  newCustomers: number | null;
  backCustomers: number | null;
}

/** The latest whole month in the file (a month that ends before the last date), against the one before. */
export function monthReport(t: Table, month?: string): MonthReport | null {
  const dc = dateColumn(t);
  if (!dc?.from || !dc.to) return null;
  const mm = mainMeasure(t);
  const id = t.columns.indexOf(dc), im = mm ? t.columns.indexOf(mm) : -1;
  const w = (r: Val[]) => (im >= 0 ? (typeof r[im] === "number" ? (r[im] as number) : 0) : 1);
  const by = new Map<string, { total: number; rows: number }>();
  for (const r of t.rows) {
    const d = r[id];
    if (typeof d !== "string") continue;
    const m = d.slice(0, 7);
    const g = by.get(m) ?? { total: 0, rows: 0 };
    g.total += w(r);
    g.rows++;
    by.set(m, g);
  }
  const months = [...by.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([m, g]) => ({ month: m, total: r2(g.total), rows: g.rows }));
  // whole months: the last date is the month's last day, or later months exist
  const endOf = (ym: string) => isoDay(dayMs(`${addMonths(ym, 1)}-01`) - DAY);
  const whole = months.filter((m) => endOf(m.month) <= dc.to! && `${m.month}-01` >= dc.from!.slice(0, 7) + "-01");
  const pick = month ? months.find((m) => m.month === month) : whole[whole.length - 1];
  if (!pick) return null;
  const prevM = months.find((m) => m.month === addMonths(pick.month, -1)) ?? null;
  const pct = prevM && prevM.total ? r1(((pick.total - prevM.total) / Math.abs(prevM.total)) * 100) : null;
  const { unit, symbol } = unitOf(mm);
  // the category column that splits the month most usefully: the one with the fewest values (2 to 12)
  const cat = t.columns.filter((c) => c.kind === "category" && c.distinct >= 2 && c.distinct <= 12).sort((x, y) => x.distinct - y.distinct)[0] ?? null;
  let byCat: MonthReport["by"] = null;
  if (cat) {
    const ic = t.columns.indexOf(cat);
    const cur = new Map<string, number>(), old = new Map<string, number>();
    for (const r of t.rows) {
      const d = r[id], v = r[ic];
      if (typeof d !== "string" || v == null) continue;
      if (d.startsWith(pick.month)) cur.set(String(v), (cur.get(String(v)) ?? 0) + w(r));
      else if (prevM && d.startsWith(prevM.month)) old.set(String(v), (old.get(String(v)) ?? 0) + w(r));
    }
    byCat = {
      col: cat.name,
      items: [...cur.entries()].sort((x, y) => y[1] - x[1]).map(([value, total]) => {
        const p = prevM ? old.get(value) ?? 0 : null;
        return { value, total: r2(total), prev: p == null ? null : r2(p), pct: p ? r1(((total - p) / Math.abs(p)) * 100) : null };
      }),
    };
  }
  const dd = daily(t);
  const inMonth = (dd?.days ?? []).filter((x) => x.date.startsWith(pick.month));
  const bestDay = inMonth.length ? inMonth.reduce((m, x) => (x.value > m.value ? x : m), inMonth[0]) : null;
  let newCustomers: number | null = null, backCustomers: number | null = null;
  const cc = customerColumn(t);
  if (cc) {
    const ic = t.columns.indexOf(cc);
    const first = new Map<string, string>();
    for (const r of t.rows) {
      const k = norm(r[ic]), d = r[id];
      if (!k || typeof d !== "string") continue;
      if (!first.has(k) || d < first.get(k)!) first.set(k, d);
    }
    const seen = new Set<string>();
    for (const r of t.rows) {
      const k = norm(r[ic]), d = r[id];
      if (k && typeof d === "string" && d.startsWith(pick.month)) seen.add(k);
    }
    newCustomers = [...seen].filter((k) => first.get(k)!.startsWith(pick.month)).length;
    backCustomers = seen.size - newCustomers;
  }
  return {
    month: pick.month,
    label: monthName(pick.month),
    prev: prevM?.month ?? null,
    measure: mm?.name ?? null,
    unit,
    symbol,
    total: pick.total,
    prevTotal: prevM?.total ?? null,
    pct,
    rows: pick.rows,
    prevRows: prevM?.rows ?? null,
    months,
    by: byCat,
    bestDay: bestDay ? { date: bestDay.date, value: bestDay.value } : null,
    newCustomers,
    backCustomers,
  };
}

/** What the team gets for the monthly notes: totals and counts only (no customer is ever named). */
export function monthFacts(m: MonthReport, ret: Retention | null, fc: Forecast | null, odd: OddDay[]): string {
  const f = (v: number) => fmt(v, m.unit, m.symbol);
  const what = m.measure ?? "Rows";
  const lines = [`Month: ${m.label}. ${what} this month: ${f(m.total)} from ${m.rows} rows.`];
  if (m.prevTotal != null && m.prev) lines.push(`${monthName(m.prev)}: ${f(m.prevTotal)} from ${m.prevRows} rows. Change: ${m.pct == null ? "n/a" : `${m.pct > 0 ? "+" : ""}${m.pct}%`}.`);
  lines.push(`Every month: ${m.months.map((x) => `${monthName(x.month)} ${f(x.total)}`).join("; ")}.`);
  if (m.by) lines.push(`By ${m.by.col} in ${m.label}: ${m.by.items.map((x) => `${x.value} ${f(x.total)}${x.pct == null ? "" : ` (${x.pct > 0 ? "+" : ""}${x.pct}% on the month before)`}`).join("; ")}.`);
  if (m.bestDay) lines.push(`Best day in ${m.label}: ${m.bestDay.date} with ${f(m.bestDay.value)}.`);
  if (m.newCustomers != null) lines.push(`Customers in ${m.label}: ${m.newCustomers} new, ${m.backCustomers} who had bought before.`);
  if (ret) {
    lines.push(`All customers in the file: ${ret.customers}; ${ret.returning} (${ret.returningPct}%) bought on two or more days; ${ret.ordersPerCustomer} orders per customer${ret.returningSharePct != null ? `; returning customers brought ${ret.returningSharePct}% of ${ret.measure}` : ""}.`);
    const c = ret.cohorts.filter((x) => x.back[0] != null).slice(-4);
    if (c.length) lines.push(`Came back the month after their first order: ${c.map((x) => `${monthName(x.month)} newcomers ${x.back[0]}%`).join("; ")}.`);
  }
  if (fc) lines.push(`Forecast from ${fc.historyDays} days of history: next 30 days ${f(fc.next30.total)} (likely between ${f(fc.next30.low)} and ${f(fc.next30.high)}), against ${f(fc.last30)} in the last 30 days; next 90 days ${f(fc.next90.total)} (between ${f(fc.next90.low)} and ${f(fc.next90.high)}).`);
  const om = odd.filter((x) => x.date.startsWith(m.month));
  if (om.length) lines.push(`Odd days in ${m.label}: ${om.map((x) => `${x.date} (${x.weekday}) ${f(x.value)} against a usual ${f(x.typical)}${x.ratio === 0 || x.value === 0 ? ", nothing" : x.ratio != null ? `, ${x.ratio}×` : ""}${x.standout ? `; ${x.standout.value} (${x.standout.col}) was ${x.standout.share}% of it, usually ${x.standout.usual}%` : ""}`).join("; ")}.`);
  else lines.push(`No odd days in ${m.label}.`);
  return lines.join("\n");
}

export interface MonthNotes {
  headline: string;
  notes: string[];
  next: string[];
  dropped: string[];
}

/** The team's notes, with any sentence whose numbers aren't in the facts taken out. */
export function parseMonthNotes(text: string, facts: string): MonthNotes | null {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text.slice(s, e + 1));
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, DATA2_LIMITS.notesChars) : "");
  const strs = (v: unknown, n: number) => (Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, n) : []);
  const h = checkNumbers([str(j.headline)].filter(Boolean), facts), n = checkNumbers(strs(j.notes, 5), facts), x = checkNumbers(strs(j.next, 3), facts);
  return { headline: h.kept[0] ?? "", notes: n.kept, next: x.kept, dropped: [...h.dropped, ...n.dropped, ...x.dropped] };
}

// ---- in CSV ----------------------------------------------------------------------------------------------------

const csvCell = (v: string | number | null) => {
  if (v == null) return "";
  if (typeof v === "number") return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

export const retentionCsv = (r: Retention) =>
  csv([["first_month", "new_customers", ...Array.from({ length: DATA2_LIMITS.cohortMonths - 1 }, (_, k) => `back_after_${k + 1}_month${k ? "s" : ""}_pct`)], ...r.cohorts.map((c) => [c.month, c.size, ...c.back])]);
export const bestCsv = (r: Retention) => csv([["customer", "orders", r.measure ? `total_${r.measure.toLowerCase().replace(/\W+/g, "_")}` : "total", "first", "last"], ...r.best.map((b) => [b.who, b.orders, b.total, b.first, b.last])]);
export const forecastCsv = (f: Forecast) => csv([["date", "forecast", "low", "high"], ...f.path.map((p) => [p.date, p.value, p.low, p.high])]);
export const oddCsv = (o: OddDay[]) => csv([["date", "weekday", "value", "usual_for_the_weekday", "times_usual", "rows", "stood_out"], ...o.map((x) => [x.date, x.weekday, x.value, x.typical, x.ratio, x.rows.length, x.standout ? `${x.standout.col} ${x.standout.value}: ${x.standout.share}% (usually ${x.standout.usual}%)` : ""])]);

// ---- charts (SVG, no script) -----------------------------------------------------------------------------------

const svgOpen = (w: number, h: number, label: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${xmlEsc(label)}" font-family="Inter, system-ui, sans-serif">`;
const mShort = (d: string) => `${(MONTHS[+d.slice(5, 7) - 1] ?? "").slice(0, 3)} ${+d.slice(8, 10)}`;

/** The last 60 days as they happened, then the forecast with its range. */
export function forecastSvg(f: Forecast, hist: Daily, w = 720, h = 300): string {
  const past = hist.days.slice(0, -1).slice(-60);
  const ahead = f.path;
  const all = [...past.map((x) => x.value), ...ahead.map((p) => p.high)];
  const max = Math.max(1, ...all), min = Math.min(0, ...ahead.map((p) => p.low));
  const L = 64, R = 14, T = 18, B = 40, pw = w - L - R, ph = h - T - B;
  const n = past.length + ahead.length;
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * pw;
  const y = (v: number) => T + ph - ((v - min) / (max - min || 1)) * ph;
  const fm = (v: number) => fmt(v, f.unit, f.symbol, true);
  const grid = [0, 0.5, 1].map((k) => min + (max - min) * k).map((v) => `<line x1="${L}" x2="${w - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${GRID}"/><text x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${MUTED}">${xmlEsc(fm(v))}</text>`).join("");
  const p0 = past.length;
  const band = `${ahead.map((p, i) => `${x(p0 + i).toFixed(1)},${y(p.high).toFixed(1)}`).join(" ")} ${ahead.map((p, i) => `${x(p0 + i).toFixed(1)},${y(p.low).toFixed(1)}`).reverse().join(" ")}`;
  const pastPts = past.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const fcPts = [`${x(p0 - 1).toFixed(1)},${y(past[p0 - 1]?.value ?? 0).toFixed(1)}`, ...ahead.map((p, i) => `${x(p0 + i).toFixed(1)},${y(p.value).toFixed(1)}`)].join(" ");
  const labels = [0, p0, p0 + 29, n - 1].map((i) => {
    const d = i < p0 ? past[i]?.date : ahead[i - p0]?.date;
    return d ? `<text x="${x(i).toFixed(1)}" y="${h - B + 18}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" font-size="11" fill="${MUTED}">${xmlEsc(mShort(d))}</text>` : "";
  }).join("");
  return `${svgOpen(w, h, "Forecast")}${grid}<polygon points="${band}" fill="${BLUE}" fill-opacity="0.13"/><polyline points="${pastPts}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-linejoin="round"/><polyline points="${fcPts}" fill="none" stroke="#F59E0B" stroke-width="2.5" stroke-dasharray="6 5"/><line x1="${x(p0).toFixed(1)}" x2="${x(p0).toFixed(1)}" y1="${T}" y2="${T + ph}" stroke="${MUTED}" stroke-dasharray="3 4"/><text x="${(x(p0) + 6).toFixed(1)}" y="${T + 12}" font-size="11" font-weight="700" fill="#B45309">NEXT 90 DAYS</text>${labels}</svg>`;
}

/** Every day, with the odd ones ringed. */
export function oddSvg(d: Daily, odd: OddDay[], w = 720, h = 260): string {
  const days = d.days.slice(0, -1);
  const max = Math.max(1, ...days.map((x) => x.value));
  const L = 64, R = 14, T = 22, B = 36, pw = w - L - R, ph = h - T - B;
  const x = (i: number) => L + (i / Math.max(1, days.length - 1)) * pw;
  const y = (v: number) => T + ph - (v / max) * ph;
  const fm = (v: number) => fmt(v, d.unit, d.symbol, true);
  const grid = [0, 0.5, 1].map((k) => max * k).map((v) => `<line x1="${L}" x2="${w - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${GRID}"/><text x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${MUTED}">${xmlEsc(fm(v))}</text>`).join("");
  const pts = days.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const idx = new Map(days.map((p, i) => [p.date, i]));
  const rings = odd.map((o) => { const i = idx.get(o.date); return i == null ? "" : `<circle cx="${x(i).toFixed(1)}" cy="${y(o.value).toFixed(1)}" r="8" fill="none" stroke="#DC2626" stroke-width="2.5"/><text x="${x(i).toFixed(1)}" y="${(o.dir === "up" ? y(o.value) - 13 : y(o.value) + 22).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#DC2626">${xmlEsc(mShort(o.date))}</text>`; }).join("");
  const lab = [0, Math.floor((days.length - 1) / 2), days.length - 1].map((i) => `<text x="${x(i).toFixed(1)}" y="${h - B + 18}" text-anchor="${i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"}" font-size="11" fill="${MUTED}">${xmlEsc(mShort(days[i].date))}</text>`).join("");
  return `${svgOpen(w, h, "Every day, with the odd days ringed")}${grid}<polyline points="${pts}" fill="none" stroke="${PALE}" stroke-width="1.8" stroke-linejoin="round"/>${rings}${lab}</svg>`;
}

/** The cohort table as a heat map: each row is the month customers first bought. */
export function cohortSvg(r: Retention, w = 720): string {
  const rows = r.cohorts;
  const cols = DATA2_LIMITS.cohortMonths - 1;
  const L = 120, T = 34, cw = (w - L - 70) / cols, rh = 30, h = T + rows.length * rh + 8;
  const head = Array.from({ length: cols }, (_, k) => `<text x="${(L + k * cw + cw / 2).toFixed(1)}" y="20" text-anchor="middle" font-size="11" fill="${MUTED}">+${k + 1} mo</text>`).join("") + `<text x="${w - 8}" y="20" text-anchor="end" font-size="11" fill="${MUTED}">new</text>`;
  const body = rows.map((c, i) => {
    const yy = T + i * rh;
    return `<text x="${L - 10}" y="${yy + rh / 2 + 4}" text-anchor="end" font-size="12" fill="${INK}">${xmlEsc(shortMonth(c.month))}</text>${c.back.map((v, k) => (v == null ? "" : `<rect x="${(L + k * cw + 2).toFixed(1)}" y="${yy + 2}" width="${(cw - 4).toFixed(1)}" height="${rh - 4}" rx="4" fill="${BLUE}" fill-opacity="${(0.08 + Math.min(1, v / 60) * 0.82).toFixed(2)}"/><text x="${(L + k * cw + cw / 2).toFixed(1)}" y="${yy + rh / 2 + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="${v >= 30 ? "#fff" : INK}">${v}%</text>`)).join("")}<text x="${w - 8}" y="${yy + rh / 2 + 4}" text-anchor="end" font-size="12" fill="${MUTED}">${c.size}</text>`;
  }).join("");
  return `${svgOpen(w, h, "Customers who came back, by the month they first bought")}${head}${body}</svg>`;
}

/** Monthly totals as bars, the report month in blue. */
export function monthsSvg(m: MonthReport, w = 720, h = 240): string {
  const ms = m.months.slice(-12);
  const max = Math.max(1, ...ms.map((x) => x.total));
  const L = 64, R = 10, T = 22, B = 32, pw = w - L - R, ph = h - T - B, slot = pw / ms.length, bw = Math.min(54, slot * 0.64);
  const fm = (v: number) => fmt(v, m.unit, m.symbol, true);
  const bars = ms.map((x, i) => {
    const bx = L + i * slot + (slot - bw) / 2, by = T + ph - (x.total / max) * ph;
    return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${(T + ph - by).toFixed(1)}" rx="3" fill="${x.month === m.month ? BLUE : PALE}"/><text x="${(bx + bw / 2).toFixed(1)}" y="${(by - 6).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="${INK}">${xmlEsc(fm(x.total))}</text><text x="${(bx + bw / 2).toFixed(1)}" y="${h - B + 18}" text-anchor="middle" font-size="11" fill="${MUTED}">${xmlEsc(clip(shortMonth(x.month), 8))}</text>`;
  }).join("");
  return `${svgOpen(w, h, "Every month")}<line x1="${L}" x2="${w - R}" y1="${T + ph}" y2="${T + ph}" stroke="${GRID}"/>${bars}</svg>`;
}

// ---- all of level 2 at once, and the monthly report in words --------------------------------------------------

export interface Level2 {
  ret: Retention | null;
  d: Daily | null;
  odd: { days: OddDay[]; checked: number } | null;
  fc: Forecast | null;
  month: MonthReport | null;
}

/** Everything level 2 works out from one table (the joined one, after a join). */
export function level2(t: Table): Level2 {
  const d = daily(t);
  const odd = d ? oddDays(t, d) : null;
  return { ret: retention(t), d, odd, fc: d ? forecast(t, d, odd) : null, month: monthReport(t) };
}

/** A few level-2 lines for Marlow's first reading (counts and totals only), so it never says the file can't tell. */
export function level2Facts(l: Level2): string {
  const out: string[] = [];
  if (l.ret) out.push(`Customers (by ${l.ret.customerCol}, counted in the browser): ${l.ret.customers}; ${l.ret.returning} (${l.ret.returningPct}%) bought on two or more days${l.ret.returningSharePct != null ? ` and brought ${l.ret.returningSharePct}% of ${l.ret.measure}` : ""}.`);
  if (l.fc) out.push(`Forecast, next 30 days: ${fmt(l.fc.next30.total, l.fc.unit, l.fc.symbol)} (likely between ${fmt(l.fc.next30.low, l.fc.unit, l.fc.symbol)} and ${fmt(l.fc.next30.high, l.fc.unit, l.fc.symbol)}).`);
  if (l.odd?.days.length) out.push(`Odd days (far outside the usual for their weekday): ${l.odd.days.map((x) => `${x.date} ${x.dir}`).join(", ")}.`);
  return out.join("\n");
}

const pctTxt = (p: number | null) => (p == null ? "new" : `${p > 0 ? "+" : ""}${p}%`);

/** The monthly report as Markdown: the team's notes, then every figure as worked out in code. No customer is named. */
export function monthMarkdown(name: string, l: Level2, notes: MonthNotes | null | undefined): string {
  const m = l.month;
  if (!m) return "";
  const f = (v: number) => fmt(v, m.unit, m.symbol);
  const what = m.measure ?? "Rows";
  const out: string[] = [`# ${m.label}: the monthly report`, "", `*${name}. The monthly report from Data Desk on floor 5. Every figure was worked out in code from the file, in the browser; the notes are AI-written from those figures (Oona and Marlow) and any line with a number that wasn't in them was taken out.*`, ""];
  if (notes?.headline) out.push(`**${notes.headline}**`, "");
  if (notes?.notes.length) out.push("## What the month says", "", ...notes.notes.map((x) => `- ${x}`), "");
  if (notes?.next.length) out.push("## What to do next", "", ...notes.next.map((x) => `- ${x}`), "");
  out.push("## The month in figures", "", "| | " + m.label + " | " + (m.prev ? monthName(m.prev) : "Month before") + " |", "|---|---:|---:|");
  out.push(`| ${what} | ${f(m.total)} | ${m.prevTotal == null ? "–" : f(m.prevTotal)} |`, `| Rows | ${m.rows.toLocaleString("en-US")} | ${m.prevRows == null ? "–" : m.prevRows.toLocaleString("en-US")} |`);
  if (m.newCustomers != null) out.push(`| New customers | ${m.newCustomers.toLocaleString("en-US")} | |`, `| Customers back again | ${(m.backCustomers ?? 0).toLocaleString("en-US")} | |`);
  out.push("", `Change on the month before: **${pctTxt(m.pct)}**.${m.bestDay ? ` Best day: ${m.bestDay.date} with ${f(m.bestDay.value)}.` : ""}`, "");
  if (m.by) out.push(`## By ${m.by.col}`, "", `| ${m.by.col} | ${m.label} | Change |`, "|---|---:|---:|", ...m.by.items.map((x) => `| ${x.value.replace(/\|/g, "/")} | ${f(x.total)} | ${pctTxt(x.pct)} |`), "");
  out.push("## Every month", "", `| Month | ${what} | Rows |`, "|---|---:|---:|", ...m.months.map((x) => `| ${monthName(x.month)} | ${f(x.total)} | ${x.rows.toLocaleString("en-US")} |`), "");
  if (l.ret) {
    const r = l.ret;
    out.push("## Customers who came back", "", `${r.customers.toLocaleString("en-US")} customers in the file (by “${r.customerCol}”); **${r.returning.toLocaleString("en-US")} (${r.returningPct}%)** bought on two or more days, ${r.ordersPerCustomer} orders each on average${r.returningSharePct != null ? `, and they brought ${r.returningSharePct}% of ${r.measure}` : ""}.`, "");
    const cols = DATA2_LIMITS.cohortMonths - 1;
    out.push(`| First bought | New | ${Array.from({ length: cols }, (_, k) => `+${k + 1} mo`).join(" | ")} |`, `|---|---:|${"---:|".repeat(cols)}`, ...r.cohorts.map((c) => `| ${monthName(c.month)} | ${c.size} | ${c.back.map((v) => (v == null ? "" : `${v}%`)).join(" | ")} |`), "");
  }
  if (l.fc) {
    const fc = l.fc, g = (v: number) => fmt(v, fc.unit, fc.symbol);
    out.push("## The next 30 and 90 days", "", `From ${fc.historyDays} days of history (${fc.from} to ${fc.to}), the usual weekday pattern and the trend, eased off further out. The range would have held about 8 days in 10.`, "", "| | Forecast | Low | High |", "|---|---:|---:|---:|", `| Next 30 days | ${g(fc.next30.total)} | ${g(fc.next30.low)} | ${g(fc.next30.high)} |`, `| Next 90 days | ${g(fc.next90.total)} | ${g(fc.next90.low)} | ${g(fc.next90.high)} |`, `| Last 30 days (as they happened) | ${g(fc.last30)} | | |`, "");
  }
  if (l.odd) {
    const od = l.odd.days;
    out.push("## Odd days", "", od.length ? `${od.length} of ${l.odd.checked} days were far outside the usual for their weekday nearby:` : `None of ${l.odd.checked} days was far outside the usual for its weekday.`, "");
    if (od.length) out.push("| Day | " + what + " | Usual | | What stood out |", "|---|---:|---:|---:|---|", ...od.map((x) => `| ${x.weekday.slice(0, 3)} ${x.date} | ${f(x.value)} | ${f(x.typical)} | ${x.ratio === 0 || x.value === 0 ? "nothing" : x.ratio != null ? `${x.ratio}×` : x.dir} | ${x.standout ? `${x.standout.col} ${x.standout.value.replace(/\|/g, "/")}: ${x.standout.share}% (usually ${x.standout.usual}%)` : ""} |`), "");
  }
  return out.join("\n");
}
