import { describe, expect, it } from "vitest";
import type { Rsvp } from "./events";
import { attendanceCsvRows, cleanTz, eventRecap, inText, monthlyRule, nextMonthly, nowNext, onScreen, qrMatrix, qrSvg, recapMarkdown, regulars, roomOrder, ticketFrom, ticketShow, venueNow, type Question } from "./eventslive";

const AGENDA = [
  { time: "18:30", title: "Doors open", who: "Host" },
  { time: "19:10", title: "Lightning talks", who: "Speakers" },
  { time: "19:00", title: "Welcome", who: "Host" },
  { time: "19:40", title: "Demos and pizza", who: "Everyone" },
  { time: "", title: "Untimed", who: "" },
];
const EV = { date: "2027-01-14", start: "18:30", end: "21:00", agenda: AGENDA };

describe("the QR code", () => {
  it("is a square SVG with a quiet zone and dark modules", () => {
    const svg = qrSvg("https://agentfloor.works/ev/abcdefghij/ticket?t=K7P4QX2M", 200);
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 (\d+) \1"/);
    expect(svg).toContain('width="200"');
    expect(svg).toMatch(/<path d="M4 4h7v1h-7z/); // the top-left finder pattern starts at the quiet zone
    const m = qrMatrix("hello");
    expect(m.length).toBe(m[0].length);
    expect(m[0].slice(0, 7).every(Boolean)).toBe(true);
  });
});

describe("tickets", () => {
  it("reads a ticket from its link, its code with a dash, or lower case", () => {
    expect(ticketFrom("https://agentfloor.works/ev/abcdefghij/ticket?t=K7P4QX2M")).toBe("K7P4QX2M");
    expect(ticketFrom("k7p4-qx2m")).toBe("K7P4QX2M");
    expect(ticketShow("K7P4QX2M")).toBe("K7P4-QX2M");
  });
  it("refuses what can't be a ticket (letters that are left out, the wrong length)", () => {
    expect(ticketFrom("K7P4QX2O")).toBeNull(); // O is never used
    expect(ticketFrom("K7P4QX2")).toBeNull();
    expect(ticketFrom("https://example.com/")).toBeNull();
  });
});

describe("the clock at the venue", () => {
  it("knows real time zones and the time there", () => {
    expect(cleanTz("America/Chicago")).toBe("America/Chicago");
    expect(cleanTz("Not/AZone")).toBe("");
    expect(cleanTz("../etc")).toBe("");
    const ms = Date.parse("2027-01-15T01:15:00Z");
    expect(venueNow("America/Chicago", ms)).toEqual({ date: "2027-01-14", hm: "19:15" });
    expect(venueNow("", ms)).toEqual({ date: "2027-01-15", hm: "01:15" });
  });
  it("works out now and next from the agenda's times, in order", () => {
    const on = nowNext(EV, { date: "2027-01-14", hm: "19:15" });
    expect(on.state).toBe("on");
    expect(on.now?.title).toBe("Lightning talks");
    expect(on.next?.title).toBe("Demos and pizza");
    expect(on.inMin).toBe(25);
    expect(on.items.map((x) => x.title)).toEqual(["Doors open", "Welcome", "Lightning talks", "Demos and pizza"]);
    expect(on.items.filter((x) => x.past).length).toBe(2);
  });
  it("says how long until the start, how many days before, and when it's over", () => {
    expect(nowNext(EV, { date: "2027-01-14", hm: "18:00" })).toMatchObject({ state: "early", inMin: 30 });
    expect(nowNext(EV, { date: "2027-01-11", hm: "12:00" })).toMatchObject({ state: "before", days: 3 });
    expect(nowNext(EV, { date: "2027-01-14", hm: "21:00" }).state).toBe("after");
    expect(nowNext(EV, { date: "2027-01-15", hm: "09:00" }).state).toBe("after");
    expect(nowNext({ ...EV, date: "" }, { date: "2027-01-14", hm: "19:00" }).state).toBe("nodate");
    // the last item runs to the end time
    expect(nowNext(EV, { date: "2027-01-14", hm: "20:30" })).toMatchObject({ state: "on", inMin: 30, next: null });
  });
  it("writes minutes the way a screen says them", () => {
    expect(inText(12)).toBe("in 12 min");
    expect(inText(65)).toBe("in 1 h 5 min");
    expect(inText(60)).toBe("in 1 h");
    expect(inText(0)).toBe("now");
  });
});

describe("a monthly series", () => {
  it("keeps the same weekday in the same week of the next month", () => {
    expect(nextMonthly("2027-01-14")).toBe("2027-02-11"); // the 2nd Thursday
    expect(monthlyRule("2027-01-14")).toBe("the 2nd Thursday of the month");
  });
  it("takes the last one when the next month has no 5th, and crosses the year", () => {
    expect(nextMonthly("2027-01-29")).toBe("2027-02-26"); // a 5th Friday becomes the last Friday
    expect(nextMonthly("2026-12-31")).toBe("2027-01-28");
    expect(nextMonthly("2027-03-30")).toBe("2027-04-27");
    expect(nextMonthly("")).toBe("");
  });
  it("finds the regulars from who came, then who kept saying yes", () => {
    const g = (name: string, rsvped: number, came: number) => ({ name, email: `${name.toLowerCase()}@x.com`, rsvped: Array.from({ length: rsvped }, (_, i) => `e${i}`), came: Array.from({ length: came }, (_, i) => `e${i}`) });
    const r = regulars([g("Ana", 3, 3), g("Ben", 2, 0), g("Cleo", 1, 1), g("Dev", 3, 2)]);
    expect(r.came.map((x) => x.name)).toEqual(["Ana", "Dev"]);
    expect(r.rsvpedOften.map((x) => x.name)).toEqual(["Ben"]);
  });
});

const Q = (id: number, votes: number, state: Question["state"], at = id): Question => ({ id, text: `q${id}`, votes, state, at });

describe("the room's questions", () => {
  it("shows the pinned one first, then the most voted, and never hidden ones", () => {
    const qs = [Q(1, 9, "hidden"), Q(2, 3, "open"), Q(3, 5, "open"), Q(4, 1, "pinned"), Q(5, 8, "answered")];
    expect(roomOrder(qs).map((q) => q.id)).toEqual([4, 3, 2, 5]);
    expect(onScreen(qs)?.id).toBe(4);
    expect(onScreen([Q(2, 3, "open"), Q(3, 5, "open")])?.id).toBe(3);
    expect(onScreen([Q(5, 8, "answered")])).toBeNull();
  });
});

const R = (id: number, status: Rsvp["status"], at: string, inAt = ""): Rsvp => ({ id, name: `Guest ${id}`, email: `g${id}@x.com`, note: "", status, at: Date.parse(at) / 1000, checkedIn: inAt ? Date.parse(inAt) / 1000 : 0 });

describe("the recap", () => {
  const owner = {
    views: 120,
    rsvps: [R(1, "going", "2027-01-02T10:00:00Z", "2027-01-15T00:35:00Z"), R(2, "going", "2027-01-02T12:00:00Z", "2027-01-15T00:40:00Z"), R(3, "going", "2027-01-05T09:00:00Z"), R(4, "going", "2027-01-05T09:30:00Z", "2027-01-15T01:05:00Z"), R(5, "waitlist", "2027-01-10T09:00:00Z")],
    questions: [{ q: "How was it?", kind: "rating" as const }, { q: "What should we change?", kind: "text" as const }],
    feedback: [{ at: 1, answers: [5, "More time for demos"] }, { at: 2, answers: [4, ""] }, { at: 3, answers: ["", "Bigger room"] }],
    qna: [Q(1, 7, "answered"), Q(2, 2, "open"), Q(3, 4, "hidden")],
  };
  it("works out who came, the show-up rate and the ratings from the real rows", () => {
    const r = eventRecap(owner, "America/Chicago");
    expect(r).toMatchObject({ going: 4, waitlist: 1, checkedIn: 3, showRate: 75, noShows: 1, views: 120, responses: 3, responseRate: 100, questionsAsked: 2, votes: 9 });
    expect(r.byDay).toEqual([{ day: "2027-01-02", n: 2 }, { day: "2027-01-05", n: 2 }, { day: "2027-01-10", n: 1 }]);
    expect(r.arrivals).toEqual([{ at: "18:30", n: 2 }, { at: "19:00", n: 1 }]); // venue time, quarter hours
    expect(r.ratings[0]).toEqual({ q: "How was it?", n: 2, avg: 4.5, dist: [0, 0, 0, 1, 1] });
    expect(r.texts[0].answers).toEqual(["More time for demos", "Bigger room"]);
    expect(r.top.map((q) => q.id)).toEqual([1, 2]);
  });
  it("writes the recap and the attendance without names or emails", () => {
    const md = recapMarkdown("Indie Game Night", "Thu 14 Jan 2027", eventRecap(owner, "America/Chicago"));
    expect(md).toContain("| Checked in at the door | 3 |");
    expect(md).toContain("75%");
    expect(md).not.toContain("q3"); // a hidden question stays out
    const rows = attendanceCsvRows(owner.rsvps, "America/Chicago");
    expect(rows[1]).toEqual(["Guest 1", "going", "2027-01-02", "yes", "18:35"]);
    expect(JSON.stringify(rows)).not.toContain("@");
  });
  it("has no rate when nobody said yes", () => {
    const r = eventRecap({ views: 0, rsvps: [], questions: [], feedback: [] });
    expect(r.showRate).toBeNull();
    expect(r.responseRate).toBeNull();
  });
});
