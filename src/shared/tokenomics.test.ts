import { describe, expect, it } from "vitest";
import { addMonths, DEFAULT_BUCKETS, fullyUnlockedMonth, parseAllocation, totalPct, unlockedAt, unlockEvents, unlockSchedule } from "./tokenomics";

describe("tokenomics", () => {
  it("defaults add up to 100%", () => {
    expect(totalPct(DEFAULT_BUCKETS)).toBe(100);
  });

  it("unlocks at launch, after the cliff and linearly", () => {
    const team = { name: "Team", pct: 20, tgePct: 0, cliffMonths: 12, vestMonths: 24 };
    expect(unlockedAt(team, 1000, 0)).toBe(0);
    expect(unlockedAt(team, 1000, 11)).toBe(0);
    expect(unlockedAt(team, 1000, 12)).toBe(0);
    expect(unlockedAt(team, 1000, 24)).toBe(100);
    expect(unlockedAt(team, 1000, 36)).toBe(200);
    const lp = { name: "Liquidity", pct: 10, tgePct: 100, cliffMonths: 0, vestMonths: 0 };
    expect(unlockedAt(lp, 1000, 0)).toBe(100);
    const cliffOnly = { name: "Advisors", pct: 10, tgePct: 0, cliffMonths: 6, vestMonths: 0 };
    expect(unlockedAt(cliffOnly, 1000, 5)).toBe(0);
    expect(unlockedAt(cliffOnly, 1000, 6)).toBe(100);
    const partial = { name: "Community", pct: 50, tgePct: 10, cliffMonths: 0, vestMonths: 10 };
    expect(unlockedAt(partial, 1000, 0)).toBe(50);
    expect(unlockedAt(partial, 1000, 5)).toBe(275);
  });

  it("builds the schedule and the full-unlock month", () => {
    const rows = unlockSchedule(DEFAULT_BUCKETS, 1_000_000, 48);
    expect(rows).toHaveLength(49);
    expect(rows[48].pct).toBeCloseTo(100, 5);
    expect(rows[0].pct).toBeCloseTo(4 + 15 + 1, 5);
    expect(fullyUnlockedMonth(DEFAULT_BUCKETS)).toBe(42);
    for (let i = 1; i < rows.length; i++) expect(rows[i].total).toBeGreaterThanOrEqual(rows[i - 1].total);
  });

  it("reads Felipe's allocation table", () => {
    const md = "## Tokenomics\n\n| Allocation | Share | Tokens | Cliff | Vesting | Formula |\n| --- | --- | --- | --- | --- | --- |\n| Community | 45% | 450,000,000 | none | 36 months | Share × Supply |\n| Team | 15% | 150,000,000 | 1 year | 24 months | |\n| Treasury | 25% | 250,000,000 | 6 months | 36 months | |\n| Liquidity | 15% | 150,000,000 | 0 | 0 | |\n| **Total** | **100%** | 1,000,000,000 | | | |";
    const b = parseAllocation(md)!;
    expect(b.map((x) => x.name)).toEqual(["Community", "Team", "Treasury", "Liquidity"]);
    expect(b[1]).toMatchObject({ pct: 15, cliffMonths: 12, vestMonths: 24 });
    expect(parseAllocation("| Metric | Value |\n| --- | --- |\n| Supply | 1B |")).toBeNull();
  });

  it("makes calendar events with month arithmetic", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 13)).toBe("2028-01-15");
    const ev = unlockEvents(DEFAULT_BUCKETS, "2026-12-15", 1_000_000, "FERN");
    expect(ev[0]).toMatchObject({ date: "2026-12-15", uid: "launch" });
    expect(ev.find((e) => e.uid === "cliff-2")?.date).toBe("2027-12-15");
    expect(ev.find((e) => e.uid === "end-2")?.date).toBe("2029-12-15");
  });
});
