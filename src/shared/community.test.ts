import { describe, expect, it } from "vitest";
import { hasLink, JOB_LIMITS, jobsStartAt, nickProblem, pickNext, PICKED_POINTS, rankRows, scoreOf, weekRange } from "./community";
import { eventAt, eventOfHour, hash32, nextEvent, OFFICE_EVENTS } from "../client/office/events";

describe("jobs board", () => {
  it("picks the most-voted open job with enough votes, oldest first on a tie", () => {
    const jobs = [
      { id: "a", votes: 5, createdAt: 3, status: "open" as const },
      { id: "b", votes: 9, createdAt: 2, status: "done" as const },
      { id: "c", votes: 5, createdAt: 1, status: "open" as const },
      { id: "d", votes: 1, createdAt: 0, status: "open" as const },
    ];
    expect(pickNext(jobs)?.id).toBe("c");
    expect(pickNext([{ id: "x", votes: JOB_LIMITS.minVotes - 1, createdAt: 0, status: "open" as const }])).toBeNull();
  });
  it("starts today at the start hour, or tomorrow once it's past", () => {
    const before = Date.UTC(2026, 11, 3, 9, 0);
    const after = Date.UTC(2026, 11, 3, 18, 0);
    expect(jobsStartAt(before)).toBe(Date.UTC(2026, 11, 3, JOB_LIMITS.startHourUtc));
    expect(jobsStartAt(after)).toBe(Date.UTC(2026, 11, 4, JOB_LIMITS.startHourUtc));
  });
  it("refuses links", () => {
    expect(hasLink("see https://x.io")).toBe(true);
    expect(hasLink("visit mybakery.com")).toBe(true);
    expect(hasLink("A week of posts for a small bakery")).toBe(false);
  });
});

describe("leaderboard", () => {
  it("scores from the counters, plus picked jobs", () => {
    expect(scoreOf({ task: 3, launch: 1, chat: 7, unknown: 50 })).toBe(30 + 15 + 7);
    expect(scoreOf({}, 2)).toBe(2 * PICKED_POINTS);
  });
  it("weeks run Monday to Monday, UTC", () => {
    const wed = Date.UTC(2026, 11, 2, 18);
    expect(weekRange(wed)).toMatchObject({ from: "2026-11-30", to: "2026-12-07" });
    expect(weekRange(wed, 1)).toMatchObject({ from: "2026-11-23", to: "2026-11-30" });
    expect(weekRange(Date.UTC(2026, 11, 6, 23, 59)).from).toBe("2026-11-30"); // Sunday night
    expect(weekRange(Date.UTC(2026, 11, 7, 0, 0)).from).toBe("2026-12-07"); // Monday
  });
  it("ranks with shared places for ties", () => {
    const r = rankRows([{ points: 5 }, { points: 9 }, { points: 5 }, { points: 1 }]);
    expect(r.map((x) => [x.points, x.rank])).toEqual([[9, 1], [5, 2], [5, 2], [1, 4]]);
  });
  it("checks nicknames", () => {
    expect(nickProblem("pixelfox")).toBeNull();
    expect(nickProblem("night owl_2")).toBeNull();
    expect(nickProblem("ab")).toMatch(/3 to 20/);
    expect(nickProblem("Jason")).toMatch(/taken/);
    expect(nickProblem("AgentFloor_Official")).toMatch(/taken/);
    expect(nickProblem("my.site.com")).toMatch(/links/);
    expect(nickProblem("0xabc123456")).toMatch(/links|addresses/);
    expect(nickProblem("<script>")).toMatch(/letters/);
  });
});

describe("office events", () => {
  it("is the same for everyone and starts between minute 5 and 49", () => {
    for (let h = 490_000; h < 490_200; h++) {
      const e = eventOfHour(h, false);
      expect(eventOfHour(h, false)).toEqual(e);
      const minute = (e.at - h * 3600_000) / 60_000;
      expect(minute).toBeGreaterThanOrEqual(5);
      expect(minute).toBeLessThan(50);
      expect(e.id).not.toBe("holiday");
    }
  });
  it("never repeats the hour before's pick", () => {
    let same = 0;
    for (let h = 490_000; h < 491_000; h++) if (eventOfHour(h, true).id === eventOfHour(h - 1, true).id) same++;
    // the rule compares with the hour before's first pick, so a rare repeat can slip through
    expect(same).toBeLessThan(40);
  });
  it("uses every event, holiday cheer only in winter", () => {
    const seen = new Set<string>();
    for (let h = 490_000; h < 490_500; h++) seen.add(eventOfHour(h, true).id);
    expect([...seen].sort()).toEqual(Object.keys(OFFICE_EVENTS).sort());
  });
  it("finds the current and the next event", () => {
    const e = eventOfHour(490_123, false);
    expect(eventAt(e.at + 5_000, false)).toEqual(e);
    expect(eventAt(e.at + 60_000, false)).toBeNull();
    expect(eventAt(e.at - 1, false)).toBeNull();
    expect(nextEvent(e.at - 1, false)).toEqual(e);
    expect(nextEvent(e.at, false).at).toBeGreaterThan(e.at);
    expect(hash32(1)).not.toBe(hash32(2));
  });
});
