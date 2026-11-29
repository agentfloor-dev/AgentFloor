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

/** Floor 1 as a closed block: facade, windows in both visible faces, the glass entrance. */
export function drawFloor1Block(ctx: CanvasRenderingContext2D, t: number) {
  box(ctx, 0, 0, -0.35, GRID_W, GRID_H, UP_H + 0.35, { top: "#E9D9BF", left: "#EDE6DA", right: "#DCD3C4", stroke: "rgba(15,23,42,0.08)" });
  // south face (the left face in the picture): a row of windows, and the entrance
  for (let x = 1; x < GRID_W - 0.5; x += 1.5) {
    if (x > 3.4 && x < 7.4) continue;
    poly(ctx, [iso(x, GRID_H, 0.7), iso(x + 1, GRID_H, 0.7), iso(x + 1, GRID_H, 1.85), iso(x, GRID_H, 1.85)], "#BFD9F2", "#9FB3C8", 1.5);
    poly(ctx, [iso(x + 0.12, GRID_H, 0.85), iso(x + 0.35, GRID_H, 0.85), iso(x + 0.62, GRID_H, 1.7), iso(x + 0.39, GRID_H, 1.7)], "rgba(255,255,255,0.45)");
  }
  poly(ctx, [iso(4, GRID_H, 0), iso(7, GRID_H, 0), iso(7, GRID_H, 2.0), iso(4, GRID_H, 2.0)], "#A9C9EA", "#5B6B80", 2);
  for (const x of [5, 6]) poly(ctx, [iso(x, GRID_H, 0), iso(x, GRID_H, 2.0)], undefined, "#5B6B80", 1.5);
  poly(ctx, [iso(3.6, GRID_H, 2.05), iso(7.4, GRID_H, 2.05), iso(7.4, GRID_H, 2.22), iso(3.6, GRID_H, 2.22)], "#2F5BEA");
  // east face (the right face): windows
  for (let y = 1; y < GRID_H - 0.5; y += 1.5) {
    poly(ctx, [iso(GRID_W, y, 0.7), iso(GRID_W, y + 1, 0.7), iso(GRID_W, y + 1, 1.85), iso(GRID_W, y, 1.85)], "#B3CDE6", "#9FB3C8", 1.5);
  }
  // the band between the floors
  poly(ctx, [iso(0, GRID_H, UP_H - 0.12), iso(GRID_W, GRID_H, UP_H - 0.12), iso(GRID_W, GRID_H, UP_H), iso(0, GRID_H, UP_H)], "#CFC6B6");
  poly(ctx, [iso(GRID_W, 0, UP_H - 0.12), iso(GRID_W, GRID_H, UP_H - 0.12), iso(GRID_W, GRID_H, UP_H), iso(GRID_W, 0, UP_H)], "#C2B8A6");
  void t;
}

/** Floor 2's slab, floors, rugs, back walls, lift, sign and screen (in floor-2 rows, at its own height). */
export function drawUpperStatic(ctx: CanvasRenderingContext2D, theme: OfficeTheme, t: number, liftOpen: number, launch: StudioState) {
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
  flatRect(ctx, 14.6, 3.7, 3.8, 3.6, "#C2693A");
  flatRect(ctx, 14.8, 3.9, 3.4, 3.2, "#E9C58F");
  flatRect(ctx, 26.7, 2.7, 5.6, 3.6, "#2F6F62");
  flatRect(ctx, 26.9, 2.9, 5.2, 3.2, "#EAD9BC");
  flatRect(ctx, 0.15, 9.2, 2.2, 2.6, "rgba(47,91,234,0.18)");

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

/** The terrace's front railings (drawn after everything on floor 2, in front). */
export function railings(ctx: CanvasRenderingContext2D) {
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
