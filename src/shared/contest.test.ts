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
