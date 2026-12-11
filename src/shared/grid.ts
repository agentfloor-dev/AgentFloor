// The office floor size in tiles (used by the browser and by the presence room's checks).
export const GRID_W = 38;
export const GRID_H = 16;

/** The Holder Lounge (business wing, behind the gold glass): verified holders' avatars only. */
export const HOLDER_LOUNGE = { x0: 24, y0: 9, x1: 30, y1: 16 };
export const inLounge = (x: number, y: number) => x >= HOLDER_LOUNGE.x0 && x < HOLDER_LOUNGE.x1 && y >= HOLDER_LOUNGE.y0 && y < HOLDER_LOUNGE.y1;

/**
 * Floor 2 lives in the same tile space, FLOOR2_Y rows further down (so every floor-1 coordinate stays
 * as it is). A tile with y >= FLOOR2_Y is on floor 2; its position on that floor is y - FLOOR2_Y.
 */
export const FLOOR2_Y = 80;
/** Floor 3 (Agent Studio and the Gen Z floor) lives FLOOR3_Y rows down, on top of floor 2's interior only:
 *  it is FLOOR3_W tiles wide (x 0–30), so floor 2's roof terrace stays open beside it. */
export const FLOOR3_Y = 160;
export const FLOOR3_W = 31;
/** Floor 4 (Finance Desk) lives FLOOR4_Y rows down, on top of floor 3, with the same footprint (x 0–30). */
export const FLOOR4_Y = 240;
export const FLOOR4_W = FLOOR3_W;
/** Floor 5 (Podcast Studio) lives FLOOR5_Y rows down, on top of floor 4, with the same footprint (x 0–30). */
export const FLOOR5_Y = 320;
export const FLOOR5_W = FLOOR3_W;
export type FloorId = 1 | 2 | 3 | 4 | 5;
export const FLOORS: FloorId[] = [1, 2, 3, 4, 5];
export const floorOf = (y: number): FloorId => (y >= FLOOR5_Y ? 5 : y >= FLOOR4_Y ? 4 : y >= FLOOR3_Y ? 3 : y >= FLOOR2_Y ? 2 : 1);
/** The first row of a floor in the shared tile space. */
export const floorY = (f: FloorId) => (f === 5 ? FLOOR5_Y : f === 4 ? FLOOR4_Y : f === 3 ? FLOOR3_Y : f === 2 ? FLOOR2_Y : 0);
/** The lift: the same spot on every floor (in front of its doors on the west wall). */
export const LIFT = { x: 0, y: 10 } as const;
export const LIFT_UP = { x: LIFT.x, y: LIFT.y + FLOOR2_Y } as const;
export const LIFT_3 = { x: LIFT.x, y: LIFT.y + FLOOR3_Y } as const;
export const LIFT_4 = { x: LIFT.x, y: LIFT.y + FLOOR4_Y } as const;
export const LIFT_5 = { x: LIFT.x, y: LIFT.y + FLOOR5_Y } as const;
export const liftOn = (f: FloorId) => (f === 5 ? LIFT_5 : f === 4 ? LIFT_4 : f === 3 ? LIFT_3 : f === 2 ? LIFT_UP : LIFT);
/** Is this position inside a floor (each floor in its own rows)? */
export const inBuilding = (x: number, y: number) =>
  x >= 0 &&
  ((x < GRID_W && ((y >= 0 && y < GRID_H) || (y >= FLOOR2_Y && y < FLOOR2_Y + GRID_H))) ||
    (x < FLOOR3_W && y >= FLOOR3_Y && y < FLOOR3_Y + GRID_H) ||
    (x < FLOOR4_W && y >= FLOOR4_Y && y < FLOOR4_Y + GRID_H) ||
    (x < FLOOR5_W && y >= FLOOR5_Y && y < FLOOR5_Y + GRID_H));
