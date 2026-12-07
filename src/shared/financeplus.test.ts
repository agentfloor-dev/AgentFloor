import { describe, expect, it } from "vitest";
import { buildBooks, readTransactions, type Txn } from "./finance";
import {
  addDays,
  applyTransfers,
  checkImportCsv,
  closeFacts,
  closeMarkdown,
  csvCell,
  fillReminder,
  findTransfers,
  invoiceDataSchema,
  invoiceStatus,
  invoiceTotal,
  ledgerCsv,
  matchReceipts,
  missingReceipts,
  monthClose,
  monthlyCloseIcs,
  pairKey,
  parseReceipts,
  quickbooksCsv,
  readCsv,
  receiptReadSchema,
  relinkTransfers,
  reminderDue,
  reminderPlan,
  tagAccount,
  transfersOf,
  xeroCsv,
  type InvoiceRec,
  type Receipt,
} from "./financeplus";

const tx = (row: number, date: string, desc: string, amount: number, category = amount > 0 ? "Sales & income" : "Other expenses", extra: Partial<Txn> = {}): Txn => ({ row, date, desc, merchant: desc.split(" ").slice(0, 2).join(" "), amount, category, by: "rule", ...extra });

const INVOICE = { number: "INV-1001", from: "Tidewell Studio", to: "Harbor Labs", issued: "2026-11-01", due: "2026-11-15", currency: "USD", lines: [{ desc: "Design sprint", qty: 2, price: 1500 }, { desc: "Icons", qty: 1, price: 249.5 }] };

describe("Finance Desk level 2: invoices clients can pay", () => {
  it("checks the invoice and only takes a real checkout link", () => {
    expect(invoiceDataSchema.safeParse(INVOICE).success).toBe(true);
    expect(invoiceDataSchema.safeParse({ ...INVOICE, pay: "https://buy.stripe.com/test_123" }).success).toBe(true);
    expect(invoiceDataSchema.safeParse({ ...INVOICE, pay: "https://evil.example/pay" }).success).toBe(false);
    expect(invoiceDataSchema.safeParse({ ...INVOICE, pay: "http://buy.stripe.com/x" }).success).toBe(false);
    expect(invoiceDataSchema.safeParse({ ...INVOICE, due: "2026-10-01" }).success).toBe(false);
    expect(invoiceDataSchema.safeParse({ ...INVOICE, lines: [{ desc: "Free", qty: 1, price: 0 }] }).success).toBe(false);
    expect(invoiceDataSchema.safeParse({ ...INVOICE, issued: "2026-02-31" }).success).toBe(false);
    expect(invoiceTotal(INVOICE.lines)).toBe(3249.5);
  });
  it("works out sent, viewed, paid and late by code", () => {
    expect(invoiceStatus("2026-11-15", null, "2026-11-10")).toEqual({ status: "sent", daysLate: 0 });
    expect(invoiceStatus("2026-11-15", { viewedAt: 1, paidAt: null }, "2026-11-15")).toEqual({ status: "viewed", daysLate: 0 });
    expect(invoiceStatus("2026-11-15", { viewedAt: 1, paidAt: null }, "2026-11-20")).toEqual({ status: "late", daysLate: 5 });
    expect(invoiceStatus("2026-11-15", { viewedAt: null, paidAt: 99 }, "2026-12-20")).toEqual({ status: "paid", daysLate: 0 });
    expect(invoiceStatus("2026-11-15", null, "2026-12-20", "2026-12-01").status).toBe("paid");
  });
  it("plans Leila's three reminders and says which one is due", () => {
    const before = reminderPlan("2026-11-15", "2026-11-16", false);
    expect(before.map((s) => [s.tone, s.date, s.when])).toEqual([["friendly", "2026-11-18", "next"], ["firm", "2026-11-29", "later"], ["final", "2026-12-15", "later"]]);
    expect(reminderDue(before)).toBeNull();
    expect(reminderDue(reminderPlan("2026-11-15", "2026-11-18", false))?.tone).toBe("friendly");
    const mid = reminderPlan("2026-11-15", "2026-12-01", false);
    expect(reminderDue(mid)).toMatchObject({ tone: "firm", when: "past" });
    expect(mid.find((s) => s.when === "next")?.tone).toBe("final");
    expect(reminderPlan("2026-11-15", "2026-12-01", true)).toEqual([]);
  });
  it("fills the reminder and adds the page link above the sign-off", () => {
    const r = fillReminder({ subject: "Invoice [invoice number] is overdue", body: "Hi [client name],\n\nA reminder that [amount] was due on [due date].\n\nThanks,\n[your name]" }, { client: "Harbor Labs", number: "INV-1001", amount: "$3,249.50", due: "2026-11-15", link: "https://agentfloor.works/i/abc", name: "Tidewell" });
    expect(r.subject).toBe("Invoice INV-1001 is overdue");
    expect(r.body).toContain("Hi Harbor Labs,");
    expect(r.body).toContain("$3,249.50 was due on 2026-11-15");
    expect(r.body.indexOf("View and pay the invoice: https://agentfloor.works/i/abc")).toBeLessThan(r.body.indexOf("Thanks,"));
    const once = fillReminder({ subject: "x", body: "Pay here: [link]" }, { client: "", number: "", amount: "", due: "", link: "https://agentfloor.works/i/abc", name: "" });
    expect(once.body.match(/agentfloor\.works\/i\/abc/g)).toHaveLength(1);
  });
});

describe("Finance Desk level 2: receipts", () => {
  it("only takes small image data URLs", () => {
    const ok = { token: "t".repeat(20), currency: "USD", images: ["data:image/jpeg;base64,AAAA"] };
    expect(receiptReadSchema.safeParse(ok).success).toBe(true);
    expect(receiptReadSchema.safeParse({ ...ok, images: ["data:image/svg+xml;base64,AAAA"] }).success).toBe(false);
    expect(receiptReadSchema.safeParse({ ...ok, images: Array(7).fill(ok.images[0]) }).success).toBe(false);
  });
  it("reads the reader's JSON and marks what it couldn't read", () => {
    const out = parseReceipts('Here you go:\n```json\n{"receipts":[{"i":2,"date":"2026-11-03","merchant":"Blue  Bottle Coffee","total":"$18.40","currency":"USD","tax":1.4},{"i":1,"total":0}]}\n```', 3, "EUR");
    expect(out[1]).toEqual({ date: "2026-11-03", merchant: "Blue Bottle Coffee", total: 18.4, currency: "USD", tax: 1.4, ok: true });
    expect(out[0].ok).toBe(false);
    expect(out[2]).toMatchObject({ ok: false, currency: "EUR" });
    expect(parseReceipts("not json", 2, "USD").every((r) => !r.ok)).toBe(true);
  });
  it("matches each receipt to one bank line: exact, then a tip with the merchant's name", () => {
    const txns = [tx(1, "2026-11-03", "BLUE BOTTLE COFFEE #12", -18.4), tx(2, "2026-11-05", "OFFICE DEPOT 551", -212), tx(3, "2026-11-08", "JOE'S DINER", -57.5), tx(4, "2026-11-09", "STRIPE PAYOUT", 900)];
    const rc = (id: string, date: string, merchant: string, total: number): Receipt => ({ id, name: id, date, merchant, total, currency: "USD", tax: null, ok: true });
    const m = matchReceipts([rc("a", "2026-11-02", "Blue Bottle", 18.4), rc("b", "2026-11-07", "Joe's Diner", 48), rc("c", "2026-11-01", "Nowhere", 999), rc("d", "2026-11-06", "Blue Bottle", 18.4)], txns);
    expect(m[0]).toEqual({ receipt: "a", row: 1, how: "exact" });
    expect(m[1]).toEqual({ receipt: "b", row: 3, how: "close" });
    expect(m[2].row).toBeNull();
    expect(m[3].row).toBeNull(); // the line already went to the closer receipt
  });
  it("lists the costs that should have a receipt", () => {
    const txns = [tx(1, "2026-11-03", "OFFICE DEPOT", -212), tx(2, "2026-11-04", "Transfer to savings", -1000, "Transfers"), tx(3, "2026-11-05", "ADP PAYROLL", -1800, "Payroll & contractors"), tx(4, "2026-11-06", "COFFEE", -8), tx(5, "2026-12-01", "HOTEL", -300)];
    expect(missingReceipts(txns, new Set()).map((t) => t.row)).toEqual([5, 1]);
    expect(missingReceipts(txns, new Set([1]), 75, "2026-11").map((t) => t.row)).toEqual([]);
  });
});

describe("Finance Desk level 2: several accounts and transfers", () => {
  const checking = tagAccount([tx(1, "2026-11-02", "Transfer to savings", -1000), tx(2, "2026-11-10", "Payment to J SMITH", -250), tx(3, "2026-11-15", "STRIPE PAYOUT", 2400)], "Checking", 0);
  const savings = tagAccount([tx(1, "2026-11-03", "Online deposit", 1000), tx(2, "2026-11-11", "Deposit", 250), tx(3, "2026-11-20", "Interest", 1.2)], "Savings", 100_000);
  const all = [...checking, ...savings];
  it("numbers each account's rows apart", () => {
    expect(savings.map((t) => t.row)).toEqual([100_001, 100_002, 100_003]);
    expect(savings[0].account).toBe("Savings");
  });
  it("finds money that moved between your own accounts", () => {
    const tr = findTransfers(all);
    expect(tr).toHaveLength(2);
    expect(tr[0]).toMatchObject({ out: 1, in: 100_001, amount: 1000, from: "Checking", to: "Savings", sure: true });
    expect(tr[1]).toMatchObject({ out: 2, in: 100_002, sure: false });
    expect(findTransfers(all, [pairKey(2, 100_002)])).toHaveLength(1);
    // never within the same account
    expect(findTransfers(checking)).toHaveLength(0);
  });
  it("marks both sides as transfers, but leaves your own choice alone", () => {
    const tr = findTransfers(all);
    const mine = all.map((t) => (t.row === 2 ? { ...t, category: "Payroll & contractors", by: "you" as const } : t));
    const out = applyTransfers(mine, tr);
    expect(out.find((t) => t.row === 100_001)).toMatchObject({ category: "Transfers", pair: 1 });
    expect(out.find((t) => t.row === 2)).toMatchObject({ category: "Payroll & contractors", pair: 100_002 });
    expect(transfersOf(out).map((t) => t.out)).toEqual([1, 2]);
  });
  it("undoes a pair you say isn't a transfer", () => {
    const first = relinkTransfers(all, {});
    expect(first.transfers).toHaveLength(2);
    const again = relinkTransfers(first.txns, {}, [pairKey(2, 100_002)]);
    expect(again.transfers).toHaveLength(1);
    expect(again.txns.find((t) => t.row === 100_002)?.pair).toBeUndefined();
    expect(again.txns.find((t) => t.row === 100_002)?.category).not.toBe("Transfers");
  });
});

describe("Finance Desk level 2: month close", () => {
  const rows = [
    ["Date", "Description", "Amount"],
    ["2026-10-02", "STRIPE PAYOUT 1", "3000.00"],
    ["2026-10-05", "NOTION LABS", "-10.00"],
    ["2026-10-12", "GOOGLE *WORKSPACE", "-12.00"],
    ["2026-11-02", "STRIPE PAYOUT 2", "3600.00"],
    ["2026-11-05", "NOTION LABS", "-16.00"],
    ["2026-11-09", "FIGMA INC", "-45.00"],
    ["2026-11-20", "DELL COMPUTERS", "-1400.00"],
    ["2026-11-30", "RENT NOVEMBER", "-900.00"],
  ];
  const books = buildBooks(readTransactions(rows).txns, "USD");
  const inv: InvoiceRec = { id: "a".repeat(16), url: "https://agentfloor.works/i/x", token: "b".repeat(32), data: { ...INVOICE, terms: "", note: "", pay: "" }, email: "", publishedAt: 0, track: null };
  it("compares the month with the one before and lists what changed", () => {
    const c = monthClose(books, "2026-11", { invoices: [inv] });
    expect(c.prev).toBe("2026-10");
    expect(c.partial).toBe(false);
    expect(c.now.income).toBe(3600);
    expect(c.before?.income).toBe(3000);
    expect(c.newMerchants.map((m) => m.merchant)).toEqual(expect.arrayContaining(["DELL COMPUTERS", "FIGMA INC"]));
    expect(c.receipts.missing.map((t) => t.desc)).toEqual(["DELL COMPUTERS", "RENT NOVEMBER"].filter((d) => c.receipts.missing.some((t) => t.desc === d)));
    expect(c.lateInvoices).toEqual([{ number: "INV-1001", to: "Harbor Labs", amount: 3249.5, currency: "USD", daysLate: 15 }]);
  });
  it("writes the figures for Evelyn and the tables for the result", () => {
    const c = monthClose(books, "2026-11", { invoices: [inv] });
    const facts = closeFacts(c, "USD");
    expect(facts).toContain("Month: 2026-11.");
    expect(facts).toContain("Last month (2026-10)");
    expect(facts).toContain("INV-1001 to Harbor Labs");
    const md = closeMarkdown(c, "USD", "Evelyn: a strong month.");
    expect(md).toMatch(/^## Month close: 2026-11/);
    expect(md).toContain("| Income |");
    expect(md.trim().endsWith("Evelyn: a strong month.")).toBe(true);
  });
  it("says a month is partial when the file ends early, and the first month has nothing to compare", () => {
    const short = buildBooks(readTransactions(rows.slice(0, 7)).txns, "USD");
    expect(monthClose(short, "2026-11").partial).toBe(true);
    const first = monthClose(books, "2026-10");
    expect(first.prev).toBeNull();
    expect(first.newMerchants).toEqual([]);
    expect(closeFacts(first, "USD")).toContain("No month before it");
  });
  it("makes a monthly calendar reminder that starts on the next such day", () => {
    const ics = monthlyCloseIcs(3, "https://agentfloor.works", "2026-12-07", new Date("2026-12-07T00:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20270103");
    expect(ics).toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=3");
    expect(monthlyCloseIcs(31, "x", "2026-12-07")).toContain("BYMONTHDAY=28");
    expect(monthlyCloseIcs(10, "x", "2026-12-07")).toContain("DTSTART;VALUE=DATE:20261210");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("Finance Desk level 2: the accountant pack", () => {
  const txns = [tx(1, "2026-11-03", "=HYPERLINK(evil)", -18.4), tx(2, "2026-11-05", 'ACME, "BEST" SUPPLY', -212), tx(3, "2026-11-09", "STRIPE PAYOUT", 900)];
  it("keeps CSV cells safe: quotes, commas and formulas", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("-12.00", false)).toBe("-12.00");
    expect(readCsv('a,"b,c","d ""e"""\r\n1,2,3\r\n')).toEqual([["a", "b,c", 'd "e"'], ["1", "2", "3"]]);
  });
  it("writes QuickBooks and Xero files that pass their checks, in both date orders", () => {
    for (const f of ["mdy", "dmy"] as const) {
      const qb = quickbooksCsv(txns, f), xe = xeroCsv(txns, f);
      expect(checkImportCsv("quickbooks", qb, f).ok).toBe(true);
      expect(checkImportCsv("xero", xe, f).ok).toBe(true);
      expect(readCsv(qb)[0]).toEqual(["Date", "Description", "Amount"]);
      expect(readCsv(xe)[0]).toEqual(["*Date", "*Amount", "Payee", "Description", "Reference"]);
    }
    expect(readCsv(quickbooksCsv(txns, "mdy"))[1]).toEqual(["11/03/2026", "'=HYPERLINK(evil)", "-18.40"]);
    expect(readCsv(quickbooksCsv(txns, "dmy"))[1][0]).toBe("03/11/2026");
  });
  it("catches a file QuickBooks or Xero would refuse", () => {
    const bad = checkImportCsv("quickbooks", "Date,Description,Amount\r\n13/45/2026,Coffee,$4.50\r\n11/02/2026,,0.00\r\n", "mdy");
    expect(bad.ok).toBe(false);
    const by = Object.fromEntries(bad.checks.map((c) => [c.label, c.ok]));
    expect(by).toMatchObject({ Columns: true, Dates: false, Amounts: false, Descriptions: false });
    expect(checkImportCsv("xero", "Date,Amount\r\n", "mdy").checks[0].ok).toBe(false);
  });
  it("writes the ledger with accounts, receipts and transfer pairs", () => {
    const l = readCsv(ledgerCsv([{ ...txns[1], account: "Checking", pair: 7 }], "USD", new Map([[2, "receipts/acme.jpg"]])));
    expect(l[0]).toEqual(["Date", "Account", "Description", "Merchant", "Category", "Amount", "Currency", "Receipt", "Transfer pair"]);
    expect(l[1]).toEqual(["2026-11-05", "Checking", 'ACME, "BEST" SUPPLY', "ACME, \"BEST\"", "Other expenses", "-212.00", "USD", "receipts/acme.jpg", "#7"]);
  });
});
