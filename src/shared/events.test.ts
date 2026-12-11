import { describe, expect, it } from "vitest";
import { budgetTotals, csv, daysTo, eventIcs, eventMarkdown, parseComms, parsePlan, rsvpCsv, whenText } from "./events";

const PLAN = JSON.stringify({
  name: "Indie Game Night",
  tagline: "Two short talks and pizza",
  goal: "Meet three people you'd make a game with",
  date: "2027-01-14",
  start: "18:30",
  end: "21:00",
  where: "[venue], Austin",
  capacity: 40,
  agenda: [{ time: "18:30", title: "Doors open", who: "Host" }, { time: "19:00", title: "Talk 1", who: "Speaker 1" }],
  run: [{ time: "17:00", what: "Set up chairs", who: "Team", note: "If the projector fails, use a laptop screen" }],
  checklist: [{ when: "3 weeks before", what: "Book the venue", who: "Host" }],
});

describe("the plan", () => {
  it("keeps a real date, 24-hour times and the capacity", () => {
    const p = parsePlan(PLAN)!;
    expect(p.date).toBe("2027-01-14");
    expect(p.start).toBe("18:30");
    expect(p.capacity).toBe(40);
    expect(p.agenda).toHaveLength(2);
  });
  it("drops a date or a time it can't read, and refuses a plan with no agenda or run of show", () => {
    const p = parsePlan(JSON.stringify({ ...JSON.parse(PLAN), date: "next Friday", start: "7pm", capacity: "lots" }))!;
    expect(p.date).toBe("");
    expect(p.start).toBe("");
    expect(p.capacity).toBeNull();
    expect(parsePlan(JSON.stringify({ name: "x", agenda: [], run: [] }))).toBeNull();
    expect(parsePlan("not json")).toBeNull();
  });
  it("pads a one-digit hour", () => {
    expect(parsePlan(JSON.stringify({ ...JSON.parse(PLAN), start: "9:00" }))!.start).toBe("09:00");
  });
});

describe("what goes out", () => {
  it("keeps the budget lines with numbers, and kinds of feedback questions", () => {
    const c = parseComms(JSON.stringify({ currency: "usd", budget: [{ item: "Pizza", qty: 10, each: 18.5 }, { item: "Bad", qty: "x", each: 1 }], feedback: [{ q: "How was it?", kind: "rating" }, { q: "What next?", kind: "text" }, { q: "Odd", kind: "other" }], invite: { subject: "Come", body: "Join us: [link to the event page]" } }))!;
    expect(c.currency).toBe("USD");
    expect(c.budget).toEqual([{ item: "Pizza", qty: 10, each: 18.5, note: "" }]);
    expect(c.feedback.map((f) => f.kind)).toEqual(["rating", "text", "rating"]);
  });
  it("works the budget out in code", () => {
    const b = budgetTotals([{ item: "Pizza", qty: 10, each: 18.5, note: "" }, { item: "Room", qty: 1, each: 200, note: "" }], 40);
    expect(b.rows.map((r) => r.line)).toEqual([185, 200]);
    expect(b.total).toBe(385);
    expect(b.perGuest).toBe(9.63);
    expect(budgetTotals([], null).perGuest).toBeNull();
  });
});

describe("dates and the calendar file", () => {
  it("says when, and counts the days", () => {
    expect(whenText({ date: "2027-01-14", start: "18:30", end: "21:00" })).toBe("Thu 14 Jan 2027 · 18:30–21:00");
    expect(whenText({ date: "", start: "", end: "" })).toBe("Date to be confirmed");
    expect(daysTo("2027-01-14", "2027-01-10")).toBe(4);
    expect(daysTo("2027-01-14", "2027-01-14")).toBe(0);
    expect(daysTo("", "2027-01-14")).toBeNull();
  });
  it("writes a timed event, or an all-day one, and two hours when there's no end", () => {
    const t = eventIcs({ id: "abc123def0", name: "Game Night, Austin", date: "2027-01-14", start: "18:30", end: "", where: "Austin", url: "https://agentfloor.works/ev/abc123def0" }, new Date("2026-12-12T00:00:00Z"));
    expect(t).toContain("DTSTART:20270114T183000");
    expect(t).toContain("DTEND:20270114T203000");
    expect(t).toContain("SUMMARY:Game Night\\, Austin");
    const a = eventIcs({ id: "x", name: "Day", date: "2027-01-14", start: "", end: "", where: "", url: "u" });
    expect(a).toContain("DTSTART;VALUE=DATE:20270114");
    expect(a).toContain("DTEND;VALUE=DATE:20270115");
  });
});

describe("the CSVs and the result", () => {
  it("never lets a cell run as a formula", () => {
    expect(csv([["=1+1", "a,b", 'say "hi"']])).toBe(`'=1+1,"a,b","say ""hi"""\n`);
    expect(rsvpCsv([{ id: 1, name: "@cmd", email: "a@b.co", note: "", status: "going", at: 0, checkedIn: 0 }])).toContain("'@cmd");
  });
  it("puts the plan, the page link and the budget in the Markdown", () => {
    const plan = parsePlan(PLAN)!;
    const comms = parseComms(JSON.stringify({ budget: [{ item: "Pizza", qty: 10, each: 18.5 }] }))!;
    const md = eventMarkdown({ plan, comms, published: { id: "abc123def0", url: "https://agentfloor.works/ev/abc123def0" } });
    expect(md).toContain("https://agentfloor.works/ev/abc123def0");
    expect(md).toContain("## Run of show");
    expect(md).toContain("**Total:** $185");
  });
});
