// The AgentFloor floor plan (owner's sketch): D meeting top-left, A open space, C glass room bottom
// middle, B boss room, entrance + reception bottom-left, and the business wing on the right
// (x 24–29: the shared desk of Amara, Diego, Yuna and Ingrid, and the Holder Lounge), and App
// Studio, the east wing (x >= 30) where ten engineers build apps. Lucia sits in Jason's office.
// Grid units are tiles.
import type { EmployeeId } from "../../shared/team";

import { GRID_H, GRID_W, HOLDER_LOUNGE } from "../../shared/grid";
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

export type ZoneId = "open" | "meeting" | "boss" | "glass" | "wing" | "studio";

export function zoneAt(x: number, y: number): ZoneId {
  if (x <= 6 && y <= 5) return "meeting";
  if (x >= STUDIO_X) return "studio";
  if (x >= 24) return "wing";
  if (x >= 18 && y >= 9) return "boss";
  if (x >= 11 && x <= 17 && y >= 10) return "glass";
  return "open";
}

/** App Studio, the east wing, starts at this x. */
export const STUDIO_X = 30;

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
  /** "glass" partition or a solid (low, cut-away) wall. */
  material: "glass" | "wall";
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
  { axis: "x", at: STUDIO_X, from: 0, to: 16, doors: [7], tint: "#7DD3C0", material: "glass" },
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
  { key: "entrance", axis: "y", at: GRID_H, i: 4, span: 3, cx: 5.5, cy: GRID_H, tint: "#BFD9FF", holderOnly: false, outer: true },
];

export type FurnitureKind =
  | "desk"
  | "bossDesk"
  | "meetingTable"
  | "sofa"
  | "coffeeTable"
  | "coffeeBar"
  | "plant"
  | "bigPlant"
  | "reception"
  | "cabinet"
  | "printer"
  | "beanbag";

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
}

export const FURNITURE: Furniture[] = [
  // Open space — row 1 faces the back wall, row 2 faces the viewer.
  { kind: "desk", x: 8, y: 2, w: 1, d: 1, seatSide: "+y", owner: "grace" },
  { kind: "desk", x: 10, y: 2, w: 1, d: 1, seatSide: "+y", owner: "hana" },
  { kind: "desk", x: 12, y: 2, w: 1, d: 1, seatSide: "+y", owner: "leo" },
  { kind: "desk", x: 14, y: 2, w: 1, d: 1, seatSide: "+y", owner: "elena" },
  { kind: "desk", x: 16, y: 2, w: 1, d: 1, seatSide: "+y", owner: "viktor" },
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
  { kind: "desk", x: 24, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 25, y: 2, w: 1, d: 1, seatSide: "-y", owner: "amara", joined: true },
  { kind: "desk", x: 26, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 27, y: 2, w: 1, d: 1, seatSide: "-y", owner: "diego", joined: true },
  { kind: "desk", x: 28, y: 2, w: 1, d: 1, seatSide: "-y", joined: true },
  { kind: "desk", x: 24, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 25, y: 3, w: 1, d: 1, seatSide: "+y", owner: "yuna", joined: true },
  { kind: "desk", x: 26, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "desk", x: 27, y: 3, w: 1, d: 1, seatSide: "+y", owner: "ingrid", joined: true },
  { kind: "desk", x: 28, y: 3, w: 1, d: 1, seatSide: "+y", joined: true },
  { kind: "bigPlant", x: 29, y: 0, w: 1, d: 1 },
  { kind: "plant", x: 24, y: 8, w: 1, d: 1 },
  { kind: "cabinet", x: 29, y: 9, w: 1, d: 1 },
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
];

/** Where each employee sits when at their desk. */
export const HOME_SEATS: Record<EmployeeId, Spot> = {
  grace: { x: 8, y: 3, facing: "-y" },
  hana: { x: 10, y: 3, facing: "-y" },
  leo: { x: 12, y: 3, facing: "-y" },
  elena: { x: 14, y: 3, facing: "-y" },
  viktor: { x: 16, y: 3, facing: "-y" },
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
  rosa: { x: 1, y: 12, facing: "+y" },
};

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
];

export const COFFEE_SPOTS: Spot[] = [
  { x: 5, y: 8, facing: "-y" },
  { x: 6, y: 8, facing: "-y" },
  // App Studio's coffee corner
  { x: 35, y: 14, facing: "+y" },
  { x: 36, y: 14, facing: "+y" },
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
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H && !BLOCKED_TILES.has(key(x, y)) && !DECOR_BLOCKED.has(key(x, y));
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
