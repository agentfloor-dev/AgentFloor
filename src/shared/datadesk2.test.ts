import { describe, expect, it } from "vitest";
import { readTable } from "./datadesk";
import { bestCsv, cohortSvg, forecast, forecastCsv, forecastSvg, joinTables, level2, monthFacts, monthMarkdown, monthReport, monthsSvg, oddCsv, oddDays, oddSvg, parseMonthNotes, retention, retentionCsv, suggestJoin, daily } from "./datadesk2";

// A small made-up shop: 150 days of orders (Jul 1 to Nov 27 2026), a steady weekday pattern with slow growth,
// customers who come back, one huge day (Oct 9, all Gift Box) and a customer list to join.
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const START = Date.parse("2026-07-01T00:00:00Z"), DAY = 86_400_000;

function orders() {
  const r = rng(7);
  const rows: (string | number | null)[][] = [["Order", "Date", "Customer email", "Product", "Total"]];
  let id = 1000;
  for (let i = 0; i < 150; i++) {
    const day = iso(START + i * DAY);
    const wd = new Date(START + i * DAY).getUTCDay();
    const n = 4 + (wd === 6 || wd === 0 ? 3 : 0) + Math.floor(i / 50) + (day === "2026-10-09" ? 40 : 0) - (day === "2026-08-12" ? 99 : 0); // Aug 12: the shop was down
    for (let k = 0; k < n; k++) {
      const who = r() < 0.5 ? Math.floor(r() * 40) : 40 + i * 10 + k; // half are regulars
      const product = day === "2026-10-09" ? "Gift Box" : ["Candle", "Mug", "Soap"][Math.floor(r() * 3)];
      rows.push([`#${id++}`, day, `c${who}@shop.test`, product, `$${(20 + Math.round(r() * 2000) / 100).toFixed(2)}`]);
    }
  }
  return rows;
}
function customers() {
  const rows: (string | number | null)[][] = [["Customer email", "Plan", "City"]];
  for (let i = 0; i < 40; i++) rows.push([`C${i}@shop.test `, i % 3 ? "Basic" : "Club", ["Leeds", "Austin", "Lyon"][i % 3]]);
  rows.push(["nobody@shop.test", "Club", "Oslo"]);
  return rows;
}

const A = readTable(orders(), "orders.csv").table;
const B = readTable(customers(), "customers.csv").table;

describe("Data Desk level 2", () => {
  it("finds the shared column and joins the second file", () => {
    const s = suggestJoin(A, B);
    expect(s?.a).toBe("Customer email");
    expect(s?.b).toBe("Customer email");
    const j = joinTables(A, B, s!.a, s!.b, "customers.csv")!;
    expect(j.table.rows.length).toBe(A.rows.length);
    expect(j.report.added).toEqual(["Plan", "City"]);
    expect(j.report.matched).toBeGreaterThan(0);
    expect(j.report.matched + j.report.unmatched).toBe(A.rows.length);
    expect(j.report.unusedB).toBe(1); // nobody@ never bought
    // matched case and spaces apart: "C3@shop.test " joins "c3@shop.test"
    const ie = j.table.columns.findIndex((c) => c.name === "Customer email"), ip = j.table.columns.findIndex((c) => c.name === "Plan");
    const row = j.table.rows.find((x) => x[ie] === "c3@shop.test");
    expect(row?.[ip]).toBe("Club");
    expect(joinTables(A, B, "nope", "Plan", "x.csv")).toBeNull();
  });

  it("counts customers who came back by the month they first bought", () => {
    const r = retention(A)!;
    expect(r.customerCol).toBe("Customer email");
    expect(r.returning).toBeGreaterThanOrEqual(30);
    expect(r.returningPct).toBeGreaterThan(0);
    expect(r.returningPct).toBeLessThan(100);
    expect(r.cohorts[0].month).toBe("2026-07");
    expect(r.cohorts[0].back[0]).toBeGreaterThan(0);
    // November ends part-way in the file: nobody can be counted as back in it yet
    expect(r.cohorts.find((c) => c.month === "2026-10")!.back[0]).toBeNull();
    expect(r.cohorts.find((c) => c.month === "2026-09")!.back[0]).not.toBeNull();
    expect(r.best.length).toBeGreaterThan(0);
    expect(r.best[0].orders).toBeGreaterThanOrEqual(r.best[r.best.length - 1].orders);
    expect(retentionCsv(r).split("\n")[0]).toMatch(/^first_month,new_customers,back_after_1_month_pct/);
    expect(bestCsv(r)).toContain("shop.test");
    expect(cohortSvg(r)).toMatch(/^<svg/);
  });

  it("rings the huge day and says what stood out", () => {
    const d = daily(A)!;
    expect(d.days.length).toBe(150);
    const o = oddDays(A, d)!;
    const big = o.days.find((x) => x.date === "2026-10-09");
    expect(big?.dir).toBe("up");
    expect(big!.ratio!).toBeGreaterThan(3);
    expect(big?.standout?.value).toBe("Gift Box");
    expect(big!.rows.length).toBeGreaterThan(40);
    expect(oddCsv(o.days)).toContain("2026-10-09");
    // a day with nothing at all, on a weekday that usually sells, is odd too
    const empty = o.days.find((x) => x.date === "2026-08-12");
    expect(empty?.dir).toBe("down");
    expect(empty?.value).toBe(0);
    expect(oddSvg(d, o.days)).toContain("Oct 9");
  });

  it("forecasts the next 30 and 90 days with a range, leaving the odd day out", () => {
    const f = forecast(A)!;
    expect(f.path.length).toBe(90);
    expect(f.path[0].date).toBe("2026-11-27"); // the last day in the file may be part-way: it is forecast, not counted
    expect(f.next30.low).toBeLessThan(f.next30.total);
    expect(f.next30.high).toBeGreaterThan(f.next30.total);
    expect(f.next90.total).toBeGreaterThan(f.next30.total);
    // close to the last 30 days (a slow, steady shop), not pulled up by the huge day
    expect(f.next30.total / f.last30).toBeGreaterThan(0.8);
    expect(f.next30.total / f.last30).toBeLessThan(1.4);
    expect(forecastCsv(f).split("\n").length).toBe(92);
    expect(forecastSvg(f, daily(A)!)).toContain("NEXT 90 DAYS");
    // too little history: no forecast
    expect(forecast(readTable(orders().slice(0, 60), "short.csv").table)).toBeNull();
  });

  it("reports the latest whole month against the one before", () => {
    const m = monthReport(A)!;
    expect(m.month).toBe("2026-10"); // November isn't over in the file
    expect(m.prev).toBe("2026-09");
    expect(m.total).toBeGreaterThan(m.prevTotal!);
    expect(m.bestDay?.date).toBe("2026-10-09");
    expect(m.by?.col).toBe("Product");
    expect(m.newCustomers).toBeGreaterThan(0);
    expect(monthsSvg(m)).toMatch(/^<svg/);
  });

  it("gives the team totals only, and drops a note with a number that isn't in them", () => {
    const l = level2(A);
    const facts = monthFacts(l.month!, l.ret, l.fc, l.odd?.days ?? []);
    expect(facts).not.toContain("@");
    expect(facts).toContain("October 2026");
    const total = facts.match(/this month: (\$[\d,.]+)/)![1];
    const notes = parseMonthNotes(JSON.stringify({ headline: `October came in at ${total}.`, notes: ["Sales were up 4,000% on September.", "The big day was 2026-10-09."], next: ["Plan for the next gift rush."] }), facts)!;
    expect(notes.headline).toContain(total);
    expect(notes.notes).toEqual(["The big day was 2026-10-09."]);
    expect(notes.dropped).toEqual(["Sales were up 4,000% on September."]);
    expect(parseMonthNotes("no json here", facts)).toBeNull();
    const md = monthMarkdown("Shop", l, notes);
    expect(md).toContain("# October 2026: the monthly report");
    expect(md).toContain("## Odd days");
    expect(md).not.toContain("@shop.test");
  });

  it("says nothing it can't back up when there are no dates", () => {
    const t = readTable([["Name", "Score"], ["a", 1], ["b", 2], ["c", 3]], "x.csv").table;
    const l = level2(t);
    expect(l.month).toBeNull();
    expect(l.fc).toBeNull();
    expect(l.odd).toBeNull();
    expect(monthMarkdown("x", l, null)).toBe("");
  });
});
