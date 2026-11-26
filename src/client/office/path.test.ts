import { describe, expect, it } from "vitest";
import { TEAM } from "../../shared/team";
import {
  BOSS_VISITOR_SPOTS,
  canStep,
  COFFEE_SPOTS,
  HOME_SEATS,
  isWalkable,
  LOUNGE_SPOTS,
  MEETING_SEATS,
  visitSpotFor,
} from "./layout";
import { findPath } from "./path";

describe("office layout & pathfinding", () => {
  it("every home seat and special spot is walkable", () => {
    for (const s of [...Object.values(HOME_SEATS), ...MEETING_SEATS, ...LOUNGE_SPOTS, ...COFFEE_SPOTS, ...BOSS_VISITOR_SPOTS]) {
      expect(isWalkable(s.x, s.y), `${s.x},${s.y}`).toBe(true);
    }
  });

  it("everyone can reach Jason's office, the meeting room, coffee and lounge", () => {
    for (const e of TEAM) {
      const from = HOME_SEATS[e.id];
      for (const to of [BOSS_VISITOR_SPOTS[0], MEETING_SEATS[0], COFFEE_SPOTS[0], LOUNGE_SPOTS[1]]) {
        expect(findPath(from, to), `${e.id} → ${to.x},${to.y}`).not.toBeNull();
      }
    }
  });

  it("Jason can reach every colleague's visit spot", () => {
    for (const e of TEAM) {
      if (e.id === "jason") continue;
      const spot = visitSpotFor(e.id);
      expect(findPath(HOME_SEATS.jason, spot), e.id).not.toBeNull();
    }
  });

  it("glass partitions block walking through walls", () => {
    // meeting room east wall at x=7, y=1 has no door
    expect(canStep({ x: 6, y: 1 }, { x: 7, y: 1 })).toBe(false);
    // door at y=3
    expect(canStep({ x: 6, y: 3 }, { x: 7, y: 3 })).toBe(true);
  });

  it("paths are made of adjacent steps", () => {
    const p = findPath(HOME_SEATS.hana, HOME_SEATS.omar)!;
    let prev = HOME_SEATS.hana;
    for (const t of p) {
      expect(Math.abs(t.x - prev.x) + Math.abs(t.y - prev.y)).toBe(1);
      prev = { ...t, facing: "+x" };
    }
    expect(prev.x).toBe(HOME_SEATS.omar.x);
    expect(prev.y).toBe(HOME_SEATS.omar.y);
  });
});
