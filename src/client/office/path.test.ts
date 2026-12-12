import { describe, expect, it } from "vitest";
import { AGENT_IDS, COMMERCE_IDS, CREATIVE_IDS, FINANCE_IDS, LEGAL_IDS, PODCAST_IDS, EVENTS_IDS, DATA_IDS, PEOPLE_IDS, LAUNCH_IDS, STUDIO_IDS, TEAM } from "../../shared/team";
import { FLOOR2_Y, FLOOR3_W, FLOOR3_Y, FLOOR4_W, FLOOR4_Y, FLOOR5_W, FLOOR5_Y, floorOf, inBuilding, LIFT, LIFT_3, LIFT_4, LIFT_5, LIFT_UP } from "../../shared/grid";
import {
  DOORS,
  BOSS_VISITOR_SPOTS,
  zoneAt,
  BREAK_SPOTS,
  MEETING_STANDS,
  STRETCH_SPOTS,
  tileKey,
  canStep,
  COFFEE_SPOTS,
  HOME_SEATS,
  isWalkable,
  LOUNGE_SPOTS,
  MEETING_SEATS,
  visitSpotFor,
} from "./layout";
import { findPath, isRide } from "./path";

describe("office layout & pathfinding", () => {
  it("every home seat and special spot is walkable", () => {
    for (const s of [...Object.values(HOME_SEATS), ...MEETING_SEATS, ...MEETING_STANDS, ...LOUNGE_SPOTS, ...COFFEE_SPOTS, ...BOSS_VISITOR_SPOTS, ...BREAK_SPOTS, ...STRETCH_SPOTS]) {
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

  it("no two people share a seat, and a full-team meeting fits", () => {
    const seats = Object.values(HOME_SEATS).map((s) => tileKey(s.x, s.y));
    expect(new Set(seats).size).toBe(seats.length);
    const spots = [...MEETING_SEATS, ...MEETING_STANDS].map((s) => tileKey(s.x, s.y));
    expect(new Set(spots).size).toBe(spots.length);
    expect(spots.length).toBeGreaterThanOrEqual(TEAM.length - 1); // Rosa stays at the front desk
  });

  it("App Studio hands work desk to desk, and its glass keeps the Holder Lounge closed", () => {
    for (let i = 1; i < STUDIO_IDS.length; i++) {
      const from = STUDIO_IDS[i - 1], to = STUDIO_IDS[i];
      expect(findPath(HOME_SEATS[from], visitSpotFor(to)), `${from} → ${to}`).not.toBeNull();
    }
    // one studio door, just north of the Holder Lounge; the rest of the glass (and the lounge side) is closed
    for (let y = 0; y < 16; y++) expect(canStep({ x: 29, y }, { x: 30, y }), `y=${y}`).toBe(y === 7);
  });

  it("the business wing leaves the Holder Lounge and App Studio doors clear", () => {
    // in front of each door, and a straight aisle along the studio's glass
    for (const t of [{ x: 27, y: 8 }, { x: 27, y: 7 }, { x: 29, y: 3 }, { x: 29, y: 7 }, { x: 28, y: 7 }]) expect(isWalkable(t.x, t.y), `${t.x},${t.y}`).toBe(true);
    for (let y = 1; y <= 8; y++) expect(isWalkable(29, y), `aisle y=${y}`).toBe(true);
    expect(findPath({ x: 29, y: 3 }, { x: 29, y: 7 })?.length).toBe(4);
    const seats = Object.values(HOME_SEATS).map((s) => tileKey(s.x, s.y));
    for (const t of ["27,8", "29,3", "29,7", "28,7"]) expect(seats).not.toContain(t);
  });

  it("the lift joins the floors: Jason rides up to brief Launch Studio and back", () => {
    expect(isWalkable(LIFT.x, LIFT.y) && isWalkable(LIFT_UP.x, LIFT_UP.y)).toBe(true);
    const there = findPath(HOME_SEATS.jason, visitSpotFor("marcus"))!;
    expect(there).not.toBeNull();
    const rides = there.filter((t, i) => i > 0 && isRide(there[i - 1], t));
    expect(rides).toHaveLength(1);
    expect(floorOf(there[there.length - 1].y)).toBe(2);
    expect(findPath(HOME_SEATS.marcus, visitSpotFor("jason"))).not.toBeNull();
    for (let i = 1; i < LAUNCH_IDS.length; i++) {
      const p = findPath(HOME_SEATS[LAUNCH_IDS[i - 1]], visitSpotFor(LAUNCH_IDS[i]))!;
      expect(p, `${LAUNCH_IDS[i - 1]} → ${LAUNCH_IDS[i]}`).not.toBeNull();
      // desk to desk on floor 2 never goes through the lift
      expect(p.every((t) => t.y >= FLOOR2_Y)).toBe(true);
    }
    // Commerce Desk: Jason rides up to brief Owen, the kit goes round the long desk, Owen comes down
    const toOwen = findPath(HOME_SEATS.jason, visitSpotFor("owen"))!;
    expect(toOwen).not.toBeNull();
    expect(toOwen.filter((t, i) => i > 0 && isRide(toOwen[i - 1], t))).toHaveLength(1);
    expect(findPath(HOME_SEATS.owen, visitSpotFor("jason"))).not.toBeNull();
    for (let i = 1; i < COMMERCE_IDS.length; i++) {
      const p = findPath(HOME_SEATS[COMMERCE_IDS[i - 1]], visitSpotFor(COMMERCE_IDS[i]))!;
      expect(p, `${COMMERCE_IDS[i - 1]} → ${COMMERCE_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR2_Y)).toBe(true);
    }
    // Creative Studio: Dante is briefed, the kit goes round the studio desk, Dante comes down
    const toDante = findPath(HOME_SEATS.jason, visitSpotFor("dante"))!;
    expect(toDante).not.toBeNull();
    expect(findPath(HOME_SEATS.dante, visitSpotFor("jason"))).not.toBeNull();
    for (let i = 1; i < CREATIVE_IDS.length; i++) {
      const p = findPath(HOME_SEATS[CREATIVE_IDS[i - 1]], visitSpotFor(CREATIVE_IDS[i]))!;
      expect(p, `${CREATIVE_IDS[i - 1]} → ${CREATIVE_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR2_Y)).toBe(true);
    }
    // Launch Studio and Commerce Desk visit each other without the lift
    const across = findPath(HOME_SEATS.marcus, visitSpotFor("owen"))!;
    expect(across.every((t) => t.y >= FLOOR2_Y)).toBe(true);
    // floor 1 trips never use the lift
    const local = findPath(HOME_SEATS.hana, HOME_SEATS.omar)!;
    expect(local.every((t) => t.y < FLOOR2_Y)).toBe(true);
  });

  it("floor 3: one ride up from floor 1 or 2, desk to desk on the floor, everything inside its walls", () => {
    expect(isWalkable(LIFT_3.x, LIFT_3.y)).toBe(true);
    for (const from of [HOME_SEATS.jason, HOME_SEATS.marcus]) {
      const p = findPath(from, visitSpotFor("nora"))!;
      expect(p).not.toBeNull();
      expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
      expect(floorOf(p[p.length - 1].y)).toBe(3);
    }
    expect(findPath(HOME_SEATS.nora, visitSpotFor("jason"))).not.toBeNull();
    for (let i = 1; i < AGENT_IDS.length; i++) {
      const p = findPath(HOME_SEATS[AGENT_IDS[i - 1]], visitSpotFor(AGENT_IDS[i]))!;
      expect(p, `${AGENT_IDS[i - 1]} → ${AGENT_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR3_Y)).toBe(true);
    }
    for (const id of AGENT_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y)).toBe(3);
      expect(zoneAt(s.x, s.y)).toBe("agentstudio");
    }
    // floor 3 is narrower: nothing past its east wall
    expect(inBuilding(FLOOR3_W, FLOOR3_Y + 5)).toBe(false);
    expect(isWalkable(FLOOR3_W, FLOOR3_Y + 5)).toBe(false);
  });

  it("floor 4: one ride up from any floor, Finance Desk desk to desk inside its glass, Legal Desk and the sofa corner reachable", () => {
    expect(isWalkable(LIFT_4.x, LIFT_4.y)).toBe(true);
    for (const from of [HOME_SEATS.jason, HOME_SEATS.marcus, HOME_SEATS.nora]) {
      const p = findPath(from, visitSpotFor("evelyn"))!;
      expect(p).not.toBeNull();
      expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
      expect(floorOf(p[p.length - 1].y)).toBe(4);
    }
    expect(findPath(HOME_SEATS.evelyn, visitSpotFor("jason"))).not.toBeNull();
    for (let i = 1; i < FINANCE_IDS.length; i++) {
      const p = findPath(HOME_SEATS[FINANCE_IDS[i - 1]], visitSpotFor(FINANCE_IDS[i]))!;
      expect(p, `${FINANCE_IDS[i - 1]} → ${FINANCE_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR4_Y)).toBe(true);
    }
    for (const id of FINANCE_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y)).toBe(4);
      expect(zoneAt(s.x, s.y)).toBe("finance");
    }
    // Legal Desk and the sofa corner open from the atrium
    expect(findPath(HOME_SEATS.evelyn, { x: 14, y: FLOOR4_Y + 3 })).not.toBeNull(); // Legal Desk
    expect(findPath(HOME_SEATS.evelyn, { x: 3, y: FLOOR4_Y + 3 })).not.toBeNull(); // the sofa corner
    // nobody at Finance Desk sits with their back to a door: they all face the front glass
    for (const id of FINANCE_IDS) expect(HOME_SEATS[id]!.facing, id).toBe("+y");
    expect(inBuilding(FLOOR4_W, FLOOR4_Y + 5)).toBe(false);
    expect(isWalkable(FLOOR4_W, FLOOR4_Y + 5)).toBe(false);
  });

  it("floor 4: People Desk desk to desk inside its glass, reachable from Finance Desk and from Jason", () => {
    for (const id of PEOPLE_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y), id).toBe(4);
      expect(zoneAt(s.x, s.y), id).toBe("people");
      expect(s.facing, id).toBe("-x"); // everyone faces the pipeline screen on the west wall
    }
    for (let i = 1; i < PEOPLE_IDS.length; i++) {
      const p = findPath(HOME_SEATS[PEOPLE_IDS[i - 1]], visitSpotFor(PEOPLE_IDS[i]))!;
      expect(p, `${PEOPLE_IDS[i - 1]} → ${PEOPLE_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR4_Y)).toBe(true);
    }
    expect(findPath(HOME_SEATS.evelyn, visitSpotFor("audrey"))).not.toBeNull();
    expect(findPath(HOME_SEATS.audrey, visitSpotFor("evelyn"))).not.toBeNull();
    const p = findPath(HOME_SEATS.jason, visitSpotFor("audrey"))!;
    expect(p).not.toBeNull();
    expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
  });

  it("floor 4: Legal Desk desk to desk inside its glass, reachable from Finance Desk, People Desk and from Jason", () => {
    for (const id of LEGAL_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y), id).toBe(4);
      expect(zoneAt(s.x, s.y), id).toBe("legal");
      expect(s.facing, id).toBe("-y"); // everyone faces the contract screen on the back wall
    }
    for (let i = 1; i < LEGAL_IDS.length; i++) {
      const p = findPath(HOME_SEATS[LEGAL_IDS[i - 1]], visitSpotFor(LEGAL_IDS[i]))!;
      expect(p, `${LEGAL_IDS[i - 1]} → ${LEGAL_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR4_Y)).toBe(true);
    }
    for (const [a, b] of [["evelyn", "simone"], ["simone", "evelyn"], ["audrey", "simone"], ["simone", "audrey"]] as const) {
      expect(findPath(HOME_SEATS[a], visitSpotFor(b)), `${a} → ${b}`).not.toBeNull();
    }
    const p = findPath(HOME_SEATS.jason, visitSpotFor("simone"))!;
    expect(p).not.toBeNull();
    expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
  });

  it("floor 5: one ride up, Podcast Studio desk to desk inside its walls, everyone reachable from Jason, the rest of the floor open", () => {
    expect(isWalkable(LIFT_5.x, LIFT_5.y)).toBe(true);
    for (const id of PODCAST_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y), id).toBe(5);
      expect(zoneAt(s.x, s.y), id).toBe("podcast");
    }
    // the hosts face each other across the mic table; the console looks up at them
    expect(HOME_SEATS.nina!.facing).toBe("+x");
    expect(HOME_SEATS.max!.facing).toBe("-x");
    for (const id of ["quinn", "jude", "wren", "bea"] as const) expect(HOME_SEATS[id]!.facing, id).toBe("-y");
    for (let i = 1; i < PODCAST_IDS.length; i++) {
      const p = findPath(HOME_SEATS[PODCAST_IDS[i - 1]], visitSpotFor(PODCAST_IDS[i]))!;
      expect(p, `${PODCAST_IDS[i - 1]} → ${PODCAST_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR5_Y)).toBe(true);
    }
    for (const from of [HOME_SEATS.jason, HOME_SEATS.evelyn, HOME_SEATS.nora]) {
      const p = findPath(from, visitSpotFor("quinn"))!;
      expect(p).not.toBeNull();
      expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
    }
    expect(findPath(HOME_SEATS.quinn, visitSpotFor("jason"))).not.toBeNull();
    // the empty part of the floor is reachable from the lift (nothing is built there yet)
    expect(findPath(LIFT_5, { x: 26, y: FLOOR5_Y + 13 })).not.toBeNull();
    expect(inBuilding(FLOOR5_W, FLOOR5_Y + 5)).toBe(false);
    expect(isWalkable(FLOOR5_W, FLOOR5_Y + 5)).toBe(false);
  });

  it("floor 5: Events Desk desk to desk inside its walls, everyone facing the front glass, reachable from Podcast Studio and from Jason", () => {
    for (const id of EVENTS_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y), id).toBe(5);
      expect(zoneAt(s.x, s.y), id).toBe("events");
      expect(s.facing, id).toBe("+y");
    }
    for (let i = 1; i < EVENTS_IDS.length; i++) {
      const p = findPath(HOME_SEATS[EVENTS_IDS[i - 1]], visitSpotFor(EVENTS_IDS[i]))!;
      expect(p, `${EVENTS_IDS[i - 1]} → ${EVENTS_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR5_Y)).toBe(true);
    }
    for (const [a, b] of [["quinn", "sloane"], ["sloane", "quinn"]] as const) expect(findPath(HOME_SEATS[a], visitSpotFor(b)), `${a} → ${b}`).not.toBeNull();
    const p = findPath(HOME_SEATS.jason, visitSpotFor("sloane"))!;
    expect(p).not.toBeNull();
    expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
  });

  it("floor 5: Data Desk desk to desk inside its walls next to Podcast Studio, everyone facing the front glass, reachable from Events Desk and from Jason", () => {
    for (const id of DATA_IDS) {
      const s = HOME_SEATS[id]!;
      expect(floorOf(s.y), id).toBe(5);
      expect(zoneAt(s.x, s.y), id).toBe("data");
      expect(s.facing, id).toBe("+y");
    }
    for (let i = 1; i < DATA_IDS.length; i++) {
      const p = findPath(HOME_SEATS[DATA_IDS[i - 1]], visitSpotFor(DATA_IDS[i]))!;
      expect(p, `${DATA_IDS[i - 1]} → ${DATA_IDS[i]}`).not.toBeNull();
      expect(p.every((t) => t.y >= FLOOR5_Y)).toBe(true);
    }
    for (const [a, b] of [["marlow", "sloane"], ["sloane", "marlow"], ["quinn", "marlow"]] as const) expect(findPath(HOME_SEATS[a], visitSpotFor(b)), `${a} → ${b}`).not.toBeNull();
    const p = findPath(HOME_SEATS.jason, visitSpotFor("marlow"))!;
    expect(p).not.toBeNull();
    expect(p.filter((t, i) => i > 0 && isRide(p[i - 1], t))).toHaveLength(1);
    // a solid wall with Podcast Studio, and one way in through the front glass
    expect(canStep({ x: 8, y: FLOOR5_Y + 4 }, { x: 9, y: FLOOR5_Y + 4 })).toBe(false);
    expect(canStep({ x: 4, y: FLOOR5_Y + 7 }, { x: 4, y: FLOOR5_Y + 8 })).toBe(false);
    expect(canStep({ x: 2, y: FLOOR5_Y + 7 }, { x: 2, y: FLOOR5_Y + 8 })).toBe(true);
  });

  it.each([4, 5])("floor %i: nobody sits with a door behind them", (fl) => {
    const back = { "+y": [0, -1], "-y": [0, 1], "+x": [-1, 0], "-x": [1, 0] } as const;
    const seats = Object.entries(HOME_SEATS).filter(([, s]) => s && floorOf(s.y) === fl);
    expect(seats.length).toBeGreaterThanOrEqual(6);
    for (const [id, s] of seats) {
      const [bx, by] = back[s!.facing as keyof typeof back];
      for (const d of DOORS.filter((d) => !d.outer && floorOf(Math.floor(d.cy)) === fl)) {
        const dx = d.cx - (s!.x + 0.5), dy = d.cy - (s!.y + 0.5);
        const along = dx * bx + dy * by, across = Math.abs(dx * by - dy * bx);
        expect(along > 0 && across < along * 0.6 && Math.hypot(dx, dy) < 6, `${id} has the door ${d.key} behind them`).toBe(false);
      }
    }
  });
});
