import { describe, expect, it } from "vitest";
import { readTable, type Cell } from "./datadesk";
import { monthReport } from "./datadesk2";
import type { Txn } from "./finance";
import { addMonth, appendRows, stretchName, appendTxns, coverage, monthEnd, monthLabel, monthlyIcs, monthlyMarkdown, monthToClose, monthWaiting } from "./monthly";

const tx = (row: number, date: string, amount: number, desc = "Coffee", account?: string): Txn => ({ row, date, desc, merchant: desc, amount, category: "x", by: "rule", ...(account ? { account } : {}) });

describe("the month to close", () => {
  it("is the month before today's, across a new year too", () => {
    expect(monthToClose("2027-01-01")).toBe("2026-12");
    expect(monthToClose("2026-12-16")).toBe("2026-11");
    expect(addMonth("2026-12", 1)).toBe("2027-01");
    expect(addMonth("2027-01", -1)).toBe("2026-12");
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(monthLabel("2026-12")).toBe("December 2026");
  });
  it("waits until a month later than the last one closed", () => {
    expect(monthWaiting(null, "2027-01-02")).toBe("2026-12");
    expect(monthWaiting("2026-11", "2027-01-02")).toBe("2026-12");
    expect(monthWaiting("2026-12", "2027-01-31")).toBeNull();
    expect(monthWaiting("2026-12", "2027-02-01")).toBe("2027-01");
  });
  it("tells how far the files reach into the month", () => {
    expect(coverage("2026-11-30", "2026-12")).toBe("none");
    expect(coverage("2026-12-20", "2026-12")).toBe("part");
    expect(coverage("2026-12-31", "2026-12")).toBe("whole");
    expect(coverage(null, "2026-12")).toBe("none");
  });
});

describe("the kit's name", () => {
  it("moves the range on to the new last month", () => {
    expect(stretchName("Tidewell Coffee Orders, July to October 2026", "2026-11-30")).toBe("Tidewell Coffee Orders, July to November 2026");
    expect(stretchName("Business account, August to October 2026. How are we doing?", "2026-11-27")).toBe("Business account, August to November 2026. How are we doing?");
    expect(stretchName("Orders, Nov to December", "2027-01-31")).toBe("Orders, Nov to January");
    expect(stretchName("Orders, July to October 2026", "2027-01-31")).toBe("Orders, July to January 2027");
    expect(stretchName("Tidewell sales", "2026-11-30")).toBe("Tidewell sales");
  });
});

describe("adding the new bank file", () => {
  const old = [tx(1, "2026-11-20", -10), tx(2, "2026-11-30", -8.5), tx(3, "2026-11-30", -8.5), tx(4, "2026-11-30", 200, "Sale")];
  it("adds only what comes after the kit, and on its last day only the rows it doesn't hold yet", () => {
    // the export starts on Nov 30 again: two coffees already in, a third one is new; the Sale is already in
    const add = [tx(1, "2026-11-29", -4), tx(2, "2026-11-30", -8.5), tx(3, "2026-11-30", -8.5), tx(4, "2026-11-30", -8.5), tx(5, "2026-11-30", 200, "Sale"), tx(6, "2026-12-02", -30, "Rent"), tx(7, "2026-12-31", 500, "Sale")];
    const { txns, report } = appendTxns(old, add);
    expect(report).toEqual({ added: 3, skipped: 4, from: "2026-11-30", to: "2026-12-31" });
    expect(txns.length).toBe(7);
    expect(txns.filter((t) => t.date === "2026-11-30" && t.amount === -8.5).length).toBe(3);
    // numbered after the kit's rows, so answers can still point back to a row
    expect(txns.slice(4).map((t) => t.row)).toEqual([5, 6, 7]);
  });
  it("adds to one account only, numbered in that account's range", () => {
    const two = [tx(1, "2026-11-30", -5, "Coffee", "Checking"), tx(100_001, "2026-11-10", -9, "Card fee", "Card")];
    const { txns, report } = appendTxns(two, [tx(1, "2026-11-15", -9, "Card fee"), tx(2, "2026-12-03", -12, "Card fee")], "Card");
    expect(report.added).toBe(2);
    expect(txns.filter((t) => t.account === "Card").map((t) => t.row)).toEqual([100_001, 100_002, 100_003]);
    expect(txns.every((t) => t.account)).toBe(true);
  });
  it("adds nothing when the export is the same as before", () => {
    expect(appendTxns(old, old).report).toEqual({ added: 0, skipped: 4, from: null, to: null });
  });
});

describe("adding the new sales file", () => {
  const raw = (rows: Cell[][]): Cell[][] => [["Date", "Product", "Amount"], ...rows];
  const base = readTable(raw([["2026-10-03", "Beans", 20], ["2026-11-02", "Beans", 30], ["2026-11-30", "Mug", 12], ["2026-11-30", "Cup", 9]])).table;
  it("matches the columns by name, skips the overlap and works the totals out again", () => {
    const add = readTable([["amount", "date", "product", "Store"], [12, "2026-11-30", "Mug"], [9, "2026-11-30", "Cup"], [14, "2026-11-30", "Mug"], [40, "2026-12-05", "Beans"], [25, "2026-12-31", "Grinder"]], "dec.csv").table;
    const out = appendRows(base, add);
    if ("error" in out) throw new Error(out.error);
    expect(out.report).toMatchObject({ added: 3, skipped: 2, from: "2026-11-30", to: "2026-12-31", missing: [] });
    const amt = out.table.columns.find((c) => c.name === "Amount")!;
    expect(amt.sum).toBe(20 + 30 + 12 + 9 + 14 + 40 + 25);
    expect(out.table.columns.find((c) => c.kind === "date")!.to).toBe("2026-12-31");
    // December is now a whole month for the report
    expect(monthReport(out.table)?.month).toBe("2026-12");
  });
  it("says why when the date column isn't there", () => {
    const add = readTable([["Product", "Amount"], ["Beans", 4], ["Mug", 5]]).table;
    expect(appendRows(base, add)).toEqual({ error: expect.stringContaining("Date") });
  });
});

describe("the reminder and the page", () => {
  it("is a calendar file for the 1st of every month", () => {
    const ics = monthlyIcs("https://agentfloor.works/office", "2026-12-16", "Tidewell, Coffee", new Date("2026-12-16T10:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20270101");
    expect(ics).toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=1");
    expect(ics).toContain("SUMMARY:Your month is ready to close for Tidewell\\, Coffee");
    expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
  });
  it("puts the close and the report under one heading each", () => {
    const md = monthlyMarkdown({ business: "Tidewell", month: "2026-12", close: "## Month close: 2026-12\n\n| a |\n\n### Evelyn's read\n\nok", report: "# December 2026: the monthly report\n\n## The month in figures\n\nx", notes: ["Added 31 bank lines."] });
    expect(md.startsWith("# Tidewell: December 2026")).toBe(true);
    expect(md).toContain("## The month closed (Finance Desk)");
    expect(md).toContain("#### Evelyn's read");
    expect(md).toContain("## The monthly report (Data Desk)\n\n### The month in figures");
    expect(md).not.toContain("# December 2026: the monthly report");
  });
});
