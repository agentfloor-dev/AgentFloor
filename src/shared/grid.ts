// The office floor size in tiles (used by the browser and by the presence room's checks).
export const GRID_W = 38;
export const GRID_H = 16;

/** The Holder Lounge (business wing, behind the gold glass): verified holders' avatars only. */
export const HOLDER_LOUNGE = { x0: 24, y0: 9, x1: 30, y1: 16 };
export const inLounge = (x: number, y: number) => x >= HOLDER_LOUNGE.x0 && x < HOLDER_LOUNGE.x1 && y >= HOLDER_LOUNGE.y0 && y < HOLDER_LOUNGE.y1;
