import { describe, expect, it } from "vitest";
import { dueWithin, scheduleSaveSchema, type Schedule } from "./account";

const s = (p: Partial<Schedule> & Pick<Schedule, "id" | "cadence" | "hour">): Schedule => ({
  kind: "task",
  title: p.id,
  prompt: "",
  who: "hana",
  day: 1,
  web: false,
  active: true,
  nextRun: 0,
  lastRun: null,
  lastError: null,
  ...p,
});
const iso = (t: number) => new Date(t * 1000).toISOString();

describe("daily brief", () => {
  const tue7 = Date.UTC(2026, 11, 1, 7) / 1000; // Tuesday 1 Dec 2026, 07:00 UTC

  it("lists what else runs in the next 24 hours, soonest first", () => {
    const list = [
      s({ id: "brief", kind: "brief", who: "lucia", cadence: "daily", hour: 7 }),
      s({ id: "news", cadence: "daily", hour: 6 }), // tomorrow 06:00, inside the window
      s({ id: "posts", cadence: "weekdays", hour: 9, who: "freya" }),
      s({ id: "report", kind: "weekly", cadence: "weekly", day: 1, hour: 8 }), // next Monday
      s({ id: "store", cadence: "weekly", day: 2, hour: 10 }), // today, Tuesday
      s({ id: "paused", cadence: "daily", hour: 12, active: false }),
    ];
    const out = dueWithin(list, tue7, 86400, "brief");
    expect(out.map((x) => x.title)).toEqual(["posts", "store", "news"]);
    expect(out.map((x) => iso(x.at))).toEqual(["2026-12-01T09:00:00.000Z", "2026-12-01T10:00:00.000Z", "2026-12-02T06:00:00.000Z"]);
    expect(out[0].who).toBe("freya");
  });

  it("counts a schedule at the same hour, and skips weekdays-only work on a weekend", () => {
    const sat7 = Date.UTC(2026, 11, 5, 7) / 1000; // Saturday
    const list = [s({ id: "same", cadence: "daily", hour: 7 }), s({ id: "posts", cadence: "weekdays", hour: 9 })];
    expect(dueWithin(list, sat7, 86400).map((x) => [x.title, iso(x.at)])).toEqual([["same", "2026-12-05T07:00:00.000Z"]]);
    expect(dueWithin([], sat7, 86400)).toEqual([]);
  });

  it("accepts the new kind and still accepts old schedules", () => {
    const base = { title: "Daily brief", who: "lucia", cadence: "daily", hour: 7 };
    expect(scheduleSaveSchema.parse({ ...base, kind: "brief" }).kind).toBe("brief");
    expect(scheduleSaveSchema.parse({ ...base, kind: "weekly", cadence: "weekly", day: 1 }).kind).toBe("weekly");
    expect(scheduleSaveSchema.parse({ ...base, kind: "meeting", who: "jason" }).kind).toBe("meeting");
    expect(scheduleSaveSchema.parse({ ...base, prompt: "Summarize the news." }).kind).toBe("task");
    expect(scheduleSaveSchema.safeParse({ ...base, kind: "daily" }).success).toBe(false);
  });
});
