import { describe, expect, it } from "vitest";
import { cardWrappedSchema, computeWrapped, DESK_COUNT, jasonLine, toShare, WRAPPED_CARDS, wrappedOpen, type WrappedInput } from "./wrapped";

const base: WrappedInput = {
  counts: { tasks: 0, minutes: 0, docs: 0, data: 0, images: 0, translations: 0, sites: 0, apps: 0 },
  perEmployee: {},
  met: [],
  teamSize: 87,
  level: 1,
  xp: 0,
  badges: 0,
  games: 0,
  since: null,
  streakBest: 0,
  weeksBest: 0,
  invites: 0,
  nick: null,
};

describe("computeWrapped", () => {
  it("is empty, and an explorer, before any work", () => {
    const s = computeWrapped(base);
    expect(s.empty).toBe(true);
    expect(s.personality).toBe("explorer");
    expect(s.top).toEqual([]);
    expect(s.desk).toBeNull();
  });

  it("ranks the favorites by tasks and finds the desk and floors", () => {
    const s = computeWrapped({ ...base, counts: { ...base.counts, tasks: 9, sites: 3, apps: 1 }, perEmployee: { pablo: 2, ada: 6, ravi: 4, malik: 1 }, met: ["ada", "ravi", "pablo", "malik", "ada"] });
    expect(s.top.map((t) => t.id)).toEqual(["ada", "ravi", "pablo"]);
    expect(s.desk).toEqual({ name: "App Studio", floor: 1, tasks: 6 });
    expect(s.met).toBe(4);
    expect(s.floors).toBe(2);
    expect(s.personality).toBe("builder");
    expect(s.made).toBe(4);
  });

  it("drops unknown employees and bad numbers", () => {
    const s = computeWrapped({ ...base, counts: { ...base.counts, tasks: -3, images: 2.7 }, perEmployee: { nobody: 5, pablo: Number.NaN } as never, met: ["nobody" as never] });
    expect(s.counts.tasks).toBe(0);
    expect(s.counts.images).toBe(2);
    expect(s.top).toEqual([]);
    expect(s.met).toBe(0);
  });

  it("leans by what was made: images make a storyteller, minutes an organizer", () => {
    expect(computeWrapped({ ...base, counts: { ...base.counts, tasks: 4, images: 5 } }).personality).toBe("storyteller");
    expect(computeWrapped({ ...base, counts: { ...base.counts, tasks: 2, minutes: 6 } }).personality).toBe("organizer");
    expect(computeWrapped({ ...base, counts: { ...base.counts, tasks: 3 }, perEmployee: { malik: 8 } }).personality).toBe("analyst");
  });

  it("gives the first day as a date", () => {
    expect(computeWrapped({ ...base, since: Date.UTC(2026, 10, 29, 10) }).since).toBe("2026-11-29");
  });
});

describe("the cards", () => {
  it("has a line from Jason for every card", () => {
    const s = computeWrapped({ ...base, counts: { ...base.counts, tasks: 1 }, perEmployee: { pablo: 1 }, met: ["pablo"], since: Date.UTC(2026, 11, 2), streakBest: 8 });
    for (const c of WRAPPED_CARDS) expect(jasonLine(c, s).length).toBeGreaterThan(5);
    expect(jasonLine("hello", s)).toContain("December 2");
    expect(jasonLine("work", s)).toContain("1 task.");
    expect(jasonLine("streak", s)).toContain("8 days");
  });

  it("is open through the holidays only", () => {
    expect(wrappedOpen(Date.UTC(2026, 11, 8))).toBe(true);
    expect(wrappedOpen(Date.UTC(2027, 0, 6, 23))).toBe(true);
    expect(wrappedOpen(Date.UTC(2027, 0, 7))).toBe(false);
  });

  it("counts the desks once each", () => {
    expect(DESK_COUNT).toBe(15);
  });
});

describe("the share card", () => {
  it("passes the check with what toShare gives", () => {
    const s = computeWrapped({ ...base, counts: { ...base.counts, tasks: 12, sites: 2 }, perEmployee: { ravi: 5 }, met: ["ravi"], level: 4 });
    const p = cardWrappedSchema.safeParse({ visitorId: "v_" + "a".repeat(20), stats: toShare(s), og: "data:image/jpeg;base64,AAAA" });
    expect(p.success).toBe(true);
  });

  it("refuses numbers over the caps and unknown employees", () => {
    const s = toShare(computeWrapped({ ...base, counts: { ...base.counts, tasks: 5 } }));
    const bad = (stats: unknown) => cardWrappedSchema.safeParse({ visitorId: "v_" + "a".repeat(20), stats, og: "data:image/jpeg;base64,AAAA" }).success;
    expect(bad({ ...s, tasks: 1e9 })).toBe(false);
    expect(bad({ ...s, top: [{ id: "nobody", tasks: 1 }] })).toBe(false);
    expect(bad({ ...s, personality: "wizard" })).toBe(false);
    expect(bad({ ...s, level: 0 })).toBe(false);
  });
});
