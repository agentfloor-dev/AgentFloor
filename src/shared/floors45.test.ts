import { describe, expect, it } from "vitest";
import { booksCsv, booksRows, budgetFlows, forecastFlows, forecastWeeks, releaseDraft } from "./floors45";
import { forecast, type Books, type Txn } from "./finance";
import { plannedWeeks } from "./handoff";

const tx = (row: number, date: string, amount: number, category: string, merchant = "Shop", extra: Partial<Txn> = {}): Txn => ({ row, date, desc: `Card ${merchant} 4411 John Smith`, merchant, amount, category, by: "rule", ...extra });

describe("the books for Data Desk", () => {
  const txns = [
    tx(1, "2026-10-02", 1200, "Sales & income", "Stripe"),
    tx(2, "2026-10-05", -300, "Rent", "Landlord LLC"),
    tx(3, "2026-11-01", -500, "Transfers", "Savings"),
    tx(4, "2026-11-03", -120.5, "Software", "=cmd|' /C calc'!A0"),
    tx(5, "2026-11-04", 500, "Transfers", "Savings", { pair: 3 }),
    tx(6, "2026-11-20", -80, "Rent", "Landlord LLC"),
  ];
  it("leaves out transfers and descriptions, and adds up in and out", () => {
    const b = booksRows(txns);
    expect(b.rows.map((r) => r.date)).toEqual(["2026-10-02", "2026-10-05", "2026-11-03", "2026-11-20"]);
    expect(b.transfers).toBe(2);
    expect(b.moneyIn).toBe(1200);
    expect(b.moneyOut).toBe(500.5);
    expect(b.top).toEqual({ category: "Rent", amount: 380 });
    expect(b.months).toBe(2);
    const csv = booksCsv(b);
    expect(csv.split("\n")[0]).toBe("txn,date,merchant,category,in_or_out,amount");
    expect(csv.split("\n")[1]).toBe("T1,2026-10-02,Stripe,Sales & income,in,1200");
    // the account column only when there are accounts
    expect(booksCsv(booksRows([tx(1, "2026-10-02", 5, "Sales & income", "A", { account: "Checking" }), tx(2, "2026-10-03", -5, "Rent", "B", { account: "Savings" })])).split("\n")[0]).toBe("txn,date,merchant,category,in_or_out,amount,account");
    expect(csv).not.toContain("John Smith");
    // a merchant that looks like a formula can't run in a spreadsheet
    expect(csv).toContain(`"'=cmd|' /C calc'!A0"`);
  });
  it("keeps two real purchases that look alike as two rows", () => {
    const b = booksRows([tx(1, "2026-10-26", -8.5, "Meals", "Blue Bottle"), tx(2, "2026-10-26", -8.5, "Meals", "Blue Bottle")]);
    const lines = booksCsv(b).trim().split("\n").slice(1);
    expect(lines).toHaveLength(2);
    expect(new Set(lines).size).toBe(2);
  });
  it("keeps the newest rows when the file would be too big", () => {
    const many = Array.from({ length: 50 }, (_, i) => tx(i + 1, `2026-11-${String((i % 28) + 1).padStart(2, "0")}`, -10, "Supplies"));
    const b = booksRows(many, 600);
    expect(b.cut).toBeGreaterThan(0);
    expect(b.rows.length + b.cut).toBe(50);
    expect(b.to).toBe("2026-11-28");
  });
});

describe("the sales forecast for Finance Desk", () => {
  const path = Array.from({ length: 90 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 11, 12 + i)).toISOString().slice(0, 10);
    return { date, value: 100, low: 70, high: 130 };
  });
  it("starts today, in weeks of seven, with a careful low end", () => {
    const w = forecastWeeks({ unit: "money", path }, "2026-12-15");
    expect(w[0]).toEqual({ start: "2026-12-15", end: "2026-12-21", days: 7, likely: 700, low: Math.round((700 - Math.sqrt(7 * 900)) * 100) / 100 });
    // 90 days from Dec 12 run to Mar 11: week 13 starts Mar 9 with 3 days left
    expect(w).toHaveLength(13);
    expect(w[12]).toMatchObject({ start: "2027-03-09", end: "2027-03-11", days: 3, likely: 300 });
  });
  it("is empty when it isn't money or ends before today", () => {
    expect(forecastWeeks({ unit: "count", path }, "2026-12-15")).toEqual([]);
    expect(forecastWeeks({ unit: "money", path }, "2027-06-01")).toEqual([]);
  });
  it("stands in for the usual income in the weeks it covers", () => {
    const flows = forecastFlows(forecastWeeks({ unit: "money", path }, "2026-12-15", 2), false, "Revenue");
    expect(flows).toHaveLength(2);
    expect(flows.every((f) => f.sales && f.amount === 700 && f.every === "once")).toBe(true);
    const weeks = plannedWeeks(flows, "2026-12-15", 3);
    expect(weeks.map((w) => w.sales)).toEqual([700, 700, null]);
    const books = { avgMonthlyIncome: (1000 * 52) / 12, avgMonthlyExpenses: 0 } as Books;
    const f = forecast(books, { salesPct: 0, costPct: 0, oneOff: 0, oneOffWeek: 1, start: 0 }, weeks);
    // weeks 1 and 2 take the forecast (700), not the average (1,000) plus the forecast
    expect(f.weeks.slice(0, 3).map((w) => w.inflow)).toEqual([700, 700, 1000]);
    const up = forecast(books, { salesPct: 10, costPct: 0, oneOff: 0, oneOffWeek: 1, start: 0 }, weeks);
    expect(up.weeks[0].inflow).toBe(770);
  });
  it("adds to the income when it's money other desks expect", () => {
    const weeks = plannedWeeks([{ id: "p", label: "Pre-orders", amount: 250, every: "once", start: "2026-12-16", from: "commerce" }], "2026-12-15", 1);
    expect(weeks[0].sales).toBeNull();
    const f = forecast({ avgMonthlyIncome: (1000 * 52) / 12, avgMonthlyExpenses: 0 } as Books, { salesPct: 0, costPct: 0, oneOff: 0, oneOffWeek: 1, start: 0 }, weeks);
    expect(f.weeks[0].inflow).toBe(1250);
  });
});

describe("an event's budget for Finance Desk", () => {
  it("is money out on the day, one flow per line", () => {
    const f = budgetFlows("Thank-You Night", [{ item: "Coffee bar", line: 240 }, { item: "Free item", line: 0 }, { item: "Room", line: 400.456 }], "2027-01-07");
    expect(f.map((x) => [x.label, x.amount, x.start, x.every, x.from])).toEqual([
      ["Thank-You Night: Coffee bar", -240, "2027-01-07", "once", "events"],
      ["Thank-You Night: Room", -400.46, "2027-01-07", "once", "events"],
    ]);
    expect(new Set(f.map((x) => x.id)).size).toBe(2);
    expect(budgetFlows("X", [{ item: "Room", line: 10 }], "next week")).toEqual([]);
  });
});

describe("a guest release for Legal Desk", () => {
  it("leaves the guest's name as a blank", () => {
    const d = releaseDraft({ show: "The Monthly Grind", episode: "December, in Numbers", date: "2027-01-12", video: true });
    expect(d).toContain("[Guest name]");
    expect(d).toContain("“The Monthly Grind”");
    expect(d).toContain("Tuesday, January 12, 2027");
    expect(d).toContain("audio and video");
    expect(releaseDraft({ show: "Show" })).toContain("an upcoming episode");
  });
});

describe("the routes between floors 4 and 5", async () => {
  const { ROUTES, isTaskDesk } = await import("./handoff");
  it("go to the right people", () => {
    expect(ROUTES.books).toEqual({ from: "finance", to: "data", by: "caleb", for: "tariq" });
    expect(ROUTES.forecast).toEqual({ from: "data", to: "finance", by: "marlow", for: "malik" });
    expect(ROUTES.budget).toEqual({ from: "events", to: "finance", by: "nico", for: "tomas" });
    expect(ROUTES.release).toEqual({ from: "podcast", to: "legal", by: "quinn", for: "declan" });
    expect(isTaskDesk("legal")).toBe(true);
    expect(isTaskDesk("finance")).toBe(false);
  });
});
