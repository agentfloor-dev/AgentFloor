// Your month, ready on the 1st: once a month ends, the month close (Finance Desk) and the monthly report (Data Desk)
// are made again for it from the kits already in the browser. The new month's files are added to those kits here:
// only the rows after the last day already in the kit go in, and on that last day only the rows it doesn't hold
// yet (two equal rows that day stay two rows), so an export that overlaps the old one never counts anything twice.
// Shared by browser and tests.
import { profile, type Column, type Table, type Val } from "./datadesk";
import type { Txn } from "./finance";

export const MONTHLY = {
  /** months of runs kept per business */
  keep: 24,
  /** monthly plans kept in this browser */
  plans: 6,
} as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1] ?? ym.slice(5, 7)} ${ym.slice(0, 4)}`;
/** "2026-12" plus k months */
export function addMonth(ym: string, k: number): string {
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, "0")}`;
}
/** the last day of a month, as YYYY-MM-DD */
export const monthEnd = (ym: string) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);

/** The month that's ready to close on a given day: the one before it (on December 1st, it's November). */
export const monthToClose = (today: string) => addMonth(today.slice(0, 7), -1);

/** Whether a plan has a month waiting: the month to close is later than the last one it closed. */
export function monthWaiting(lastClosed: string | null | undefined, today: string): string | null {
  const m = monthToClose(today);
  return !lastClosed || lastClosed < m ? m : null;
}

/** How far a kit's dates reach into a month: none, part of it, or all of it. */
export function coverage(lastDate: string | null | undefined, month: string): "none" | "part" | "whole" {
  if (!lastDate || lastDate < `${month}-01`) return "none";
  return lastDate >= monthEnd(month) ? "whole" : "part";
}

/**
 * A kit's name that says where it ends ("orders, July to October 2026") moved on to the new last month, so the
 * month's report doesn't name the old range. A name that doesn't say where it ends is left as it is.
 */
export function stretchName(name: string, lastDate: string | null): string {
  if (!lastDate) return name;
  const month = MONTHS[+lastDate.slice(5, 7) - 1], year = lastDate.slice(0, 4);
  return name.replace(new RegExp(`\\b(to|through|until|[-–])\\s+(${MONTHS.join("|")})(\\s+\\d{4})?\\b`, "i"), (_m, w: string, _old: string, y?: string) => `${w} ${month}${y ? ` ${year}` : ""}`);
}

// ---- the bank file ----------------------------------------------------------------------------------------------

const txnKey = (t: Pick<Txn, "date" | "desc" | "amount">) => `${t.date}|${t.desc.trim().toLowerCase()}|${Math.round(t.amount * 100)}`;

export interface AppendReport {
  added: number;
  /** rows already in the kit (the overlap with the last export) */
  skipped: number;
  /** the new rows' first and last day (null when nothing was added) */
  from: string | null;
  to: string | null;
}

/**
 * The new export's transactions added after the kit's own (for one account: the kit's account rows only).
 * New rows are numbered after the account's last row and tagged with the account when the kit has several.
 */
export function appendTxns(old: Txn[], add: Txn[], account?: string): { txns: Txn[]; report: AppendReport } {
  const mine = old.filter((t) => (account ? t.account === account : true));
  const last = mine.reduce((m, t) => (t.date > m ? t.date : m), "");
  // on the last day already in the kit, a row only goes in if the kit doesn't hold as many equal rows yet
  const held = new Map<string, number>();
  for (const t of mine) if (t.date === last) held.set(txnKey(t), (held.get(txnKey(t)) ?? 0) + 1);
  const seenNew = new Map<string, number>();
  const keep: Txn[] = [];
  let skipped = 0;
  for (const t of [...add].sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row)) {
    if (t.date < last) {
      skipped++;
      continue;
    }
    if (t.date === last) {
      const k = txnKey(t);
      const n = (seenNew.get(k) ?? 0) + 1;
      seenNew.set(k, n);
      if (n <= (held.get(k) ?? 0)) {
        skipped++;
        continue;
      }
    }
    keep.push(t);
  }
  const top = mine.reduce((m, t) => Math.max(m, t.row), 0);
  const added = keep.map((t, i) => ({ ...t, row: top + i + 1, ...(account ? { account } : {}), pair: undefined }));
  const txns = [...old, ...added].sort((x, y) => x.date.localeCompare(y.date) || x.row - y.row);
  return { txns, report: { added: added.length, skipped, from: added[0]?.date ?? null, to: added[added.length - 1]?.date ?? null } };
}

// ---- the sales file ---------------------------------------------------------------------------------------------

const colKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const rowKey = (r: Val[]) => JSON.stringify(r);

/**
 * The new sales file's rows added to the kit's table: its columns are matched by name (in any order), the date
 * column has to be there, and the rows go in after the table's last day the same way as the bank file.
 * Every column's totals are worked out again. A column the new file doesn't have stays empty on the new rows.
 */
export function appendRows(t: Table, add: Table): { table: Table; report: AppendReport & { missing: string[]; extra: string[] } } | { error: string } {
  const di = t.columns.findIndex((c) => c.kind === "date");
  if (di < 0) return { error: "The kit's table has no date column, so there's no month to add to." };
  const at = new Map(add.columns.map((c, i) => [colKey(c.name), i]));
  const map = t.columns.map((c) => at.get(colKey(c.name)) ?? -1);
  if (map[di] < 0) return { error: `The new file has no “${t.columns[di].name}” column. Export it with the same columns as before.` };
  const shared = map.filter((x) => x >= 0).length;
  if (shared < Math.min(2, t.columns.length)) return { error: "The new file's columns don't match the kit's. Export it with the same columns as before." };
  const missing = t.columns.filter((_, i) => map[i] < 0).map((c) => c.name);
  const taken = new Set(map);
  const extra = add.columns.filter((_, i) => !taken.has(i)).map((c) => c.name);
  // a value read as text in one file and a number in the other is made to fit the kit's column
  const fit = (v: Val, c: Column): Val => {
    if (v == null) return null;
    if (c.kind === "number") {
      if (typeof v === "number") return v;
      const n = Number(String(v).replace(/[^0-9.-]/g, ""));
      return Number.isFinite(n) && /\d/.test(String(v)) ? n : null;
    }
    if (c.kind === "date") return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
    return typeof v === "number" ? String(v) : v;
  };
  const rows = add.rows.map((r) => t.columns.map((c, i) => (map[i] < 0 ? null : fit(r[map[i]] ?? null, c))));
  const last = t.rows.reduce((m, r) => (typeof r[di] === "string" && (r[di] as string) > m ? (r[di] as string) : m), "");
  const held = new Map<string, number>();
  for (const r of t.rows) if (r[di] === last) held.set(rowKey(r), (held.get(rowKey(r)) ?? 0) + 1);
  const seenNew = new Map<string, number>();
  const keep: Val[][] = [];
  let skipped = 0;
  for (const r of rows) {
    const d = r[di];
    if (typeof d !== "string" || d < last) {
      skipped++;
      continue;
    }
    if (d === last) {
      const k = rowKey(r);
      const n = (seenNew.get(k) ?? 0) + 1;
      seenNew.set(k, n);
      if (n <= (held.get(k) ?? 0)) {
        skipped++;
        continue;
      }
    }
    keep.push(r);
  }
  keep.sort((a, b) => String(a[di]).localeCompare(String(b[di])));
  const all = [...t.rows, ...keep];
  const columns = t.columns.map((c, i) => profile(c.name, c.kind, all.map((r) => r[i]), c.money ?? "-", !!c.pct));
  return {
    table: { columns, rows: all },
    report: { added: keep.length, skipped, from: (keep[0]?.[di] as string) ?? null, to: (keep[keep.length - 1]?.[di] as string) ?? null, missing, extra },
  };
}

// ---- the reminder -----------------------------------------------------------------------------------------------

/** A calendar file for the 1st of every month: the month is ready to close at AgentFloor. */
export function monthlyIcs(url: string, today: string, business: string, stamp = new Date()): string {
  const begin = `${addMonth(today.slice(0, 7), 1)}-01`;
  const end = new Date(Date.parse(`${begin}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const ts = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  const who = business.trim() ? ` for ${business.trim()}` : "";
  const slug = business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "your-business";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AgentFloor//Your month//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:your-month-${slug}@agentfloor.works`,
    `DTSTAMP:${ts}`,
    `DTSTART;VALUE=DATE:${begin.replace(/-/g, "")}`,
    `DTEND;VALUE=DATE:${end.replace(/-/g, "")}`,
    "RRULE:FREQ=MONTHLY;BYMONTHDAY=1",
    esc(`SUMMARY:Your month is ready to close${who}`),
    esc(`DESCRIPTION:Export last month from the bank and the shop, open the office and add them under Your month: Evelyn closes the month and Oona makes the monthly report again. ${url}`),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    esc(`DESCRIPTION:Your month is ready to close${who}`),
    "TRIGGER:PT9H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

// ---- the result --------------------------------------------------------------------------------------------------

/** The month as one page: Evelyn's close, then Oona's report, then what was added to the kits. */
export function monthlyMarkdown(o: { business: string; month: string; close: string | null; report: string | null; notes: string[] }): string {
  const L = [`# ${o.business}: ${monthLabel(o.month)}`, ""];
  if (o.notes.length) L.push(...o.notes.map((n) => `- ${n}`), "");
  if (o.close) L.push(o.close.replace(/^## Month close: .*$/m, "## The month closed (Finance Desk)").replace(/^### /gm, "#### "), "");
  // the report's own headings go one level down, under one heading for the desk
  if (o.report) L.push("## The monthly report (Data Desk)", "", o.report.replace(/^# .*\n?/m, "").replace(/^## /gm, "### ").trim(), "");
  if (!o.close && !o.report) L.push("Nothing could be made for this month yet: add the month's files and try again.");
  return L.join("\n").trim();
}
