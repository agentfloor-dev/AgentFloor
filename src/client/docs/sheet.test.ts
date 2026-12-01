import { describe, expect, it } from "vitest";
import type { Cell } from "./attach";
import { buildTable, stackSheets } from "./sheet";

const jan: Cell[][] = [
  ["Region", "Product", "Revenue"],
  ["North", "Tea", 120],
  ["South", "Coffee", 80],
];
const feb: Cell[][] = [
  // same columns, another order and case
  ["revenue", "REGION", "Product"],
  [200, "North", "Coffee"],
];
const notes: Cell[][] = [
  ["Note", "Owner"],
  ["Check the totals", "Mia"],
];

describe("stacking sheets", () => {
  it("stacks matching sheets under a Sheet column, in the first sheet's column order", () => {
    const st = stackSheets([
      { name: "Jan", rows: jan },
      { name: "Feb", rows: feb },
    ]);
    expect(st.ok).toBe(true);
    if (!st.ok) return;
    expect(st.used).toEqual(["Jan", "Feb"]);
    expect(st.skipped).toEqual([]);
    expect(st.rows).toEqual([
      ["Sheet", "Region", "Product", "Revenue"],
      ["Jan", "North", "Tea", 120],
      ["Jan", "South", "Coffee", 80],
      ["Feb", "North", "Coffee", 200],
    ]);
    const t = buildTable(st.rows);
    expect(t.columns).toEqual(["Sheet", "Region", "Product", "Revenue"]);
    expect(t.types.Revenue).toBe("number");
    expect(t.rows).toHaveLength(3);
  });

  it("skips sheets with other columns, and empty rows", () => {
    const mar: Cell[][] = [[null, null, null], ...jan.slice(0, 1), ["East", "Tea", 50], [null, "", null]];
    const st = stackSheets([
      { name: "Jan", rows: jan },
      { name: "Notes", rows: notes },
      { name: "Mar", rows: mar },
    ]);
    expect(st.ok).toBe(true);
    if (!st.ok) return;
    expect(st.used).toEqual(["Jan", "Mar"]);
    expect(st.skipped).toEqual(["Notes"]);
    expect(st.rows.slice(1).map((r) => r[0])).toEqual(["Jan", "Jan", "Mar"]);
    expect(st.rows[3]).toEqual(["Mar", "East", "Tea", 50]);
  });

  it("refuses sheets that don't share columns", () => {
    const st = stackSheets([
      { name: "Jan", rows: jan },
      { name: "Notes", rows: notes },
    ]);
    expect(st).toEqual({ ok: false, reason: "The sheets need the same columns to be mixed." });
    // an extra column is not the same set of columns
    const wider: Cell[][] = [["Region", "Product", "Revenue", "Cost"], ["West", "Tea", 10, 4]];
    expect(stackSheets([{ name: "Jan", rows: jan }, { name: "Apr", rows: wider }]).ok).toBe(false);
  });

  it("keeps the row limit for the stacked table", () => {
    const st = stackSheets(
      [
        { name: "Jan", rows: jan },
        { name: "Feb", rows: feb },
      ],
      2,
    );
    expect(st.ok).toBe(false);
    if (st.ok) return;
    expect(st.reason).toMatch(/3 rows.*limit is 2 rows/);
  });
});
