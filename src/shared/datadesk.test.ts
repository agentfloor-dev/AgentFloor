import { describe, expect, it } from "vitest";
import { answerText, chartSvg, checkNumbers, cleanQuery, compareLast, dashFrom, dashSchema, factsForTeam, kpis, parseDate, parseNum, parseReading, periodSpan, readTable, runQuery, tidyCsv, type DataKit } from "./datadesk";

const RAW: (string | number | null)[][] = [
  ["Sales export", null, null, null, null],
  ["Date", "Region", "Product", "Revenue", "Customer email"],
  ["2026-11-02", "West", "Mug", "$1,200.00", "a@x.com"],
  ["11/03/2026", "west ", "Mug", "300", "b@x.com"],
  ["2026-11-03", "East", "Plate", "(50)", "c@x.com"],
  [null, null, null, null, null],
  ["2026-11-03", "East", "Plate", "(50)", "c@x.com"],
  ["2026-11-10", "East", "Bowl", "400", "d@x.com"],
  ["2026-11-12", "West", "Mug", "100", "e@x.com"],
  ["2026-11-15", "North", "Bowl", "250.5", "f@x.com"],
];

describe("Data Desk", () => {
  it("reads numbers and dates written as text", () => {
    expect(parseNum("$1,234.50")).toBe(1234.5);
    expect(parseNum("(12)")).toBe(-12);
    expect(parseNum("1.234,50")).toBe(1234.5);
    expect(parseNum("12%")).toBe(12);
    expect(parseNum("abc")).toBeNull();
    expect(parseDate("11/03/2026")).toBe("2026-11-03");
    expect(parseDate("03/11/2026", true)).toBe("2026-11-03");
    expect(parseDate("Dec 1, 2026")).toBe("2026-12-01");
    expect(parseDate("2026-02-30")).toBeNull();
  });

  it("tidies the file and keeps a note of every fix", () => {
    const { table, cleaning } = readTable(RAW, "sales.csv");
    expect(cleaning.headerRow).toBe(1);
    expect(table.columns.map((c) => c.kind)).toEqual(["date", "category", "category", "number", "personal"]);
    expect(table.rows).toHaveLength(6);
    const fixes = Object.fromEntries(cleaning.fixes.map((f) => [f.what, f.n]));
    expect(fixes["blank rows removed"]).toBe(1);
    expect(fixes["duplicate rows removed"]).toBe(1);
    expect(fixes["values spelled several ways made the same"]).toBe(1);
    const rev = table.columns[3];
    expect(rev.money).toBe("$");
    expect(rev.sum).toBe(2200.5);
  });

  it("answers queries in code, and keeps personal columns out", () => {
    const { table } = readTable(RAW);
    const a = runQuery(table, { measure: "Revenue", agg: "sum", by: "Region", period: null, filters: [], top: null, sort: "desc" });
    expect(a.rows[0]).toEqual({ label: "West", value: 1600, n: 3 });
    expect(answerText({ measure: "Revenue", agg: "sum", by: "Region", period: null, filters: [], top: null, sort: "desc" }, a)).toContain("West comes first at $1,600");
    const f = runQuery(table, { measure: null, agg: "count", by: null, period: null, filters: [{ col: "Product", op: "=", value: "mug" }], top: null, sort: "desc" });
    expect(f.rows[0].value).toBe(3);
    expect(runQuery(table, { measure: null, agg: "count", by: "Customer email", period: null, filters: [], top: null, sort: "desc" }).error).toMatch(/personal/);
    expect(cleanQuery({ measure: "Revenue", agg: "sum", by: "Customer email" }, table)).toBeNull();
    expect(cleanQuery({ measure: "Nope", agg: "sum", by: null }, table)).toBeNull();
    const facts = factsForTeam(table, readTable(RAW).cleaning, null);
    expect(facts).not.toContain("a@x.com");
    expect(facts).toContain("Personal");
  });

  it("compares the latest week with the one before", () => {
    const { table } = readTable(RAW);
    const c = compareLast(table)!;
    expect(c.period).toBe("week");
    expect(c.cur).toEqual({ from: "2026-11-09", to: "2026-11-15" });
    const rev = c.measures.find((m) => m.col === "Revenue")!;
    expect(rev.cur).toBe(750.5);
    expect(rev.prev).toBe(1450);
  });

  it("drops sentences with numbers that aren't in the facts", () => {
    const { kept, dropped } = checkNumbers(["Revenue was 2,200.5 in all.", "Revenue grew 37% this week.", "There are 3 regions."], "Total 2200.5");
    expect(kept).toEqual(["Revenue was 2,200.5 in all.", "There are 3 regions."]);
    expect(dropped).toHaveLength(1);
  });

  it("parses the reading, and the dashboard carries totals only", () => {
    const { table, cleaning } = readTable(RAW);
    const facts = factsForTeam(table, cleaning, compareLast(table));
    const rd = parseReading(JSON.stringify({ about: "Sales.", findings: ["West brings in 1600."], charts: [{ title: "By region", kind: "bar", query: { measure: "Revenue", agg: "sum", by: "Region" } }, { title: "Bad", query: { measure: "Customer email", agg: "count", by: null } }] }), table, facts)!;
    expect(rd.charts).toHaveLength(1);
    const kit: DataKit = { name: "Sales", file: "sales.csv", table, cleaning, reading: rd, charts: rd.charts.map((c) => ({ ...c, answer: runQuery(table, c.query) })), compare: compareLast(table), weekly: null, asks: [] };
    const d = dashFrom(kit, "2026-12-12");
    expect(dashSchema.safeParse(d).success).toBe(true);
    expect(JSON.stringify(d)).not.toContain("@x.com");
    expect(kpis(kit)[1].value).toBe("$2,200.50");
    expect(chartSvg(d.charts[0])).toContain("<svg");
    expect(chartSvg({ ...d.charts[0], rows: [{ label: "<script>", value: 1 }, { label: "b", value: 2 }] })).not.toContain("<script>");
  });

  it("says when the file only covers part of a week, so a short last week isn't read as a drop", () => {
    // Sep 1 (a Tuesday) to Nov 30, 2026 (a Monday): weeks, the first and last ones only partly covered
    const rows: (string | number)[][] = [["Date", "Revenue"]];
    for (let d = Date.UTC(2026, 8, 1); d <= Date.UTC(2026, 10, 30); d += 86_400_000) rows.push([new Date(d).toISOString().slice(0, 10), "$10.00"]);
    const { table, cleaning } = readTable(rows);
    const facts = factsForTeam(table, cleaning, null);
    expect(facts).toMatch(/2026-11-30 \$10 \(only to 2026-11-30, part of the week\)\./);
    expect(facts).toContain("2026-11-23 $70;");
    expect(periodSpan("2026-02", "month")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodSpan("2026-11-30", "day")).toBeNull();
  });

  it("writes a tidy CSV without formulas", () => {
    const { table } = readTable([["Name of thing", "Amount"], ["=HYPERLINK(1)", "5"], ["b", "6"]]);
    expect(tidyCsv(table)).toContain("'=HYPERLINK(1)");
  });
});
