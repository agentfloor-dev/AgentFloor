import { describe, expect, it } from "vitest";
import { liveWeeks, refClaimSchema, refCodeSchema, REWARDS, weekBonus, weekStep } from "./rewards";

describe("the weekly streak", () => {
  it("pays more for each week in a row, up to the cap", () => {
    expect(weekBonus(1)).toBe(REWARDS.weekPoints);
    expect(weekBonus(2)).toBe(REWARDS.weekPoints * 2);
    expect(weekBonus(REWARDS.weekMaxTimes)).toBe(REWARDS.weekPoints * REWARDS.weekMaxTimes);
    expect(weekBonus(40)).toBe(REWARDS.weekPoints * REWARDS.weekMaxTimes);
    expect(weekBonus(0)).toBe(REWARDS.weekPoints);
  });

  it("goes on after last week, starts over after a gap, and counts a week once", () => {
    const first = weekStep(null, "2026-12-07", "2026-11-30");
    expect(first).toMatchObject({ changed: true, points: 20, row: { lastWeek: "2026-12-07", weeks: 1, best: 1 } });
    const next = weekStep(first.row, "2026-12-14", "2026-12-07");
    expect(next).toMatchObject({ changed: true, points: 40, row: { weeks: 2, best: 2 } });
    expect(weekStep(next.row, "2026-12-14", "2026-12-07")).toMatchObject({ changed: false, points: 0 });
    const gap = weekStep(next.row, "2026-12-28", "2026-12-21");
    expect(gap).toMatchObject({ changed: true, points: 20, row: { weeks: 1, best: 2 } });
  });

  it("is alive this week and the one after, then gone", () => {
    const row = { lastWeek: "2026-12-07", weeks: 3, best: 3 };
    expect(liveWeeks(row, "2026-12-07", "2026-11-30")).toBe(3);
    expect(liveWeeks(row, "2026-12-14", "2026-12-07")).toBe(3);
    expect(liveWeeks(row, "2026-12-21", "2026-12-14")).toBe(0);
    expect(liveWeeks(null, "2026-12-21", "2026-12-14")).toBe(0);
  });
});

describe("invites", () => {
  it("takes only a plain eight-character code", () => {
    expect(refCodeSchema.safeParse("ab3k9xyz").success).toBe(true);
    expect(refCodeSchema.safeParse("AB3K9XYZ").success).toBe(false);
    expect(refCodeSchema.safeParse("ab3k9xy").success).toBe(false);
    expect(refCodeSchema.safeParse("ab3k9xyz'--").success).toBe(false);
    expect(refClaimSchema.safeParse({ visitorId: "visitor-123456", code: "ab3k9xyz" }).success).toBe(true);
  });
});
