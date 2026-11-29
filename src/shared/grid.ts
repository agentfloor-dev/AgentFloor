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
export type FloorId = 1 | 2;
export const floorOf = (y: number): FloorId => (y >= FLOOR2_Y ? 2 : 1);
/** The lift: the same spot on both floors (in front of its doors on the west wall). */
export const LIFT = { x: 0, y: 10 } as const;
export const LIFT_UP = { x: LIFT.x, y: LIFT.y + FLOOR2_Y } as const;
/** Is this position inside a floor (floor 1, or floor 2 in its own rows)? */
export const inBuilding = (x: number, y: number) => x >= 0 && x < GRID_W && ((y >= 0 && y < GRID_H) || (y >= FLOOR2_Y && y < FLOOR2_Y + GRID_H));
