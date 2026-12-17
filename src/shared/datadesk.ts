// Data Desk (floor 5): any CSV or spreadsheet, read in the visitor's browser. Dorian tidies it (blank rows,
// duplicates, numbers stored as text, dates written several ways, stray spaces, one value spelled several ways),
// and every number after that is worked out here, in code: the column profile, the charts, this week against the
// week before, and the answers to questions. The team only ever sees totals and counts (never a row), and columns
// that look personal (names, emails, phones, addresses) never leave the browser at all. Marlow writes what it means
// from those totals, Anya picks the charts, Tariq turns a question into a query this file runs, Oona writes the
// weekly note, and Rhea's dashboard goes up at /d/<id> with chart totals only. Shared by browser and worker.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { JoinReport, MonthNotes } from "./datadesk2";

export const DATADESK_LIMITS = {
  /** start + read + weekly + monthly + questions (and new monthly notes after a join) afterwards */
  steps: 14,
  ttlSeconds: 6 * 3600,
  taskChars: 1500,
  questionChars: 300,
  /** what goes to the team (column profiles and totals only) */
  factsChars: 12_000,
  charts: 8,
  chartRows: 24,
  kpis: 6,
  /** a dashboard stays up this long after its last update */
  keepDays: 90,
  dashBytes: 80_000,
};

export type Cell = string | number | Date | null;
/** A tidy value: numbers, dates as YYYY-MM-DD, text, or empty. */
export type Val = string | number | null;
export type ColKind = "number" | "date" | "category" | "text" | "personal";

export interface Column {
  name: string;
  kind: ColKind;
  filled: number;
  missing: number;
  distinct: number;
  /** numbers */
  sum?: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  /** "$", "€", "£", "¥" when the column is money with a symbol; "" for money without one */
  money?: string;
  pct?: boolean;
  /** dates */
  from?: string;
  to?: string;
  /** categories: the most common values */
  top?: { value: string; n: number }[];
}

export interface Table {
  columns: Column[];
  rows: Val[][];
}

export interface Cleaning {
  file: string;
  headerRow: number;
  rowsIn: number;
  rowsOut: number;
  fixes: { what: string; n: number }[];
}

// ---- reading values ----------------------------------------------------------------------------------

const MONEY_RE = /[$€£¥]|\b(USD|EUR|GBP|JPY|CAD|AUD|CHF)\b/i;

/** A number written as text: "$1,234.50", "(12)", "12%", "1 234", "1.234,50", "-€5". */
export function parseNum(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s || s.length > 40) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(MONEY_RE, "").replace(/[$€£¥]/g, "").trim();
  if (s.endsWith("%")) s = s.slice(0, -1).trim();
  if (s.startsWith("-") || s.startsWith("−")) {
    neg = !neg;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) s = s.slice(1).trim();
  s = s.replace(/[\s ']/g, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // the later one is the decimal mark
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, "");
    else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
    else return null;
  } else if (lastDot >= 0 && (s.match(/\./g) ?? []).length > 1) {
    if (!/^\d{1,3}(\.\d{3})+$/.test(s)) return null;
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const ymdOk = (y: number, m: number, d: number) => {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/** A date written as text, as YYYY-MM-DD. `dmy` reads 03/04 as 3 April instead of March 4. */
export function parseDate(v: Cell, dmy = false): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > 40) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (m) return ymdOk(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?: [\d:]+(?: ?[AP]M)?)?$/i.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return dmy ? ymdOk(y, +m[2], +m[1]) : ymdOk(y, +m[1], +m[2]);
  }
  m = /^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    return mo >= 0 ? ymdOk(+m[3], mo + 1, +m[2]) : null;
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]{3,9})\.?,? (\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    return mo >= 0 ? ymdOk(+m[3], mo + 1, +m[1]) : null;
  }
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const PHONE_RE = /^\+?[\d\s().-]{7,}$/;
const PERSONAL_HEAD = /(^|[^a-z])(e-?mail|phone|mobile|cell|tel|telephone|address|street|zip|postcode|postal|ssn|passport|iban|card ?number|ip ?address|birthday|date of birth|dob)([^a-z]|$)|((first|last|full|customer|client|contact|buyer|employee|user|patient|student|member|guest|sender|recipient)[ _-]?name)|^name$/i;
const ID_HEAD = /(^|[^a-z])(id|code|sku|ean|upc|isbn|zip|postcode|number|no|year|month|week|day|#)([^a-z]|$)|^#$/i;

const normKey = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Reads a sheet's rows (the first row that looks like headers, then data) into a tidy table, and keeps a note
 * of every fix. Nothing here leaves the browser.
 */
export function readTable(raw: Cell[][], file = "data"): { table: Table; cleaning: Cleaning } {
  const counts = new Map<string, number>();
  const fix = (what: string, n = 1) => counts.set(what, (counts.get(what) ?? 0) + n);
  const isBlank = (c: Cell) => c == null || (typeof c === "string" && !c.trim());
  // the header: the first of the first ten rows with two or more filled cells that are mostly words
  let headerRow = 0;
  for (let i = 0; i < Math.min(10, raw.length); i++) {
    const r = raw[i] ?? [];
    const filled = r.filter((c) => !isBlank(c));
    const words = filled.filter((c) => typeof c === "string" && parseNum(c) == null && parseDate(c) == null);
    if (filled.length >= 2 && words.length >= filled.length * 0.6) {
      headerRow = i;
      break;
    }
  }
  const head = raw[headerRow] ?? [];
  const body = raw.slice(headerRow + 1);
  const width = Math.max(head.length, ...body.slice(0, 2000).map((r) => r.length), 0);
  // columns with neither a header nor any value are dropped
  const keep: number[] = [];
  for (let j = 0; j < width; j++) if (!isBlank(head[j] ?? null) || body.some((r) => !isBlank(r[j] ?? null))) keep.push(j);
  if (keep.length < width) fix("empty columns removed", width - keep.length);
  const seen = new Map<string, number>();
  const names = keep.map((j, k) => {
    const h = head[j];
    let n = (h instanceof Date ? parseDate(h) ?? "" : String(h ?? "")).replace(/\s+/g, " ").trim().slice(0, 60) || `Column ${k + 1}`;
    const c = seen.get(n.toLowerCase()) ?? 0;
    seen.set(n.toLowerCase(), c + 1);
    if (c) n = `${n} ${c + 1}`;
    return n;
  });
  // rows: blank ones go, stray spaces go
  let rows: Cell[][] = [];
  let trimmed = 0;
  for (const r of body) {
    const row = keep.map((j) => {
      const c = r[j] ?? null;
      if (typeof c === "string") {
        const t = c.replace(/\s+/g, " ").trim();
        if (t !== c) trimmed++;
        return t || null;
      }
      return c;
    });
    if (row.every((c) => c == null)) {
      fix("blank rows removed");
      continue;
    }
    rows.push(row);
  }
  if (trimmed) fix("cells with stray spaces trimmed", trimmed);
  // what each column holds
  const kinds: ColKind[] = [];
  const dmyOf: boolean[] = [];
  const moneyOf: string[] = [];
  const pctOf: boolean[] = [];
  for (let k = 0; k < names.length; k++) {
    const vals = rows.map((r) => r[k]).filter((c) => c != null) as Exclude<Cell, null>[];
    const strs = vals.filter((c): c is string => typeof c === "string");
    let dmy = false;
    for (const s of strs.slice(0, 500)) {
      const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(s);
      if (m && +m[1] > 12) dmy = true;
    }
    dmyOf.push(dmy);
    const nNum = vals.filter((c) => parseNum(c) != null).length;
    const nDate = vals.filter((c) => (typeof c === "number" ? false : parseDate(c, dmy) != null)).length;
    const nEmail = strs.filter((s) => EMAIL_RE.test(s)).length;
    const nPhone = strs.filter((s) => PHONE_RE.test(s) && /[\s()+-]/.test(s) && s.replace(/\D/g, "").length >= 7 && parseDate(s, dmy) == null && parseNum(s) == null).length;
    const syms = strs.map((s) => /[$€£¥]/.exec(s)?.[0]).filter(Boolean) as string[];
    const n = vals.length || 1;
    let kind: ColKind;
    if (PERSONAL_HEAD.test(names[k]) || nEmail >= n * 0.5 || nPhone >= n * 0.6) kind = "personal";
    else if (vals.length && nDate >= n * 0.85) kind = "date";
    else if (vals.length && nNum >= n * 0.85 && !ID_HEAD.test(names[k])) kind = "number";
    else {
      const distinct = new Set(strs.map(normKey)).size + vals.filter((c) => typeof c !== "string").length;
      kind = distinct <= 60 || distinct <= vals.length * 0.5 ? "category" : "text";
    }
    kinds.push(kind);
    const moneyHead = /(price|revenue|sales|amount|cost|total|spend|income|profit|fee|paid|value|usd|eur|gbp)/i.test(names[k]);
    moneyOf.push(kind !== "number" ? "-" : syms.length > 0 && (syms.length >= strs.length * 0.3 || moneyHead) ? mostCommon(syms) : moneyHead ? "" : "-");
    pctOf.push(kind === "number" && strs.length > 0 && strs.filter((s) => s.trim().endsWith("%")).length >= strs.length * 0.5);
  }
  // values into their kind
  let asText = 0, dates = 0, spelled = 0;
  const out: Val[][] = rows.map((r) =>
    r.map((c, k) => {
      if (c == null) return null;
      const kind = kinds[k];
      if (kind === "number") {
        const v = parseNum(c);
        // a plain "12.5" in a CSV is just how CSV stores numbers; "$1,200", "(50)" or "12 %" needed fixing
        if (v != null && typeof c === "string" && !/^-?\d+(\.\d+)?$/.test(c)) asText++;
        return v;
      }
      if (kind === "date") {
        const v = parseDate(c, dmyOf[k]);
        if (v != null && !(typeof c === "string" && c === v)) dates++;
        return v;
      }
      if (c instanceof Date) return parseDate(c);
      return typeof c === "number" ? String(c) : c;
    }),
  );
  if (asText) fix("numbers written with signs, commas or brackets turned into plain numbers", asText);
  if (dates) fix("dates put into one format (YYYY-MM-DD)", dates);
  // one value spelled several ways ("west", "West ", "WEST") becomes its most common spelling
  for (let k = 0; k < names.length; k++) {
    if (kinds[k] !== "category") continue;
    const groups = new Map<string, Map<string, number>>();
    for (const r of out) {
      const v = r[k];
      if (typeof v !== "string") continue;
      const key = normKey(v);
      const g = groups.get(key) ?? new Map<string, number>();
      g.set(v, (g.get(v) ?? 0) + 1);
      groups.set(key, g);
    }
    const pick = new Map<string, string>();
    for (const [key, g] of groups) if (g.size > 1) pick.set(key, [...g.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
    if (!pick.size) continue;
    for (const r of out) {
      const v = r[k];
      if (typeof v !== "string") continue;
      const p = pick.get(normKey(v));
      if (p != null && p !== v) {
        r[k] = p;
        spelled++;
      }
    }
  }
  if (spelled) fix("values spelled several ways made the same", spelled);
  // exact duplicate rows go
  const dupSeen = new Set<string>();
  const tidy: Val[][] = [];
  for (const r of out) {
    const key = JSON.stringify(r);
    if (dupSeen.has(key)) {
      fix("duplicate rows removed");
      continue;
    }
    dupSeen.add(key);
    tidy.push(r);
  }
  const columns = names.map((name, k) => profile(name, kinds[k], tidy.map((r) => r[k]), moneyOf[k], pctOf[k]));
  const order = ["blank rows removed", "duplicate rows removed", "empty columns removed", "cells with stray spaces trimmed", "numbers written with signs, commas or brackets turned into plain numbers", "dates put into one format (YYYY-MM-DD)", "values spelled several ways made the same"];
  return {
    table: { columns, rows: tidy },
    cleaning: { file, headerRow, rowsIn: body.length, rowsOut: tidy.length, fixes: order.filter((w) => counts.has(w)).map((what) => ({ what, n: counts.get(what)! })) },
  };
}

function mostCommon(xs: string[]): string {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** A column's profile from its tidy values (exported for joined tables). */
export function profile(name: string, kind: ColKind, vals: Val[], money: string, pct: boolean): Column {
  const filled = vals.filter((v) => v != null);
  const c: Column = { name, kind, filled: filled.length, missing: vals.length - filled.length, distinct: new Set(filled).size };
  if (kind === "number") {
    const ns = (filled as number[]).slice().sort((a, b) => a - b);
    if (ns.length) {
      const sum = ns.reduce((a, b) => a + b, 0);
      c.sum = round(sum);
      c.mean = round(sum / ns.length);
      c.median = round(ns.length % 2 ? ns[(ns.length - 1) / 2] : (ns[ns.length / 2 - 1] + ns[ns.length / 2]) / 2);
      c.min = round(ns[0]);
      c.max = round(ns[ns.length - 1]);
    }
    if (money !== "-") c.money = money;
    if (pct) c.pct = true;
  } else if (kind === "date") {
    const ds = (filled as string[]).slice().sort();
    if (ds.length) {
      c.from = ds[0];
      c.to = ds[ds.length - 1];
    }
  } else if (kind === "category") {
    const m = new Map<string, number>();
    for (const v of filled) m.set(String(v), (m.get(String(v)) ?? 0) + 1);
    c.top = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([value, n]) => ({ value, n }));
  }
  return c;
}

/** The column most worth adding up: money first, then any number that isn't a percentage. */
export function mainMeasure(t: Table): Column | null {
  const nums = t.columns.filter((c) => c.kind === "number");
  return nums.find((c) => c.money != null && !c.pct) ?? nums.find((c) => !c.pct) ?? null;
}
export const dateColumn = (t: Table): Column | null => t.columns.find((c) => c.kind === "date") ?? null;

// ---- queries: every answer and every chart comes from here ---------------------------------------------

export const AGGS = ["sum", "avg", "count", "min", "max", "median"] as const;
export type Agg = (typeof AGGS)[number];
export const PERIODS = ["day", "week", "month", "quarter", "year"] as const;
export type Period = (typeof PERIODS)[number];
export const OPS = ["=", "!=", ">", ">=", "<", "<=", "contains"] as const;

export interface Filter {
  col: string;
  op: (typeof OPS)[number];
  value: string | number;
}
export interface Query {
  /** the column to add up or average; null counts rows */
  measure: string | null;
  agg: Agg;
  /** split by a category or a date column (null: one number) */
  by: string | null;
  period: Period | null;
  filters: Filter[];
  top: number | null;
  sort: "desc" | "asc" | "time";
}
export type Unit = "money" | "pct" | "count" | "number";
export interface Answer {
  rows: { label: string; value: number; n: number }[];
  /** rows of the file that matched the filters */
  matched: number;
  total: number;
  unit: Unit;
  symbol: string;
  /** the first matching rows, so the visitor can see where an answer came from */
  rowIdx: number[];
  error?: string;
}

const colIdx = (t: Table, name: string | null) => (name == null ? -1 : t.columns.findIndex((c) => c.name.toLowerCase() === name.toLowerCase()));

export function weekStart(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
function bucket(ymd: string, p: Period): string {
  if (p === "day") return ymd;
  if (p === "week") return weekStart(ymd);
  if (p === "month") return ymd.slice(0, 7);
  if (p === "quarter") return `${ymd.slice(0, 4)}-Q${Math.floor((+ymd.slice(5, 7) - 1) / 3) + 1}`;
  return ymd.slice(0, 4);
}
/** The first and last day of a week, month or year bucket (null for days and quarters). */
export function periodSpan(label: string, p: Period): { from: string; to: string } | null {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  if (p === "week" && /^\d{4}-\d{2}-\d{2}$/.test(label)) return { from: label, to: day(Date.parse(`${label}T00:00:00Z`) + 6 * 86_400_000) };
  if (p === "month" && /^\d{4}-\d{2}$/.test(label)) return { from: `${label}-01`, to: day(Date.UTC(+label.slice(0, 4), +label.slice(5, 7), 0)) };
  if (p === "year" && /^\d{4}$/.test(label)) return { from: `${label}-01-01`, to: `${label}-12-31` };
  return null;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** A sensible time step for a date column's span. */
export function periodFor(c: Column): Period {
  const span = c.from && c.to ? daysBetween(c.from, c.to) : 0;
  return span <= 31 ? "day" : span <= 150 ? "week" : span <= 1100 ? "month" : "year";
}

function aggregate(vals: number[], agg: Agg, n: number): number {
  if (agg === "count") return n;
  if (!vals.length) return 0;
  if (agg === "sum") return vals.reduce((a, b) => a + b, 0);
  if (agg === "avg") return vals.reduce((a, b) => a + b, 0) / vals.length;
  if (agg === "min") return Math.min(...vals);
  if (agg === "max") return Math.max(...vals);
  const s = vals.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

function matches(v: Val, f: Filter, kind: ColKind): boolean {
  if (f.op === "contains") return v != null && String(v).toLowerCase().includes(String(f.value).toLowerCase());
  if (kind === "number") {
    const x = typeof f.value === "number" ? f.value : parseNum(f.value);
    if (x == null || typeof v !== "number") return f.op === "!=" ? v != null : false;
    return f.op === "=" ? v === x : f.op === "!=" ? v !== x : f.op === ">" ? v > x : f.op === ">=" ? v >= x : f.op === "<" ? v < x : v <= x;
  }
  if (kind === "date") {
    const x = parseDate(String(f.value)) ?? String(f.value);
    if (typeof v !== "string") return false;
    // a month ("2026-11") or a year matches every day in it
    const vv = /^\d{4}(-\d{2})?$/.test(x) ? v.slice(0, x.length) : v;
    return f.op === "=" ? vv === x : f.op === "!=" ? vv !== x : f.op === ">" ? vv > x : f.op === ">=" ? vv >= x : f.op === "<" ? vv < x : vv <= x;
  }
  const a = v == null ? "" : normKey(String(v)), b = normKey(String(f.value));
  return f.op === "=" ? a === b : f.op === "!=" ? a !== b : f.op === ">" ? a > b : f.op === ">=" ? a >= b : f.op === "<" ? a < b : a <= b;
}

/** Runs a query on the table. Personal columns can't be grouped, filtered or added up. */
export function runQuery(t: Table, q: Query): Answer {
  const mi = colIdx(t, q.measure);
  const bi = colIdx(t, q.by);
  const mc = mi >= 0 ? t.columns[mi] : null;
  const bc = bi >= 0 ? t.columns[bi] : null;
  const agg: Agg = mc ? q.agg : "count";
  const unit: Unit = agg === "count" ? "count" : mc?.pct ? "pct" : mc?.money != null ? "money" : "number";
  const base: Answer = { rows: [], matched: 0, total: t.rows.length, unit, symbol: mc?.money ?? "", rowIdx: [] };
  if (q.measure && !mc) return { ...base, error: `There's no column called “${q.measure}”.` };
  if (q.by && !bc) return { ...base, error: `There's no column called “${q.by}”.` };
  if (mc && mc.kind !== "number" && agg !== "count") return { ...base, error: `“${mc.name}” isn't a column of numbers.` };
  const fs: { i: number; f: Filter; kind: ColKind }[] = [];
  for (const f of q.filters) {
    const i = colIdx(t, f.col);
    if (i < 0) return { ...base, error: `There's no column called “${f.col}”.` };
    if (t.columns[i].kind === "personal") return { ...base, error: `“${t.columns[i].name}” looks personal, so it stays out of questions.` };
    fs.push({ i, f, kind: t.columns[i].kind });
  }
  if (bc?.kind === "personal" || mc?.kind === "personal") return { ...base, error: "That column looks personal, so it stays out of questions." };
  const period: Period | null = bc?.kind === "date" ? q.period ?? periodFor(bc) : null;
  const groups = new Map<string, { vals: number[]; n: number }>();
  let matched = 0;
  const rowIdx: number[] = [];
  t.rows.forEach((r, idx) => {
    if (!fs.every(({ i, f, kind }) => matches(r[i], f, kind))) return;
    matched++;
    if (rowIdx.length < 200) rowIdx.push(idx);
    let label = "All rows";
    if (bc) {
      const v = r[bi];
      if (v == null) label = "(empty)";
      else label = period ? bucket(String(v), period) : String(v);
    }
    const g = groups.get(label) ?? { vals: [], n: 0 };
    g.n++;
    const mv = mi >= 0 ? r[mi] : null;
    if (typeof mv === "number") g.vals.push(mv);
    groups.set(label, g);
  });
  let rows = [...groups.entries()].map(([label, g]) => ({ label, value: round(aggregate(g.vals, agg, g.n), 4), n: g.n }));
  if (period) {
    rows.sort((a, b) => a.label.localeCompare(b.label));
    if (q.sort === "desc") rows.sort((a, b) => b.value - a.value);
    else if (q.sort === "asc") rows.sort((a, b) => a.value - b.value);
  } else {
    rows.sort((a, b) => (q.sort === "asc" ? a.value - b.value : b.value - a.value) || a.label.localeCompare(b.label));
  }
  const top = Math.max(1, Math.min(q.top ?? (period ? 400 : 12), 400));
  if (rows.length > top) {
    const rest = rows.slice(top);
    rows = rows.slice(0, top);
    if (!period && (agg === "sum" || agg === "count")) rows.push({ label: `Other (${rest.length})`, value: round(rest.reduce((a, b) => a + b.value, 0), 4), n: rest.reduce((a, b) => a + b.n, 0) });
  }
  return { ...base, rows, matched, rowIdx };
}

// ---- formatting -------------------------------------------------------------------------------------------

export function fmt(v: number, unit: Unit, symbol = "", compact = false): string {
  const abs = Math.abs(v);
  const digits = unit === "count" ? 0 : compact && abs >= 1000 ? 0 : unit === "money" ? (abs >= 100_000 ? 0 : 2) : abs >= 100 ? 0 : abs >= 1 ? 2 : 3;
  let s: string;
  if (compact && abs >= 10_000) {
    const [d, k] = abs >= 1e9 ? [1e9, "B"] : abs >= 1e6 ? [1e6, "M"] : [1e3, "k"];
    s = `${(abs / d).toFixed(abs / d >= 100 ? 0 : 1).replace(/\.0$/, "")}${k}`;
  } else s = abs.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: unit === "money" && digits === 2 && abs % 1 ? 2 : 0 });
  const sign = v < 0 ? "-" : "";
  if (unit === "money") return `${sign}${symbol}${s}`;
  if (unit === "pct") return `${sign}${s}%`;
  return `${sign}${s}`;
}

const AGG_WORD: Record<Agg, string> = { sum: "Total", avg: "Average", count: "Count", min: "Lowest", max: "Highest", median: "Median" };

/** A query in words: "Total Revenue by Region (Status = paid)". */
export function describeQuery(q: Query): string {
  const what = q.measure ? `${AGG_WORD[q.agg]} ${q.measure}` : "Rows";
  const by = q.by ? ` by ${q.by}${q.period ? ` (${q.period})` : ""}` : "";
  const f = q.filters.length ? ` where ${q.filters.map((x) => `${x.col} ${x.op} ${x.value}`).join(" and ")}` : "";
  return `${what}${by}${f}`;
}

/** The answer in one or two plain sentences, all numbers from the answer itself. */
export function answerText(q: Query, a: Answer): string {
  if (a.error) return a.error;
  if (!a.matched) return `No rows match that (out of ${a.total.toLocaleString("en-US")}).`;
  const f = (v: number) => fmt(v, a.unit, a.symbol);
  const from = `From ${a.matched.toLocaleString("en-US")} of ${a.total.toLocaleString("en-US")} rows.`;
  if (!q.by || a.rows.length === 1) return `${describeQuery({ ...q, by: null })}: ${f(a.rows[0]?.value ?? 0)}. ${from}`;
  const real = a.rows.filter((r) => !r.label.startsWith("Other ("));
  if (q.period && q.sort === "time") {
    const first = real[0], last = real[real.length - 1];
    const peak = real.reduce((m, r) => (r.value > m.value ? r : m), real[0]);
    return `${describeQuery(q)}: ${first.label} ${f(first.value)}, ${last.label} ${f(last.value)}; the highest was ${peak.label} at ${f(peak.value)}. ${from}`;
  }
  const lead = real[0], second = real[1];
  return `${describeQuery(q)}: ${lead.label} comes first at ${f(lead.value)}${second ? `, then ${second.label} at ${f(second.value)}` : ""}${real.length > 2 ? ` (${real.length} in all)` : ""}. ${from}`;
}

// ---- this period against the one before (Oona) -------------------------------------------------------------

export interface Compare {
  period: "week" | "month";
  date: string;
  cur: { from: string; to: string };
  prev: { from: string; to: string };
  rows: { cur: number; prev: number };
  measures: { col: string; unit: Unit; symbol: string; cur: number; prev: number; change: number; pct: number | null }[];
  /** the biggest moves within a category, measured on the main column (or rows) */
  movers: { col: string; label: string; cur: number; prev: number; change: number }[];
  moverUnit: Unit;
  moverSymbol: string;
}

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * The last week in the file (the 7 days up to its latest date) against the 7 days before; when the file has a row
 * a month or so apart, the latest month against the one before. Null when the file has no dates, or too few.
 */
export function compareLast(t: Table): Compare | null {
  const dc = dateColumn(t);
  if (!dc?.to || !dc.from) return null;
  const di = t.columns.indexOf(dc);
  const days = [...new Set(t.rows.map((r) => r[di]).filter((v): v is string => typeof v === "string"))].sort();
  if (days.length < 2) return null;
  const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d)).sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)];
  const period: "week" | "month" = gap >= 25 ? "month" : "week";
  let cur: { from: string; to: string }, prev: { from: string; to: string };
  if (period === "week") {
    if (daysBetween(dc.from, dc.to) < 13) return null;
    cur = { from: addDays(dc.to, -6), to: dc.to };
    prev = { from: addDays(dc.to, -13), to: addDays(dc.to, -7) };
  } else {
    const m = dc.to.slice(0, 7);
    const d = new Date(`${m}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 1);
    const pm = d.toISOString().slice(0, 7);
    if (dc.from.slice(0, 7) > pm) return null;
    const end = (ym: string) => {
      const x = new Date(`${ym}-01T00:00:00Z`);
      x.setUTCMonth(x.getUTCMonth() + 1);
      x.setUTCDate(0);
      return x.toISOString().slice(0, 10);
    };
    cur = { from: `${m}-01`, to: end(m) };
    prev = { from: `${pm}-01`, to: end(pm) };
  }
  const inR = (v: Val, r: { from: string; to: string }) => typeof v === "string" && v >= r.from && v <= r.to;
  const curRows = t.rows.filter((r) => inR(r[di], cur));
  const prevRows = t.rows.filter((r) => inR(r[di], prev));
  if (!prevRows.length) return null;
  const measures = t.columns
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind === "number" && !c.pct)
    .slice(0, 6)
    .map(({ c, i }) => {
      const sum = (rs: Val[][]) => round(rs.reduce((a, r) => a + (typeof r[i] === "number" ? (r[i] as number) : 0), 0));
      const a = sum(curRows), b = sum(prevRows);
      return { col: c.name, unit: (c.money != null ? "money" : "number") as Unit, symbol: c.money ?? "", cur: a, prev: b, change: round(a - b), pct: b ? round(((a - b) / Math.abs(b)) * 100, 1) : null };
    });
  const mm = mainMeasure(t);
  const mi = mm ? t.columns.indexOf(mm) : -1;
  const movers: Compare["movers"] = [];
  for (const [ci, c] of t.columns.entries()) {
    if (c.kind !== "category" || c.distinct < 2 || c.distinct > 200) continue;
    const tally = (rs: Val[][]) => {
      const m = new Map<string, number>();
      for (const r of rs) {
        const k = r[ci] == null ? "(empty)" : String(r[ci]);
        m.set(k, (m.get(k) ?? 0) + (mi >= 0 ? (typeof r[mi] === "number" ? (r[mi] as number) : 0) : 1));
      }
      return m;
    };
    const a = tally(curRows), b = tally(prevRows);
    for (const label of new Set([...a.keys(), ...b.keys()])) {
      const x = round(a.get(label) ?? 0), y = round(b.get(label) ?? 0);
      if (x !== y) movers.push({ col: c.name, label, cur: x, prev: y, change: round(x - y) });
    }
  }
  movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.label.localeCompare(b.label));
  return {
    period,
    date: dc.name,
    cur,
    prev,
    rows: { cur: curRows.length, prev: prevRows.length },
    measures,
    movers: movers.slice(0, 8),
    moverUnit: mm ? (mm.money != null ? "money" : "number") : "count",
    moverSymbol: mm?.money ?? "",
  };
}

export function compareMarkdown(c: Compare): string {
  const pctTxt = (p: number | null) => (p == null ? "new" : `${p > 0 ? "+" : ""}${p}%`);
  const lines = [
    `| | ${c.cur.from} to ${c.cur.to} | ${c.prev.from} to ${c.prev.to} | Change |`,
    "|---|---:|---:|---:|",
    `| Rows | ${c.rows.cur.toLocaleString("en-US")} | ${c.rows.prev.toLocaleString("en-US")} | ${c.rows.prev ? pctTxt(round(((c.rows.cur - c.rows.prev) / c.rows.prev) * 100, 1)) : "new"} |`,
    ...c.measures.map((m) => `| ${m.col} (total) | ${fmt(m.cur, m.unit, m.symbol)} | ${fmt(m.prev, m.unit, m.symbol)} | ${pctTxt(m.pct)} |`),
  ];
  if (c.movers.length) {
    lines.push("", "**Biggest moves**", "");
    for (const m of c.movers.slice(0, 6)) lines.push(`- ${m.col} “${m.label}”: ${fmt(m.prev, c.moverUnit, c.moverSymbol)} → ${fmt(m.cur, c.moverUnit, c.moverSymbol)} (${m.change > 0 ? "+" : ""}${fmt(m.change, c.moverUnit, c.moverSymbol)})`);
  }
  return lines.join("\n");
}

// ---- what the team sees: totals and counts, never a row ---------------------------------------------------

export function factsForTeam(t: Table, cl: Cleaning, cmp: Compare | null): string {
  const mm = mainMeasure(t);
  // money as money ("$3,228.55"), so what the team writes reads naturally and still matches
  const fv = (n: number | undefined, c: Column | null | undefined) => (n == null ? "" : c?.money != null ? fmt(n, "money", c.money) : String(round(n)));
  const byName = (name: string) => t.columns.find((c) => c.name === name);
  const mi = mm ? t.columns.indexOf(mm) : -1;
  const lines: string[] = [`File: ${cl.rowsOut} rows after cleaning (${cl.rowsIn} before), ${t.columns.length} columns.`];
  if (cl.fixes.length) lines.push(`Cleaning: ${cl.fixes.map((f) => `${f.n} ${f.what}`).join("; ")}.`);
  lines.push("", "Columns:");
  for (const [i, c] of t.columns.entries()) {
    const base = `- "${c.name}" (${c.kind}${c.money != null ? ", money" : ""}${c.pct ? ", percent" : ""}): ${c.filled} filled, ${c.missing} empty, ${c.distinct} different values`;
    if (c.kind === "personal") lines.push(`${base}. Personal: values stay in the visitor's browser.`);
    else if (c.kind === "number") lines.push(`${base}. Total ${fv(c.sum, c)}, average ${fv(c.mean, c)}, median ${fv(c.median, c)}, lowest ${fv(c.min, c)}, highest ${fv(c.max, c)}.`);
    else if (c.kind === "date") lines.push(`${base}. From ${c.from} to ${c.to}.`);
    else if (c.kind === "text") lines.push(`${base}. Free text: values not shown.`);
    else {
      const sums = new Map<string, number>();
      if (mi >= 0) for (const r of t.rows) if (r[i] != null && typeof r[mi] === "number") sums.set(String(r[i]), (sums.get(String(r[i])) ?? 0) + (r[mi] as number));
      lines.push(`${base}. Most common: ${(c.top ?? []).map((x) => `"${x.value.slice(0, 40)}" ${x.n} rows${mi >= 0 ? `, ${mm!.name} ${fv(sums.get(x.value) ?? 0, mm)}` : ""}`).join("; ")}.`);
    }
  }
  const dc = dateColumn(t);
  if (dc && mm) {
    const a = runQuery(t, { measure: mm.name, agg: "sum", by: dc.name, period: periodFor(dc), filters: [], top: null, sort: "time" });
    const tail = a.rows.slice(-12);
    const p = periodFor(dc);
    // a period the file only covers part of says so, so a short last week isn't read as a drop
    const part = (label: string) => {
      const span = periodSpan(label, p);
      if (!span || !dc.from || !dc.to) return "";
      if (dc.to < span.to) return ` (only to ${dc.to}, part of the ${p})`;
      if (dc.from > span.from) return ` (only from ${dc.from}, part of the ${p})`;
      return "";
    };
    lines.push("", `${mm.name} by ${p} (latest ${tail.length}): ${tail.map((r) => `${r.label} ${fv(r.value, mm)}${part(String(r.label))}`).join("; ")}.`);
  }
  if (cmp) {
    lines.push("", `Latest ${cmp.period} (${cmp.cur.from} to ${cmp.cur.to}) against the one before (${cmp.prev.from} to ${cmp.prev.to}): rows ${cmp.rows.cur} vs ${cmp.rows.prev}.`);
    for (const m of cmp.measures) lines.push(`- ${m.col}: ${fv(m.cur, byName(m.col))} vs ${fv(m.prev, byName(m.col))}, change ${fv(m.change, byName(m.col))}${m.pct != null ? ` (${m.pct}%)` : ""}.`);
    for (const m of cmp.movers.slice(0, 6)) lines.push(`- ${m.col} "${m.label.slice(0, 40)}": ${fv(m.cur, mm)} vs ${fv(m.prev, mm)}, change ${fv(m.change, mm)}.`);
  }
  return lines.join("\n").slice(0, DATADESK_LIMITS.factsChars);
}

/** The columns a question can use, for Tariq (names, kinds and a few example values; personal ones left out). */
export function columnsForTeam(t: Table): string {
  return t.columns
    .filter((c) => c.kind !== "personal")
    .map((c) => `- "${c.name}": ${c.kind}${c.money != null ? " (money)" : ""}${c.kind === "category" ? `, e.g. ${(c.top ?? []).slice(0, 6).map((x) => `"${x.value.slice(0, 30)}"`).join(", ")}` : c.kind === "date" ? `, ${c.from} to ${c.to}` : c.kind === "number" ? `, ${c.min} to ${c.max}` : ""}`)
    .join("\n");
}

/**
 * Every number in what the team wrote must be one the file gave them. Sentences with a number that isn't in
 * the facts (allowing for rounding) are dropped. Small counts (up to 12) and years pass.
 */
export function checkNumbers(lines: string[], facts: string): { kept: string[]; dropped: string[] } {
  const known = (facts.match(/-?\d[\d,]*\.?\d*/g) ?? []).map((s) => Number(s.replace(/,/g, ""))).filter(Number.isFinite);
  const ok = (n: number, loose = false) =>
    Math.abs(n) <= 12 ||
    (n >= 1900 && n <= 2200 && Number.isInteger(n)) ||
    known.some((k) => {
      if (k === n || Math.abs(k) === Math.abs(n)) return true;
      const tol = Math.max(Math.abs(k) * (loose ? 0.05 : 0.006), 0.051);
      return Math.abs(Math.abs(k) - Math.abs(n)) <= tol;
    });
  const kept: string[] = [], dropped: string[] = [];
  for (const line of lines) {
    const nums = (line.replace(/\b\d{4}-\d{2}(-\d{2})?\b/g, "").match(/\d[\d,]*\.?\d*\s*[kKmM]?\b/g) ?? []).map((s) => {
      const m = /([\d,.]+)\s*([kKmM]?)/.exec(s)!;
      const base = Number(m[1].replace(/,/g, "").replace(/\.$/, ""));
      const mult = /k/i.test(m[2]) ? 1e3 : /m/i.test(m[2]) ? 1e6 : 1;
      return { n: base * mult, loose: mult > 1 };
    });
    (nums.every(({ n, loose }) => !Number.isFinite(n) || ok(n, loose)) ? kept : dropped).push(line);
  }
  return { kept, dropped };
}

// ---- charts: Anya picks them, this file draws them ----------------------------------------------------------

export const CHART_KINDS = ["bar", "hbar", "line", "number"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];
export interface ChartSpec {
  title: string;
  why: string;
  kind: ChartKind;
  query: Query;
}
export interface Chart extends ChartSpec {
  answer: Answer;
}

/** A chart's numbers only, as they go on a dashboard. */
export interface ChartData {
  title: string;
  why: string;
  kind: ChartKind;
  unit: Unit;
  symbol: string;
  rows: { label: string; value: number }[];
}
export const chartData = (c: Chart): ChartData => ({ title: c.title, why: c.why, kind: c.kind, unit: c.answer.unit, symbol: c.answer.symbol, rows: c.answer.rows.slice(0, c.kind === "line" ? 400 : DATADESK_LIMITS.chartRows).map((r) => ({ label: r.label, value: r.value })) });

export const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const BLUE = "#2563EB", PALE = "#93C5FD", INK = "#13203F", MUTED = "#64748B", GRID = "#E2E8F0";

/** Draws a chart as SVG (no script, no outside fonts), in the browser and on the dashboard page alike. */
export function chartSvg(c: ChartData, w = 640, h = 320): string {
  const f = (v: number, compact = true) => fmt(v, c.unit, c.symbol, compact);
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${xmlEsc(c.title)}" font-family="Inter, system-ui, sans-serif">`;
  const rows = c.rows;
  if (!rows.length) return `${open}<text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="${MUTED}" font-size="14">No rows to show</text></svg>`;
  if (c.kind === "number" || rows.length === 1) {
    h = Math.min(h, 180);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${xmlEsc(c.title)}" font-family="Inter, system-ui, sans-serif"><text x="${w / 2}" y="${h / 2 + 10}" text-anchor="middle" fill="${INK}" font-size="64" font-weight="800">${xmlEsc(f(rows[0].value, false))}</text><text x="${w / 2}" y="${h / 2 + 48}" text-anchor="middle" fill="${MUTED}" font-size="15">${xmlEsc(clip(rows[0].label === "All rows" ? c.title : rows[0].label, 60))}</text></svg>`;
  }
  const max = Math.max(0, ...rows.map((r) => r.value));
  const min = Math.min(0, ...rows.map((r) => r.value));
  const span = max - min || 1;
  if (c.kind === "hbar" || (c.kind === "bar" && (rows.length > 10 || rows.some((r) => r.label.length > 12)))) {
    const shown = rows.slice(0, 14);
    const lw = Math.min(200, Math.max(70, ...shown.map((r) => clip(r.label, 26).length * 7.2)));
    const top = 12, rowH = (h - top - 8) / shown.length, bw = w - lw - 90;
    const zero = lw + 10 + ((0 - min) / span) * bw;
    const bars = shown
      .map((r, i) => {
        const y = top + i * rowH;
        const x0 = lw + 10 + ((Math.min(0, r.value) - min) / span) * bw;
        const len = (Math.abs(r.value) / span) * bw;
        return `<text x="${lw}" y="${y + rowH / 2 + 4}" text-anchor="end" fill="${INK}" font-size="12">${xmlEsc(clip(r.label, 26))}</text><rect x="${x0.toFixed(1)}" y="${(y + rowH * 0.18).toFixed(1)}" width="${Math.max(1, len).toFixed(1)}" height="${(rowH * 0.64).toFixed(1)}" rx="3" fill="${i === 0 ? BLUE : PALE}"/><text x="${(x0 + Math.max(1, len) + 6).toFixed(1)}" y="${y + rowH / 2 + 4}" fill="${MUTED}" font-size="11">${xmlEsc(f(r.value))}</text>`;
      })
      .join("");
    return `${open}<line x1="${zero.toFixed(1)}" y1="${top}" x2="${zero.toFixed(1)}" y2="${h - 8}" stroke="${GRID}"/>${bars}</svg>`;
  }
  const L = 64, R = 16, T = 16, B = 46;
  const pw = w - L - R, ph = h - T - B;
  const y = (v: number) => T + ph - ((v - min) / span) * ph;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => min + span * k);
  const grid = ticks.map((v) => `<line x1="${L}" y1="${y(v).toFixed(1)}" x2="${w - R}" y2="${y(v).toFixed(1)}" stroke="${GRID}"/><text x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="11">${xmlEsc(f(v))}</text>`).join("");
  const every = Math.max(1, Math.ceil(rows.length / 8));
  const short = (s: string) => {
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s);
    if (!m) return clip(s, 12);
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m[2] - 1] ?? m[2];
    return m[3] ? `${mon} ${+m[3]}` : `${mon} ${m[1]}`;
  };
  const xl = (i: number, x: number) => {
    const last = i === rows.length - 1;
    if (!(i % every === 0 || last) || (!last && rows.length - 1 - i < every * 0.6 && c.kind === "line")) return "";
    return `<text x="${x.toFixed(1)}" y="${h - B + 18}" text-anchor="${last && c.kind === "line" ? "end" : "middle"}" fill="${MUTED}" font-size="11">${xmlEsc(short(rows[i].label))}</text>`;
  };
  if (c.kind === "line") {
    const step = rows.length > 1 ? pw / (rows.length - 1) : 0;
    const pts = rows.map((r, i) => `${(L + i * step).toFixed(1)},${y(r.value).toFixed(1)}`).join(" ");
    const area = `${L},${y(Math.max(min, 0)).toFixed(1)} ${pts} ${(L + (rows.length - 1) * step).toFixed(1)},${y(Math.max(min, 0)).toFixed(1)}`;
    const last = rows[rows.length - 1];
    const lx = L + (rows.length - 1) * step;
    return `${open}${grid}<polygon points="${area}" fill="${BLUE}" fill-opacity="0.08"/><polyline points="${pts}" fill="none" stroke="${BLUE}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${lx.toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="4" fill="${BLUE}"/>${rows.map((_, i) => xl(i, L + i * step)).join("")}</svg>`;
  }
  const slot = pw / rows.length, bw = Math.min(56, slot * 0.66);
  const bars = rows
    .map((r, i) => {
      const x = L + i * slot + (slot - bw) / 2;
      const y0 = y(Math.max(0, r.value)), y1 = y(Math.min(0, r.value));
      return `<rect x="${x.toFixed(1)}" y="${y0.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y1 - y0).toFixed(1)}" rx="3" fill="${i === 0 ? BLUE : PALE}"/>${rows.length <= 8 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y0 - 6).toFixed(1)}" text-anchor="middle" fill="${INK}" font-size="11" font-weight="600">${xmlEsc(f(r.value))}</text>` : ""}${xl(i, x + bw / 2)}`;
    })
    .join("");
  return `${open}${grid}${bars}</svg>`;
}

// ---- what the team writes back -------------------------------------------------------------------------------

export interface Reading {
  about: string;
  findings: string[];
  next: string[];
  questions: string[];
  dashTitle: string;
  charts: ChartSpec[];
  /** sentences the number check took out */
  dropped: string[];
}
export interface Weekly {
  headline: string;
  notes: string[];
  watch: string;
  dropped: string[];
}

function json(text: string): Record<string, unknown> | null {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    const j = JSON.parse(text.slice(s, e + 1));
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const strs = (v: unknown, max: number, n: number) => (Array.isArray(v) ? v.map((x) => str(x, n)).filter(Boolean).slice(0, max) : []);

/** A query the team wrote, checked against the table (unknown columns and personal ones are turned away). */
export function cleanQuery(v: unknown, t: Table): Query | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const col = (x: unknown) => {
    if (typeof x !== "string" || !x.trim()) return null;
    const c = t.columns.find((k) => k.name.toLowerCase() === x.trim().toLowerCase());
    return c && c.kind !== "personal" ? c : undefined;
  };
  const m = col(o.measure), b = col(o.by);
  if (m === undefined || b === undefined) return null;
  const agg = (AGGS as readonly string[]).includes(String(o.agg)) ? (o.agg as Agg) : m ? "sum" : "count";
  if (m && m.kind !== "number" && agg !== "count") return null;
  const filters: Filter[] = [];
  for (const f of Array.isArray(o.filters) ? o.filters.slice(0, 4) : []) {
    const fo = f as Record<string, unknown>;
    const c = col(fo?.col);
    const op = (OPS as readonly string[]).includes(String(fo?.op)) ? (fo.op as Filter["op"]) : null;
    const val = typeof fo?.value === "number" || typeof fo?.value === "string" ? (fo.value as string | number) : null;
    if (!c || !op || val == null) return null;
    filters.push({ col: c.name, op, value: typeof val === "string" ? val.slice(0, 80) : val });
  }
  const period = b?.kind === "date" ? ((PERIODS as readonly string[]).includes(String(o.period)) ? (o.period as Period) : periodFor(b)) : null;
  const top = typeof o.top === "number" && o.top >= 1 ? Math.min(Math.floor(o.top), 50) : null;
  const sort = o.sort === "asc" || o.sort === "desc" ? o.sort : period ? "time" : "desc";
  return { measure: m ? m.name : null, agg: m ? agg : "count", by: b ? b.name : null, period, filters, top, sort };
}

export function parseReading(text: string, t: Table, facts: string): Reading | null {
  const j = json(text);
  if (!j) return null;
  const charts: ChartSpec[] = [];
  for (const c of Array.isArray(j.charts) ? j.charts : []) {
    const o = c as Record<string, unknown>;
    const query = cleanQuery(o?.query, t);
    if (!query) continue;
    let kind = (CHART_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as ChartKind) : "bar";
    if (query.period) kind = "line";
    else if (!query.by) kind = "number";
    else if (kind === "line" || kind === "number") kind = "bar";
    charts.push({ title: str(o.title, 80) || describeQuery(query), why: str(o.why, 200), kind, query });
    if (charts.length >= DATADESK_LIMITS.charts) break;
  }
  const findings = checkNumbers(strs(j.findings, 6, 300), facts);
  const next = checkNumbers(strs(j.next, 5, 240), facts);
  return {
    about: str(j.about, 400),
    findings: findings.kept,
    next: next.kept,
    questions: strs(j.questions, 4, 140),
    dashTitle: str(j.dashTitle, 80),
    charts,
    dropped: [...findings.dropped, ...next.dropped],
  };
}

export function parseWeekly(text: string, facts: string): Weekly | null {
  const j = json(text);
  if (!j) return null;
  const head = checkNumbers([str(j.headline, 200)].filter(Boolean), facts);
  const notes = checkNumbers(strs(j.notes, 6, 260), facts);
  const watch = checkNumbers([str(j.watch, 240)].filter(Boolean), facts);
  return { headline: head.kept[0] ?? "", notes: notes.kept, watch: watch.kept[0] ?? "", dropped: [...head.dropped, ...notes.dropped, ...watch.dropped] };
}

/** Charts that always make sense, for when the team's choice doesn't come through (or to fill up to four). */
export function defaultCharts(t: Table): ChartSpec[] {
  const out: ChartSpec[] = [];
  const mm = mainMeasure(t), dc = dateColumn(t);
  const measure = mm?.name ?? null, agg: Agg = mm ? "sum" : "count";
  const label = mm ? `${mm.name}` : "Rows";
  out.push({ title: mm ? `Total ${mm.name}` : "Rows", why: "The headline number.", kind: "number", query: { measure, agg, by: null, period: null, filters: [], top: null, sort: "desc" } });
  if (dc) out.push({ title: `${label} over time`, why: "How it moves over time.", kind: "line", query: { measure, agg, by: dc.name, period: periodFor(dc), filters: [], top: null, sort: "time" } });
  for (const c of t.columns.filter((c) => c.kind === "category" && c.distinct >= 2).slice(0, 2)) out.push({ title: `${label} by ${c.name}`, why: `Which ${c.name.toLowerCase()} matters most.`, kind: c.distinct > 8 ? "hbar" : "bar", query: { measure, agg, by: c.name, period: null, filters: [], top: 10, sort: "desc" } });
  return out;
}

// ---- the kit ----------------------------------------------------------------------------------------------------

export interface Ask {
  q: string;
  query: Query | null;
  text: string;
  chart: ChartData | null;
  rowIdx: number[];
}

export interface DataKit {
  name: string;
  file: string;
  table: Table;
  cleaning: Cleaning;
  reading: Reading | null;
  charts: Chart[];
  compare: Compare | null;
  weekly: Weekly | null;
  asks: Ask[];
  /** level 2: a second file joined on one column (the table above is then the joined one) */
  join?: JoinReport | null;
  /** level 2: Oona and Marlow's notes on the latest whole month (the figures are worked out again from the table) */
  monthNotes?: MonthNotes | null;
}

/** The four to six headline numbers, worked out in code. */
export function kpis(k: Pick<DataKit, "table" | "compare">): { label: string; value: string }[] {
  const t = k.table;
  const out: { label: string; value: string }[] = [{ label: "Rows", value: t.rows.length.toLocaleString("en-US") }];
  const mm = mainMeasure(t);
  if (mm?.sum != null) {
    const u: Unit = mm.money != null ? "money" : "number";
    out.push({ label: `Total ${mm.name}`, value: fmt(mm.sum, u, mm.money ?? "") });
    if (mm.mean != null) out.push({ label: `Average ${mm.name}`, value: fmt(mm.mean, u, mm.money ?? "") });
  }
  const dc = dateColumn(t);
  if (dc?.from && dc.to) out.push({ label: "Dates", value: `${dc.from} to ${dc.to}` });
  const m0 = k.compare?.measures.find((m) => m.col === mm?.name);
  if (k.compare && m0) out.push({ label: `${mm!.name}, latest ${k.compare.period}`, value: `${fmt(m0.cur, m0.unit, m0.symbol)} (${m0.pct == null ? "new" : `${m0.pct > 0 ? "+" : ""}${m0.pct}%`})` });
  return out.slice(0, DATADESK_LIMITS.kpis);
}

const cellOut = (v: Val) => {
  if (v == null) return "";
  if (typeof v === "number") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
/** The tidy file as a CSV (numbers as numbers, dates as YYYY-MM-DD; text that would run as a formula is quoted). */
export const tidyCsv = (t: Table) => [t.columns.map((c) => cellOut(c.name)).join(","), ...t.rows.map((r) => r.map(cellOut).join(","))].join("\n") + "\n";

export function kitMarkdown(k: DataKit): string {
  const parts: string[] = [`# Data kit: ${k.name}`, "", `*Made by Data Desk on floor 5: Marlow (lead), Dorian (cleaning), Anya (charts), Rhea (dashboards), Tariq (ask the data) and Oona (weekly report). Read in your browser from ${k.file}: the team saw column totals and counts only, never a row, and every number here was worked out in code.*`, ""];
  parts.push("## The numbers", "", ...kpis(k).map((x) => `- **${x.label}:** ${x.value}`), "");
  if (k.join) parts.push(`*Joined with ${k.join.fileB} on “${k.join.keyA}” = “${k.join.keyB}”: ${k.join.matched.toLocaleString("en-US")} of ${k.join.rowsA.toLocaleString("en-US")} rows matched; added ${k.join.added.join(", ") || "no new columns"}.*`, "");
  if (k.reading) {
    if (k.reading.about) parts.push("## What this file is", "", k.reading.about, "");
    if (k.reading.findings.length) parts.push("## What it says", "", ...k.reading.findings.map((x) => `- ${x}`), "");
    if (k.reading.next.length) parts.push("## What to do next", "", ...k.reading.next.map((x) => `- ${x}`), "");
  }
  if (k.compare) {
    parts.push(`## This ${k.compare.period} against the last`, "");
    if (k.weekly?.headline) parts.push(`**${k.weekly.headline}**`, "");
    if (k.weekly?.notes.length) parts.push(...k.weekly.notes.map((x) => `- ${x}`), "");
    parts.push(compareMarkdown(k.compare), "");
    if (k.weekly?.watch) parts.push(`*Watch:* ${k.weekly.watch}`, "");
  }
  if (k.charts.length) {
    parts.push("## Charts", "");
    for (const c of k.charts) {
      parts.push(`### ${c.title}`, "", c.why ? `*${c.why}*` : "", "");
      if (c.answer.rows.length > 1) parts.push("| | Value |", "|---|---:|", ...c.answer.rows.slice(0, 15).map((r) => `| ${r.label.replace(/\|/g, "/")} | ${fmt(r.value, c.answer.unit, c.answer.symbol)} |`), "");
      else if (c.answer.rows[0]) parts.push(`**${fmt(c.answer.rows[0].value, c.answer.unit, c.answer.symbol)}**`, "");
    }
  }
  parts.push("## Cleaning", "", `${k.cleaning.rowsIn.toLocaleString("en-US")} rows in, ${k.cleaning.rowsOut.toLocaleString("en-US")} rows out.`, "", ...(k.cleaning.fixes.length ? k.cleaning.fixes.map((f) => `- ${f.n.toLocaleString("en-US")} ${f.what}`) : ["- Nothing needed fixing."]), "");
  const personal = k.table.columns.filter((c) => c.kind === "personal");
  if (personal.length) parts.push(`*Kept in your browser (they look personal): ${personal.map((c) => c.name).join(", ")}.*`, "");
  if (k.asks.length) {
    parts.push("## Questions asked", "");
    for (const a of k.asks) parts.push(`**${a.q}**`, "", a.text, "");
  }
  return parts.join("\n").replace(/\n{3,}/g, "\n\n");
}

// ---- requests --------------------------------------------------------------------------------------------------

export interface DataStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

export const dataStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(DATADESK_LIMITS.taskChars) });
export const dataStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(DATADESK_LIMITS.taskChars),
  facts: z.string().min(10).max(DATADESK_LIMITS.factsChars + 2000),
  question: z.string().trim().max(DATADESK_LIMITS.questionChars).default(""),
});

const label = z.string().max(80);
export const dashSchema = z.object({
  title: z.string().trim().min(2).max(80),
  about: z.string().trim().max(400).default(""),
  updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kpis: z.array(z.object({ label: label, value: z.string().max(60) })).max(DATADESK_LIMITS.kpis).default([]),
  findings: z.array(z.string().max(300)).max(6).default([]),
  weekly: z.object({ headline: z.string().max(200), notes: z.array(z.string().max(260)).max(6) }).nullable().default(null),
  charts: z
    .array(
      z.object({
        title: label,
        why: z.string().max(200).default(""),
        kind: z.enum(CHART_KINDS),
        unit: z.enum(["money", "pct", "count", "number"]),
        symbol: z.string().max(3).default(""),
        rows: z.array(z.object({ label: label, value: z.number().finite() })).min(1).max(400),
      }),
    )
    .min(1)
    .max(DATADESK_LIMITS.charts),
});
export type DashPage = z.infer<typeof dashSchema>;
export const dashPublishSchema = z.object({ visitorId: visitorIdSchema, dash: dashSchema });
export const dashOwnerSchema = z.object({ id: z.string().regex(/^[a-z0-9]{10}$/), key: z.string().regex(/^[A-Za-z0-9]{24}$/) });
export const dashUpdateSchema = dashOwnerSchema.extend({ dash: dashSchema });

/** The dashboard from the kit: chart totals, the headline numbers and Marlow's lines; never a row. */
export function dashFrom(k: DataKit, today: string, pick?: boolean[]): DashPage {
  return {
    title: (k.reading?.dashTitle || k.name).slice(0, 80),
    about: (k.reading?.about ?? "").slice(0, 400),
    updated: today,
    kpis: kpis(k),
    findings: (k.reading?.findings ?? []).slice(0, 6),
    weekly: k.weekly && k.compare ? { headline: k.weekly.headline, notes: k.weekly.notes.slice(0, 6) } : null,
    charts: k.charts
      .filter((_, i) => !pick || pick[i] !== false)
      .slice(0, DATADESK_LIMITS.charts)
      .map(chartData)
      .filter((c) => c.rows.length)
      .map((c) => ({ ...c, title: c.title.slice(0, 80), rows: c.rows.map((r) => ({ label: r.label.slice(0, 80), value: r.value })) })),
  };
}
