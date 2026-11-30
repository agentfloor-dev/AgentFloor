// Office life that follows the visitor's clock and calendar: evenings get dark (lamps and screens
// glow), and in winter there is snow outside and a tree with lights in the lobby. Pure drawing helpers
// plus the rules for when; the 2D scene calls them and the 3D view reads `nightLevel`.
import { GRID_H, GRID_W } from "../../shared/grid";
import { box, iso, poly } from "./draw";

/** 0 in daylight, 1 at night, easing in from 18:00 to 19:30 and out from 06:00 to 07:30 (local time). */
export function nightLevel(d = new Date()): number {
  const h = d.getHours() + d.getMinutes() / 60;
  const ease = (u: number) => u * u * (3 - 2 * u);
  if (h >= 19.5 || h < 6) return 1;
  if (h >= 18) return ease((h - 18) / 1.5);
  if (h < 7.5) return 1 - ease((h - 6) / 1.5);
  return 0;
}

/** Winter decor: 1 December to 6 January. */
export function isWinterSeason(d = new Date()): boolean {
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
}

/** Where the lobby tree stands (floor 1, by the entrance; blocks its tile while it's up). */
export const WINTER_TREE = { x: 5, y: 15 } as const;

// ---- night -------------------------------------------------------------------------------------

/** Darken the whole picture, then add warm glows at the given screen points (radius in px). */
export function drawNight(ctx: CanvasRenderingContext2D, w: number, h: number, k: number, glows: { x: number; y: number; r: number; a: number }[]) {
  if (k <= 0.001) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = `rgba(10,18,52,${(0.46 * k).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  for (const g of glows) {
    const grd = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
    grd.addColorStop(0, `rgba(255,196,120,${(0.32 * g.a * k).toFixed(3)})`);
    grd.addColorStop(1, "rgba(255,196,120,0)");
    ctx.fillStyle = grd;
    ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
  }
  ctx.restore();
}

const STARS = Array.from({ length: 70 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1;
  return { x: r(1), y: r(2) * 0.42, s: 0.6 + r(3) * 1.2, p: r(4) * 6 };
});

/** Stars in the sky (screen space, before the camera transform), fading in with the night. */
export function drawStars(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, k: number, dpr: number) {
  if (k <= 0.05) return;
  ctx.save();
  ctx.fillStyle = `rgba(16,26,70,${(0.72 * k).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  for (const s of STARS) {
    const tw = 0.55 + 0.45 * Math.sin(t * 1.3 + s.p);
    ctx.fillStyle = `rgba(255,255,240,${(k * tw).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x * w, s.y * h, s.s * dpr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- winter ------------------------------------------------------------------------------------

const FLAKES = Array.from({ length: 140 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 91.7 + n * 47.3) * 24634.6345) % 1 + 1) % 1;
  return { x: r(1), y: r(2), s: 0.8 + r(3) * 1.8, v: 18 + r(4) * 26, sway: r(5) * 6 };
});

/** Falling snow over the picture, kept off the building (`hole` is its outline in screen pixels). */
export function drawSnow(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dpr: number, hole: { x: number; y: number }[]) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  if (hole.length) {
    ctx.moveTo(hole[0].x, hole[0].y);
    for (const p of hole.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
  }
  ctx.clip("evenodd");
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (const f of FLAKES) {
    const y = ((f.y * h + t * f.v * dpr) % (h + 20)) - 10;
    const x = f.x * w + Math.sin(t * 0.8 + f.sway) * 10 * dpr;
    ctx.beginPath();
    ctx.arc(x, y, f.s * dpr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** A light dusting of snow on the lawn around the building (world space, after the ground). */
export function drawSnowGround(ctx: CanvasRenderingContext2D, world: { x0: number; x1: number; y0: number; y1: number }) {
  const z = -0.35;
  ctx.save();
  ctx.globalAlpha = 0.5;
  poly(ctx, [iso(world.x0, world.y0, z), iso(world.x1, world.y0, z), iso(world.x1, world.y1, z), iso(world.x0, world.y1, z)], "#FFFFFF");
  ctx.restore();
}

/** The lobby's winter tree with twinkling lights and a star (world space, depth-sorted by the scene). */
export function drawWinterTree(ctx: CanvasRenderingContext2D, t: number) {
  const { x, y } = WINTER_TREE;
  const cx = x + 0.5, cy = y + 0.5;
  box(ctx, cx - 0.22, cy - 0.22, 0, 0.44, 0.44, 0.28, { top: "#B45309", left: "#92400E", right: "#78350F" });
  const base = iso(cx, cy, 0.28);
  const layers = [
    { w: 22, h: 26, y: 0 },
    { w: 17, h: 22, y: 16 },
    { w: 12, h: 18, y: 30 },
  ];
  for (const [i, l] of layers.entries()) {
    const by = base.y - l.y;
    poly(ctx, [{ x: base.x - l.w, y: by }, { x: base.x + l.w, y: by }, { x: base.x, y: by - l.h }], i % 2 ? "#15803D" : "#166534");
    poly(ctx, [{ x: base.x, y: by - l.h }, { x: base.x + l.w, y: by }, { x: base.x + l.w * 0.2, y: by }], "rgba(0,0,0,0.12)");
  }
  // a string of lights
  const cols = ["#FDE047", "#F87171", "#60A5FA", "#F472B6", "#FDBA74"];
  for (let i = 0; i < 16; i++) {
    const u = i / 15;
    const ly = base.y - 4 - u * 40;
    const half = 20 * (1 - u * 0.78);
    const lx = base.x + Math.sin(u * 14) * half * 0.85;
    const on = 0.45 + 0.55 * Math.max(0, Math.sin(t * 3 + i * 1.7));
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = on;
    ctx.beginPath();
    ctx.arc(lx, ly, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // the star
  const sy = base.y - 50;
  ctx.fillStyle = "#FACC15";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 2.4 : 5.5;
    const px = base.x + Math.cos(a) * r, py = sy + Math.sin(a) * r;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/** The building's outline on screen (convex hull of its box), for keeping snow outside. */
export function buildingHull(toScreen: (x: number, y: number, z: number) => { x: number; y: number }, top: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (const x of [0, GRID_W]) for (const y of [0, GRID_H]) for (const z of [-0.1, top]) pts.push(toScreen(x, y, z));
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: typeof pts = [], upper: typeof pts = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
