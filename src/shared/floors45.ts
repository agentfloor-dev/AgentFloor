// Floors 4 and 5 pass work to each other: Finance Desk's books go to Data Desk as one row per transaction (Caleb →
// Tariq), Data Desk's sales forecast goes into Finance Desk's 13-week cash flow week by week (Marlow → Malik), an
// event's budget goes into the cash flow as planned spending on the night (Nico → Tomas), and Podcast Studio asks
// Legal Desk for a guest release to sign before recording (Quinn → Declan). Worked out in code, in the browser.
import type { Txn } from "./finance";
import type { Forecast } from "./datadesk2";
import type { PlannedFlow } from "./handoff";
import { addDays } from "./legalplus";
import { FLOOR5, toCsv } from "./floor5";

export const FLOORS45 = { weeks: 13, budgetLines: 20 } as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-+$/, "") || "item";

// ---- Finance → Data: the books, one row per transaction ---------------------------------------------------------

export interface BooksRows {
  /** newest last; transfers between your own accounts left out */
  /** txn: the row in the ledger ("T12"), so two real coffees on the same day aren't read as one repeated row */
  rows: { txn: string; date: string; merchant: string; category: string; dir: "in" | "out"; amount: number; account: string }[];
  /** rows left out because the file would be too big for Data Desk (the oldest go first) */
  cut: number;
  transfers: number;
  from: string;
  to: string;
  months: number;
  moneyIn: number;
  moneyOut: number;
  /** the category with the most money out */
  top: { category: string; amount: number } | null;
}

/** The books as Data Desk's input: the ledger row, date, merchant (the cleaned name the team may see), category, in or out, the
 *  amount and the account. No descriptions. Transfers between your own accounts are left out. */
export function booksRows(txns: Txn[], maxChars: number = FLOOR5.csvChars): BooksRows {
  const keep = txns.filter((t) => t.category !== "Transfers" && t.pair == null && isDay(t.date) && t.amount !== 0);
  const all = keep
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row)
    .map((t) => ({ txn: `T${t.row}`, date: t.date, merchant: t.merchant || "", category: t.category || "Other", dir: (t.amount > 0 ? "in" : "out") as "in" | "out", amount: r2(Math.abs(t.amount)), account: t.account ?? "" }));
  // the newest rows that fit
  let size = 60, start = all.length;
  while (start > 0) {
    const r = all[start - 1];
    const n = r.txn.length + r.date.length + r.merchant.length + r.category.length + r.account.length + 18;
    if (size + n > maxChars) break;
    size += n;
    start--;
  }
  const rows = all.slice(start);
  const out = new Map<string, number>();
  let moneyIn = 0, moneyOut = 0;
  for (const r of rows) {
    if (r.dir === "in") moneyIn += r.amount;
    else {
      moneyOut += r.amount;
      out.set(r.category, (out.get(r.category) ?? 0) + r.amount);
    }
  }
  const topE = [...out.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {
    rows,
    cut: start,
    transfers: txns.length - keep.length,
    from: rows[0]?.date ?? "",
    to: rows[rows.length - 1]?.date ?? "",
    months: new Set(rows.map((r) => r.date.slice(0, 7))).size,
    moneyIn: r2(moneyIn),
    moneyOut: r2(moneyOut),
    top: topE ? { category: topE[0], amount: r2(topE[1]) } : null,
  };
}
/** The CSV for Data Desk. The account column only when the books have more than one account. */
export const booksCsv = (b: BooksRows) => {
  const acct = b.rows.some((r) => r.account);
  return toCsv([["txn", "date", "merchant", "category", "in_or_out", "amount", ...(acct ? ["account"] : [])], ...b.rows.map((r) => [r.txn, r.date, r.merchant, r.category, r.dir, r.amount, ...(acct ? [r.account] : [])])]);
};

// ---- Data → Finance: the sales forecast, week by week ----------------------------------------------------------

export interface ForecastWeek {
  start: string;
  end: string;
  days: number;
  /** the likely figure, and the lower end of the range (a careful plan) */
  likely: number;
  low: number;
}

/** The forecast's days from today on, in weeks of seven starting today (Finance's weeks), up to 13. The lower end
 *  of a week combines each day's range (they don't all go wrong on the same days). Empty when the forecast isn't
 *  money or ends before today. */
export function forecastWeeks(fc: Pick<Forecast, "unit" | "path">, today: string, weeks: number = FLOORS45.weeks): ForecastWeek[] {
  if (fc.unit !== "money" || !isDay(today)) return [];
  const ahead = fc.path.filter((p) => p.date >= today);
  const out: ForecastWeek[] = [];
  for (let w = 0; w < weeks; w++) {
    const start = addDays(today, w * 7), end = addDays(today, w * 7 + 6);
    const days = ahead.filter((p) => p.date >= start && p.date <= end);
    if (!days.length) continue;
    const likely = days.reduce((s, p) => s + p.value, 0);
    const spread = Math.sqrt(days.reduce((s, p) => s + (p.value - p.low) ** 2, 0));
    out.push({ start, end: days[days.length - 1].date, days: days.length, likely: r2(likely), low: r2(Math.max(0, likely - spread)) });
  }
  return out;
}

/** The weeks as money expected in Finance's cash flow, in place of the usual income for those weeks. */
export function forecastFlows(weeks: ForecastWeek[], careful: boolean, what: string): PlannedFlow[] {
  return weeks
    .map((w) => ({ id: `forecast-${w.start}`, label: `Sales forecast${what ? ` (${what.slice(0, 50)})` : ""}, week of ${w.start}`, amount: careful ? w.low : w.likely, every: "once" as const, start: w.start, from: "data" as const, sales: true }))
    .filter((f) => f.amount > 0);
}

// ---- Events → Finance: the budget, as planned spending ---------------------------------------------------------

/** Each budget line as money out on the day (the event's date, or the one you pick). Empty lines are left out. */
export function budgetFlows(event: string, rows: { item: string; line: number }[], day: string): PlannedFlow[] {
  if (!isDay(day)) return [];
  return rows
    .filter((r) => r.line > 0)
    .slice(0, FLOORS45.budgetLines)
    .map((r, i) => ({ id: `event-${slug(event)}-${day}-${i}-${slug(r.item)}`, label: `${event.slice(0, 40)}: ${r.item.slice(0, 50)}`, amount: -r2(r.line), every: "once" as const, start: day, from: "events" as const }));
}

// ---- Podcast → Legal: a guest release to sign before recording -------------------------------------------------

/** What Legal Desk gets in its task box. The guest's name is left as a blank: it's filled in when they sign. */
export function releaseDraft(o: { show: string; episode?: string; date?: string; video?: boolean }): string {
  const ep = o.episode?.trim() ? `the episode “${o.episode.trim()}”` : "an upcoming episode";
  const when = o.date && isDay(o.date) ? ` on ${new Date(`${o.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}` : "";
  return `A guest release for the podcast “${o.show.trim()}”: the guest ([Guest name]) agrees to be recorded${when} for ${ep}, and that the show may edit the recording, publish it as audio${o.video ? " and video" : ""}, use short clips and the guest's name to promote it, with no payment either way. The guest can ask for a factual correction before it goes out, and can ask for it to be taken down later. One page, in plain words, with blanks for the names, ready to sign online.`;
}
