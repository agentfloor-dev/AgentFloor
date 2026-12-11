// Floor 2 in the 2D view: floor 1 seen from outside as the building's ground storey, floor 2 on top
// of it (its own slab, floors, back walls, the lift, the Launch Studio screen and the roof terrace),
// and the lift doors on the west wall of both floors.
import { FLOOR2_Y, FLOOR3_W, FLOOR3_Y, FLOOR4_W, FLOOR4_Y, FLOOR5_W, FLOOR5_Y, GRID_H, GRID_W, type FloorId } from "../../shared/grid";
import { drawArenaScreen, drawGameTv, type ArenaState } from "./agentboard";
import { backWallX, backWallY, box, flatRect, floorTile, iso, PARTITION_H, poly } from "./draw";
import {
  AGENT_SCREEN,
  LEGAL_SCREEN,
  F4_FIN_X,
  F4_PPL_X,
  F4_PPL_Y,
  F4_LEGAL_X,
  FINANCE_SCREEN,
  PEOPLE_SCREEN,
  AS_X0,
  AS_X1,
  F3_NORTH_WINDOWS,
  F4_NORTH_WINDOWS,
  F5_NORTH_WINDOWS,
  P5_X0,
  P5_X1,
  P5_Y,
  PODCAST_SCREEN,
  EVENTS_SCREEN,
  E5_X,
  E5_Y,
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

/** A panel on the west wall (S in the floor's rows), drawn left to right from its front (higher y) end. */
function westPanel(ctx: CanvasRenderingContext2D, S: { y0: number; y1: number; z0: number; z1: number }, draw: (w: number, h: number) => void) {
  const o = iso(0.02, S.y1, S.z1);
  ctx.save();
  ctx.transform(1, -0.5, 0, 1, o.x, o.y);
  const w = (S.y1 - S.y0) * 32, h = (S.z1 - S.z0) * 40;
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


/** Floor 3's south outside wall under floor 4, seen from floor 4, in floor-3 rows. */
export function drawFloor3Facade(ctx: CanvasRenderingContext2D) {
  const H = UP_H;
  const S: Plane = (u, z) => iso(u, GRID_H, z);
  const south: [number, number][] = [[2.4, 6.4], [9.6, 13.6], [16.8, 20.8], [24, 28]];
  const hole = ([a, b]: [number, number]) => [a, b, WIN_Z[0], WIN_Z[1]] as [number, number, number, number];
  facadeFace(ctx, S, 0, FLOOR3_W, south.map(hole), "#F1ECF8");
  for (const [a, b] of south) facadeGlass(ctx, S, a, b, WIN_Z[0], WIN_Z[1], 2);
  // the band between floors 3 and 4, in slate blue
  poly(ctx, [S(0, H - 0.12), S(FLOOR3_W, H - 0.12), S(FLOOR3_W, H), S(0, H)], "#C9D6EA");
}

/** What Finance Desk's screen shows: the visitor's latest finance kit, or a sample. */
export interface FinanceScreenState {
  title: string;
  kpis: { k: string; v: string; good?: boolean }[];
  /** cash at the end of each period, oldest first */
  series: number[];
}
const FIN_SAMPLE: FinanceScreenState = {
  title: "SAMPLE MONTH",
  kpis: [{ k: "IN", v: "$18.4k", good: true }, { k: "OUT", v: "$14.9k" }, { k: "RUNWAY", v: "7.5 mo", good: true }],
  series: [9.2, 9.8, 9.1, 10.4, 11.2, 10.8, 12.1, 12.9, 12.4, 13.6, 14.2, 15.0],
};

export function drawFinanceScreen(ctx: CanvasRenderingContext2D, w: number, h: number, st: FinanceScreenState | null, t: number) {
  const S = st ?? FIN_SAMPLE;
  ctx.fillStyle = "#0B1A33";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#93C5FD";
  ctx.font = "800 5px 'SF Mono', Menlo, monospace";
  ctx.textBaseline = "top";
  ctx.fillText(`CASH · ${S.title}`, 5, 4);
  // the cash line, drawn in over a few seconds and kept
  const pts = S.series.length ? S.series : [0, 0];
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const x0 = 5, x1 = w * 0.62, y0 = 12, y1 = h - 6;
  const k = Math.min(1, ((t % 9) / 3));
  ctx.strokeStyle = "rgba(147,197,253,0.18)";
  ctx.lineWidth = 0.5;
  for (let i = 0; i < 3; i++) {
    const y = y0 + ((y1 - y0) * i) / 2;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  }
  ctx.strokeStyle = "#34D399";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  const n = Math.max(2, Math.ceil(pts.length * k));
  for (let i = 0; i < n && i < pts.length; i++) {
    const x = x0 + ((x1 - x0) * i) / (pts.length - 1), y = y1 - ((pts[i] - lo) / span) * (y1 - y0);
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.stroke();
  // the three numbers on the right
  S.kpis.slice(0, 3).forEach((m, i) => {
    const y = 4 + i * ((h - 6) / 3);
    ctx.fillStyle = "#64748B";
    ctx.font = "700 3.6px 'SF Mono', Menlo, monospace";
    ctx.fillText(m.k, w * 0.7, y);
    ctx.fillStyle = m.good === false ? "#FCA5A5" : m.good ? "#86EFAC" : "#E2E8F0";
    ctx.font = "800 6px 'Space Grotesk', Inter, sans-serif";
    ctx.fillText(m.v, w * 0.7, y + 4.4);
  });
  ctx.textBaseline = "alphabetic";
}

/** What People Desk's pipeline screen shows: the role being hired for and how many people are at each stage. */
export interface PeopleScreenState {
  role: string;
  stages: { k: string; n: number }[];
  /** the stage being worked on now */
  active: number;
}
const PPL_SAMPLE: PeopleScreenState = {
  role: "SAMPLE ROLE",
  stages: [{ k: "APPLIED", n: 24 }, { k: "SCREENED", n: 9 }, { k: "INTERVIEW", n: 4 }, { k: "OFFER", n: 1 }],
  active: 2,
};

export function drawPeopleScreen(ctx: CanvasRenderingContext2D, w: number, h: number, st: PeopleScreenState | null, t: number) {
  const S = st ?? PPL_SAMPLE;
  ctx.fillStyle = "#24132A";
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "top";
  ctx.fillStyle = "#F9A8B8";
  ctx.font = "800 4.6px 'SF Mono', Menlo, monospace";
  ctx.fillText(`HIRING · ${S.role}`.slice(0, 30), 4, 3.5);
  const n = Math.max(1, S.stages.length), cw = (w - 8) / n;
  S.stages.forEach((st, i) => {
    const x = 4 + i * cw, on = i === S.active;
    ctx.fillStyle = on ? `rgba(249,168,184,${0.16 + 0.08 * Math.sin(t * 3)})` : "rgba(255,255,255,0.05)";
    ctx.fillRect(x + 0.5, 10, cw - 1.5, h - 13);
    if (on) {
      ctx.fillStyle = "#F9A8B8";
      ctx.fillRect(x + 0.5, 10, cw - 1.5, 0.8);
    }
    ctx.fillStyle = "#94A3B8";
    ctx.font = "700 3px 'SF Mono', Menlo, monospace";
    ctx.fillText(st.k, x + 2, 12);
    ctx.fillStyle = on ? "#FFE4E6" : "#E2E8F0";
    ctx.font = "800 7px 'Space Grotesk', Inter, sans-serif";
    ctx.fillText(String(st.n), x + 2, 16.5);
    // a card per person, up to four
    for (let j = 0; j < Math.min(4, st.n); j++) {
      ctx.fillStyle = on && j === 0 ? "#FDA4AF" : "rgba(226,232,240,0.55)";
      ctx.fillRect(x + 2, 26 + j * 3.6, cw - 5.5, 2.4);
    }
  });
  ctx.textBaseline = "alphabetic";
}

export interface LegalScreenState {
  /** what the contract is, e.g. "SERVICE AGREEMENT" */
  title: string;
  /** clauses as Naomi marked them */
  clauses: { k: string; level: "red" | "amber" | "green" }[];
  /** the clause being worked on now (-1 for none) */
  active: number;
  /** the next date that matters, e.g. "NOTICE BY 1 MAR" */
  date?: string;
}
const LEGAL_SAMPLE: LegalScreenState = {
  title: "SAMPLE CONTRACT",
  clauses: [
    { k: "TERM", level: "green" },
    { k: "AUTO-RENEWAL", level: "red" },
    { k: "PAYMENT", level: "green" },
    { k: "LIABILITY", level: "amber" },
    { k: "WHO OWNS THE WORK", level: "amber" },
  ],
  active: 1,
  date: "NOTICE BY [DATE]",
};
const LEVEL_COLOR = { red: "#F87171", amber: "#FBBF24", green: "#4ADE80" } as const;

export function drawLegalScreen(ctx: CanvasRenderingContext2D, w: number, h: number, st: LegalScreenState | null, t: number) {
  const S = st ?? LEGAL_SAMPLE;
  ctx.fillStyle = "#10241C";
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "top";
  ctx.fillStyle = "#E9C46A";
  ctx.font = "800 4.6px 'SF Mono', Menlo, monospace";
  ctx.fillText(S.title.slice(0, 40), 4, 3.5);
  // the clauses, a coloured light for each, the one in hand glowing
  const rows = S.clauses.slice(0, 6), listW = w * 0.64, rh = Math.min(6.4, (h - 13) / Math.max(1, rows.length));
  rows.forEach((c, i) => {
    const y = 11 + i * rh, on = i === S.active;
    ctx.fillStyle = on ? `rgba(233,196,106,${0.14 + 0.08 * Math.sin(t * 3)})` : "rgba(255,255,255,0.05)";
    ctx.fillRect(4, y, listW - 4, rh - 1.2);
    ctx.fillStyle = LEVEL_COLOR[c.level];
    ctx.beginPath();
    ctx.arc(7.5, y + (rh - 1.2) / 2, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = on ? "#FEF3C7" : "#D1DDD5";
    ctx.font = "700 3.4px 'SF Mono', Menlo, monospace";
    ctx.fillText(c.k.slice(0, 24), 11, y + (rh - 1.2) / 2 - 1.7);
  });
  // the tally and the next date
  const x0 = listW + 4, bw = w - x0 - 4;
  const n = (l: "red" | "amber" | "green") => rows.filter((c) => c.level === l).length;
  (["red", "amber", "green"] as const).forEach((l, i) => {
    const y = 11 + i * 7.2;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(x0, y, bw, 6);
    ctx.fillStyle = LEVEL_COLOR[l];
    ctx.fillRect(x0, y, 1.2, 6);
    ctx.font = "800 4.6px 'Space Grotesk', Inter, sans-serif";
    ctx.fillText(String(n(l)), x0 + 3.5, y + 0.8);
    ctx.fillStyle = "#94A3B8";
    ctx.font = "700 2.8px 'SF Mono', Menlo, monospace";
    ctx.fillText(l === "red" ? "PUSH BACK" : l === "amber" ? "ASK" : "FINE", x0 + 9, y + 1.8);
  });
  if (S.date) {
    const y = 11 + 3 * 7.2 + 1;
    ctx.fillStyle = "#E9C46A";
    ctx.fillRect(x0, y, bw, Math.max(6, h - y - 3));
    ctx.fillStyle = "#10241C";
    ctx.font = "800 2.8px 'SF Mono', Menlo, monospace";
    ctx.fillText("KEY DATE", x0 + 2, y + 1.4);
    ctx.font = "800 3.3px 'SF Mono', Menlo, monospace";
    ctx.fillText(S.date.slice(0, 18), x0 + 2, y + 5);
  }
  ctx.textBaseline = "alphabetic";
}

/** Floor 4's slab, floors, rugs, back walls, lift, sign, and the Finance, People and Legal Desk screens (floor-4 rows). */
export function drawFloor4Static(ctx: CanvasRenderingContext2D, theme: OfficeTheme, t: number, liftOpen: number, finance: FinanceScreenState | null, people: PeopleScreenState | null = null, legal: LegalScreenState | null = null) {
  box(ctx, 0, 0, -0.12, FLOOR4_W, GRID_H, 0.12, { top: "#E5EAF2", left: "#D3DBE7", right: "#C5CEDC" });
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < FLOOR4_W; x++) {
      const z = zoneAt(x, y + FLOOR4_Y);
      floorTile(ctx, x, y, FLOORS[theme][z][(x + y) % 2 === 0 ? 0 : 1]);
    }
  }
  // the stone rug under the two sofas in the back-left corner, the waiting corner's, Finance Desk's aisle runner,
  // Legal Desk's carpet under its desks, People Desk's runner between its two rows
  flatRect(ctx, 0.5, 0.2, 4.0, 4.6, "#C9D6EA");
  flatRect(ctx, 0.7, 0.4, 3.6, 4.2, "#EEF3FA");
  flatRect(ctx, 4.15, 11.3, 1.7, 4.5, "rgba(249,168,184,0.35)");
  flatRect(ctx, 23.2, 11.4, 4.6, 4.0, "#E7D9B8");
  flatRect(ctx, 23.4, 11.6, 4.2, 3.6, "#F6EFDD");
  flatRect(ctx, 17.2, 4.2, 12.6, 1.6, "rgba(147,197,253,0.3)");
  flatRect(ctx, 7.4, 0.6, 6.2, 4.2, "#B9CDBD");
  flatRect(ctx, 7.6, 0.8, 5.8, 3.8, "#DCE7DB");
  // lift lobby mat
  flatRect(ctx, 0.15, 9.2, 2.2, 1.7, "rgba(147,197,253,0.35)");

  // back walls: cool white, with a muted paint band along the bottom of each room
  backWallY(ctx, 0, FLOOR4_W, F4_NORTH_WINDOWS, "#F5F7FB");
  backWallX(ctx, 0, GRID_H, F3_WEST_WINDOWS, "#EEF2F8");
  const N: Plane = (u, z) => iso(u, 0.01, z);
  const W: Plane = (u, z) => iso(0.01, u, z);
  wainscot(ctx, N, 0, F4_LEGAL_X, "#DCE3EE");
  wainscot(ctx, N, F4_LEGAL_X, F4_FIN_X, "#B9CDBD");
  wainscot(ctx, N, F4_FIN_X, FLOOR4_W, "#C9D9F0");
  wainscot(ctx, W, 0, F4_PPL_Y, "#DCE3EE");
  wainscot(ctx, W, F4_PPL_Y, GRID_H, "#F5C6CF");
  drawLiftDoor(ctx, liftOpen, 4);
  floorSign(ctx, 4, "#DCE6F5", "#1E3A8A");

  // Finance Desk: the numbers screen, with a sign over it
  northPanel(ctx, FINANCE_SCREEN, (w, h) => drawFinanceScreen(ctx, w, h, finance, t));
  {
    const c = N((FINANCE_SCREEN.x0 + FINANCE_SCREEN.x1) / 2, FINANCE_SCREEN.z1 + 0.13);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#1E3A8A";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("FINANCE DESK", 0, 0);
    ctx.restore();
  }
  // People Desk: the hiring pipeline on the west wall, with a sign over it
  westPanel(ctx, PEOPLE_SCREEN, (w, h) => drawPeopleScreen(ctx, w, h, people, t));
  {
    const c = W((PEOPLE_SCREEN.y0 + PEOPLE_SCREEN.y1) / 2, PEOPLE_SCREEN.z1 + 0.13);
    ctx.save();
    ctx.transform(1, -0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#9F1239";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PEOPLE DESK", 0, 0);
    ctx.restore();
  }
  void F4_PPL_X;
  // Legal Desk: the contract screen on the back wall, with a sign over it
  northPanel(ctx, LEGAL_SCREEN, (w, h) => drawLegalScreen(ctx, w, h, legal, t));
  {
    const c = N((LEGAL_SCREEN.x0 + LEGAL_SCREEN.x1) / 2, LEGAL_SCREEN.z1 + 0.3);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#14532D";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LEGAL DESK", 0, 0);
    ctx.restore();
  }
}

/** Floor 4's south outside wall under floor 5, seen from floor 5, in floor-4 rows: tall glass like its front. */
export function drawFloor4Facade(ctx: CanvasRenderingContext2D) {
  const H = UP_H;
  const S: Plane = (u, z) => iso(u, GRID_H, z);
  const south: [number, number][] = [[1.2, 7.2], [8.6, 14.6], [16, 22], [23.4, 29.4]];
  const hole = ([a, b]: [number, number]) => [a, b, 0.3, 1.95] as [number, number, number, number];
  facadeFace(ctx, S, 0, FLOOR4_W, south.map(hole), "#EEF2F8");
  for (const [a, b] of south) facadeGlass(ctx, S, a, b, 0.3, 1.95, 3);
  // the band between floors 4 and 5, in warm clay (Podcast Studio's colour)
  poly(ctx, [S(0, H - 0.12), S(FLOOR4_W, H - 0.12), S(FLOOR4_W, H), S(0, H)], "#F2C4AE");
}

/** What Podcast Studio's on-air screen shows: the show and episode being made, and how far along it is. */
export interface PodcastScreenState {
  show: string;
  episode: string;
  /** a rough level for each part of the episode, 0 to 1 (drawn as the waveform) */
  bars: number[];
  /** 0 to 1: how much of the episode is recorded (1 when it's done) */
  done: number;
}
const POD_SAMPLE: PodcastScreenState = {
  show: "SAMPLE SHOW",
  episode: "Episode 1 · The first ten customers",
  bars: [0.3, 0.6, 0.8, 0.5, 0.7, 0.9, 0.4, 0.6, 0.85, 0.5, 0.3, 0.7, 0.95, 0.6, 0.4, 0.75, 0.5, 0.65, 0.8, 0.35, 0.55, 0.9, 0.45, 0.6],
  done: 1,
};

export function drawPodcastScreen(ctx: CanvasRenderingContext2D, w: number, h: number, st: PodcastScreenState | null, t: number) {
  const S = st ?? POD_SAMPLE;
  ctx.fillStyle = "#1C1210";
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "top";
  // ON AIR, blinking while an episode is being made
  const live = S.done < 1 ? Math.floor(t * 1.4) % 2 === 0 : true;
  ctx.fillStyle = live ? "#EF4444" : "#7F1D1D";
  ctx.beginPath();
  ctx.roundRect(4, 3.5, 17, 6, 3);
  ctx.fill();
  ctx.fillStyle = "#FFF1F2";
  ctx.font = "800 3.6px 'SF Mono', Menlo, monospace";
  ctx.fillText("ON AIR", 6.2, 4.9);
  ctx.fillStyle = "#FDBA74";
  ctx.font = "800 4px 'SF Mono', Menlo, monospace";
  ctx.fillText(S.show.toUpperCase().slice(0, 26), 25, 4.6);
  ctx.fillStyle = "#F5E6DF";
  ctx.font = "700 4.4px 'Space Grotesk', Inter, sans-serif";
  ctx.fillText(S.episode.slice(0, 40), 4, 12);
  // the waveform: recorded parts bright, the rest dim, a playhead moving across what's done
  const bars = S.bars.length ? S.bars : [0.5];
  const x0 = 4, x1 = w - 4, y0 = 20, y1 = h - 5, mid = (y0 + y1) / 2, bw = (x1 - x0) / bars.length;
  const head = S.done < 1 ? S.done : (t % 12) / 12;
  bars.forEach((v, i) => {
    const pos = (i + 0.5) / bars.length;
    const wob = 0.85 + 0.15 * Math.sin(t * 5 + i * 1.7);
    const hh = Math.max(0.8, v * (y1 - y0) * 0.5 * (pos <= head + 0.02 ? wob : 1));
    ctx.fillStyle = pos <= (S.done < 1 ? S.done : 1) ? (pos <= head ? "#FB923C" : "#FDBA74") : "rgba(253,186,116,0.25)";
    ctx.fillRect(x0 + i * bw + bw * 0.18, mid - hh, bw * 0.64, hh * 2);
  });
  ctx.fillStyle = "#FFF7ED";
  ctx.fillRect(x0 + (x1 - x0) * head - 0.3, y0 - 1, 0.6, y1 - y0 + 2);
  ctx.textBaseline = "alphabetic";
}

/** What Events Desk's board shows: the event being planned, how far off it is, and the RSVPs so far. */
export interface EventsScreenState {
  name: string;
  /** "Fri 19 Dec · 18:00" */
  when: string;
  /** days to go (0: today, negative: it's over) */
  days: number | null;
  going: number;
  cap: number | null;
  /** the plan's parts, done or not */
  steps: { k: string; done: boolean }[];
}
const EV_SAMPLE: EventsScreenState = {
  name: "SAMPLE MEETUP",
  when: "Thu 8 Jan · 18:30",
  days: 21,
  going: 34,
  cap: 50,
  steps: [{ k: "PLAN", done: true }, { k: "PAGE", done: true }, { k: "INVITES", done: true }, { k: "BADGES", done: false }, { k: "THANKS", done: false }],
};

export function drawEventsScreen(ctx: CanvasRenderingContext2D, w: number, h: number, st: EventsScreenState | null, t: number) {
  const S = st ?? EV_SAMPLE;
  ctx.fillStyle = "#1E1537";
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "top";
  ctx.fillStyle = "#C4B5FD";
  ctx.font = "800 3.8px 'SF Mono', Menlo, monospace";
  ctx.fillText(S.name.toUpperCase().slice(0, 30), 5, 4);
  ctx.fillStyle = "#EDE9FE";
  ctx.font = "700 4.6px 'Space Grotesk', Inter, sans-serif";
  ctx.fillText(S.when.slice(0, 32), 5, 10);
  // the countdown, big, on the right
  const big = S.days == null ? "SOON" : S.days > 0 ? `${S.days}` : S.days === 0 ? "TODAY" : "DONE";
  ctx.textAlign = "right";
  ctx.fillStyle = "#FDE68A";
  ctx.font = `800 ${big.length > 3 ? 7 : 11}px 'Space Grotesk', Inter, sans-serif`;
  ctx.fillText(big, w - 5, 3);
  if (S.days != null && S.days > 0) {
    ctx.fillStyle = "#A78BFA";
    ctx.font = "800 3px 'SF Mono', Menlo, monospace";
    ctx.fillText(S.days === 1 ? "DAY TO GO" : "DAYS TO GO", w - 5, 15.5);
  }
  ctx.textAlign = "left";
  // the RSVPs: a bar filling towards the cap, the count blinking up when a new one comes in
  const y = h - 18, bw = w - 10;
  ctx.fillStyle = "rgba(196,181,253,0.18)";
  ctx.fillRect(5, y, bw, 4);
  const k = S.cap ? Math.min(1, S.going / S.cap) : Math.min(1, S.going / 60);
  ctx.fillStyle = "#A78BFA";
  ctx.fillRect(5, y, bw * k, 4);
  ctx.fillStyle = "#EDE9FE";
  ctx.font = "800 3.6px 'SF Mono', Menlo, monospace";
  ctx.fillText(`${S.going} GOING${S.cap ? ` OF ${S.cap}` : ""}`, 5, y - 5);
  // the plan's parts as ticks
  const n = Math.max(1, S.steps.length), sw = bw / n;
  S.steps.forEach((x, i) => {
    const on = x.done || (Math.floor(t * 2) % n === i && !x.done);
    ctx.fillStyle = x.done ? "#4ADE80" : on ? "#FDE68A" : "rgba(237,233,254,0.35)";
    ctx.font = "800 2.8px 'SF Mono', Menlo, monospace";
    ctx.fillText(`${x.done ? "✓" : "·"} ${x.k}`.slice(0, 12), 5 + i * sw, h - 9);
  });
  ctx.textBaseline = "alphabetic";
}

/** Floor 5's slab, floors, rugs, back walls, lift, sign and Podcast Studio's acoustic panels and screen (floor-5 rows).
 *  Podcast Studio is its only room so far; the rest of the floor is still empty. */
export function drawFloor5Static(ctx: CanvasRenderingContext2D, theme: OfficeTheme, t: number, liftOpen: number, podcast: PodcastScreenState | null, events: EventsScreenState | null = null) {
  box(ctx, 0, 0, -0.12, FLOOR5_W, GRID_H, 0.12, { top: "#ECE7E1", left: "#DDD5CC", right: "#D0C7BC" });
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < FLOOR5_W; x++) {
      const z = zoneAt(x, y + FLOOR5_Y);
      floorTile(ctx, x, y, FLOORS[theme][z][(x + y) % 2 === 0 ? 0 : 1]);
    }
  }
  // Podcast Studio: a deep round-cornered rug under the hosts' table (it soaks up the echo), a runner under the
  // control console
  flatRect(ctx, 10.3, 1.5, 5.4, 3.9, "#B4533A");
  flatRect(ctx, 10.5, 1.7, 5.0, 3.5, "#D97757");
  flatRect(ctx, 15.6, 4.6, 5.8, 2.9, "rgba(180,83,58,0.22)");
  // Events Desk: a lilac runner down the middle aisle, and a welcome mat inside the door
  flatRect(ctx, 23.2, 4.2, 6.6, 1.6, "rgba(167,139,250,0.28)");
  flatRect(ctx, 22.3, 9.6, 1.4, 1.3, "rgba(167,139,250,0.3)");
  // lift lobby mat
  flatRect(ctx, 0.15, 9.2, 2.2, 1.7, "rgba(244,162,122,0.3)");

  // back walls: warm white, Podcast Studio's stretch of wall in a deeper clay with foam panels
  backWallY(ctx, 0, FLOOR5_W, F5_NORTH_WINDOWS, "#F7F3EE");
  backWallX(ctx, 0, GRID_H, F3_WEST_WINDOWS, "#F2EDE6");
  const N: Plane = (u, z) => iso(u, 0.01, z);
  const W: Plane = (u, z) => iso(0.01, u, z);
  wainscot(ctx, N, 0, P5_X0, "#E7DFD5");
  wainscot(ctx, N, E5_X, FLOOR5_W, "#DDD3F5");
  wainscot(ctx, W, 0, GRID_H, "#E7DFD5");
  poly(ctx, [N(P5_X0, 0.02), N(P5_X1, 0.02), N(P5_X1, 2.28), N(P5_X0, 2.28)], "#E9CDBF");
  // foam squares either side of the screen, in two tones
  for (const [a, b] of [[P5_X0 + 0.2, PODCAST_SCREEN.x0 - 0.15], [PODCAST_SCREEN.x1 + 0.15, P5_X1 - 0.2]] as const) {
    const n = Math.max(1, Math.floor((b - a) / 0.46));
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
      const u = a + i * 0.46, z = 0.35 + j * 0.46;
      poly(ctx, [N(u, z), N(u + 0.4, z), N(u + 0.4, z + 0.4), N(u, z + 0.4)], (i + j) % 2 ? "#7C2D12" : "#9A3412");
    }
  }
  drawLiftDoor(ctx, liftOpen, 5);
  floorSign(ctx, 5, "#F6DDD0", "#7C2D12");

  // the on-air screen behind the hosts, with a sign over it
  northPanel(ctx, PODCAST_SCREEN, (w, h) => drawPodcastScreen(ctx, w, h, podcast, t));
  {
    const c = N((PODCAST_SCREEN.x0 + PODCAST_SCREEN.x1) / 2, PODCAST_SCREEN.z1 + 0.13);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#7C2D12";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PODCAST STUDIO", 0, 0);
    ctx.restore();
  }
  // Events Desk's board on the back wall, with a sign over it
  northPanel(ctx, EVENTS_SCREEN, (w, h) => drawEventsScreen(ctx, w, h, events, t));
  {
    const c = N((EVENTS_SCREEN.x0 + EVENTS_SCREEN.x1) / 2, EVENTS_SCREEN.z1 + 0.13);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, c.x, c.y);
    ctx.fillStyle = "#5B21B6";
    ctx.font = "800 6.5px 'Space Grotesk', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EVENTS DESK", 0, 0);
    ctx.restore();
  }
  void P5_Y;
  void E5_Y;
}
