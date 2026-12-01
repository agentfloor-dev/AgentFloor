// Spreadsheet → typed table → profile; and the deterministic executor for Sofia's analysis plans.
import { DOC_LIMITS, type AnalysisPlan, type ColumnProfile, type ColumnType, type Op, type QueryResult, type SheetProfile } from "../../shared/docs";
import type { Cell } from "./attach";

export type Value = number | string | Date | null;
export type Row = Record<string, Value>;

export interface Table {
  columns: string[];
  types: Record<string, ColumnType>;
  rows: Row[];
}

// ---------------------------------------------------------------------------------------------
// Parsing values

/** "1,234.50", "1.234,50", "Rp 12.000", "$9.99", "15%" → number (or null). */
export function toNumber(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s) return null;
  const pct = s.endsWith("%");
  // Rupiah amounts use "." for thousands ("Rp 12.000" = 12000).
  const rupiah = /^(rp\.?|idr)\s*/i.test(s) || /\s*(rp|idr)$/i.test(s);
  s = s.replace(/^(rp\.?|idr|usd|eur|\$|€|£|¥)\s*/i, "").replace(/\s*(%|rp|idr|usd)$/i, "").replace(/\s/g, "");
  if (rupiah && /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^[-+]?[\d.,]+$/.test(s)) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    // "1,234" (thousands) vs "12,5" (decimal)
    s = /,\d{3}$/.test(s) && !/,\d{3},\d{1,2}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (lastDot > -1 && (s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return pct ? n / 100 : n;
}

export function toDate(v: Cell): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    // assume day-first unless the first part can't be a day
    const [a, b] = [+m[1], +m[2]];
    const [day, month] = b > 12 ? [b, a] : [a, b];
    return new Date(Date.UTC(+m[3], month - 1, day));
  }
  return null;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------------------------
// Table building

/** The non-empty rows, which of them is the header (first row where most cells are non-numeric text) and the column names. */
function readHeader(raw: Cell[][]): { rows: Cell[][]; h: number; columns: string[] } {
  const rows = raw.filter((r) => r.some((c) => c !== null && String(c).trim() !== ""));
  if (!rows.length) return { rows, h: 0, columns: [] };
  let h = 0;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const r = rows[i];
    const texty = r.filter((c) => typeof c === "string" && c.trim() && toNumber(c) === null).length;
    if (texty >= Math.max(1, r.filter((c) => c !== null && String(c).trim()).length * 0.6)) {
      h = i;
      break;
    }
  }
  const width = Math.max(...rows.map((r) => r.length));
  const seen = new Map<string, number>();
  const columns = Array.from({ length: width }, (_, i) => {
    let name = String(rows[h][i] ?? "").trim() || `Column ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    if (n > 1) name = `${name} (${n})`;
    return name;
  });
  return { rows, h, columns };
}

export function buildTable(raw: Cell[][]): Table {
  const { rows, h, columns } = readHeader(raw);
  if (!rows.length) return { columns: [], types: {}, rows: [] };
  const body = rows.slice(h + 1);
  const types: Record<string, ColumnType> = {};
  columns.forEach((c, i) => {
    const vals = body.map((r) => r[i]).filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
    const nums = vals.filter((v) => toNumber(v as Cell) !== null).length;
    const dates = vals.filter((v) => toDate(v as Cell) !== null).length;
    const distinct = new Set(vals.map((v) => String(v))).size;
    if (vals.length && dates / vals.length >= 0.8) types[c] = "date";
    else if (vals.length && nums / vals.length >= 0.8) types[c] = "number";
    else if (distinct <= Math.max(30, vals.length * 0.5)) types[c] = "category";
    else types[c] = "text";
  });
  const data: Row[] = body.map((r) => {
    const o: Row = {};
    columns.forEach((c, i) => {
      const v = r[i] ?? null;
      o[c] =
        v === null || String(v).trim() === ""
          ? null
          : types[c] === "number"
            ? toNumber(v)
            : types[c] === "date"
              ? toDate(v)
              : String(v instanceof Date ? iso(v) : v).trim();
    });
    return o;
  });
  return { columns, types, rows: data };
}

// ---------------------------------------------------------------------------------------------
// Several sheets as one table

/** The sheet picker's value for "All sheets together". */
export const ALL_SHEETS = -1;

export type Stacked =
  | { ok: true; rows: Cell[][]; used: string[]; skipped: string[] }
  | { ok: false; reason: string };

/**
 * Stack the rows of every sheet whose columns match the first sheet's (same header names, any order,
 * case ignored) into one raw table with a "Sheet" column in front. Needs at least two matching sheets
 * and keeps the usual row limit for the stacked table.
 */
export function stackSheets(sheets: { name: string; rows: Cell[][] }[], maxRows: number = DOC_LIMITS.sheetRows): Stacked {
  const heads = sheets.map((s) => readHeader(s.rows));
  const first = heads[0];
  if (!first?.columns.length) return { ok: false, reason: "The sheets need the same columns to be mixed." };
  const key = (c: string) => c.toLowerCase();
  const want = first.columns.map(key);
  const out: Cell[][] = [["Sheet", ...first.columns]];
  const used: string[] = [];
  const skipped: string[] = [];
  sheets.forEach((s, i) => {
    const { rows, h, columns } = heads[i];
    const have = columns.map(key);
    const same = have.length === want.length && want.every((c) => have.includes(c));
    if (!same) {
      skipped.push(s.name);
      return;
    }
    used.push(s.name);
    const idx = want.map((c) => have.indexOf(c));
    for (const r of rows.slice(h + 1)) out.push([s.name, ...idx.map((j) => r[j] ?? null)]);
  });
  if (used.length < 2) return { ok: false, reason: "The sheets need the same columns to be mixed." };
  if (out.length - 1 > maxRows) {
    return { ok: false, reason: `Together these sheets have ${(out.length - 1).toLocaleString()} rows. The free limit is ${maxRows.toLocaleString()} rows.` };
  }
  return { ok: true, rows: out, used, skipped };
}

export function profileTable(t: Table, file: string, sheet: string): SheetProfile {
  const columns: ColumnProfile[] = t.columns.map((name) => {
    const vals = t.rows.map((r) => r[name]).filter((v) => v !== null);
    const p: ColumnProfile = { name, type: t.types[name], nonEmpty: vals.length, distinct: new Set(vals.map(String)).size };
    if (p.type === "number") {
      const nums = vals as number[];
      p.min = Math.min(...nums);
      p.max = Math.max(...nums);
      p.sum = round(nums.reduce((a, b) => a + b, 0));
      p.mean = round((p.sum as number) / Math.max(1, nums.length));
    } else if (p.type === "date") {
      const ds = (vals as Date[]).map(iso).sort();
      p.min = ds[0];
      p.max = ds[ds.length - 1];
    } else if (p.type === "category") {
      const counts = new Map<string, number>();
      for (const v of vals) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
      p.top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, count]) => ({ value, count }));
    }
    return p;
  });
  const sample = t.rows.slice(0, 5).map((r) => Object.fromEntries(t.columns.map((c) => [c, fmt(r[c])])));
  return { file, sheet, rowCount: t.rows.length, columns, sample };
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const fmt = (v: Value): string | number | null => (v instanceof Date ? iso(v) : v);

// ---------------------------------------------------------------------------------------------
// Plan executor

class PlanError extends Error {}

function need(row: Row | undefined, cols: string[], name: string) {
  if (!cols.includes(name)) throw new PlanError(`Unknown column "${name}"`);
  return row;
}

function bucket(d: Date, unit: "day" | "week" | "month" | "quarter" | "year"): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  switch (unit) {
    case "day":
      return iso(d);
    case "month":
      return `${y}-${String(m).padStart(2, "0")}`;
    case "quarter":
      return `${y}-Q${Math.ceil(m / 3)}`;
    case "year":
      return String(y);
    case "week": {
      const t = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
      const day = t.getUTCDay() || 7;
      t.setUTCDate(t.getUTCDate() + 4 - day);
      const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
      const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
      return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
    }
  }
}

function compare(a: Value, b: Value): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const sa = a instanceof Date ? iso(a) : String(a);
  const sb = b instanceof Date ? iso(b) : String(b);
  return sa.localeCompare(sb, undefined, { numeric: true });
}

function aggregate(fn: string, vals: Value[]): number | null {
  if (fn === "count") return vals.length;
  if (fn === "distinctCount") return new Set(vals.filter((v) => v !== null).map(String)).size;
  const nums = vals.map((v) => (typeof v === "number" ? v : toNumber(v as Cell))).filter((n): n is number => n !== null);
  if (!nums.length) return null;
  switch (fn) {
    case "sum":
      return round(nums.reduce((a, b) => a + b, 0));
    case "avg":
      return round(nums.reduce((a, b) => a + b, 0) / nums.length);
    case "min":
      return Math.min(...nums);
    case "max":
      return Math.max(...nums);
  }
  return null;
}

export function runOps(t: Table, ops: Op[]): { columns: string[]; rows: Row[] } {
  let cols = [...t.columns];
  let rows = t.rows;
  const types = { ...t.types };
  for (const op of ops) {
    switch (op.op) {
      case "filter": {
        need(rows[0], cols, op.column);
        const target = op.value;
        rows = rows.filter((r) => {
          const v = r[op.column];
          if (op.cmp === "contains") return String(fmt(v) ?? "").toLowerCase().includes(String(target).toLowerCase());
          const tv = typeof v === "number" ? (typeof target === "number" ? target : toNumber(String(target))) : v instanceof Date ? toDate(String(target)) ?? target : target;
          const c = compare(v, tv as Value);
          const eq = typeof v === "string" && typeof tv === "string" ? v.toLowerCase() === tv.toLowerCase() : c === 0;
          switch (op.cmp) {
            case "=":
              return eq;
            case "!=":
              return !eq;
            case ">":
              return v !== null && c > 0;
            case "<":
              return v !== null && c < 0;
            case ">=":
              return v !== null && c >= 0;
            case "<=":
              return v !== null && c <= 0;
          }
          return false;
        });
        break;
      }
      case "dateBucket": {
        need(rows[0], cols, op.column);
        rows = rows.map((r) => {
          const d = r[op.column] instanceof Date ? (r[op.column] as Date) : toDate(r[op.column] as Cell);
          return { ...r, [op.as]: d ? bucket(d, op.unit) : null };
        });
        if (!cols.includes(op.as)) cols = [...cols, op.as];
        types[op.as] = "category";
        break;
      }
      case "groupBy": {
        for (const b of op.by) need(rows[0], cols, b);
        for (const m of op.metrics) if (m.column) need(rows[0], cols, m.column);
        const groups = new Map<string, Row[]>();
        for (const r of rows) {
          const k = JSON.stringify(op.by.map((b) => fmt(r[b])));
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k)!.push(r);
        }
        if (!op.by.length && !groups.size) groups.set("[]", []);
        const out: Row[] = [];
        for (const [k, rs] of groups) {
          const keyVals = JSON.parse(k) as Value[];
          const o: Row = {};
          op.by.forEach((b, i) => (o[b] = keyVals[i]));
          for (const m of op.metrics) o[m.as] = aggregate(m.fn, m.column ? rs.map((r) => r[m.column!]) : rs.map(() => 1));
          out.push(o);
        }
        out.sort((a, b) => {
          for (const by of op.by) {
            const c = compare(a[by], b[by]);
            if (c) return c;
          }
          return 0;
        });
        rows = out;
        cols = [...op.by, ...op.metrics.map((m) => m.as)];
        break;
      }
      case "sort":
        need(rows[0], cols, op.column);
        rows = [...rows].sort((a, b) => (op.dir === "asc" ? 1 : -1) * compare(a[op.column], b[op.column]));
        break;
      case "topN":
        rows = rows.slice(0, op.n);
        break;
      case "percentChange": {
        need(rows[0], cols, op.column);
        rows = rows.map((r, i) => {
          const prev = i > 0 ? rows[i - 1][op.column] : null;
          const cur = r[op.column];
          const pc = typeof prev === "number" && typeof cur === "number" && prev !== 0 ? round(((cur - prev) / Math.abs(prev)) * 100) : null;
          return { ...r, [op.as]: pc };
        });
        if (!cols.includes(op.as)) cols = [...cols, op.as];
        break;
      }
      case "pivot": {
        for (const c of [op.row, op.col, op.value]) need(rows[0], cols, c);
        const colKeys = [...new Set(rows.map((r) => String(fmt(r[op.col]))))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const byRow = new Map<string, Map<string, Value[]>>();
        for (const r of rows) {
          const rk = String(fmt(r[op.row]));
          const ck = String(fmt(r[op.col]));
          if (!byRow.has(rk)) byRow.set(rk, new Map());
          const m = byRow.get(rk)!;
          if (!m.has(ck)) m.set(ck, []);
          m.get(ck)!.push(r[op.value]);
        }
        rows = [...byRow.entries()].map(([rk, m]) => {
          const o: Row = { [op.row]: rk };
          for (const ck of colKeys) o[ck] = aggregate(op.fn, m.get(ck) ?? []);
          return o;
        });
        cols = [op.row, ...colKeys];
        break;
      }
    }
  }
  return { columns: cols, rows };
}

export function executePlan(t: Table, plan: AnalysisPlan): QueryResult[] {
  return plan.queries.map((q) => {
    try {
      const { columns, rows } = runOps(t, q.ops);
      return { title: q.title, columns, rows: rows.map((r) => columns.map((c) => fmt(r[c] ?? null))) };
    } catch (err) {
      return { title: q.title, columns: [], rows: [], error: err instanceof PlanError ? err.message : "Could not compute this query." };
    }
  });
}

/** Compact text version of the results for Sofia's narrative (first 40 rows each). */
export function resultsText(results: QueryResult[]): string {
  return results
    .map((r, i) => {
      if (r.error) return `## Query ${i}: ${r.title}\nERROR: ${r.error}`;
      const head = r.columns.join(" | ");
      const body = r.rows
        .slice(0, 40)
        .map((row) => row.map((v) => (typeof v === "number" ? Number(v.toFixed(4)) : v ?? "")).join(" | "))
        .join("\n");
      return `## Query ${i}: ${r.title} (${r.rows.length} rows)\n${head}\n${body}`;
    })
    .join("\n\n")
    .slice(0, 29000);
}
