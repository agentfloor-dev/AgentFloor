import { describe, expect, it } from "vitest";
import { budgetVsActual, buildBooks, categorize, defaultBudget, factsMarkdown, forecast, merchantOf, parseBooks, parseDate, parseInvoices, parseMoney, parseQuery, parseTax, readTransactions, runQuery, unsorted, withCategories } from "./finance";

const BANK = [
  ["Date", "Description", "Amount", "Balance"],
  ["01/15/2026", "STRIPE PAYOUT 88213", "2,400.00", "5,400.00"],
  ["01/16/2026", "GOOGLE *WORKSPACE 4421", "-12.00", "5,388.00"],
  ["01/20/2026", "ACME SUPPLY CO 991", "-640.50", "4,747.50"],
  ["02/02/2026", "Transfer to savings", "-1,000.00", "3,747.50"],
  ["02/15/2026", "STRIPE PAYOUT 90122", "2,650.00", "6,397.50"],
  ["02/16/2026", "GOOGLE *WORKSPACE 5521", "-12.00", "6,385.50"],
  ["02/18/2026", "BLUE BOTTLE COFFEE #12", "(8.50)", "6,377.00"],
  ["02/18/2026", "BLUE BOTTLE COFFEE #12", "(8.50)", "6,368.50"],
  ["03/14/2026", "STRIPE PAYOUT 93001", "2,900.00", "9,268.50"],
  ["03/16/2026", "GOOGLE *WORKSPACE 6621", "-12.00", "9,256.50"],
  ["03/22/2026", "Kettle & Co Roasters", "-410.00", "8,846.50"],
  ["04/02/2026", "ADP PAYROLL", "-1,800.00", "7,046.50"],
];

describe("Finance Desk reads a bank export", () => {
  it("reads money in all the usual shapes", () => {
    expect(parseMoney("$1,234.56")).toBe(1234.56);
    expect(parseMoney("(45.00)")).toBe(-45);
    expect(parseMoney("-12,50 €")).toBe(-12.5);
    expect(parseMoney("1.234,56")).toBe(1234.56);
    expect(parseMoney("hello")).toBeNull();
    expect(parseMoney(-3)).toBe(-3);
  });
  it("reads dates month first, day first and ISO", () => {
    expect(parseDate("03/04/2026", false)).toBe("2026-03-04");
    expect(parseDate("03/04/2026", true)).toBe("2026-04-03");
    expect(parseDate("2026-12-05", false)).toBe("2026-12-05");
    expect(parseDate(46000, false)).toMatch(/^2025-/);
    expect(parseDate("13/13/2026", false)).toBeNull();
  });
  it("finds the columns, sorts each transaction and keeps the last balance", () => {
    const r = readTransactions(BANK);
    expect(r.txns).toHaveLength(12);
    expect(r.columns).toMatchObject({ date: "Date", desc: "Description", amount: "Amount", balance: "Balance" });
    expect(r.endBalance).toBe(7046.5);
    const cat = (d: string) => r.txns.find((t) => t.desc.startsWith(d))!.category;
    expect(cat("STRIPE")).toBe("Sales & income");
    expect(cat("GOOGLE")).toBe("Software & subscriptions");
    expect(cat("Transfer")).toBe("Transfers");
    expect(cat("BLUE BOTTLE")).toBe("Meals");
    expect(cat("ADP")).toBe("Payroll & contractors");
    expect(cat("Kettle")).toBe("Other expenses");
  });
  it("reads debit and credit columns, day-first dates and a payment export's Net", () => {
    const r = readTransactions([["Posted date", "Details", "Debit", "Credit"], ["15/01/2026", "Rent January", "1200", ""], ["20/01/2026", "Client payment", "", "900"]]);
    expect(r.txns.map((t) => [t.date, t.amount])).toEqual([["2026-01-15", -1200], ["2026-01-20", 900]]);
    const s = readTransactions([["Created (UTC)", "Description", "Amount", "Fee", "Net", "Currency"], ["2026-02-01 10:00", "Order 1001", "50.00", "-1.75", "48.25", "usd"]]);
    expect(s.txns[0].amount).toBe(48.25);
    expect(s.currency).toBe("USD");
  });
  it("says clearly when it can't read the file", () => {
    expect(() => readTransactions([["Name", "City"], ["A", "B"]])).toThrow(/columns/);
  });
  it("takes the numbers out of merchant names", () => {
    expect(merchantOf("AMZN Mktp US*2K4L19 #8891 Seattle WA")).toBe("AMZN Mktp US Seattle");
    expect(merchantOf("GOOGLE *WORKSPACE 4421")).toBe("GOOGLE");
    expect(merchantOf("POS PURCHASE 4411 card xx1234 BLUE BOTTLE")).toBe("BLUE BOTTLE");
    expect(merchantOf("ACH PAYMENT RENT BRICK STUDIOS LLC")).toBe("RENT BRICK STUDIOS LLC");
    expect(categorize("Uber Eats order", -20)).toBe("Meals");
    expect(categorize("Uber trip", -20)).toBe("Travel");
    expect(categorize("Stripe fee", 5)).not.toBe("Bank & payment fees");
  });
});

describe("the books, worked out in code", () => {
  const r = readTransactions(BANK);
  const b = buildBooks(r.txns, r.currency, r.endBalance);
  it("adds up the months without transfers", () => {
    expect(b.months.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04"]);
    const feb = b.months[1];
    expect(feb.income).toBe(2650);
    expect(feb.expenses).toBe(29); // the transfer isn't an expense
    expect(b.income).toBe(7950);
    expect(b.net).toBe(r2(7950 - b.expenses));
  });
  it("doesn't call payroll or rent a subscription", () => {
    const t = readTransactions([["Date", "Description", "Amount"], ["01/15/2026", "GUSTO PAYROLL", "-3200"], ["02/15/2026", "GUSTO PAYROLL", "-3200"], ["01/01/2026", "Rent office", "-1450"], ["02/01/2026", "Rent office", "-1450"], ["01/05/2026", "Notion", "-10"], ["02/05/2026", "Notion", "-10"]]);
    expect(buildBooks(t.txns).subscriptions.map((x) => x.merchant)).toEqual(["Notion"]);
  });
  it("finds the subscription and the duplicate coffee", () => {
    expect(b.subscriptions.map((s) => [s.merchant, s.each, s.months])).toEqual([["GOOGLE", 12, 3]]);
    expect(b.duplicates).toHaveLength(1);
    expect(b.duplicates[0][0].merchant).toBe("BLUE BOTTLE COFFEE");
  });
  it("forecasts 13 weeks and the runway, and compares a month with the budget", () => {
    const f = forecast(b, { salesPct: 0, costPct: 0, oneOff: 0, oneOffWeek: 0, start: 7046.5 });
    expect(f.weeks).toHaveLength(13);
    expect(f.runway).toBeNull(); // the full months make money
    const worse = forecast(b, { salesPct: -100, costPct: 0, oneOff: 5000, oneOffWeek: 2, start: 1000 });
    expect(worse.runway).not.toBeNull();
    expect(worse.shortWeek).toBe(2);
    const budget = defaultBudget(b);
    const rows = budgetVsActual(b, budget, "2026-03");
    expect(rows.find((x) => x.category === "Other expenses")!.actual).toBe(410);
  });
  it("applies the team's and the visitor's categories, the visitor's first", () => {
    expect(unsorted(r.txns).map((m) => m.name)).toContain("Kettle & Co Roasters");
    const t = withCategories(r.txns, { "Kettle & Co Roasters": "Cost of goods & supplies", GOOGLE: "Travel" }, { 1: "Other income" });
    expect(t.find((x) => x.merchant === "Kettle & Co Roasters")!.category).toBe("Cost of goods & supplies");
    expect(t.find((x) => x.merchant === "GOOGLE")!.category).toBe("Software & subscriptions"); // the rules had it already
    expect(t.find((x) => x.row === 1)!).toMatchObject({ category: "Other income", by: "you" });
  });
  it("tells the team totals and names, never an account number or a raw row", () => {
    const md = factsMarkdown(b, null);
    expect(md).toContain("Software & subscriptions");
    expect(md).not.toMatch(/88213|4421|90122/);
  });
});

describe("the team's answers and Ask the books", () => {
  it("keeps only real categories from Tomas", () => {
    expect(parseBooks('{"categories": {"Kettle": "Cost of goods & supplies", "X": "Yachts"}, "notes": "ok"}').categories).toEqual({ Kettle: "Cost of goods & supplies" });
  });
  it("reads Leila's reminders and Greta's deadlines (future, valid dates only)", () => {
    const inv = parseInvoices('{"terms": "Net 14", "reminders": [{"tone": "friendly", "subject": "A quick reminder", "body": "Hi, just a friendly note that invoice [number] is due."}]}');
    expect(inv.reminders).toHaveLength(1);
    const tax = parseTax('{"region": "US", "items": [{"task": "Keep receipts", "why": "proof"}], "deadlines": [{"date": "2027-01-15", "title": "Q4 estimated tax", "note": ""}, {"date": "2020-01-01", "title": "old", "note": ""}, {"date": "soon", "title": "bad", "note": ""}]}', "2026-12-05");
    expect(tax.deadlines.map((d) => d.title)).toEqual(["Q4 estimated tax"]);
  });
  it("runs the question as a query on the real numbers", () => {
    const r = readTransactions(BANK);
    const q = parseQuery('{"op": "sum", "dir": "out", "category": "Software & subscriptions"}')!;
    const a = runQuery(r.txns, q);
    expect(a.answer).toContain("$36.00");
    expect(a.rows).toHaveLength(3);
    expect(runQuery(r.txns, parseQuery('{"op": "count", "dir": "in", "months": ["2026-02"]}')!).answer).toMatch(/^1 transaction/);
    expect(runQuery(r.txns, { op: "sum", dir: "out", none: "That isn't in the books." }).answer).toBe("That isn't in the books.");
  });
});

const r2 = (n: number) => Math.round(n * 100) / 100;
