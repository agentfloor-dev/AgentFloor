import { describe, expect, it } from "vitest";
import type { Txn } from "./finance";
import type { Level2 } from "./datadesk2";
import type { ContractDoc } from "./legal";
import { defaultNight, moneyCsv, nightTask, numbersCsv, renewals, renewalsCsv, yearMoney, yearNumbers, yearReport } from "./yearend";

const tx = (row: number, date: string, amount: number, category: string): Txn => ({ row, date, desc: "x", merchant: "M", amount, category, by: "rule" });

describe("the year's money", () => {
  const txns = [
    tx(1, "2025-12-20", 999, "Sales & income"),
    tx(2, "2026-08-03", 1000, "Sales & income"),
    tx(3, "2026-08-10", -400, "Rent & utilities"),
    tx(4, "2026-08-30", -100, "Transfers"),
    tx(5, "2026-09-02", 800, "Sales & income"),
    tx(6, "2026-09-15", -900, "Payroll & contractors"),
    tx(7, "2026-09-29", -50, "Software & subscriptions"),
    tx(8, "2026-10-04", 300, "Sales & income"),
  ];
  const m = yearMoney(txns, "USD", 2026)!;
  it("keeps to the year, leaves transfers out and adds up each month", () => {
    expect(m.months.map((x) => [x.month, x.income, x.expenses, x.net])).toEqual([
      ["2026-08", 1000, 400, 600],
      ["2026-09", 800, 950, -150],
      ["2026-10", 300, 0, 300],
    ]);
    expect([m.income, m.expenses, m.net]).toEqual([2100, 1350, 750]);
  });
  it("only counts whole months for the best, the hardest and the month closed", () => {
    // the books stop on Oct 4, so October is part of a month
    expect(m.months.map((x) => x.whole)).toEqual([true, true, false]);
    expect(m.best).toEqual({ month: "2026-08", net: 600 });
    expect(m.worst).toEqual({ month: "2026-09", net: -150 });
    expect(m.closed).toEqual({ month: "2026-09", income: 800, expenses: 950, net: -150, vsPrev: -750 });
    expect(m.spend[0]).toMatchObject({ category: "Payroll & contractors", total: 900 });
  });
  it("is null when the year isn't in the books", () => {
    expect(yearMoney(txns, "USD", 2024)).toBeNull();
  });
  it("counts a month as whole when the books run to within three days of its end", () => {
    const y = yearMoney([tx(1, "2026-11-02", 10, "Sales & income"), tx(2, "2026-11-28", 10, "Sales & income")], "USD", 2026)!;
    expect(y.months[0].whole).toBe(true);
    expect(moneyCsv(y).split("\n")[1]).toBe("2026-11,20,0,20,yes");
  });
});

describe("the year in numbers", () => {
  const l2 = {
    month: { month: "2026-11", measure: "Revenue", unit: "money", symbol: "$", months: [{ month: "2025-12", total: 5, rows: 1 }, { month: "2026-07", total: 100, rows: 4 }, { month: "2026-08", total: 80, rows: 3 }, { month: "2026-11", total: 150, rows: 5 }, { month: "2026-12", total: 40, rows: 2 }] },
    odd: { days: [{ date: "2026-08-02" }, { date: "2025-12-01" }], checked: 100 },
    fc: { next90: { total: 900, low: 700, high: 1100 } },
  } as unknown as Level2;
  const n = yearNumbers(l2, 2026)!;
  it("takes the year's months, with the latest whole month as the last whole one", () => {
    expect(n.months.map((x) => [x.month, x.whole])).toEqual([["2026-07", true], ["2026-08", true], ["2026-11", true], ["2026-12", false]]);
    expect(n.total).toBe(370);
    expect(n.best).toEqual({ month: "2026-11", total: 150 });
    expect(n.slowest).toEqual({ month: "2026-08", total: 80 });
    expect(n.change).toEqual({ from: "2026-07", to: "2026-11", pct: 50 });
    expect(n.odd).toBe(1);
    expect(n.quarter).toEqual({ total: 900, low: 700, high: 1100 });
    expect(numbersCsv(n).split("\n")[0]).toBe("month,revenue,rows,whole_month");
  });
  it("is null without months in that year", () => {
    expect(yearNumbers(l2, 2030)).toBeNull();
    expect(yearNumbers({ ...l2, month: null } as Level2, 2026)).toBeNull();
  });
});

describe("next year's contracts", () => {
  const doc = (file: string, term: ContractDoc["review"] extends infer R ? R extends { term: infer T } ? T : never : never): ContractDoc => ({ file, text: "", removed: 0, review: { title: `${file} title`, summary: "", clauses: [], dates: [], term, missing: [], obligations: [] } as unknown as ContractDoc["review"] });
  const docs = [
    // renews by itself every 12 months from Jan 15 with 60 days' notice: the notice before Jan 15, 2027 is already past
    doc("harbor-msa.txt", { start: "2026-01-15", end: "2027-01-15", renews: true, noticeDays: 60 }),
    doc("lease.txt", { start: "2025-03-01", end: "2027-02-28", renews: false, noticeDays: 30 }),
    doc("later.txt", { start: "2026-01-01", end: "2028-06-30", renews: false, noticeDays: null }),
  ];
  it("lists the ends and the last days to say no that fall next year", () => {
    const r = renewals(docs, "2026-12-15", 2027);
    expect(r.map((x) => [x.date, x.file, x.kind])).toEqual([
      ["2027-01-15", "harbor-msa.txt", "end"],
      ["2027-01-29", "lease.txt", "notice"],
      ["2027-02-28", "lease.txt", "end"],
      ["2027-11-16", "harbor-msa.txt", "notice"],
    ]);
    expect(r[3].what).toBe("Last day to cancel before the next renewal");
    expect(renewalsCsv(r).split("\n")[0]).toBe("date,what,contract,file,note");
  });
});

describe("the report and the tasks", () => {
  it("names no customer and says every number comes from the books", () => {
    const money = yearMoney([tx(1, "2026-08-03", 1000, "Sales & income"), tx(2, "2026-08-31", -400, "Rent & utilities")], "USD", 2026);
    const md = yearReport({ business: "Tidewell", year: 2026, money, numbers: null, renew: [] });
    expect(md).toContain("# Tidewell: 2026 in review");
    expect(md).toContain("$1,000.00 in, $400.00 out, $600.00 left");
    expect(md).toContain("| August | $1,000.00 | $400.00 | $600.00 |");
    expect(nightTask("Tidewell", 2026, "2026-12-30", 20)).toContain("Wednesday, December 30, 2026");
  });
  it("starts the night on the 30th, or a week out when that's too close", () => {
    expect(defaultNight("2026-12-15", 2026)).toBe("2026-12-30");
    expect(defaultNight("2026-12-29", 2026)).toBe("2027-01-05");
  });
});
