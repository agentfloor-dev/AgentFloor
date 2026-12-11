// The AgentFloor floor plan (owner's sketch): D meeting top-left, A open space, C glass room bottom
// middle, B boss room, entrance + reception bottom-left, and the business wing on the right
// (x 24–29: the shared desk of Amara, Diego, Yuna and Ingrid, and the Holder Lounge), and App
// Studio, the east wing (x >= 30) where ten engineers build apps. Lucia sits in Jason's office.
// Grid units are tiles.
import type { EmployeeId } from "../../shared/team";

import { FLOOR2_Y, FLOOR3_W, FLOOR3_Y, FLOOR4_W, FLOOR4_Y, FLOOR5_W, FLOOR5_Y, GRID_H, GRID_W, HOLDER_LOUNGE, inBuilding } from "../../shared/grid";
export { FLOOR2_Y, FLOOR3_Y, FLOOR3_W, FLOOR4_Y, FLOOR4_W, FLOOR5_Y, FLOOR5_W };
export { GRID_H, GRID_W };

/** Facing directions in grid space. "+y"/"+x" face the viewer, "-x"/"-y" face away. */
export type Facing = "+x" | "-x" | "+y" | "-y";

export interface Tile {
  x: number;
  y: number;
}

export interface Spot extends Tile {
  facing: Facing;
  /** Visual offset (tiles) applied while sitting, e.g. to sit "on" a sofa behind the spot. */
  sitOffset?: { x: number; y: number };
}

export type ZoneId = "open" | "meeting" | "boss" | "glass" | "wing" | "studio" | "upper" | "terrace" | "commerce" | "creative" | "onchain" | "creator" | "agentstudio" | "gaming" | "loft" | "finance" | "legal" | "atrium" | "people" | "podcast" | "events" | "data" | "hall5";

export function zoneAt(x: number, y: number): ZoneId {
  if (y >= FLOOR5_Y) {
    const ly = y - FLOOR5_Y;
    if (x >= P5_X0 && x < P5_X1 && ly < P5_Y) return "podcast";
    if (x >= E5_X && ly < E5_Y) return "events";
    if (x >= D5_X0 && x < D5_X1 && ly >= D5_Y) return "data";
    return "hall5";
  }
  if (y >= FLOOR4_Y) {
    const ly = y - FLOOR4_Y;
    if (x < F4_PPL_X && ly >= F4_PPL_Y) return "people";
    if (x >= F4_FIN_X && ly < F4_FIN_Y) return "finance";
    if (x >= F4_LEGAL_X && x < F4_FIN_X && ly < F4_LEGAL_Y) return "legal";
    return "atrium";
  }
  if (y >= FLOOR3_Y) {
    const ly = y - FLOOR3_Y;
    if (x < AS_X0 && ly < F3_ROOMS_Y) return "creator";
    if (x >= AS_X1 && ly < F3_ROOMS_Y) return "gaming";
    if (x >= AS_X0 && x < AS_X1 && ly < AS_FRONT_Y) return "agentstudio";
    return "loft";
  }
  if (y >= FLOOR2_Y) {
    const ly = y - FLOOR2_Y;
    if (x >= TERRACE_X) return "terrace";
    // three rooms of the same size along the front: Commerce Desk, Creative Studio, Onchain Desk
    if (x >= ONCHAIN_X && ly >= ROOMS_Y) return "onchain";
    if (x >= CREATIVE_X && ly >= ROOMS_Y) return "creative";
    if (ly >= COMMERCE_Y) return "commerce";
    return "upper";
  }
  if (x <= 6 && y <= 5) return "meeting";
  if (x >= STUDIO_X) return "studio";
  if (x >= 24) return "wing";
  if (x >= 18 && y >= 9) return "boss";
  if (x >= 11 && x <= 17 && y >= 10) return "glass";
  return "open";
}

/** App Studio, the east wing, starts at this x. */
export const STUDIO_X = 30;
/** Floor 2: the roof terrace starts at this x (the interior is west of it). It used to start at 24;
 *  its first seven columns became part of the interior. */
export const TERRACE_X = 31;
/** Floor 2: three rooms of the same size along the front, from row COMMERCE_Y: Commerce Desk (x 0–9),
 *  Creative Studio (from CREATIVE_X) and Onchain Desk (from ONCHAIN_X to the terrace). */
export const CREATIVE_X = 10;
export const ONCHAIN_X = 20;
/** Creative Studio and Onchain Desk reach two rows further back than Commerce Desk (which stops short of the lift). */
export const ROOMS_Y = 9;
/** Floor 2: Commerce Desk, behind the mint glass, from this row (floor-2 rows) to the front, west of the Launch room. */
export const COMMERCE_Y = 11;
/**
 * Floor 3 (FLOOR3_W wide, on top of floor 2's interior): Creator corner (back left), Agent Studio (back
 * middle, x AS_X0–AS_X1, to row AS_FRONT_Y), the Gaming nook (back right); in front, the lift lobby with
 * the boba bar, The Loft and the vinyl corner, all open.
 */
export const AS_X0 = 8;
export const AS_X1 = 23;
export const AS_FRONT_Y = 9;
/** Creator corner and the Gaming nook end at this floor-3 row. */
export const F3_ROOMS_Y = 6;
/**
 * Floor 4 (FLOOR4_W wide, on top of floor 3), laid out unlike floor 3: Finance Desk is the big room on the east
 * side (x from F4_FIN_X, back to front row F4_FIN_Y), Legal Desk sits in the middle at the back (to row
 * F4_LEGAL_Y, from x F4_LEGAL_X), facing its contract screen on the back wall, the sofa corner is open in the back-left corner beside it; People Desk is the small room in the front-left corner, under the lift (x below F4_PPL_X, from
 * row F4_PPL_Y), facing its pipeline screen on the west wall; the atrium (lift, coffee bar, sofas) is the rest.
 */
export const F4_FIN_X = 16;
export const F4_FIN_Y = 10;
export const F4_LEGAL_X = 6;
export const F4_LEGAL_Y = 5;
export const F4_PPL_X = 10;
export const F4_PPL_Y = 11;
/**
 * Floor 5 (FLOOR5_W wide, on top of floor 4): Podcast Studio is the one room so far, in the middle at the back
 * (x P5_X0 to P5_X1, back to front row P5_Y), solid walls on its two sides and glass along the front with its
 * door at the west end, the side the lift is on. The two hosts face each other across the mic table; the control
 * console runs in front of them, everyone on it looking up at the hosts. The rest of the floor is still empty.
 */
export const P5_X0 = 9;
export const P5_X1 = 22;
export const P5_Y = 8;
/**
 * Floor 5's second room, Events Desk, on the east side next to Podcast Studio (x from E5_X to the outside wall, back
 * to front row E5_Y): solid walls where it meets the studio and down its west side, glass along the front with its
 * door at the west end, everyone facing the front glass and the door.
 */
export const E5_X = 22;
export const E5_Y = 11;
/**
 * Floor 5's third room, Data Desk, along the front (x D5_X0 to D5_X1, from row D5_Y to the front of the building),
 * across the corridor from Podcast Studio: blue glass on the corridor side with its door at the west end, towards the
 * lift, and solid walls on its two sides. Everyone faces the glass and the door. The strip east of it stays open, so
 * the way to Events Desk's door is clear.
 */
export const D5_X0 = 9;
export const D5_X1 = 21;
export const D5_Y = 11;
export const F3_NORTH_WINDOWS: [number, number][] = [
  [9, 10.5],
  [19.8, 21.3],
  [23.5, 24.6],
  [28.9, 29.9],
];
/** Floor 4's back wall has floor 3's windows, less the one behind Legal Desk's contract screen. */
export const F4_NORTH_WINDOWS: [number, number][] = F3_NORTH_WINDOWS.filter(([a]) => a !== 9);
/** Floor 5's back wall: windows on the open floor west of Podcast Studio; none in the studio (sound) or behind
 *  Events Desk's board. */
export const F5_NORTH_WINDOWS: [number, number][] = [
  [2.4, 3.9],
  [5.6, 7.1],
];
export const F3_WEST_WINDOWS: [number, number][] = [
  [2.4, 3.9],
  [6.6, 8.1],
];
/** The polaroid wall on floor 3's west wall, in The Loft (y range in floor-3 rows). */
export const POLAROIDS = { y0: 14, y1: 15.8 };
/** Support Desk's queue screen on floor 3's back wall, between the call booth and the plant. */
export const SUPPORT_SCREEN = { x0: 2.4, x1: 5.9, z0: 0.95, z1: 2.0 };
/** The Agent Studio "test arena" screen on floor 3's back wall (x tiles, z height). */
export const AGENT_SCREEN = { x0: 12.6, x1: 18.4, z0: 0.95, z1: 2.15 };
/** Finance Desk's numbers screen on floor 4's back wall (x tiles, z height). */
export const FINANCE_SCREEN = { x0: 20.2, x1: 26.0, z0: 1.0, z1: 2.2 };
/** People Desk's hiring pipeline screen on floor 4's west wall (y in floor-4 rows, z height). */
export const PEOPLE_SCREEN = { y0: 11.8, y1: 15.4, z0: 1.0, z1: 2.1 };
/** Podcast Studio's on-air screen on floor 5's back wall, behind the hosts (x tiles, z height). */
export const PODCAST_SCREEN = { x0: 10.6, x1: 15.4, z0: 1.0, z1: 2.1 };
/** Events Desk's board on floor 5's back wall, behind its desks (x tiles, z height). */
export const EVENTS_SCREEN = { x0: 23.4, x1: 29.6, z0: 1.0, z1: 2.15 };
/** Legal Desk's contract screen on floor 4's back wall, in front of its desks. */
export const LEGAL_SCREEN = { x0: 7.4, x1: 13.6, z0: 0.95, z1: 2.1 };
/** The Gaming nook's TV on the back wall. */
export const GAME_TV = { x0: 25, x1: 28.4, z0: 0.75, z1: 1.75 };
/** Windows in floor 2's outside wall onto the terrace (floor-2 rows), and their height. */
export const TERRACE_WALL_WINDOWS: [number, number][] = [
  [0.6, 3.6],
  [6.4, 8.6],
  [10.4, 14.4],
];
export const TERRACE_WALL_WIN_Z: [number, number] = [0.45, 1.95];
/** The wavy mirror on floor 3's west wall (y range in floor-3 rows). */
export const WAVY_MIRROR = { y0: 12.2, y1: 13.6 };

/** Floor 2 windows (its own back walls, in floor-2 rows: y on that floor). */
export const UP_NORTH_WINDOWS: [number, number][] = [
  [1.5, 3],
  [4.5, 6],
  [8.5, 10],
  [16.5, 18],
  [20.5, 22],
  [25, 26.5],
  [28, 29.5],
];
export const UP_WEST_WINDOWS: [number, number][] = [
  [2.5, 4],
  [6, 7.5],
  [13, 14.5],
];
/** The lift doors on the west wall, both floors (y range on the wall). */
export const LIFT_DOOR = { y0: 10.05, y1: 10.95 } as const;
/** The Launch Studio screen on floor 2's back wall (x tiles, z height). */
export const LAUNCH_SCREEN = { x0: 11.2, x1: 15.4, z0: 0.95, z1: 2.1 };
/** The Commerce Desk screen, hung on its glass wall facing the desk (x tiles, floor-2 row y, z height). */
export const COMMERCE_SCREEN = { x0: 4.2, x1: 8.8, y: COMMERCE_Y, z0: 0.95, z1: 2.05 };
/** The Creative Studio screen, on its glass by the door, facing the desk (x tiles, floor-2 row y, z height). */
export const CREATIVE_SCREEN = { x0: 12.2, x1: 16.6, y: 9, z0: 0.95, z1: 2.05 };

/** Windows in the back walls: along y = 0 (x ranges) and along x = 0 (y ranges). */
export const NORTH_WINDOWS: [number, number][] = [
  [8.5, 10],
  [11, 12.5],
  [13.5, 15],
  [19.6, 21],
  [21.6, 23],
  [24.6, 26.1],
  [27.4, 28.9],
  [30.5, 32],
  [36, 37.5],
];
export const WEST_WINDOWS: [number, number][] = [
  [6.5, 8],
  [11.5, 13],
];

/** The App Studio progress screen on the back wall, between its two windows (x tiles, z height). */
export const STUDIO_SCREEN = { x0: 32.4, x1: 35.6, z0: 0.95, z1: 2.15 };

/** Glass partitions on grid lines. `doors` are the tile indices along the line left open. */
export interface Partition {
  axis: "x" | "y"; // "x": line x = at (runs along y); "y": line y = at (runs along x)
  at: number;
  from: number;
  to: number;
  doors: number[];
  tint: string;
  /** "glass" partition, a solid (low, cut-away) wall, or a storey-high outside wall with windows ("facade"). */
  material: "glass" | "wall" | "facade";
  /** a facade's windows, in its own floor's rows (default: the terrace wall's) */
  windows?: [number, number][];
}

export const PARTITIONS: Partition[] = [
  { axis: "x", at: 7, from: 0, to: 6, doors: [3], tint: "#9EC5FF", material: "glass" }, // meeting room east (door side)
  { axis: "y", at: 6, from: 0, to: 7, doors: [], tint: "#9EC5FF", material: "wall" }, // meeting room south
  { axis: "y", at: 10, from: 11, to: 18, doors: [14], tint: "#9ADBD0", material: "glass" }, // glass room north
  { axis: "x", at: 11, from: 10, to: 16, doors: [], tint: "#9ADBD0", material: "glass" }, // glass room west
  { axis: "y", at: 9, from: 18, to: 24, doors: [20], tint: "#C4B5FD", material: "glass" }, // boss room north (door side)
  { axis: "x", at: 18, from: 9, to: 16, doors: [], tint: "#C4B5FD", material: "wall" }, // wall between glass room and boss room
  { axis: "x", at: 24, from: 9, to: 16, doors: [], tint: "#C4B5FD", material: "wall" }, // boss room east: solid wall (one door only: the glass front)
  { axis: "y", at: 9, from: 24, to: 30, doors: [27], tint: "#E9B949", material: "glass" }, // the Holder Lounge front: gold glass, one door
  // App Studio: glass towards the business wing, one door just north of the Holder Lounge (the lounge side stays closed)
  { axis: "x", at: STUDIO_X, from: 0, to: 9, doors: [7], tint: "#7DD3C0", material: "glass" },
  // ...and a solid wall where App Studio meets the Holder Lounge
  { axis: "x", at: STUDIO_X, from: 9, to: 16, doors: [], tint: "#E9B949", material: "wall" },
  // Floor 2: the outside wall onto the roof terrace (storey high, with windows and one glass door), the
  // same wall that holds up floor 3
  { axis: "x", at: TERRACE_X, from: FLOOR2_Y, to: FLOOR2_Y + 16, doors: [FLOOR2_Y + 4], tint: "#A5D8FF", material: "facade" },
  // Floor 3: its outside wall on the east, over the terrace, in the same style, with windows
  { axis: "x", at: FLOOR3_W, from: FLOOR3_Y, to: FLOOR3_Y + 16, doors: [], tint: "#A5D8FF", material: "facade", windows: [[0.8, 2.6], [3.4, 5.4], [7.2, 9.8], [11.2, 14.4]] },
  // Floor 2: three rooms of the same size along the front, glass with a door on their entrance side,
  // solid walls between them: Commerce Desk (by the lift), Creative Studio, Onchain Desk
  { axis: "y", at: FLOOR2_Y + COMMERCE_Y, from: 0, to: CREATIVE_X, doors: [1, 9], tint: "#A7F3D0", material: "glass" },
  { axis: "y", at: FLOOR2_Y + ROOMS_Y, from: CREATIVE_X, to: ONCHAIN_X, doors: [18], tint: "#DDD6FE", material: "glass" },
  { axis: "y", at: FLOOR2_Y + ROOMS_Y, from: ONCHAIN_X, to: TERRACE_X, doors: [21], tint: "#6EE7B7", material: "glass" },
  { axis: "x", at: CREATIVE_X, from: FLOOR2_Y + ROOMS_Y, to: FLOOR2_Y + 16, doors: [], tint: "#DDD6FE", material: "wall" },
  { axis: "x", at: ONCHAIN_X, from: FLOOR2_Y + ROOMS_Y, to: FLOOR2_Y + 16, doors: [], tint: "#6EE7B7", material: "wall" },
  // Floor 3: Creator corner and the Gaming nook have glass fronts with a door; Agent Studio a glass front
  // with two doors; solid walls where the three back rooms meet
  { axis: "y", at: FLOOR3_Y + F3_ROOMS_Y, from: 0, to: AS_X0, doors: [5], tint: "#F8C9B0", material: "glass" },
  { axis: "x", at: AS_X0, from: FLOOR3_Y, to: FLOOR3_Y + AS_FRONT_Y, doors: [], tint: "#C4B5FD", material: "wall" },
  { axis: "y", at: FLOOR3_Y + AS_FRONT_Y, from: AS_X0, to: AS_X1, doors: [11, 19], tint: "#C4B5FD", material: "glass" },
  { axis: "x", at: AS_X1, from: FLOOR3_Y, to: FLOOR3_Y + AS_FRONT_Y, doors: [], tint: "#A7F3D0", material: "wall" },
  { axis: "y", at: FLOOR3_Y + F3_ROOMS_Y, from: AS_X1, to: FLOOR3_W, doors: [26], tint: "#A7F3D0", material: "glass" },
  // Floor 4: its outside wall on the east, like floor 3's
  { axis: "x", at: FLOOR4_W, from: FLOOR4_Y, to: FLOOR4_Y + 16, doors: [], tint: "#A5D8FF", material: "facade", windows: [[0.8, 2.6], [3.4, 5.4], [7.2, 9.8], [11.2, 14.4]] },
  // Floor 4: Legal Desk opens onto the atrium through green glass with its door at the east end, beside everyone
  // rather than behind them (a solid wall on the sofa corner's side); Finance Desk has glass on two sides (west,
  // onto the atrium, and the front), with a door in each, and a solid wall where it meets Legal Desk
  { axis: "x", at: F4_LEGAL_X, from: FLOOR4_Y, to: FLOOR4_Y + F4_LEGAL_Y, doors: [], tint: "#9DB8A4", material: "wall" },
  { axis: "y", at: FLOOR4_Y + F4_LEGAL_Y, from: F4_LEGAL_X, to: F4_FIN_X, doors: [15], tint: "#6E9C7E", material: "glass" },
  { axis: "x", at: F4_FIN_X, from: FLOOR4_Y, to: FLOOR4_Y + F4_LEGAL_Y, doors: [], tint: "#93C5FD", material: "wall" },
  { axis: "x", at: F4_FIN_X, from: FLOOR4_Y + F4_LEGAL_Y, to: FLOOR4_Y + F4_FIN_Y, doors: [FLOOR4_Y + 7], tint: "#93C5FD", material: "glass" },
  { axis: "y", at: FLOOR4_Y + F4_FIN_Y, from: F4_FIN_X, to: FLOOR4_W, doors: [22], tint: "#93C5FD", material: "glass" },
  // Floor 4: People Desk, rose glass onto the atrium on two sides, its one door by the lift (nobody sits with
  // their back to it: everyone faces the screen on the west wall)
  { axis: "y", at: FLOOR4_Y + F4_PPL_Y, from: 0, to: F4_PPL_X, doors: [2], tint: "#F9A8B8", material: "glass" },
  { axis: "x", at: F4_PPL_X, from: FLOOR4_Y + F4_PPL_Y, to: FLOOR4_Y + 16, doors: [], tint: "#F9A8B8", material: "glass" },
  // Floor 5: its outside wall on the east, like floor 4's
  { axis: "x", at: FLOOR5_W, from: FLOOR5_Y, to: FLOOR5_Y + 16, doors: [], tint: "#A5D8FF", material: "facade", windows: [[0.8, 2.6], [3.4, 5.4], [7.2, 9.8], [11.2, 14.4]] },
  // Floor 5: Podcast Studio, solid walls on both sides (sound stays in), warm glass along the front with one door
  // at the west end, towards the lift
  { axis: "x", at: P5_X0, from: FLOOR5_Y, to: FLOOR5_Y + P5_Y, doors: [], tint: "#F4A27A", material: "wall" },
  { axis: "x", at: P5_X1, from: FLOOR5_Y, to: FLOOR5_Y + P5_Y, doors: [], tint: "#F4A27A", material: "wall" },
  { axis: "y", at: FLOOR5_Y + P5_Y, from: P5_X0, to: P5_X1, doors: [10], tint: "#F4A27A", material: "glass" },
  // Floor 5: Events Desk shares Podcast Studio's east wall (solid, so the two rooms don't hear each other) and carries
  // it on to its front; lilac glass along the front with its door at the west end, the side the lift is on
  { axis: "x", at: E5_X, from: FLOOR5_Y + P5_Y, to: FLOOR5_Y + E5_Y, doors: [], tint: "#C4B5FD", material: "wall" },
  { axis: "y", at: FLOOR5_Y + E5_Y, from: E5_X, to: FLOOR5_W, doors: [23], tint: "#C4B5FD", material: "glass" },
  // Floor 5: Data Desk along the front, blue glass on the corridor side with its door at the west end, solid walls on
  // its sides
  { axis: "y", at: FLOOR5_Y + D5_Y, from: D5_X0, to: D5_X1, doors: [10], tint: "#93C5FD", material: "glass" },
  { axis: "x", at: D5_X0, from: FLOOR5_Y + D5_Y, to: FLOOR5_Y + 16, doors: [], tint: "#93C5FD", material: "wall" },
  { axis: "x", at: D5_X1, from: FLOOR5_Y + D5_Y, to: FLOOR5_Y + 16, doors: [], tint: "#93C5FD", material: "wall" },
];

/**
 * Sliding glass doors: one in every partition opening, plus the wide main entrance in the front
 * wall (3D only: the 2D view cuts the front walls away). `span` is the width in tiles; the door's
 * line runs along y (axis "x", at x = at) or along x (axis "y", at y = at), from `i` to `i + span`.
 */
export interface Door {
  key: string;
  axis: "x" | "y";
  at: number;
  i: number;
  span: number;
  /** centre of the opening, in tile coordinates */
  cx: number;
  cy: number;
  tint: string;
  /** the Holder Lounge: opens for the team, VIP guests and verified holders' avatars only */
  holderOnly: boolean;
  /** in an outer wall (the main entrance) */
  outer: boolean;
}

export const DOORS: Door[] = [
  ...PARTITIONS.flatMap((p) =>
    p.doors.map((i) => ({
      key: `${p.axis}${p.at}:${i}`,
      axis: p.axis,
      at: p.at,
      i,
      span: 1,
      cx: p.axis === "x" ? p.at : i + 0.5,
      cy: p.axis === "x" ? i + 0.5 : p.at,
      tint: p.tint,
      holderOnly: p.axis === "y" && p.at === HOLDER_LOUNGE.y0 && i >= HOLDER_LOUNGE.x0 && i < HOLDER_LOUNGE.x1,
      outer: false,
    })),
  ),
  { key: "entrance", axis: "y", at: GRID_H, i: -0.2, span: 2, cx: 0.8, cy: GRID_H, tint: "#BFD9FF", holderOnly: false, outer: true },
];

export type FurnitureKind =
  | "desk"
  | "bossDesk"
  | "meetingTable"
  | "sofa"
  /** L-shaped sofas: a "sofa" along the back (no right arm), the corner seat, then a run down the east side */
  | "sofaCorner"
  | "sofaSide"
  | "coffeeTable"
  | "coffeeBar"
  | "plant"
  | "bigPlant"
  | "reception"
  | "cabinet"
  | "printer"
  | "beanbag"
  | "podcastBooth"
  | "greenScreen"
  /** Podcast Studio's round table for the two hosts: two mics on arms, headphones, a mug */
  | "micTable"
  // floor 3 (the Gen Z floor)
  | "podDesk"
  | "ringLight"
  | "bobaBar"
  | "swingChair"
  | "mushroomLamp"
  | "vinylStand"
  | "consoleTable"
  | "arcade";

export interface Furniture {
  kind: FurnitureKind;
  x: number;
  y: number;
  w: number;
  d: number;
  /** Which side the person using it sits on (desks). */
  seatSide?: Facing;
  owner?: EmployeeId;
  /** Part of a shared desk: drawn edge to edge with its neighbours. */
  joined?: boolean;
  /** People can stand or sit on its tile (bean bags). */
  walkable?: boolean;
  /** Sofas: which arms it has (an L-shaped sofa leaves out the arm where it meets its corner). */
  arms?: "both" | "left";
  /** Sofas: "-y" turns it round, its back on the south side and its seat facing north (default: facing south). */
  faces?: "-y";
}


/** Floor 2 furniture, written in floor-2 rows and moved into its own rows below. */
const UP_LOCAL: Furniture[] = [
  // Launch Studio: one long shared desk, four people a side, face to face
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((x) => [
    { kind: "desk" as const, x, y: 3, w: 1, d: 1, seatSide: "-y" as const, joined: true, owner: ({ 2: "rafael", 4: "oscar", 7: "marcus", 9: "sienna" } as Record<number, EmployeeId>)[x] },
    { kind: "desk" as const, x, y: 4, w: 1, d: 1, seatSide: "+y" as const, joined: true, owner: ({ 2: "camille", 4: "jonas", 7: "hugo", 9: "freya" } as Record<number, EmployeeId>)[x] },
  ]),
  // Commerce Desk (by the lift): one long shared desk, three people a side, face to face
  ...[2, 3, 4, 5, 6, 7, 8].flatMap((x) => [
    { kind: "desk" as const, x, y: 13, w: 1, d: 1, seatSide: "-y" as const, joined: true, owner: ({ 3: "owen", 5: "margot", 7: "arjun" } as Record<number, EmployeeId>)[x] },
    { kind: "desk" as const, x, y: 14, w: 1, d: 1, seatSide: "+y" as const, joined: true, owner: ({ 3: "elif", 5: "sven", 7: "beatriz" } as Record<number, EmployeeId>)[x] },
  ]),
  { kind: "printer", x: 9, y: 15, w: 1, d: 1 }, // the shipping-label printer
  { kind: "cabinet", x: 9, y: 13, w: 1, d: 1 },
  // Creative Studio: one shared desk; the podcast booth in the back-left corner (its foam walls against the
  // room's walls, open towards the desk), the green screen on the west wall
  ...[12, 13, 14, 15, 16].flatMap((x) => [
    { kind: "desk" as const, x, y: 12, w: 1, d: 1, seatSide: "-y" as const, joined: true, owner: ({ 12: "dante", 14: "hazel", 16: "soren" } as Record<number, EmployeeId>)[x] },
    // the free end (x 16) is kept for the next hire
    { kind: "desk" as const, x, y: 13, w: 1, d: 1, seatSide: "+y" as const, joined: true, owner: ({ 12: "valentina", 14: "kwame" } as Record<number, EmployeeId>)[x] },
  ]),
  { kind: "podcastBooth", x: 10, y: 9, w: 2, d: 2 },
  { kind: "greenScreen", x: 10, y: 12, w: 1, d: 2 },
  { kind: "plant", x: 19, y: 15, w: 1, d: 1 },
  // Onchain Desk: one long shared desk, three people a side
  ...[22, 23, 24, 25, 26, 27, 28].flatMap((x) => [
    { kind: "desk" as const, x, y: 12, w: 1, d: 1, seatSide: "-y" as const, joined: true, owner: ({ 22: "nadia", 25: "viktor", 28: "felipe" } as Record<number, EmployeeId>)[x] },
    { kind: "desk" as const, x, y: 13, w: 1, d: 1, seatSide: "+y" as const, joined: true, owner: ({ 22: "ines", 25: "tobias", 28: "mei" } as Record<number, EmployeeId>)[x] },
  ]),
  { kind: "cabinet", x: 30, y: 12, w: 1, d: 1 },
  { kind: "cabinet", x: 30, y: 14, w: 1, d: 1 },
  { kind: "bigPlant", x: 20, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 30, y: 10, w: 1, d: 1 },
  // pantry and a lounge corner
  { kind: "coffeeBar", x: 19, y: 1, w: 2, d: 1 },
  { kind: "sofa", x: 15, y: 0, w: 3, d: 1 }, // against the back wall
  { kind: "coffeeTable", x: 15, y: 2, w: 3, d: 1 },
  { kind: "cabinet", x: 23, y: 0, w: 1, d: 1 },
  // plants around the floor
  { kind: "bigPlant", x: 0, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 11, y: 0, w: 1, d: 1 },
  { kind: "bigPlant", x: 0, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 0, y: 8, w: 1, d: 1 },
  { kind: "plant", x: 13, y: 6, w: 1, d: 1 },
  // the roof terrace
  // the corridor to the terrace (the terrace's old west end)
  { kind: "bigPlant", x: 25, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 30, y: 0, w: 1, d: 1 },
  // the roof terrace: two lounge corners
  { kind: "bigPlant", x: 32, y: 0, w: 1, d: 1 },
  // two L-shaped sofas against the railings: one piece along the back, the corner seat, one piece down the
  // east side; the first sits in the back corner, away from the terrace door
  { kind: "sofa", x: 33, y: 0, w: 4, d: 1, arms: "left" },
  { kind: "sofaCorner", x: 37, y: 0, w: 1, d: 1 },
  { kind: "sofaSide", x: 37, y: 1, w: 1, d: 3 },
  { kind: "coffeeTable", x: 34, y: 2, w: 2, d: 1 },
  { kind: "beanbag", x: 33, y: 3, w: 1, d: 1, walkable: true },
  { kind: "plant", x: 37, y: 6, w: 1, d: 1 },
  { kind: "sofa", x: 34, y: 8, w: 3, d: 1, arms: "left" }, // one shorter, so there's a way past it
  { kind: "sofaCorner", x: 37, y: 8, w: 1, d: 1 },
  { kind: "sofaSide", x: 37, y: 9, w: 1, d: 3 },
  { kind: "coffeeTable", x: 34, y: 10, w: 2, d: 1 },
  { kind: "beanbag", x: 33, y: 11, w: 1, d: 1, walkable: true },
  { kind: "bigPlant", x: 33, y: 15, w: 1, d: 1 },
  { kind: "bigPlant", x: 37, y: 15, w: 1, d: 1 },
];
const UPSTAIRS: Furniture[] = UP_LOCAL.map((f) => ({ ...f, y: f.y + FLOOR2_Y }));

/** Floor 3 furniture, written in floor-3 rows. */
const F3_LOCAL: Furniture[] = [
  // Support Desk (the old Creator corner): the booth in the back corner is now the call booth, five desks
  // along the two sides face the middle, so the way in from the glass door stays open
  { kind: "podcastBooth", x: 0, y: 0, w: 2, d: 2 },
  { kind: "desk", x: 6, y: 1, w: 1, d: 1, seatSide: "+x", owner: "iris" },
  { kind: "desk", x: 6, y: 3, w: 1, d: 1, seatSide: "+x", owner: "otto" },
  { kind: "desk", x: 6, y: 5, w: 1, d: 1, seatSide: "+x", owner: "ruby" },
  { kind: "desk", x: 1, y: 3, w: 1, d: 1, seatSide: "-x", owner: "silas" },
  { kind: "desk", x: 1, y: 5, w: 1, d: 1, seatSide: "-x", owner: "jade" },
  { kind: "plant", x: 7, y: 0, w: 1, d: 1 },
  // Agent Studio: five round pods facing the test arena screen (three at the back, two in front)
  { kind: "podDesk", x: 11, y: 3, w: 1, d: 1, seatSide: "+y", owner: "elias" },
  { kind: "podDesk", x: 15, y: 3, w: 1, d: 1, seatSide: "+y", owner: "nora" },
  { kind: "podDesk", x: 19, y: 3, w: 1, d: 1, seatSide: "+y", owner: "kai" },
  { kind: "podDesk", x: 13, y: 6, w: 1, d: 1, seatSide: "+y", owner: "sasha" },
  { kind: "podDesk", x: 17, y: 6, w: 1, d: 1, seatSide: "+y", owner: "nils" },
  { kind: "bigPlant", x: 8, y: 0, w: 1, d: 1 },
  { kind: "bigPlant", x: 22, y: 0, w: 1, d: 1 },
  { kind: "mushroomLamp", x: 22, y: 7, w: 1, d: 1 },
  { kind: "plant", x: 8, y: 8, w: 1, d: 1 },
  // Game Studio, in the Gaming nook: the console table under the playtest TV, the arcade cabinet, and five
  // desks along the two sides (two west, three east), facing the middle, so the way in from the glass
  // door to the TV stays open
  { kind: "consoleTable", x: 25, y: 0, w: 3, d: 1 },
  { kind: "desk", x: 24, y: 2, w: 1, d: 1, seatSide: "-x", owner: "harper" },
  { kind: "desk", x: 24, y: 4, w: 1, d: 1, seatSide: "-x", owner: "celeste" },
  { kind: "desk", x: 27, y: 1, w: 1, d: 1, seatSide: "+x", owner: "milo" },
  { kind: "desk", x: 27, y: 3, w: 1, d: 1, seatSide: "+x", owner: "ezra" },
  { kind: "desk", x: 27, y: 5, w: 1, d: 1, seatSide: "+x", owner: "lena" },
  { kind: "arcade", x: 30, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 23, y: 0, w: 1, d: 1 },
  // the lift lobby: the boba bar against the Creator corner's glass, plants
  { kind: "bobaBar", x: 2, y: 6, w: 2, d: 1 },
  { kind: "plant", x: 0, y: 7, w: 1, d: 1 },
  { kind: "bigPlant", x: 5, y: 15, w: 1, d: 1 },
  // The Loft: a sofa against the studio glass, bean bags on the checkerboard rug, swing chairs, mushroom lamps
  { kind: "sofa", x: 14, y: 9, w: 3, d: 1 },
  { kind: "coffeeTable", x: 14, y: 11, w: 3, d: 1 },
  { kind: "beanbag", x: 10, y: 12, w: 1, d: 1, walkable: true },
  { kind: "beanbag", x: 12, y: 14, w: 1, d: 1, walkable: true },
  { kind: "swingChair", x: 19, y: 12, w: 1, d: 1, walkable: true },
  { kind: "swingChair", x: 21, y: 14, w: 1, d: 1, walkable: true },
  { kind: "mushroomLamp", x: 8, y: 9, w: 1, d: 1 },
  { kind: "bigPlant", x: 8, y: 15, w: 1, d: 1 },
  // the vinyl corner
  { kind: "vinylStand", x: 28, y: 6, w: 2, d: 1 },
  { kind: "bigPlant", x: 30, y: 6, w: 1, d: 1 },
  { kind: "beanbag", x: 25, y: 9, w: 1, d: 1, walkable: true },
  { kind: "beanbag", x: 28, y: 11, w: 1, d: 1, walkable: true },
  // the Gaming nook's two bean bags moved here when Game Studio moved in
  { kind: "beanbag", x: 25, y: 11, w: 1, d: 1, walkable: true },
  { kind: "beanbag", x: 27, y: 9, w: 1, d: 1, walkable: true },
  { kind: "mushroomLamp", x: 30, y: 10, w: 1, d: 1 },
  { kind: "bigPlant", x: 23, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 30, y: 15, w: 1, d: 1 },
];
const FLOOR3: Furniture[] = F3_LOCAL.map((f) => ({ ...f, y: f.y + FLOOR3_Y }));

/** Floor 4 furniture, written in floor-4 rows. */
const F4_LOCAL: Furniture[] = [
  // the sofa corner in the back-left (where the records room was): two sofas facing each other across one coffee
  // table, a plant
  { kind: "sofa", x: 1, y: 0, w: 3, d: 1 },
  { kind: "coffeeTable", x: 1, y: 2, w: 3, d: 1 },
  { kind: "sofa", x: 1, y: 4, w: 3, d: 1, faces: "-y" },
  { kind: "plant", x: 5, y: 0, w: 1, d: 1 },
  // Legal Desk (the old boardroom): two rows of three desks, everyone facing the contract screen on the back wall,
  // the door at the east end of the front glass (beside them, never behind), a printer on the west wall
  { kind: "desk", x: 8, y: 1, w: 1, d: 1, seatSide: "+y", owner: "declan" },
  { kind: "desk", x: 10, y: 1, w: 1, d: 1, seatSide: "+y", owner: "lorenzo" },
  { kind: "desk", x: 12, y: 1, w: 1, d: 1, seatSide: "+y", owner: "adele" },
  { kind: "desk", x: 8, y: 3, w: 1, d: 1, seatSide: "+y", owner: "naomi" },
  { kind: "desk", x: 10, y: 3, w: 1, d: 1, seatSide: "+y", owner: "simone" },
  { kind: "desk", x: 12, y: 3, w: 1, d: 1, seatSide: "+y", owner: "wesley" },
  { kind: "bigPlant", x: 6, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 15, y: 0, w: 1, d: 1 },
  { kind: "printer", x: 6, y: 3, w: 1, d: 1 },
  // Finance Desk: two rows of three desks, everyone facing the front glass and its door (no one with their back to
  // a door), the numbers screen on the back wall behind them
  { kind: "desk", x: 18, y: 3, w: 1, d: 1, seatSide: "-y", owner: "tomas" },
  { kind: "desk", x: 22, y: 3, w: 1, d: 1, seatSide: "-y", owner: "leila" },
  { kind: "desk", x: 26, y: 3, w: 1, d: 1, seatSide: "-y", owner: "malik" },
  { kind: "desk", x: 18, y: 7, w: 1, d: 1, seatSide: "-y", owner: "greta" },
  { kind: "desk", x: 22, y: 7, w: 1, d: 1, seatSide: "-y", owner: "caleb" },
  { kind: "desk", x: 26, y: 7, w: 1, d: 1, seatSide: "-y", owner: "evelyn" },
  { kind: "bigPlant", x: 16, y: 0, w: 1, d: 1 },
  { kind: "bigPlant", x: 30, y: 0, w: 1, d: 1 },
  { kind: "cabinet", x: 30, y: 4, w: 1, d: 1 },
  { kind: "cabinet", x: 30, y: 5, w: 1, d: 1 },
  { kind: "plant", x: 30, y: 9, w: 1, d: 1 },
  // People Desk: two short rows of three desks, everyone facing the pipeline screen on the west wall (the door
  // is to their right, in the north glass by the lift), a cabinet and a plant in the corners
  { kind: "desk", x: 2, y: 12, w: 1, d: 1, seatSide: "+x", owner: "julian" },
  { kind: "desk", x: 2, y: 13, w: 1, d: 1, seatSide: "+x", owner: "mira" },
  { kind: "desk", x: 2, y: 14, w: 1, d: 1, seatSide: "+x", owner: "rowan" },
  { kind: "desk", x: 6, y: 12, w: 1, d: 1, seatSide: "+x", owner: "talia" },
  { kind: "desk", x: 6, y: 13, w: 1, d: 1, seatSide: "+x", owner: "audrey" },
  { kind: "desk", x: 6, y: 14, w: 1, d: 1, seatSide: "+x", owner: "ansel" },
  { kind: "cabinet", x: 9, y: 11, w: 1, d: 1 },
  { kind: "plant", x: 9, y: 15, w: 1, d: 1 },
  // the atrium: the coffee bar against Legal Desk's glass, a waiting sofa in front of Finance Desk's glass, plants
  { kind: "coffeeBar", x: 13, y: 5, w: 2, d: 1 },
  { kind: "sofa", x: 24, y: 12, w: 3, d: 1 },
  { kind: "coffeeTable", x: 24, y: 14, w: 3, d: 1 },
  { kind: "bigPlant", x: 0, y: 7, w: 1, d: 1 },
  { kind: "bigPlant", x: 12, y: 5, w: 1, d: 1 },
  { kind: "bigPlant", x: 19, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 30, y: 15, w: 1, d: 1 },
];
const FLOOR4: Furniture[] = F4_LOCAL.map((f) => ({ ...f, y: f.y + FLOOR4_Y }));

/** Floor 5 furniture, written in floor-5 rows: Podcast Studio and Events Desk (the rest of the floor is still empty). */
const F5_LOCAL: Furniture[] = [
  // the hosts' table in front of the on-air screen: Nina on the west end, Max on the east end, face to face
  { kind: "micTable", x: 12, y: 3, w: 2, d: 1 },
  { kind: "ringLight", x: 15, y: 1, w: 1, d: 1 },
  // the control console: one long desk in front of the hosts, the four of them side by side looking up at the hosts
  // and the on-air screen (the door is well off to their left, never behind them)
  ...[16, 17, 18, 19, 20].map((x) => ({ kind: "desk" as const, x, y: 5, w: 1, d: 1, seatSide: "+y" as const, joined: true, owner: ({ 16: "jude", 17: "wren", 19: "quinn", 20: "bea" } as Record<number, EmployeeId>)[x] })),
  // a sofa for guests waiting to record, against the foam in the back corner, with a low table
  { kind: "sofa", x: 18, y: 0, w: 3, d: 1 },
  { kind: "coffeeTable", x: 18, y: 2, w: 3, d: 1 },
  { kind: "bigPlant", x: 9, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 21, y: 0, w: 1, d: 1 },
  { kind: "cabinet", x: 21, y: 7, w: 1, d: 1 },
  // Events Desk: two rows of three desks, everyone facing the front glass and its door, the event board on the back
  // wall behind them
  { kind: "desk", x: 24, y: 3, w: 1, d: 1, seatSide: "-y", owner: "remy" },
  { kind: "desk", x: 26, y: 3, w: 1, d: 1, seatSide: "-y", owner: "juno" },
  { kind: "desk", x: 28, y: 3, w: 1, d: 1, seatSide: "-y", owner: "ivy" },
  { kind: "desk", x: 24, y: 7, w: 1, d: 1, seatSide: "-y", owner: "nico" },
  { kind: "desk", x: 26, y: 7, w: 1, d: 1, seatSide: "-y", owner: "sloane" },
  { kind: "desk", x: 28, y: 7, w: 1, d: 1, seatSide: "-y", owner: "esme" },
  { kind: "bigPlant", x: 30, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 22, y: 0, w: 1, d: 1 },
  { kind: "cabinet", x: 30, y: 5, w: 1, d: 1 },
  { kind: "bigPlant", x: 30, y: 10, w: 1, d: 1 },
  // Data Desk: two rows of three desks, everyone facing the corridor glass and its door
  { kind: "desk", x: 12, y: 12, w: 1, d: 1, seatSide: "+y", owner: "dorian" },
  { kind: "desk", x: 15, y: 12, w: 1, d: 1, seatSide: "+y", owner: "marlow" },
  { kind: "desk", x: 18, y: 12, w: 1, d: 1, seatSide: "+y", owner: "anya" },
  { kind: "desk", x: 12, y: 14, w: 1, d: 1, seatSide: "+y", owner: "rhea" },
  { kind: "desk", x: 15, y: 14, w: 1, d: 1, seatSide: "+y", owner: "tariq" },
  { kind: "desk", x: 18, y: 14, w: 1, d: 1, seatSide: "+y", owner: "oona" },
  { kind: "bigPlant", x: 20, y: 11, w: 1, d: 1 },
  { kind: "cabinet", x: 20, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 9, y: 15, w: 1, d: 1 },
];
const FLOOR5: Furniture[] = F5_LOCAL.map((f) => ({ ...f, y: f.y + FLOOR5_Y }));
const up5 = (s: Spot): Spot => ({ ...s, y: s.y + FLOOR5_Y });
/** A spot on floor 3, given in floor-3 rows. */
const up3 = (s: Spot): Spot => ({ ...s, y: s.y + FLOOR3_Y });
const up4 = (s: Spot): Spot => ({ ...s, y: s.y + FLOOR4_Y });
/** A spot on floor 2, given in floor-2 rows. */
const up = (s: Spot): Spot => ({ ...s, y: s.y + FLOOR2_Y });


export const FURNITURE: Furniture[] = [
  // Open space — row 1 faces the back wall, row 2 faces the viewer.
  { kind: "desk", x: 8, y: 2, w: 1, d: 1, seatSide: "+y", owner: "grace" },
  { kind: "desk", x: 10, y: 2, w: 1, d: 1, seatSide: "+y", owner: "hana" },
  { kind: "desk", x: 12, y: 2, w: 1, d: 1, seatSide: "+y", owner: "leo" },
  { kind: "desk", x: 14, y: 2, w: 1, d: 1, seatSide: "+y", owner: "elena" },
  { kind: "desk", x: 16, y: 2, w: 1, d: 1, seatSide: "+y", owner: "vera" }, // Vera's (Viktor's old desk: he leads Onchain Desk on floor 2 now)
  { kind: "desk", x: 10, y: 7, w: 1, d: 1, seatSide: "-y", owner: "kenji" },
  { kind: "desk", x: 12, y: 7, w: 1, d: 1, seatSide: "-y", owner: "pablo" },
  { kind: "desk", x: 14, y: 7, w: 1, d: 1, seatSide: "-y", owner: "chloe" },
  // Glass room
  // a face-to-face desk cluster: Sofia and Omar face Ravi (and a plant) across the desks
  { kind: "desk", x: 13, y: 13, w: 1, d: 1, seatSide: "-y", owner: "sofia" },
  { kind: "desk", x: 14, y: 13, w: 1, d: 1, seatSide: "-y", owner: "omar" },
  { kind: "desk", x: 14, y: 14, w: 1, d: 1, seatSide: "+y", owner: "ravi" },
  { kind: "desk", x: 13, y: 14, w: 1, d: 1, seatSide: "+y", owner: "lukas" },
  { kind: "cabinet", x: 17, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 11, y: 15, w: 1, d: 1 },
  // Boss room
  { kind: "bossDesk", x: 20, y: 12, w: 2, d: 1, seatSide: "+y", owner: "jason" }, // Jason faces the main door
  { kind: "bigPlant", x: 23, y: 10, w: 1, d: 1 },
  { kind: "cabinet", x: 23, y: 14, w: 1, d: 1 },
  // Meeting room
  { kind: "meetingTable", x: 2, y: 2, w: 3, d: 2 },
  { kind: "plant", x: 0, y: 5, w: 1, d: 1 },
  // Lounge
  { kind: "sofa", x: 1, y: 8, w: 3, d: 1 },
  { kind: "coffeeTable", x: 1, y: 10, w: 3, d: 1 },
  { kind: "coffeeBar", x: 5, y: 7, w: 2, d: 1 },
  { kind: "plant", x: 0, y: 9, w: 1, d: 1 },
  // Reception & entrance
  { kind: "reception", x: 1, y: 13, w: 2, d: 1, seatSide: "-y", owner: "rosa" },
  { kind: "bigPlant", x: 3, y: 15, w: 1, d: 1 },
  // Decor
  { kind: "bigPlant", x: 7, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 17, y: 1, w: 1, d: 1 },
  { kind: "cabinet", x: 23, y: 0, w: 1, d: 1 }, // moved off the task board wall
  { kind: "printer", x: 17, y: 6, w: 1, d: 1 },
  { kind: "plant", x: 9, y: 8, w: 1, d: 1 },
  // Business wing: one big shared desk, 5 × 2 tiles, against the north wall so the way to the
  // Holder Lounge and to App Studio's doors stays clear. Two people per side, evenly spaced (an empty
  // tile at each end and one in the middle), face to face.
  { kind: "desk", x: 24, y: 2, w: 1, d: 1, seatSide: "-y", joined: true, owner: "hire1" }, // the free ends of the shared desk go to the visitor's own hires
  { kind: "desk", x: 25, y: 2, w: 1, d: 1, seatSide: "-y", owner: "amara", joined: true },
  { kind: "desk", x: 26, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 27, y: 2, w: 1, d: 1, seatSide: "-y", owner: "diego", joined: true },
  { kind: "desk", x: 28, y: 2, w: 1, d: 1, seatSide: "-y", joined: true, owner: "hire2" },
  { kind: "desk", x: 24, y: 3, w: 1, d: 1, seatSide: "+y", joined: true, owner: "hire3" },
  { kind: "desk", x: 25, y: 3, w: 1, d: 1, seatSide: "+y", owner: "yuna", joined: true },
  { kind: "desk", x: 26, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 27, y: 3, w: 1, d: 1, seatSide: "+y", owner: "ingrid", joined: true },
  { kind: "desk", x: 28, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "bigPlant", x: 29, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 24, y: 8, w: 1, d: 1 },
  // Business wing lounge: sofa, coffee table and two bean bags on a rug
  { kind: "sofa", x: 26, y: 11, w: 3, d: 1 },
  { kind: "coffeeTable", x: 26, y: 13, w: 3, d: 1 },
  { kind: "beanbag", x: 25, y: 13, w: 1, d: 1, walkable: true },
  { kind: "beanbag", x: 29, y: 13, w: 1, d: 1, walkable: true },
  { kind: "bigPlant", x: 24, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 29, y: 15, w: 1, d: 1 },
  // The Holder Lounge (behind the gold glass): Theo's desk in the corner
  { kind: "desk", x: 25, y: 10, w: 1, d: 1, seatSide: "-y", owner: "theo" },
  { kind: "plant", x: 24, y: 9, w: 1, d: 1 },
  // Jason's office: Lucia's desk in the corner by the door, turned towards the business wing lounge
  { kind: "desk", x: 19, y: 10, w: 1, d: 1, seatSide: "-x", owner: "lucia" },

  // App Studio (east wing). Product desk: Clara and Henrik face the viewer, Aiko and Mateo face them.
  { kind: "desk", x: 32, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 33, y: 2, w: 1, d: 1, seatSide: "-y", owner: "clara", joined: true },
  { kind: "desk", x: 34, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 35, y: 2, w: 1, d: 1, seatSide: "-y", owner: "henrik", joined: true },
  { kind: "desk", x: 36, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 32, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 33, y: 3, w: 1, d: 1, seatSide: "+y", owner: "aiko", joined: true },
  { kind: "desk", x: 34, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 35, y: 3, w: 1, d: 1, seatSide: "+y", owner: "mateo", joined: true },
  { kind: "desk", x: 36, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  // Build desk: Felix and Priya face the viewer, Zoe and Kofi face them.
  { kind: "desk", x: 32, y: 7, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 33, y: 7, w: 1, d: 1, seatSide: "-y", owner: "felix", joined: true },
  { kind: "desk", x: 34, y: 7, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 35, y: 7, w: 1, d: 1, seatSide: "-y", owner: "priya", joined: true },
  { kind: "desk", x: 36, y: 7, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 32, y: 8, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 33, y: 8, w: 1, d: 1, seatSide: "+y", owner: "zoe", joined: true },
  { kind: "desk", x: 34, y: 8, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 35, y: 8, w: 1, d: 1, seatSide: "+y", owner: "kofi", joined: true },
  { kind: "desk", x: 36, y: 8, w: 1, d: 1, seatSide: "+y", joined: true },
  // Ada, the tech lead, looks out over the studio; Bruno's ops desk sits by the server cabinets.
  { kind: "desk", x: 34, y: 13, w: 1, d: 1, seatSide: "-y", owner: "ada" },
  { kind: "desk", x: 31, y: 13, w: 1, d: 1, seatSide: "-x", owner: "bruno" },
  { kind: "cabinet", x: 30, y: 15, w: 1, d: 1 },
  { kind: "cabinet", x: 31, y: 15, w: 1, d: 1 },
  { kind: "coffeeBar", x: 35, y: 15, w: 2, d: 1 },
  { kind: "bigPlant", x: 37, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 37, y: 5, w: 1, d: 1 },
  { kind: "plant", x: 37, y: 11, w: 1, d: 1 },
  { kind: "bigPlant", x: 37, y: 15, w: 1, d: 1 },
  { kind: "plant", x: 30, y: 11, w: 1, d: 1 },
  ...UPSTAIRS,
  ...FLOOR3,
  ...FLOOR4,
  ...FLOOR5,
];

/** Where each employee sits when at their desk. */
export const HOME_SEATS: Record<EmployeeId, Spot> = {
  grace: { x: 8, y: 3, facing: "-y" },
  hana: { x: 10, y: 3, facing: "-y" },
  leo: { x: 12, y: 3, facing: "-y" },
  elena: { x: 14, y: 3, facing: "-y" },
  kenji: { x: 10, y: 6, facing: "+y" },
  pablo: { x: 12, y: 6, facing: "+y" },
  chloe: { x: 14, y: 6, facing: "+y" },
  sofia: { x: 13, y: 12, facing: "+y" },
  lukas: { x: 13, y: 15, facing: "-y" },
  lucia: { x: 18, y: 10, facing: "+x" },
  amara: { x: 25, y: 1, facing: "+y" },
  diego: { x: 27, y: 1, facing: "+y" },
  yuna: { x: 25, y: 4, facing: "-y" },
  ingrid: { x: 27, y: 4, facing: "-y" },
  omar: { x: 14, y: 12, facing: "+y" },
  ravi: { x: 14, y: 15, facing: "-y" },
  jason: { x: 21, y: 13, facing: "-y" },
  theo: { x: 25, y: 9, facing: "+y" },
  clara: { x: 33, y: 1, facing: "+y" },
  henrik: { x: 35, y: 1, facing: "+y" },
  aiko: { x: 33, y: 4, facing: "-y" },
  mateo: { x: 35, y: 4, facing: "-y" },
  felix: { x: 33, y: 6, facing: "+y" },
  priya: { x: 35, y: 6, facing: "+y" },
  zoe: { x: 33, y: 9, facing: "-y" },
  kofi: { x: 35, y: 9, facing: "-y" },
  bruno: { x: 30, y: 13, facing: "+x" },
  ada: { x: 34, y: 12, facing: "+y" },
  marcus: up({ x: 7, y: 2, facing: "+y" }),
  sienna: up({ x: 9, y: 2, facing: "+y" }),
  hugo: up({ x: 7, y: 5, facing: "-y" }),
  freya: up({ x: 9, y: 5, facing: "-y" }),
  rafael: up({ x: 2, y: 2, facing: "+y" }),
  oscar: up({ x: 4, y: 2, facing: "+y" }),
  camille: up({ x: 2, y: 5, facing: "-y" }),
  jonas: up({ x: 4, y: 5, facing: "-y" }),
  dante: up({ x: 12, y: 11, facing: "+y" }),
  hazel: up({ x: 14, y: 11, facing: "+y" }),
  soren: up({ x: 16, y: 11, facing: "+y" }),
  valentina: up({ x: 12, y: 14, facing: "-y" }),
  kwame: up({ x: 14, y: 14, facing: "-y" }),
  viktor: up({ x: 25, y: 11, facing: "+y" }),
  nadia: up({ x: 22, y: 11, facing: "+y" }),
  felipe: up({ x: 28, y: 11, facing: "+y" }),
  ines: up({ x: 22, y: 14, facing: "-y" }),
  tobias: up({ x: 25, y: 14, facing: "-y" }),
  mei: up({ x: 28, y: 14, facing: "-y" }),
  owen: up({ x: 3, y: 12, facing: "+y" }),
  margot: up({ x: 5, y: 12, facing: "+y" }),
  arjun: up({ x: 7, y: 12, facing: "+y" }),
  elif: up({ x: 3, y: 15, facing: "-y" }),
  sven: up({ x: 5, y: 15, facing: "-y" }),
  beatriz: up({ x: 7, y: 15, facing: "-y" }),
  // Agent Studio (floor 3): everyone faces the test arena screen
  elias: up3({ x: 11, y: 4, facing: "-y" }),
  nora: up3({ x: 15, y: 4, facing: "-y" }),
  kai: up3({ x: 19, y: 4, facing: "-y" }),
  sasha: up3({ x: 13, y: 7, facing: "-y" }),
  nils: up3({ x: 17, y: 7, facing: "-y" }),
  vera: { x: 16, y: 3, facing: "-y" },
  iris: up3({ x: 7, y: 1, facing: "-x" }),
  otto: up3({ x: 7, y: 3, facing: "-x" }),
  ruby: up3({ x: 7, y: 5, facing: "-x" }),
  silas: up3({ x: 0, y: 3, facing: "+x" }),
  jade: up3({ x: 0, y: 5, facing: "+x" }),
  harper: up3({ x: 23, y: 2, facing: "+x" }),
  celeste: up3({ x: 23, y: 4, facing: "+x" }),
  milo: up3({ x: 28, y: 1, facing: "-x" }),
  ezra: up3({ x: 28, y: 3, facing: "-x" }),
  lena: up3({ x: 28, y: 5, facing: "-x" }),
  // Finance Desk (floor 4): everyone faces the front glass and its door
  tomas: up4({ x: 18, y: 2, facing: "+y" }),
  leila: up4({ x: 22, y: 2, facing: "+y" }),
  malik: up4({ x: 26, y: 2, facing: "+y" }),
  greta: up4({ x: 18, y: 6, facing: "+y" }),
  caleb: up4({ x: 22, y: 6, facing: "+y" }),
  evelyn: up4({ x: 26, y: 6, facing: "+y" }),
  // People Desk (floor 4): everyone faces the pipeline screen on the west wall
  julian: up4({ x: 3, y: 12, facing: "-x" }),
  mira: up4({ x: 3, y: 13, facing: "-x" }),
  rowan: up4({ x: 3, y: 14, facing: "-x" }),
  talia: up4({ x: 7, y: 12, facing: "-x" }),
  audrey: up4({ x: 7, y: 13, facing: "-x" }),
  ansel: up4({ x: 7, y: 14, facing: "-x" }),
  // Legal Desk (floor 4): everyone faces the contract screen on the back wall, the door off to the east end
  declan: up4({ x: 8, y: 2, facing: "-y" }),
  lorenzo: up4({ x: 10, y: 2, facing: "-y" }),
  adele: up4({ x: 12, y: 2, facing: "-y" }),
  naomi: up4({ x: 8, y: 4, facing: "-y" }),
  simone: up4({ x: 10, y: 4, facing: "-y" }),
  wesley: up4({ x: 12, y: 4, facing: "-y" }),
  // floor 5: Podcast Studio
  nina: up5({ x: 11, y: 3, facing: "+x" }),
  max: up5({ x: 14, y: 3, facing: "-x" }),
  jude: up5({ x: 16, y: 6, facing: "-y" }),
  wren: up5({ x: 17, y: 6, facing: "-y" }),
  quinn: up5({ x: 19, y: 6, facing: "-y" }),
  bea: up5({ x: 20, y: 6, facing: "-y" }),
  // floor 5: Events Desk
  remy: up5({ x: 24, y: 2, facing: "+y" }),
  juno: up5({ x: 26, y: 2, facing: "+y" }),
  ivy: up5({ x: 28, y: 2, facing: "+y" }),
  nico: up5({ x: 24, y: 6, facing: "+y" }),
  sloane: up5({ x: 26, y: 6, facing: "+y" }),
  esme: up5({ x: 28, y: 6, facing: "+y" }),
  // floor 5: Data Desk
  dorian: up5({ x: 12, y: 13, facing: "-y" }),
  marlow: up5({ x: 15, y: 13, facing: "-y" }),
  anya: up5({ x: 18, y: 13, facing: "-y" }),
  rhea: up5({ x: 12, y: 15, facing: "-y" }),
  tariq: up5({ x: 15, y: 15, facing: "-y" }),
  oona: up5({ x: 18, y: 15, facing: "-y" }),
  rosa: { x: 1, y: 12, facing: "+y" },
  // the visitor's own hires sit at the free ends of the business wing's shared desk
  hire1: { x: 24, y: 1, facing: "+y" },
  hire2: { x: 28, y: 1, facing: "+y" },
  hire3: { x: 24, y: 4, facing: "-y" },
};

/** Chairs nobody owns (none at the moment: the boardroom's became Legal Desk's). */
export const SPARE_CHAIRS: Spot[] = [];

/** Employees who stand at their workplace instead of sitting (none at the moment). */
export const STANDS_AT_HOME: Partial<Record<EmployeeId, true>> = {};

/** Visitors stand between Jason's desk and the door, facing him. */
export const BOSS_VISITOR_SPOTS: Spot[] = [
  { x: 20, y: 11, facing: "+y" },
  { x: 21, y: 11, facing: "+y" },
  { x: 19, y: 12, facing: "+x" },
  { x: 22, y: 12, facing: "-x" },
];

export const MEETING_SEATS: Spot[] = [
  { x: 2, y: 1, facing: "+y" },
  { x: 3, y: 1, facing: "+y" },
  { x: 4, y: 1, facing: "+y" },
  { x: 5, y: 2, facing: "-x" },
  { x: 5, y: 3, facing: "-x" },
  { x: 2, y: 4, facing: "-y" },
  { x: 3, y: 4, facing: "-y" },
  { x: 4, y: 4, facing: "-y" },
  { x: 1, y: 2, facing: "+x" },
  { x: 1, y: 3, facing: "+x" },
  { x: 5, y: 1, facing: "+y" },
  { x: 1, y: 1, facing: "+y" },
];

/** When the whole team meets, the rest stand around the room. */
export const MEETING_STANDS: Spot[] = [
  { x: 2, y: 0, facing: "+y" },
  { x: 3, y: 0, facing: "+y" },
  { x: 4, y: 0, facing: "+y" },
  { x: 6, y: 1, facing: "-x" },
  { x: 6, y: 2, facing: "-x" },
  { x: 6, y: 4, facing: "-x" },
  { x: 0, y: 2, facing: "+x" },
  { x: 0, y: 3, facing: "+x" },
  // a full-team meeting (30 people) also fills the room's edges
  { x: 1, y: 0, facing: "+y" },
  { x: 5, y: 0, facing: "+y" },
  { x: 6, y: 0, facing: "-x" },
  { x: 0, y: 1, facing: "+x" },
  { x: 0, y: 4, facing: "+x" },
  { x: 6, y: 5, facing: "-x" },
  { x: 1, y: 5, facing: "-y" },
  { x: 2, y: 5, facing: "-y" },
  { x: 3, y: 5, facing: "-y" },
  { x: 4, y: 5, facing: "-y" },
  { x: 5, y: 5, facing: "-y" },
  // when everyone comes, the rest listen in from just outside the glass
  { x: 7, y: 1, facing: "-x" },
  { x: 7, y: 2, facing: "-x" },
  { x: 7, y: 4, facing: "-x" },
  { x: 7, y: 5, facing: "-x" },
  { x: 8, y: 4, facing: "-x" },
  { x: 8, y: 5, facing: "-x" },
  { x: 9, y: 5, facing: "-x" },
  // with Commerce Desk (43 people) a few more stand a little further back
  { x: 8, y: 1, facing: "-x" },
  { x: 9, y: 1, facing: "-x" },
  { x: 10, y: 4, facing: "-x" },
  { x: 10, y: 5, facing: "-x" },
  { x: 11, y: 5, facing: "-x" },
  // with Creative Studio (48 people) a few more between the desks
  { x: 9, y: 2, facing: "-x" },
  { x: 9, y: 3, facing: "-x" },
  { x: 11, y: 3, facing: "-x" },
  { x: 11, y: 4, facing: "-x" },
  { x: 12, y: 5, facing: "-x" },
  // with Onchain Desk (54 people) a few more in the aisle
  { x: 12, y: 4, facing: "-x" },
  { x: 13, y: 4, facing: "-x" },
  { x: 13, y: 5, facing: "-x" },
  { x: 14, y: 4, facing: "-x" },
  { x: 14, y: 5, facing: "-x" },
  { x: 15, y: 4, facing: "-x" },
  { x: 16, y: 4, facing: "-x" },
  { x: 16, y: 5, facing: "-x" },
  // with Agent Studio (59 people) a few more along the aisle
  { x: 15, y: 5, facing: "-x" },
  { x: 17, y: 4, facing: "-x" },
  { x: 17, y: 5, facing: "-x" },
  // with Game Studio (64 people) a few more further along
  { x: 18, y: 4, facing: "-x" },
  { x: 18, y: 5, facing: "-x" },
  { x: 19, y: 4, facing: "-x" },
  { x: 19, y: 5, facing: "-x" },
  { x: 20, y: 5, facing: "-x" },
  { x: 20, y: 4, facing: "-x" },
  // with Support Desk (69 people) a few more further along
  { x: 21, y: 4, facing: "-x" },
  { x: 21, y: 5, facing: "-x" },
  { x: 22, y: 4, facing: "-x" },
  { x: 22, y: 5, facing: "-x" },
  { x: 23, y: 5, facing: "-x" },
  // with Finance Desk (75 people) a row further back along the aisle
  { x: 13, y: 6, facing: "-x" },
  { x: 14, y: 6, facing: "-x" },
  { x: 15, y: 6, facing: "-x" },
  { x: 16, y: 6, facing: "-x" },
  { x: 18, y: 6, facing: "-x" },
  { x: 19, y: 6, facing: "-x" },
  // with People Desk (81 people) a few more along that row
  { x: 20, y: 6, facing: "-x" },
  { x: 21, y: 6, facing: "-x" },
  { x: 22, y: 6, facing: "-x" },
  { x: 23, y: 6, facing: "-x" },
  { x: 23, y: 4, facing: "-x" },
  // with Legal Desk (87 people) a few more at the ends of those rows
  { x: 24, y: 4, facing: "-x" },
  { x: 24, y: 5, facing: "-x" },
  { x: 24, y: 6, facing: "-x" },
  { x: 12, y: 6, facing: "-x" },
  { x: 11, y: 6, facing: "-x" },
  { x: 10, y: 6, facing: "-x" },
  // with Podcast Studio (93 people) a few more in the business wing, at the far end of the aisle
  { x: 25, y: 5, facing: "-x" },
  { x: 26, y: 5, facing: "-x" },
  { x: 27, y: 5, facing: "-x" },
  { x: 25, y: 6, facing: "-x" },
  { x: 26, y: 6, facing: "-x" },
  { x: 27, y: 6, facing: "-x" },
  // with Events Desk (99 people) the rest of the business wing aisle
  { x: 28, y: 5, facing: "-x" },
  { x: 28, y: 6, facing: "-x" },
  { x: 25, y: 7, facing: "-x" },
  { x: 26, y: 7, facing: "-x" },
  { x: 27, y: 7, facing: "-x" },
  { x: 28, y: 7, facing: "-x" },
  // with Data Desk (105 people) the last bit of the aisle before App Studio
  { x: 29, y: 4, facing: "-x" },
  { x: 30, y: 4, facing: "-x" },
  { x: 29, y: 5, facing: "-x" },
  { x: 30, y: 5, facing: "-x" },
  { x: 29, y: 6, facing: "-x" },
  { x: 30, y: 6, facing: "-x" },
];

export const LOUNGE_SPOTS: Spot[] = [
  { x: 1, y: 9, facing: "+y", sitOffset: { x: 0, y: -0.72 } },
  { x: 2, y: 9, facing: "+y", sitOffset: { x: 0, y: -0.72 } },
  { x: 3, y: 9, facing: "+y", sitOffset: { x: 0, y: -0.72 } },
  // the business wing lounge: sofa, then the two bean bags
  { x: 26, y: 12, facing: "+y", sitOffset: { x: 0, y: -0.72 } },
  { x: 27, y: 12, facing: "+y", sitOffset: { x: 0, y: -0.72 } },
  { x: 28, y: 12, facing: "+y", sitOffset: { x: 0, y: -0.72 } },
  { x: 25, y: 13, facing: "+x" },
  { x: 29, y: 13, facing: "-x" },
  // floor 2: the lounge corner and the terrace sofas
  up({ x: 15, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 16, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 17, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 33, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 34, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 35, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 36, y: 2, facing: "-x", sitOffset: { x: 0.72, y: 0 } }),
  up({ x: 36, y: 3, facing: "-x", sitOffset: { x: 0.72, y: 0 } }),
  up({ x: 33, y: 3, facing: "+x" }),
  up({ x: 34, y: 9, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 35, y: 9, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 36, y: 9, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up({ x: 36, y: 10, facing: "-x", sitOffset: { x: 0.72, y: 0 } }),
  up({ x: 36, y: 11, facing: "-x", sitOffset: { x: 0.72, y: 0 } }),
  up({ x: 33, y: 11, facing: "+x" }),
  // floor 3: The Loft sofa, bean bags, swing chairs, the gaming bean bags
  up3({ x: 14, y: 10, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up3({ x: 15, y: 10, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up3({ x: 16, y: 10, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up3({ x: 10, y: 12, facing: "+x" }),
  up3({ x: 12, y: 14, facing: "-y" }),
  up3({ x: 19, y: 12, facing: "+y" }),
  up3({ x: 21, y: 14, facing: "+y" }),
  up3({ x: 25, y: 11, facing: "+x" }),
  up3({ x: 27, y: 9, facing: "+y" }),
  up3({ x: 25, y: 9, facing: "+x" }),
  up3({ x: 28, y: 11, facing: "-x" }),
  // floor 4: the two sofas facing each other in the back-left corner and the waiting sofa in front of Finance Desk
  up4({ x: 1, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up4({ x: 2, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up4({ x: 3, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up4({ x: 1, y: 3, facing: "-y", sitOffset: { x: 0, y: 0.95 } }),
  up4({ x: 2, y: 3, facing: "-y", sitOffset: { x: 0, y: 0.95 } }),
  up4({ x: 3, y: 3, facing: "-y", sitOffset: { x: 0, y: 0.95 } }),
  up4({ x: 24, y: 13, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up4({ x: 25, y: 13, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up4({ x: 26, y: 13, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  // floor 5: the guest sofa in Podcast Studio
  up5({ x: 18, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up5({ x: 19, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
  up5({ x: 20, y: 1, facing: "+y", sitOffset: { x: 0, y: -0.72 } }),
];

export const COFFEE_SPOTS: Spot[] = [
  { x: 5, y: 8, facing: "-y" },
  { x: 6, y: 8, facing: "-y" },
  // App Studio's coffee corner
  { x: 35, y: 14, facing: "+y" },
  { x: 36, y: 14, facing: "+y" },
  // floor 2 pantry
  up({ x: 19, y: 2, facing: "-y" }),
  up({ x: 20, y: 2, facing: "-y" }),
  // floor 3: the boba bar
  up3({ x: 2, y: 7, facing: "-y" }),
  up3({ x: 3, y: 7, facing: "-y" }),
];

/** Extra places to hang out when the whole team takes a break (sofa and coffee bar fill first). */
export const BREAK_SPOTS: Spot[] = [
  { x: 1, y: 11, facing: "-y" },
  { x: 2, y: 11, facing: "-y" },
  { x: 3, y: 11, facing: "-y" },
  { x: 5, y: 9, facing: "-y" },
  { x: 6, y: 9, facing: "-y" },
  { x: 6, y: 11, facing: "-x" },
  { x: 5, y: 11, facing: "+x" },
  { x: 7, y: 10, facing: "-x" },
  { x: 8, y: 11, facing: "-y" },
  { x: 5, y: 10, facing: "+y" },
  { x: 4, y: 10, facing: "+x" },
  { x: 7, y: 11, facing: "-x" },
  { x: 8, y: 10, facing: "-x" },
  { x: 29, y: 12, facing: "-x" },
  { x: 25, y: 12, facing: "+x" },
  // App Studio
  { x: 31, y: 10, facing: "+x" },
  { x: 32, y: 11, facing: "-y" },
  { x: 36, y: 11, facing: "-x" },
  { x: 37, y: 13, facing: "-x" },
  { x: 31, y: 5, facing: "+x" },
  { x: 37, y: 8, facing: "-x" },
  // floor 2: the terrace rail and the Launch room
  up({ x: 26, y: 8, facing: "+x" }),
  up({ x: 33, y: 7, facing: "-y" }),
  up({ x: 35, y: 13, facing: "-y" }),
  up({ x: 35, y: 14, facing: "-y" }),
  up({ x: 17, y: 10, facing: "-y" }),
  // the corridor to the terrace, outside Onchain Desk
  up({ x: 26, y: 7, facing: "-y" }),
  up({ x: 29, y: 7, facing: "-y" }),
  up({ x: 28, y: 3, facing: "+y" }),
  // floor 3: the lobby, The Loft, the vinyl corner
  up3({ x: 5, y: 9, facing: "+x" }),
  up3({ x: 6, y: 13, facing: "-y" }),
  up3({ x: 17, y: 14, facing: "-y" }),
  up3({ x: 26, y: 12, facing: "-x" }),
  up3({ x: 29, y: 8, facing: "-y" }),
  // floor 4: the coffee bar and the atrium
  up4({ x: 13, y: 6, facing: "-y" }),
  up4({ x: 14, y: 6, facing: "-y" }),
  up4({ x: 5, y: 10, facing: "-y" }),
  up4({ x: 20, y: 12, facing: "-x" }),
  // floor 5: by the windows on the open floor, outside Podcast Studio
  up5({ x: 6, y: 1, facing: "-y" }),
  up5({ x: 3, y: 1, facing: "-y" }),
  up5({ x: 2, y: 1, facing: "-y" }),
  up5({ x: 5, y: 1, facing: "-y" }),
  up5({ x: 7, y: 1, facing: "-y" }),
  up5({ x: 4, y: 12, facing: "-y" }),
  up5({ x: 6, y: 12, facing: "-x" }),
  // more by the windows, and the open floor west of Data Desk
  up5({ x: 1, y: 1, facing: "-y" }),
  up5({ x: 4, y: 1, facing: "-y" }),
  up5({ x: 8, y: 1, facing: "-y" }),
  up5({ x: 2, y: 12, facing: "+x" }),
  up5({ x: 3, y: 13, facing: "-y" }),
  up5({ x: 7, y: 13, facing: "-x" }),
]; 

export const STRETCH_SPOTS: Tile[] = [
  { x: 9, y: 4 },
  { x: 13, y: 5 },
  { x: 16, y: 4 },
  { x: 6, y: 12 },
  { x: 9, y: 14 },
  { x: 25, y: 8 },
  { x: 28, y: 10 },
  { x: 32, y: 10 },
  { x: 36, y: 5 },
  { x: 29, y: FLOOR2_Y + 8 },
  { x: 35, y: FLOOR2_Y + 4 },
  { x: 11, y: FLOOR2_Y + 13 },
  { x: 6, y: FLOOR3_Y + 11 },
  { x: 18, y: FLOOR3_Y + 13 },
  { x: 27, y: FLOOR3_Y + 13 },
  { x: 4, y: FLOOR4_Y + 9 },
  { x: 18, y: FLOOR4_Y + 12 },
];

// ---------------------------------------------------------------------------------------------
// Walkability

const key = (x: number, y: number) => `${x},${y}`;

function computeBlockedTiles(): Set<string> {
  const s = new Set<string>();
  for (const f of FURNITURE) {
    if (f.walkable) continue;
    for (let dx = 0; dx < f.w; dx++) for (let dy = 0; dy < f.d; dy++) s.add(key(f.x + dx, f.y + dy));
  }
  return s;
}

function computeBlockedEdges(): Set<string> {
  const s = new Set<string>();
  const add = (a: Tile, b: Tile) => {
    s.add(`${key(a.x, a.y)}>${key(b.x, b.y)}`);
    s.add(`${key(b.x, b.y)}>${key(a.x, a.y)}`);
  };
  for (const p of PARTITIONS) {
    for (let i = p.from; i < p.to; i++) {
      if (p.doors.includes(i)) continue;
      if (p.axis === "x") add({ x: p.at - 1, y: i }, { x: p.at, y: i });
      else add({ x: i, y: p.at - 1 }, { x: i, y: p.at });
    }
  }
  return s;
}

export const BLOCKED_TILES = computeBlockedTiles();
export const BLOCKED_EDGES = computeBlockedEdges();
/** Tiles taken by level-up decorations (ping-pong table, lamps…); changes as the office grows. */
const DECOR_BLOCKED = new Set<string>();

export function setDecorBlocked(tiles: Tile[]) {
  DECOR_BLOCKED.clear();
  for (const t of tiles) DECOR_BLOCKED.add(key(t.x, t.y));
}

export function isWalkable(x: number, y: number): boolean {
  return inBuilding(x, y) && !BLOCKED_TILES.has(key(x, y)) && !DECOR_BLOCKED.has(key(x, y));
}

export function canStep(a: Tile, b: Tile): boolean {
  return isWalkable(b.x, b.y) && !BLOCKED_EDGES.has(`${key(a.x, a.y)}>${key(b.x, b.y)}`);
}

/** A spot next to an employee's desk where a colleague can stand to talk to them. */
export function visitSpotFor(id: EmployeeId, taken: Set<string> = new Set()): Spot {
  if (id === "jason") {
    const free = BOSS_VISITOR_SPOTS.find((s) => !taken.has(key(s.x, s.y)));
    return free ?? BOSS_VISITOR_SPOTS[0];
  }
  const seat = HOME_SEATS[id];
  const candidates: Spot[] = [
    { x: seat.x + 1, y: seat.y, facing: "-x" },
    { x: seat.x - 1, y: seat.y, facing: "+x" },
    { x: seat.x, y: seat.y + 1, facing: "-y" },
    { x: seat.x, y: seat.y - 1, facing: "+y" },
  ];
  const seatKeys = new Set(Object.values(HOME_SEATS).map((s) => key(s.x, s.y)));
  const ok = candidates.filter(
    (c) => isWalkable(c.x, c.y) && !seatKeys.has(key(c.x, c.y)) && canStep(c, seat) && !taken.has(key(c.x, c.y)),
  );
  return ok[0] ?? candidates.find((c) => isWalkable(c.x, c.y)) ?? { ...seat };
}

export const tileKey = key;
