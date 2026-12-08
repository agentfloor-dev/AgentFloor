import { describe, expect, it } from "vitest";
import { buildBooks, forecast } from "./finance";
import { amountIn, contractPayments, fixList, flowDates, hireFlow, offerFacts, parseDay, parsePay, payEvery, paymentFlow, plannedWeeks, preorderIncome, prune, yearlyPay, type Handoff } from "./handoff";
import type { ContractDoc } from "./legal";
import type { Ticket } from "./supportdesk";

describe("reading the offer", () => {
  it("reads days the way offers write them", () => {
    expect(parseDay("2027-02-01")).toBe("2027-02-01");
    expect(parseDay("Monday, February 1, 2027")).toBe("2027-02-01");
    expect(parseDay("March 3rd, 2027")).toBe("2027-03-03");
    expect(parseDay("as soon as possible")).toBe("");
  });
  it("turns pay into a year", () => {
    expect(parsePay("$64,000")).toEqual({ amount: 64000, per: null });
    expect(yearlyPay("$64,000")).toBe(64000);
    expect(yearlyPay("$64k a year")).toBe(64000);
    expect(yearlyPay("$5,300 a month")).toBe(63600);
    expect(yearlyPay("$32/hour", 30)).toBe(49920);
    expect(yearlyPay("to be agreed")).toBeNull();
  });
  it("knows how often pay goes out", () => {
    expect(payEvery("twice a month")).toBe("twice-month");
    expect(payEvery("every two weeks")).toBe("two-weeks");
    expect(payEvery("biweekly")).toBe("two-weeks");
    expect(payEvery("weekly")).toBe("week");
    expect(payEvery("")).toBe("month");
  });
  it("finds the facts in the letter's blanks", () => {
    const f = offerFacts({ "candidate name": "Ines Alvarez", "start date": "Monday, February 1, 2027", pay: "$64,000", "pay schedule": "twice a month", hours: "40" });
    expect(f).toEqual({ name: "Ines Alvarez", pay: "$64,000", every: "twice-month", start: "2027-02-01", hours: 40 });
  });
});

describe("planned money", () => {
  const pay = hireFlow({ name: "Ines Alvarez", yearly: 64000, every: "twice-month", start: "2027-02-01" });
  it("splits the year into pay days", () => {
    expect(pay.amount).toBe(-2666.67);
    expect(flowDates(pay, "2027-01-01", "2027-03-31")).toEqual(["2027-02-15", "2027-02-28", "2027-03-15", "2027-03-31"]);
  });
  it("monthly, weekly and once, and a stop date", () => {
    const rent = { id: "r", label: "Rent", amount: -2400, every: "month" as const, start: "2026-12-01", end: "2027-01-31", from: "legal" as const };
    expect(flowDates(rent, "2026-12-01", "2027-06-30")).toEqual(["2026-12-01", "2027-01-01"]);
    expect(flowDates({ ...rent, every: "two-weeks", end: undefined }, "2026-12-10", "2027-01-10")).toEqual(["2026-12-15", "2026-12-29"]);
    expect(flowDates({ ...rent, every: "once", start: "2026-12-20" }, "2026-12-01", "2026-12-31")).toEqual(["2026-12-20"]);
  });
  it("puts each payment in its week and the forecast counts it", () => {
    const w = plannedWeeks([pay], "2027-02-08", 13);
    // Feb 8–14 has no pay day; the 15th is in week 2 and the 28th in week 3
    expect(w.slice(0, 3).map((x) => x.outflow)).toEqual([0, 2666.67, 2666.67]);
    const books = buildBooks([{ row: 1, date: "2026-11-01", desc: "Sale", merchant: "Sale", amount: 10000, category: "Sales & income", by: "rule" }], "USD", 20000);
    const base = forecast(books, { salesPct: 0, costPct: 0, oneOff: 0, oneOffWeek: 1, start: 20000 });
    const withPay = forecast(books, { salesPct: 0, costPct: 0, oneOff: 0, oneOffWeek: 1, start: 20000 }, w);
    const total = w.reduce((s, x) => s + x.outflow, 0);
    expect(Math.round((base.weeks[12].balance - withPay.weeks[12].balance) * 100) / 100).toBe(Math.round(total * 100) / 100);
    expect(withPay.monthlyNet).toBeLessThan(base.monthlyNet);
  });
});

describe("week boundaries", () => {
  it("week 1 is today and the six days after", () => {
    const f = { id: "x", label: "Fee", amount: -100, every: "once" as const, start: "2027-02-14", from: "legal" as const };
    const w = plannedWeeks([f], "2027-02-08", 3);
    expect(w[0]).toMatchObject({ from: "2027-02-08", to: "2027-02-14", outflow: 100 });
    expect(w[1].outflow).toBe(0);
  });
});

describe("pre-orders, contracts and fixes", () => {
  it("pre-orders with a price become income rows", () => {
    const { income, skipped } = preorderIncome(
      [
        { email: "a@x.co", at: 1796600000, item: "Mug", variant: "Blue", qty: 2 },
        { email: "b@x.co", at: 1796600000, item: "Poster", qty: 1 },
      ],
      [{ name: "Mug", price: 18, variants: ["Blue"], pay: "" }, { name: "Poster", price: null, variants: [], pay: "" }],
    );
    expect(income).toEqual([{ date: "2026-12-06", desc: "Pre-order: Mug (Blue) × 2", amount: 36 }]);
    expect(skipped).toBe(1);
  });
  it("reads amounts in text", () => {
    expect(amountIn("Pay the $2,400 monthly fee by the 1st")).toBe(2400);
    expect(amountIn("A $1.5k deposit")).toBe(1500);
    expect(amountIn("Send a monthly report")).toBeNull();
  });
  it("only your payments with a date become flows; a contract that ends stops them", () => {
    const doc = {
      file: "studio-lease.pdf",
      text: "",
      removed: 0,
      review: {
        title: "Lease",
        summary: "",
        clauses: [],
        dates: [],
        missing: [],
        term: { start: "2026-03-01", end: "2027-02-28", renews: false, noticeDays: 60 },
        obligations: [
          { what: "Pay the monthly rent", who: "you", date: "2026-03-01", every: "month", amount: 2400 },
          { what: "Send a quarterly report", who: "you", date: "2026-03-01", every: "quarter" },
          { what: "Pay the deposit back", who: "them", date: "2027-03-01", every: "" },
          { what: "Pay the $500 key fee", who: "you", date: "2026-03-01", every: "" },
        ],
      },
    } as unknown as ContractDoc;
    const ps = contractPayments([doc], "2026-12-08");
    expect(ps.map((p) => [p.what, p.every, p.amount, p.end])).toEqual([
      ["Pay the monthly rent", "month", 2400, "2027-02-28"],
      ["Pay the $500 key fee", "once", 500, "2027-02-28"],
    ]);
    const f = paymentFlow(ps[0], 2400);
    expect(f.amount).toBe(-2400);
    expect(flowDates(f, "2026-12-08", "2027-06-30")).toEqual(["2027-01-01", "2027-02-01"]);
  });
  it("counts what customers keep asking, most first", () => {
    const t = (topic: string, mood: Ticket["mood"] = "neutral", urgency: Ticket["urgency"] = "normal", summary = topic): Ticket => ({ id: topic + Math.random(), from: "Customer", summary, topic, urgency, mood, reply: "" });
    const list = fixList([t("Login code", "upset", "high", "The code arrives late"), t("login code", "neutral", "normal", "No code email"), t("Refunds"), t("Login code", "upset")]);
    expect(list.map((f) => [f.topic, f.asked, f.upset, f.urgent])).toEqual([
      ["Login code", 3, 2, 1],
      ["Refunds", 1, 0, 0],
    ]);
    expect(list[0].examples).toEqual(["The code arrives late", "No code email", "Login code"]);
  });
  it("keeps waiting handoffs and drops old finished ones", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    const h = (id: string, status: Handoff["status"], days: number) => ({ id, status, createdAt: now - days * 86_400_000 }) as Handoff;
    expect(prune([h("a", "waiting", 200), h("b", "added", 200), h("c", "dismissed", 10)], now).map((x) => x.id)).toEqual(["a", "c"]);
  });
});
