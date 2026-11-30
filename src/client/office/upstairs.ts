// Floor 2 in the 2D view: floor 1 seen from outside as the building's ground storey, floor 2 on top
// of it (its own slab, floors, back walls, the lift, the Launch Studio screen and the roof terrace),
// and the lift doors on the west wall of both floors.
import { FLOOR2_Y, GRID_H, GRID_W } from "../../shared/grid";
import { backWallX, backWallY, box, flatRect, floorTile, iso, poly } from "./draw";
import { LAUNCH_SCREEN, LIFT_DOOR, TERRACE_X, UP_NORTH_WINDOWS, UP_WEST_WINDOWS, zoneAt } from "./layout";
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
export function drawFloor1Facade(ctx: CanvasRenderingContext2D) {
  const H = UP_H;
  const face = (P: (u: number, z: number) => { x: number; y: number }, a: number, b: number, holes: [number, number, number, number][], fill: string) => {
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
  };
  const glass = (P: (u: number, z: number) => { x: number; y: number }, u0: number, u1: number, z0: number, z1: number, mullions: number) => {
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
  };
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
  flatRect(ctx, 31.7, 2.7, 4.6, 3.6, "#2F6F62");
  flatRect(ctx, 31.9, 2.9, 4.2, 3.2, "#EAD9BC");
  flatRect(ctx, 0.15, 9.2, 2.2, 1.7, "rgba(47,91,234,0.18)");
  // Commerce Desk's rug under the long desk
  flatRect(ctx, 2.55, 11.75, 7.9, 3.9, "rgba(5,150,105,0.12)");

  backWallY(ctx, 0, TERRACE_X, UP_NORTH_WINDOWS);
  backWallX(ctx, 0, GRID_H, UP_WEST_WINDOWS);
  drawLiftDoor(ctx, liftOpen, 2);
  // "Floor 2" on the wall next to the lift
  poly(ctx, [iso(0.01, 8.6, 1.95), iso(0.01, 9.75, 1.95), iso(0.01, 9.75, 1.45), iso(0.01, 8.6, 1.45)], "#0F172A");
  ctx.save();
  const o = iso(0.01, 9.75, 1.95);
  ctx.transform(1, -0.5, 0, 1, o.x, o.y);
  ctx.fillStyle = "#FFB020";
  ctx.font = "700 9px 'Space Grotesk', Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FLOOR 2", (1.15 * 32) / 2, 10);
  ctx.restore();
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
export function drawLiftDoor(ctx: CanvasRenderingContext2D, open: number, floor: 1 | 2) {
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
