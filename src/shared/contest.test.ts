import { describe, expect, it } from "vitest";
import { CONTEST, contestPhase, dailyOrder, rankEntries } from "./contest";

const at = (m: number, d: number, h = 0) => Date.UTC(2026, m - 1, d, h);

describe("the Holiday Build Contest", () => {
  it("opens on December 7, closes at the end of the 18th, and names the winner at the party", () => {
    expect(contestPhase(at(12, 6, 23))).toBe("soon");
    expect(contestPhase(at(12, 7))).toBe("open");
    expect(contestPhase(at(12, 18, 23))).toBe("open");
    expect(contestPhase(at(12, 19))).toBe("judging");
    expect(contestPhase(at(12, 19, 17))).toBe("judging");
    expect(contestPhase(at(12, 19, 18))).toBe("revealed");
    expect(CONTEST.revealAt).toBe(at(12, 19, 18));
  });
  it("ranks by votes, a tie goes to the earlier entry, and no votes means no place", () => {
    const r = rankEntries([
      { id: "a", votes: 3, createdAt: 20 },
      { id: "b", votes: 5, createdAt: 30 },
      { id: "c", votes: 5, createdAt: 10 },
      { id: "d", votes: 0, createdAt: 1 },
    ]);
    expect(r.map((e) => e.id)).toEqual(["c", "b", "a"]);
  });
  it("shuffles the entries the same way all day, and differently the next day", () => {
    const list = Array.from({ length: 12 }, (_, i) => ({ id: `e${i}` }));
    const a = dailyOrder(list, "2026-12-08");
    expect(dailyOrder(list, "2026-12-08")).toEqual(a);
    expect(a.map((e) => e.id).sort()).toEqual(list.map((e) => e.id).sort());
    expect(dailyOrder(list, "2026-12-09")).not.toEqual(a);
  });
});

describe("the contest card", () => {
  it("counts the days left, the last day as 1", async () => {
    const { contestDaysLeft, daysLeftLabel, CONTEST } = await import("./contest");
    expect(contestDaysLeft(Date.UTC(2026, 11, 8, 12))).toBe(11);
    expect(contestDaysLeft(Date.UTC(2026, 11, 18, 23))).toBe(1);
    expect(contestDaysLeft(CONTEST.closesAt)).toBe(0);
    expect(daysLeftLabel(1)).toBe("last day");
    expect(daysLeftLabel(4)).toBe("4 days left");
  });
  it("picks one idea a day, the same for everyone", async () => {
    const { ideaOfDay, CONTEST_IDEAS } = await import("./contest");
    expect(ideaOfDay("2026-12-09")).toBe(ideaOfDay("2026-12-09"));
    const seen = new Set(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"].map((d) => ideaOfDay(d).title));
    expect(seen.size).toBeGreaterThan(2);
    expect(CONTEST_IDEAS).toContain(ideaOfDay("2026-12-14"));
  });
});
