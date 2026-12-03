import { describe, expect, it } from "vitest";
import { ADVENT, doorTime, giftsDueBy, isHolidaySeason, openDoors, partyAt, partyCountdown, partyNow, PARTY_SECONDS, santaPairs, santaRevealed, santaStarted } from "./holiday";
import { petPhase, pollWinner, slugId, workSlug } from "./weekly";
import { weekEvents } from "../worker/weekEvents";
import { TEAM } from "./team";

const at = (m: number, d: number, h = 0, y = 2026) => Date.UTC(y, m - 1, d, h);

describe("the advent calendar", () => {
  it("has 24 doors, one per day", () => {
    expect(ADVENT.map((d) => d.day)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
  });
  it("opens a door a day in December and keeps all 24 open into early January", () => {
    expect(openDoors(at(11, 30, 23))).toBe(0);
    expect(openDoors(at(12, 1))).toBe(1);
    expect(openDoors(at(12, 3, 9))).toBe(3);
    expect(openDoors(at(12, 28))).toBe(24);
    expect(openDoors(at(1, 6, 0, 2027))).toBe(24);
    expect(openDoors(at(1, 7, 0, 2027))).toBe(0);
  });
  it("opens today's door at 12:00 UTC, only until the 24th", () => {
    expect(doorTime(at(12, 3, 9))).toEqual({ day: 3, at: at(12, 3, 12) });
    expect(doorTime(at(12, 25, 12))).toBeNull();
    expect(doorTime(at(11, 20))).toBeNull();
  });
  it("is the same season as the snow and the tree", () => {
    expect(isHolidaySeason(at(12, 1))).toBe(true);
    expect(isHolidaySeason(at(1, 6, 23, 2027))).toBe(true);
    expect(isHolidaySeason(at(1, 7, 0, 2027))).toBe(false);
  });
});

describe("the year-end party", () => {
  it("is on December 19 at 18:00 UTC for ten minutes", () => {
    expect(partyAt(at(12, 3))).toBe(at(12, 19, 18));
    expect(partyNow(at(12, 19, 17))).toBeNull();
    expect(partyNow(at(12, 19, 18) + 90_000)).toBe(90);
    expect(partyNow(at(12, 19, 18) + PARTY_SECONDS * 1000)).toBeNull();
  });
  it("counts down from December 1 until it's over", () => {
    expect(partyCountdown(at(11, 30))).toBeNull();
    expect(partyCountdown(at(12, 19, 17))).toBe(3600_000);
    expect(partyCountdown(at(12, 19, 18) + 60_000)).toBe(0);
    expect(partyCountdown(at(12, 20))).toBeNull();
  });
});

describe("Secret Santa", () => {
  it("draws one big circle: everyone gives one gift and gets one, never to themselves", () => {
    const pairs = santaPairs(2026);
    expect(pairs).toHaveLength(TEAM.length);
    expect(new Set(pairs.map((p) => p.giver)).size).toBe(TEAM.length);
    expect(new Set(pairs.map((p) => p.to)).size).toBe(TEAM.length);
    expect(pairs.every((p) => p.giver !== p.to)).toBe(true);
  });
  it("draws the same pairs everywhere for a year, and different ones next year", () => {
    expect(santaPairs(2026)).toEqual(santaPairs(2026));
    expect(santaPairs(2027)).not.toEqual(santaPairs(2026));
  });
  it("spreads the gifts over the 15th to the 24th", () => {
    expect(giftsDueBy(14, 70)).toBe(0);
    expect(giftsDueBy(15, 70)).toBe(7);
    expect(giftsDueBy(24, 70)).toBe(70);
    expect(giftsDueBy(30, 70)).toBe(70);
  });
  it("starts on the 15th and reveals the givers on the 25th", () => {
    expect(santaStarted(at(12, 14, 23))).toBe(false);
    expect(santaStarted(at(12, 15))).toBe(true);
    expect(santaRevealed(at(12, 24, 23))).toBe(false);
    expect(santaRevealed(at(12, 25))).toBe(true);
    expect(santaRevealed(at(1, 3, 0, 2027))).toBe(true);
  });
});

describe("the pet vote", () => {
  it("votes on the kind until the 9th, the name until the 14th, and it moves in on the 15th", () => {
    expect(petPhase(at(12, 3))).toBe("kind");
    expect(petPhase(at(12, 9, 23))).toBe("kind");
    expect(petPhase(at(12, 10))).toBe("name");
    expect(petPhase(at(12, 14, 23))).toBe("name");
    expect(petPhase(at(12, 15))).toBe("arrived");
  });
  it("picks the most votes; a tie goes to the first option", () => {
    expect(pollWinner([{ id: "dog", votes: 2 }, { id: "bird", votes: 5 }, { id: "rabbit", votes: 5 }])).toBe("bird");
    expect(pollWinner([{ id: "dog", votes: 0 }, { id: "bird", votes: 0 }])).toBe("dog");
  });
});

describe("case study links", () => {
  it("makes a readable slug that ends in the job id", () => {
    expect(workSlug("Ideas for a logo for a corner café!", "91e283f0256a")).toBe("ideas-for-a-logo-for-a-corner-cafe-91e283f0256a");
    expect(slugId("ideas-for-a-logo-for-a-corner-cafe-91e283f0256a")).toBe("91e283f0256a");
    expect(workSlug("???", "91e283f0256a")).toBe("91e283f0256a");
  });
});

describe("the Office Weekly", () => {
  it("counts one office event per hour of the week", () => {
    const from = at(11, 30);
    const w = weekEvents(from, from + 7 * 86400_000);
    expect(w.counts.reduce((s, e) => s + e.count, 0)).toBe(168);
    expect(w.moment).not.toBeNull();
  });
});
