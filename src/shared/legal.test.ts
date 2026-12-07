import { describe, expect, it } from "vitest";
import {
  checkQuotes,
  clausesOf,
  dateEvents,
  diffContracts,
  keyDates,
  levelCounts,
  noticeDeadline,
  parseBrand,
  parseContract,
  parseLetter,
  parseReview,
  parseTerms,
  quoteFound,
  redactContract,
  simpleHtml,
  sortClauses,
  termsPageHtml,
  wordDiff,
} from "./legal";

const CONTRACT = `SERVICE AGREEMENT

This agreement is made on 1 March 2026 between Brightline Studio LLC, of 12 Harbor Street, Portland (the "Client") and Jordan Ellis (the "Contractor").

1. Services. The Contractor will design the Client's new website.
2. Fees. The Client pays $4,500 in two parts. Invoices are due within 60 days.
3. Term. This agreement starts on 2026-03-01 and ends on 2027-02-28. It renews automatically for a further 24 months unless the Client cancels in writing at least 90 days before the end of the term.
4. Ownership. Brightline Studio LLC owns the final designs once paid in full.

Bank: First Harbor Bank
Account number: 004512378812
Contact: jordan@ellis.design · +1 503 555 0199 · www.ellis.design
Wire instructions: First Harbor Bank, routing 021000021

Signed for the Contractor: Jordan Ellis
Name: Sam Rivera`;

describe("redactContract", () => {
  it("still finds the parties when a PDF wraps the line in the middle of an address, and any company name", () => {
    const pdf = 'This agreement is made on 2 January 2027 between Northwind Growth Partners LLC, of 400\nMarket Street, Suite 12, Austin, Texas (the "Agency") and Fernleaf Bakery LLC, of 18 Elm Road,\nDenver, Colorado (the "Client").\n5. Ownership. Everything belongs to Northwind Growth\nPartners LLC. Ads run through Meta Platforms, Inc. on our account.';
    const { text } = redactContract(pdf);
    expect(text).not.toMatch(/Northwind|Fernleaf|Market Street|Elm Road|Meta Platforms/);
    expect(text).toContain('between [Agency] ("Agency") and [Client] ("Client")');
    expect(text).toContain("belongs to [party].");
  });
  it("takes out party names, signatures, contacts and account numbers, and keeps amounts, dates and clauses", () => {
    const { text, removed } = redactContract(CONTRACT);
    expect(text).not.toMatch(/Brightline|Jordan|Ellis|Rivera/);
    expect(text).not.toMatch(/004512378812|555 0199|jordan@|ellis\.design|First Harbor/);
    expect(text).toContain('[Client] ("Client")');
    expect(text).toContain('[Contractor] ("Contractor")');
    expect(text).toContain("$4,500");
    expect(text).toContain("2026-03-01");
    expect(text).toContain("90 days before the end of the term");
    expect(text).toContain("Signed for the Contractor: [name]");
    expect(text).toContain("Wire instructions: [taken out]");
    expect(removed).toBeGreaterThanOrEqual(8);
  });
});

const REVIEW = JSON.stringify({
  title: "Service agreement",
  summary: "A website job with a long auto-renewal.",
  clauses: [
    { ref: "2", topic: "Payment", level: "amber", quote: "Invoices are due within 60 days.", means: "You wait two months to be paid.", ask: "30 days." },
    { ref: "3", topic: "Auto-renewal", level: "red", quote: "renews automatically for a further 24 months unless the Client cancels in writing", means: "It rolls on for two years.", ask: "12 months and 30 days' notice." },
    { ref: "1", topic: "Services", level: "green", quote: "The Contractor will design the Client's new website", means: "Clear scope.", ask: "" },
    { ref: "9", topic: "Liability", level: "amber", quote: "Liability is unlimited in every case whatsoever.", means: "Made up.", ask: "" },
  ],
  dates: [{ what: "Start", date: "2026-03-01", note: "" }, { what: "Bad date", date: "March 2026", note: "" }, { what: "Last day to give notice", date: "2026-11-30", note: "Naomi's own sum" }, { what: "Notice to stop renewal", date: "", note: "90 days before the end" }],
  term: { start: "2026-03-01", end: "2027-02-28", renews: true, noticeDays: 90 },
  missing: ["A cap on liability"],
});

describe("review", () => {
  it("parses the review, checks every quote against the contract, and sorts red first", () => {
    const r = parseReview(REVIEW)!;
    expect(r.clauses).toHaveLength(4);
    expect(r.dates[1].date).toBe("");
    expect(r.dates).toHaveLength(4);
    const checked = checkQuotes(r, redactContract(CONTRACT).text);
    expect(checked.clauses.map((c) => c.found)).toEqual([true, true, true, false]);
    expect(levelCounts(r)).toEqual({ red: 1, amber: 2, green: 1 });
    expect(sortClauses(r.clauses).map((c) => c.topic)).toEqual(["Auto-renewal", "Payment", "Liability", "Services"]);
    expect(quoteFound("hi", CONTRACT)).toBe(false);
  });

  it("works out the notice deadline in code and puts the dates in a calendar", () => {
    const r = parseReview(REVIEW)!;
    expect(noticeDeadline(r.term)).toBe("2026-11-30");
    expect(noticeDeadline({ start: "", end: "2027-02-28", renews: false, noticeDays: null })).toBe("");
    const ds = keyDates([{ file: "agreement.pdf", text: "", removed: 0, review: r }]);
    expect(ds.map((d) => d.date)).toEqual(["2026-03-01", "2026-11-30", "2027-02-28", ""]);
    expect(ds[1].computed).toBe(true);
    expect(ds[1].what).toMatch(/cancel before it renews/);
    const ev = dateEvents(ds);
    expect(ev).toHaveLength(3);
    expect(new Set(ev.map((e) => e.uid)).size).toBe(3);
  });
});

describe("compare two versions", () => {
  it("finds the clauses added, removed and changed, word by word", () => {
    const a = "1. Fees. $4,500.\n\n2. Term. Ends on 2027-02-28.\n\n3. Notice. 90 days.\n\n4. Old clause about printing.";
    const b = "1. Fees. $4,500.\n\n2. Term. Ends on 2026-12-31.\n\n3. Notice. 90 days.\n\n5. A new clause about hosting.";
    const rows = diffContracts(a, b);
    expect(rows.map((r) => r.k)).toEqual(["same", "changed", "same", "removed", "added"]);
    const ch = rows[1];
    if (ch.k !== "changed") throw new Error("expected changed");
    expect(ch.words.filter((w) => w.k === "del").map((w) => w.t.trim()).join("")).toBe("2027-02-28.");
    expect(ch.words.filter((w) => w.k === "add").map((w) => w.t.trim()).join("")).toBe("2026-12-31.");
  });
  it("cuts a contract into clauses at numbers and blank lines", () => {
    expect(clausesOf("1. One.\n2. Two.\n\nA paragraph.")).toEqual(["1. One.", "2. Two.", "A paragraph."]);
    expect(wordDiff("a b", "a b")).toEqual([{ t: "a b", k: "same" }]);
  });
});

describe("parsers and pages", () => {
  it("parses each section and leaves out empty ones", () => {
    expect(parseContract(JSON.stringify({ kind: "NDA", title: "Mutual NDA", body: "x".repeat(100), lawyerNotes: ["Term"] }))?.title).toBe("Mutual NDA");
    expect(parseContract(JSON.stringify({ body: "short" }))).toBeNull();
    expect(parseTerms(JSON.stringify({ terms: "## Terms", privacy: "We collect your email.", collects: ["Email"] }))?.collects).toEqual(["Email"]);
    expect(parseBrand(JSON.stringify({ name: "Fernleaf", steps: ["Search WIPO"], risks: [], ownership: [] }))?.name).toBe("Fernleaf");
    expect(parseBrand(JSON.stringify({ name: "x" }))).toBeNull();
    expect(parseLetter(JSON.stringify({ kind: "Payment reminder", subject: "Invoice 12", body: "y".repeat(80), steps: [{ when: "Day 14", what: "Call" }] }))?.steps).toHaveLength(1);
  });
  it("makes one escaped HTML page for the terms", () => {
    const html = termsPageHtml({ terms: "### Use\n\n- Be **kind**\n- No <script>", privacy: "We keep your email.", cookies: "", collects: [], lawyerNotes: [] }, "Fern & Co");
    expect(html).toContain("Fern &amp; Co");
    expect(html).toContain("<strong>kind</strong>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain('id="cookies"');
    expect(simpleHtml("1. One\n2. Two")).toBe("<ol>\n<li>One</li>\n<li>Two</li>\n</ol>");
  });
});

describe("dates survive the redaction", () => {
  it("keeps a date that ends a sentence before the next clause number", () => {
    const { text } = redactContract("4. Reporting. A report on the 5th of each month, starting on 2026-02-05.\n\n5. Ownership. Call +1 503 555 0199 or 12/01/2026.");
    expect(text).toContain("starting on 2026-02-05.");
    expect(text).toContain("5. Ownership");
    expect(text).toContain("12/01/2026");
    expect(text).toContain("[number]");
  });
});
