// Floor 2 in the 2D view: floor 1 seen from outside as the building's ground storey, floor 2 on top
// of it (its own slab, floors, back walls, the lift, the Launch Studio screen and the roof terrace),
// and the lift doors on the west wall of both floors.
import { FLOOR2_Y, FLOOR3_W, FLOOR3_Y, GRID_H, GRID_W, type FloorId } from "../../shared/grid";
import { drawArenaScreen, drawGameTv, type ArenaState } from "./agentboard";
import { backWallX, backWallY, box, flatRect, floorTile, iso, PARTITION_H, poly } from "./draw";
import {
  AGENT_SCREEN,
  AS_X0,
  AS_X1,
  F3_NORTH_WINDOWS,
  F3_ROOMS_Y,
  F3_WEST_WINDOWS,
  GAME_TV,
  LAUNCH_SCREEN,
  LIFT_DOOR,
  POLAROIDS,
  SUPPORT_SCREEN,
  TERRACE_WALL_WIN_Z,
  TERRACE_WALL_WINDOWS,
  TERRACE_X,
  UP_NORTH_WINDOWS,
  UP_WEST_WINDOWS,
  WAVY_MIRROR,
  zoneAt,
} from "./layout";
import { drawStudioScreen, LAUNCH_BOARD, type StudioState } from "./studioboard";
import { FLOORS, type OfficeTheme } from "./theme";

/** How much higher floor 2 sits in the picture (in height units: one storey). */
export const UP_H = 2.3;

/** The big windows of floor 1's front walls (x ranges on the south wall, y ranges on the east wall). */
const SOUTH_WINDOWS: [number, number][] = [[3.4, 7.4], [10, 14], [16.6, 20.6], [23.2, 27.2], [29.8, 33.8]];
const EAST_WINDOWS: [number, number][] = [[1.6, 5.6], [9.4, 13.4]];
/** The glass entrance doors (x range on the south wall), where the path and the mat are. */
const ENTRANCE: [number, number] = [0.2, 1.8];
const WIN_Z: [number, number] = [0.45, 1.95];

/**
 * Floor 1's front walls, drawn over floor 1 itself (seen from floor 2): plaster with big
 * see-through windows and the glass entrance, so you can look inside.
 */
type Plane = (u: number, z: number) => { x: number; y: number };

/** A storey-high outside wall on a plane, with holes (windows, doors) cut through it. */
function facadeFace(ctx: CanvasRenderingContext2D, P: Plane, a: number, b: number, holes: [number, number, number, number][], fill: string) {
  const H = UP_H;
    ctx.beginPath();
    const q = [P(a, 0), P(b, 0), P(b, H), P(a, H)];
    ctx.moveTo(q[0].x, q[0].y);
    for (const p of q.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    for (const [u0, u1, z0, z1] of holes) {
      const r = [P(u0, z0), P(u0, z1), P(u1, z1), P(u1, z0)];
      ctx.moveTo(r[0].x, r[0].y);
      for (const p of r.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
    }
    ctx.fillStyle = fill;
    ctx.fill("evenodd");
    ctx.strokeStyle = "rgba(15,23,42,0.10)";
    ctx.lineWidth = 1;
    ctx.stroke();
}

/** See-through glass in an outside wall, with mullions. */
function facadeGlass(ctx: CanvasRenderingContext2D, P: Plane, u0: number, u1: number, z0: number, z1: number, mullions: number) {
    poly(ctx, [P(u0, z0), P(u1, z0), P(u1, z1), P(u0, z1)], "rgba(186,220,250,0.16)", "#5B6B80", 2);
    poly(ctx, [P(u0 + 0.25, z0 + 0.15), P(u0 + 0.6, z0 + 0.15), P(u0 + 1.0, z1 - 0.15), P(u0 + 0.65, z1 - 0.15)], "rgba(255,255,255,0.22)");
    for (let k = 1; k < mullions; k++) {
      const u = u0 + ((u1 - u0) * k) / mullions;
      const a = P(u, z0), b = P(u, z1);
      ctx.strokeStyle = "#5B6B80";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
}

export function drawFloor1Facade(ctx: CanvasRenderingContext2D) {
  const H = UP_H;
  const face = (P: Plane, a: number, b: number, holes: [number, number, number, number][], fill: string) => facadeFace(ctx, P, a, b, holes, fill);
  const glass = (P: Plane, u0: number, u1: number, z0: number, z1: number, mullions: number) => facadeGlass(ctx, P, u0, u1, z0, z1, mullions);
  const S = (u: number, z: number) => iso(u, GRID_H, z);
  const E = (u: number, z: number) => iso(GRID_W, u, z);
  face(S, 0, GRID_W, [...SOUTH_WINDOWS.map(([a, b]) => [a, b, WIN_Z[0], WIN_Z[1]] as [number, number, number, number]), [ENTRANCE[0], ENTRANCE[1], 0, 2.0]], "#EDE6DA");
  face(E, 0, GRID_H, EAST_WINDOWS.map(([a, b]) => [a, b, WIN_Z[0], WIN_Z[1]] as [number, number, number, number]), "#DCD3C4");
  for (const [a, b] of SOUTH_WINDOWS) glass(S, a, b, WIN_Z[0], WIN_Z[1], 2);
  for (const [a, b] of EAST_WINDOWS) glass(E, a, b, WIN_Z[0], WIN_Z[1], 2);
  // the glass entrance: two doors, and a blue canopy with the name over it
  glass(S, ENTRANCE[0], ENTRANCE[1], 0, 2.0, 2);
  poly(ctx, [S(-0.05, 2.05), S(2.05, 2.05), S(2.05, 2.22), S(-0.05, 2.22)], "#2F5BEA");
  // the band between the floors
  poly(ctx, [S(0, H - 0.12), S(GRID_W, H - 0.12), S(GRID_W, H), S(0, H)], "#CFC6B6");
  poly(ctx, [E(0, H - 0.12), E(GRID_H, H - 0.12), E(GRID_H, H), E(0, H)], "#C2B8A6");
}

/** Floor 2's slab, floors, rugs, back walls, lift, sign and screen (in floor-2 rows, at its own height). */
export function drawUpperStatic(ctx: CanvasRenderingContext2D, theme: OfficeTheme, t: number, liftOpen: number, launch: StudioState, level = 1) {
  box(ctx, 0, 0, -0.12, GRID_W, GRID_H, 0.12, { top: "#E9D9BF", left: "#D8CDBB", right: "#C9BDA9" });
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const z = zoneAt(x, y + FLOOR2_Y);
      floorTile(ctx, x, y, FLOORS[theme][z][(x + y) % 2 === 0 ? 0 : 1], z === "terrace" ? "rgba(70,40,10,0.12)" : undefined);
    }
  }
  // deck boards on the terrace
  for (let y = 0; y < GRID_H; y += 0.5) flatRect(ctx, TERRACE_X + 0.05, y + 0.46, GRID_W - TERRACE_X - 0.1, 0.03, "rgba(70,40,10,0.10)", 0.004);
  // rugs: the lounge corner, the terrace sofas, the lift lobby
  flatRect(ctx, 14.6, 0.1, 3.8, 3.0, "#C2693A");
  flatRect(ctx, 14.8, 0.3, 3.4, 2.6, "#E9C58F");
  flatRect(ctx, 33.1, 0.3, 4.6, 3.9, "#2F6F62");
  flatRect(ctx, 33.3, 0.5, 4.2, 3.5, "#EAD9BC");
  flatRect(ctx, 0.15, 9.2, 2.2, 1.7, "rgba(47,91,234,0.18)");
  // Commerce Desk's rug under the long desk
  flatRect(ctx, 2.55, 11.75, 7.9, 3.9, "rgba(5,150,105,0.12)");

  backWallY(ctx, 0, TERRACE_X, UP_NORTH_WINDOWS);
  backWallX(ctx, 0, GRID_H, UP_WEST_WINDOWS);
  drawLiftDoor(ctx, liftOpen, 2);
  floorSign(ctx, 2, "#0F172A", "#FFB020");
  // the Launch Studio screen
  const S = LAUNCH_SCREEN;
  const so = iso(S.x0, 0.02, S.z1);
  ctx.save();
  ctx.transform(1, 0.5, 0, 1, so.x, so.y);
  ctx.fillStyle = "rgba(15,23,42,0.16)";
  ctx.fillRect(1.5, 1.5, (S.x1 - S.x0) * 32, (S.z1 - S.z0) * 40);
  drawStudioScreen(ctx, (S.x1 - S.x0) * 32, (S.z1 - S.z0) * 40, launch, t, LAUNCH_BOARD);
  ctx.restore();
  // the terrace's back railing (no wall up here)
  rail(ctx, "y", 0, TERRACE_X, GRID_W);
  upDecor(ctx, level);
}

/** Floor 2 grows with the office too: a mural, then planters along the terrace (lights come later, in `railings`). */
function upDecor(ctx: CanvasRenderingContext2D, level: number) {
  if (level >= 3) {
    // a mural on floor 2's back wall, between the windows
    const P = (x: number, z: number) => iso(x, 0.01, z);
    poly(ctx, [P(6.3, 0.8), P(8.2, 0.8), P(8.2, 1.85), P(6.3, 1.85)], "#FDE68A", "#B45309", 2);
    poly(ctx, [P(6.5, 0.95), P(7.2, 0.95), P(7.6, 1.6), P(6.9, 1.7)], "#F472B6");
    poly(ctx, [P(7.3, 1.0), P(8.0, 1.0), P(8.0, 1.5), P(7.5, 1.7)], "#60A5FA");
  }
  if (level >= 5) {
    // planters along the terrace railing
    for (let x = TERRACE_X + 1.5; x < GRID_W - 1; x += 3) {
      flatRect(ctx, x, 0.15, 1.6, 0.45, "#7C4A2D", 0.02);
      for (let k = 0; k < 4; k++) {
        const p = iso(x + 0.25 + k * 0.38, 0.38, 0.22);
        ctx.fillStyle = ["#22C55E", "#16A34A", "#F472B6", "#FBBF24"][k % 4];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

}

/** Low glass railing with posts, along y = at (axis "y") or x = at (axis "x"), from a to b. */
function rail(ctx: CanvasRenderingContext2D, axis: "x" | "y", at: number, a: number, b: number) {
  const P = (u: number, z: number) => (axis === "y" ? iso(u, at, z) : iso(at, u, z));
  const h = 0.55;
  ctx.save();
  ctx.globalAlpha = 0.25;
  poly(ctx, [P(a, 0), P(b, 0), P(b, h), P(a, h)], "#BFE3FF");
  ctx.restore();
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const t0 = P(a, h), t1 = P(b, h);
  ctx.moveTo(t0.x, t0.y);
  ctx.lineTo(t1.x, t1.y);
  for (let u = a; u <= b + 0.001; u += 1) {
    const p0 = P(u, 0), p1 = P(u, h);
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
  }
  ctx.stroke();
}

/** The terrace's front railings and, from level 7, string lights over it (drawn after everything on floor 2, in front). */
export function railings(ctx: CanvasRenderingContext2D, level = 1, t = 0) {
  if (level >= 7) {
    // string lights over the terrace, twinkling softly
    const span = GRID_W - TERRACE_X;
    const z = (x: number) => 1.7 - Math.abs(Math.sin(((x - TERRACE_X) / span) * Math.PI * 3)) * 0.3;
    for (const yy of [4.5, 11]) {
      ctx.strokeStyle = "rgba(40, 30, 20, 0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = TERRACE_X + 0.2; x <= GRID_W - 0.2; x += 0.25) {
        const p = iso(x, yy, z(x));
        if (x === TERRACE_X + 0.2) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      for (let x = TERRACE_X + 0.6; x < GRID_W - 0.4; x += 0.7) {
        const p = iso(x, yy, z(x) - 0.06);
        const on = 0.7 + 0.3 * Math.sin(t * 2 + x * 3);
        ctx.fillStyle = `rgba(255, 200, 90, ${(on * 0.35).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 226, 140, ${on.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  rail(ctx, "y", GRID_H, TERRACE_X, GRID_W);
  rail(ctx, "x", GRID_W, 0, GRID_H);
}

/** The lift on the west wall: steel frame, two doors that part (`open` 0–1), a floor indicator. */
export function drawLiftDoor(ctx: CanvasRenderingContext2D, open: number, floor: FloorId) {
  const { y0, y1 } = LIFT_DOOR;
  const P = (y: number, z: number) => iso(0.012, y, z);
  const top = 1.62;
  poly(ctx, [P(y0 - 0.14, 0), P(y1 + 0.14, 0), P(y1 + 0.14, top + 0.14), P(y0 - 0.14, top + 0.14)], "#94A3B8", "#64748B", 1.5);
  // inside the car (seen when the doors part)
  poly(ctx, [P(y0, 0), P(y1, 0), P(y1, top), P(y0, top)], "#FDE9B8");
  const half = (y1 - y0) / 2, slide = open * half * 0.95, mid = (y0 + y1) / 2;
  for (const [a, b] of [
    [y0, mid - slide],
    [mid + slide, y1],
  ]) {
    if (b - a < 0.01) continue;
    poly(ctx, [P(a, 0), P(b, 0), P(b, top), P(a, top)], "#CBD5E1", "#94A3B8", 1);
    poly(ctx, [P(a + 0.04, 0.1), P(a + 0.08, 0.1), P(a + 0.08, top - 0.1), P(a + 0.04, top - 0.1)], "rgba(255,255,255,0.5)");
  }
  // floor indicator above the doors
  poly(ctx, [P(mid - 0.22, top + 0.22), P(mid + 0.22, top + 0.22), P(mid + 0.22, top + 0.5), P(mid - 0.22, top + 0.5)], "#0F172A");
  const c = P(mid, top + 0.36);
  ctx.fillStyle = "#FFB020";
  ctx.font = "700 8px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(floor), c.x, c.y);
  ctx.textAlign = "start";
}

/** "FLOOR n" on the wall next to the lift. */
function floorSign(ctx: CanvasRenderingContext2D, n: FloorId, bg: string, fg: string) {
  poly(ctx, [iso(0.01, 8.6, 1.95), iso(0.01, 9.75, 1.95), iso(0.01, 9.75, 1.45), iso(0.01, 8.6, 1.45)], bg);
  ctx.save();
  const o = iso(0.01, 9.75, 1.95);
  ctx.transform(1, -0.5, 0, 1, o.x, o.y);
  ctx.fillStyle = fg;
  ctx.font = "700 9px 'Space Grotesk', Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`FLOOR ${n}`, (1.15 * 32) / 2, 10);
  ctx.restore();
}

/** Floor 2's south outside wall under floor 3 (the rooms, x 0 to the terrace), seen from floor 3, in floor-2 rows.
 *  Its wall onto the terrace is drawn with the rooms, tile by tile (see `terraceWallSlice`). */
export function drawFloor2Facade(ctx: CanvasRenderingContext2D) {
  const H = UP_H;
  const S: Plane = (u, z) => iso(u, GRID_H, z);
  const south: [number, number][] = [[3.4, 7.4], [10, 14], [16.6, 20.6], [23.2, 27.2]];
  const hole = ([a, b]: [number, number]) => [a, b, WIN_Z[0], WIN_Z[1]] as [number, number, number, number];
  facadeFace(ctx, S, 0, TERRACE_X, south.map(hole), "#EEE8F6");
  for (const [a, b] of south) facadeGlass(ctx, S, a, b, WIN_Z[0], WIN_Z[1], 2);
  // the band between floors 2 and 3, in soft lavender
  poly(ctx, [S(0, H - 0.12), S(TERRACE_X, H - 0.12), S(TERRACE_X, H), S(0, H)], "#D9CCF2");
}

/**
 * One tile of floor 2's outside wall onto the terrace (x = TERRACE_X, world row i), storey high: lavender
 * plaster with its share of the windows, or the opening of the terrace door (the door itself is drawn
 * by the caller, like every glass door). Drawn in world rows, in floor 2's own picture.
 */
export function terraceWallSlice(ctx: CanvasRenderingContext2D, i: number, door: boolean, at = TERRACE_X, rowOffset = FLOOR2_Y, windows: [number, number][] = TERRACE_WALL_WINDOWS) {
  const H = UP_H, l = i - rowOffset;
  const P: Plane = (u, z) => iso(at, u + rowOffset, z);
  const wins = windows.map(([a, b]) => [Math.max(a, l), Math.min(b, l + 1)] as [number, number]).filter(([a, b]) => b - a > 0.01);
  const [z0, z1] = TERRACE_WALL_WIN_Z;
  const holes: [number, number, number, number][] = door ? [[l, l + 1, 0, PARTITION_H]] : wins.map(([a, b]) => [a, b, z0, z1]);
  // plaster, with the holes cut through
  ctx.beginPath();
  // a hair wider than the tile, so neighbouring slices meet without a seam
  const q = [P(l - 0.015, 0), P(l + 1.015, 0), P(l + 1.015, H), P(l - 0.015, H)];
  ctx.moveTo(q[0].x, q[0].y);
  for (const p of q.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  for (const [u0, u1, a, b] of holes) {
    const r = [P(u0, a), P(u0, b), P(u1, b), P(u1, a)];
    ctx.moveTo(r[0].x, r[0].y);
    for (const p of r.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
  }
  ctx.fillStyle = "#DED6EC";
  ctx.fill("evenodd");
  // glass in the windows, framed only at the window's own ends, a mullion at its middle
  for (const [a, b] of door ? [] : wins) {
    poly(ctx, [P(a, z0), P(b, z0), P(b, z1), P(a, z1)], "rgba(186,220,250,0.16)");
    const w = windows.find(([wa, wb]) => a >= wa - 0.001 && b <= wb + 0.001)!;
    ctx.strokeStyle = "#5B6B80";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [u0, u1] of [[a, b]]) {
      const top0 = P(u0, z1), top1 = P(u1, z1), bot0 = P(u0, z0), bot1 = P(u1, z0);
      ctx.moveTo(top0.x, top0.y);
      ctx.lineTo(top1.x, top1.y);
      ctx.moveTo(bot0.x, bot0.y);
      ctx.lineTo(bot1.x, bot1.y);
    }
    for (const u of [w[0], w[1]]) {
      if (u < a - 0.001 || u > b + 0.001) continue;
      const p0 = P(u, z0), p1 = P(u, z1);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    const mid = (w[0] + w[1]) / 2;
    if (mid >= a && mid <= b) {
      const p0 = P(mid, z0), p1 = P(mid, z1);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.stroke();
    if (a === w[0]) poly(ctx, [P(a + 0.25, z0 + 0.15), P(a + 0.6, z0 + 0.15), P(a + 1.0, z1 - 0.15), P(a + 0.65, z1 - 0.15)], "rgba(255,255,255,0.22)");
  }
  // the band at the top, under floor 3
  poly(ctx, [P(l, H - 0.12), P(l + 1, H - 0.12), P(l + 1, H), P(l, H)], "#CBBDE8");
  // the wall's top edge, seen from above
  poly(ctx, [P(l, H), P(l + 1, H), iso(at - 0.12, l + 1 + rowOffset, H), iso(at - 0.12, l + rowOffset, H)], "#E9E3F3");
}

/** Pastel paint on the lower part of a back wall (a wainscot), from u a to b. */
function wainscot(ctx: CanvasRenderingContext2D, P: Plane, a: number, b: number, color: string) {
  poly(ctx, [P(a, 0.1), P(b, 0.1), P(b, 0.62), P(a, 0.62)], color);
  poly(ctx, [P(a, 0.6), P(b, 0.6), P(b, 0.64), P(a, 0.64)], "rgba(255,255,255,0.7)");
}

/** A panel hung on floor 3's back wall, drawn by `draw` in its own w×h box. */
function northPanel(ctx: CanvasRenderingContext2D, S: { x0: number; x1: number; z0: number; z1: number }, draw: (w: number, h: number) => void) {
  const o = iso(S.x0, 0.02, S.z1);
  ctx.save();
  ctx.transform(1, 0.5, 0, 1, o.x, o.y);
  const w = (S.x1 - S.x0) * 32, h = (S.z1 - S.z0) * 40;
  ctx.fillStyle = "rgba(15,23,42,0.14)";
  ctx.fillRect(1.5, 1.5, w, h);
  draw(w, h);
  ctx.restore();
}

/** Floor 3's slab, pastel floors and rugs, back walls, lift, sign, the arena screen, the TV, mirror and polaroids (floor-3 rows). */
export function drawFloor3Static(ctx: CanvasRenderingContext2D, theme: OfficeTheme, t: number, liftOpen: number, arena: ArenaState | null, playtest: ArenaState | null = null, queue: ArenaState | null = null) {
  box(ctx, 0, 0, -0.12, FLOOR3_W, GRID_H, 0.12, { top: "#EDE7F6", left: "#DCD3EA", right: "#CEC3E0" });
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < FLOOR3_W; x++) {
      const z = zoneAt(x, y + FLOOR3_Y);
      floorTile(ctx, x, y, FLOORS[theme][z][(x + y) % 2 === 0 ? 0 : 1]);
    }
  }
  // The Loft's checkerboard rug (lavender and cream)
  const R = { x: 10.2, y: 10.3, w: 7.8, d: 5 };
  flatRect(ctx, R.x - 0.12, R.y - 0.12, R.w + 0.24, R.d + 0.24, "#B9A7F0");
  for (let i = 0; i < R.w / 0.65; i++) {
    for (let j = 0; j < R.d / 0.625; j++) {
      flatRect(ctx, R.x + i * 0.65, R.y + j * 0.625, 0.65, 0.625, (i + j) % 2 ? "#FFF7EC" : "#DCCFFB", 0.006);
    }
  }
  // the vinyl corner's butter rug, the gaming nook's mint one, the creator corner's peach one
  flatRect(ctx, 24.5, 8.4, 5.6, 4.4, "#F5DE9A");
  flatRect(ctx, 24.7, 8.6, 5.2, 4.0, "#FFF1C2");
  flatRect(ctx, 24.4, 2.4, 4.2, 2.4, "#BFEBD8");
  flatRect(ctx, 2.4, 3.3, 3.4, 2.2, "#FBD9C6");
  // lift lobby mat
  flatRect(ctx, 0.15, 9.2, 2.2, 1.7, "rgba(196,181,253,0.35)");

  // back walls: lavender white, with pastel paint along the bottom of each room
  backWallY(ctx, 0, FLOOR3_W, F3_NORTH_WINDOWS, "#F7F3FC");
  backWallX(ctx, 0, GRID_H, F3_WEST_WINDOWS, "#F2EDF9");
  const N: Plane = (u, z) => iso(u, 0.01, z);
  const W: Plane = (u, z) => iso(0.01, u, z);
  wainscot(ctx, N, 0, AS_X0, "#FBD9C6");
  wainscot(ctx, N, AS_X0, AS_X1, "#E4DBFB");
  wainscot(ctx, N, AS_X1, FLOOR3_W, "#CDEFE0");
  wainscot(ctx, W, 0, F3_ROOMS_Y, "#FBD9C6");
  wainscot(ctx, W, F3_ROOMS_Y, GRID_H, "#FBEFC4");
  drawLiftDoor(ctx, liftOpen, 3);
  floorSign(ctx, 3, "#E9E3FA", "#7C6BC4");

  // Support Desk: the queue screen (open tickets as they're sorted), and a small sign over it
  northPanel(ctx, SUPPORT_SCREEN, (w, h) => drawArenaScreen(ctx, w, h, queue, t, "SUPPORT QUEUE", "all caught up"));
  {
    const c = N((SUPPORT_SCREEN.x0 + SUPPORT_SCREEN.x1) / 2, SUPPORT_SCREEN.z1 + 0.13);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#1E3A8A";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SUPPORT DESK", 0, 0);
    ctx.restore();
  }
  // Agent Studio: the test arena screen
  northPanel(ctx, AGENT_SCREEN, (w, h) => drawArenaScreen(ctx, w, h, arena, t));
  // a little "AGENT STUDIO" sign over it
  {
    const c = N((AGENT_SCREEN.x0 + AGENT_SCREEN.x1) / 2, AGENT_SCREEN.z1 + 0.13);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#7C6BC4";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("AGENT STUDIO", 0, 0);
    ctx.restore();
  }
  // Game Studio, in the Gaming nook: the playtest TV
  northPanel(ctx, GAME_TV, (w, h) => drawGameTv(ctx, w, h, t, playtest));

  // the wavy mirror on the west wall
  {
    const { y0, y1 } = WAVY_MIRROR;
    const z0 = 0.35, z1 = 1.95, n = 18;
    const pts: { x: number; y: number }[] = [];
    for (let k = 0; k <= n; k++) {
      const z = z0 + ((z1 - z0) * k) / n;
      pts.push(W(y0 + 0.08 * Math.sin(k * 1.1), z));
    }
    for (let k = n; k >= 0; k--) {
      const z = z0 + ((z1 - z0) * k) / n;
      pts.push(W(y1 + 0.08 * Math.sin(k * 1.1 + 1.6), z));
    }
    poly(ctx, pts, "#C4B5FD");
    const c = W((y0 + y1) / 2, (z0 + z1) / 2);
    const inner = pts.map((p) => ({ x: c.x + (p.x - c.x) * 0.86, y: c.y + (p.y - c.y) * 0.93 }));
    poly(ctx, inner, "#E8EEF6");
    poly(ctx, [W(y0 + 0.3, 0.6), W(y0 + 0.5, 0.6), W(y0 + 0.85, 1.6), W(y0 + 0.65, 1.6)], "rgba(255,255,255,0.75)");
  }
  // the polaroid wall in The Loft
  {
    const { y0, y1 } = POLAROIDS;
    const cols = 4, rows = 3, cw = (y1 - y0) / cols;
    const photo = ["#FBCFB8", "#C4B5FD", "#A7F3D0", "#FDE68A", "#BAE6FD", "#F9A8D4"];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const u = y0 + i * cw + 0.06, z = 0.95 + j * 0.34 + ((i + j) % 2) * 0.04;
        poly(ctx, [W(u, z), W(u + cw - 0.12, z), W(u + cw - 0.12, z + 0.28), W(u, z + 0.28)], "#FFFFFF", "rgba(15,23,42,0.12)", 0.8);
        poly(ctx, [W(u + 0.04, z + 0.08), W(u + cw - 0.16, z + 0.08), W(u + cw - 0.16, z + 0.25), W(u + 0.04, z + 0.25)], photo[(i * 3 + j) % photo.length]);
      }
    }
    // string with clips over the photos
    ctx.strokeStyle = "rgba(124,107,196,0.6)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    const a = W(y0 - 0.05, 2.0), b = W(y1 + 0.05, 2.0);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}
