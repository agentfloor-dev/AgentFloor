import { describe, expect, it } from "vitest";
import { bondOf, levelUps } from "./bond";
import { doneCount, questsDone } from "./quests";

describe("bond levels", () => {
  it("goes up with the tasks done together", () => {
    expect(bondOf(0)).toMatchObject({ level: 0, next: 1 });
    expect(bondOf(1)).toMatchObject({ level: 1, name: "Just met", next: 3 });
    expect(bondOf(4)).toMatchObject({ level: 2, name: "Getting to know you", next: 6 });
    expect(bondOf(4).progress).toBeCloseTo(1 / 3);
    expect(bondOf(30)).toMatchObject({ level: 6, next: null, progress: 1 });
    expect(bondOf(Number.NaN).level).toBe(0);
  });
  it("says who levelled up (from level 2)", () => {
    expect(levelUps({ pablo: 2, ravi: 5 }, { pablo: 3, ravi: 6, ada: 1 }).map((x) => `${x.id}:${x.bond.level}`)).toEqual(["pablo:2", "ravi:3"]);
    expect(levelUps({}, { ada: 1 })).toEqual([]);
  });
});

describe("first-day quests", () => {
  const base = { images: 0, sites: 0, floorsSeen: [1], handoffs: 0, wrappedSeen: false, wrappedOpen: true };
  it("notices each one by itself", () => {
    const d = questsDone({ ...base, images: 2, floorsSeen: [1, 4] });
    expect(d).toEqual({ picture: true, website: false, floor4: true, handoff: false, wrapped: false });
    expect(doneCount(d)).toBe(2);
  });
  it("counts Wrapped as done once the holidays are over", () => {
    expect(questsDone({ ...base, wrappedOpen: false }).wrapped).toBe(true);
  });
});
