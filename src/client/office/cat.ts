// Biscuit, the office cat: wanders floor 1, naps on the sofas, sits by the windows, and purrs when
// you click on it. A small simulation of its own, drawn in the 2D office and mirrored in 3D.
import type { Tile } from "./layout";
import { iso } from "./draw";

export type CatMode = "walk" | "sit" | "sleep" | "groom" | "purr";

export interface CatSpot extends Tile {
  mode: "sit" | "sleep" | "groom";
  /** curled up on a sofa (drawn on top of it) */
  sofa?: boolean;
}

/** Where Biscuit likes to be (floor 1). */
export const SPOTS: CatSpot[] = [
  { x: 2, y: 9, mode: "sleep", sofa: true }, // the lounge sofa
  { x: 27, y: 12, mode: "sleep", sofa: true }, // the business wing sofa
  { x: 6, y: 9, mode: "sit" }, // by the coffee bar, hopefully
  { x: 9, y: 1, mode: "groom" }, // under a window
  { x: 13, y: 5, mode: "sit" },
  { x: 3, y: 12, mode: "groom" }, // by reception
  { x: 16, y: 5, mode: "sleep" },
  { x: 25, y: 7, mode: "sit" },
  { x: 8, y: 11, mode: "groom" },
  { x: 20, y: 8, mode: "sit" },
];

export const CAT_NAME = "Biscuit";

export class OfficeCat {
  x = 6;
  y = 9;
  mode: CatMode = "sit";
  /** +1 looks right on screen, -1 left */
  dir: 1 | -1 = 1;
  sofa = false;
  path: Tile[] = [];
  private until = 0;
  private next: CatSpot | null = null;
  walkPhase = 0;
  purrUntil = 0;
  /** the zoomies: running from spot to spot without stopping, until then (seconds) */
  zoomUntil = 0;

  constructor(
    private findPath: (from: Tile, to: Tile) => Tile[] | null,
    private spots: CatSpot[] = SPOTS,
  ) {}

  /** Advance the simulation (`now` in seconds). */
  update(dt: number, now: number) {
    if (this.mode === "purr" && now > this.purrUntil) {
      this.mode = "sit";
      this.until = now + 3;
    }
    if (this.mode === "walk") {
      const tgt = this.path[0];
      if (!tgt) {
        if (now < this.zoomUntil) return this.wander();
        this.mode = this.next?.mode ?? "sit";
        this.sofa = !!this.next?.sofa;
        this.until = now + (this.mode === "sleep" ? 40 + Math.random() * 50 : 12 + Math.random() * 20);
        return;
      }
      const tx = tgt.x + 0.5, ty = tgt.y + 0.5;
      const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
      const step = (now < this.zoomUntil ? 4.4 : 1.35) * dt;
      if (d <= step) {
        this.x = tx;
        this.y = ty;
        this.path.shift();
      } else {
        this.x += (dx / d) * step;
        this.y += (dy / d) * step;
        const sx = dx - dy; // screen-x direction of travel
        if (Math.abs(sx) > 0.01) this.dir = sx > 0 ? 1 : -1;
      }
      this.walkPhase += dt * (now < this.zoomUntil ? 30 : 12);
      return;
    }
    if (now > this.until && this.mode !== "purr") this.wander();
  }

  private wander() {
    const options = this.spots.filter((s) => Math.hypot(s.x + 0.5 - this.x, s.y + 0.5 - this.y) > 2);
    const spot = options[Math.floor(Math.random() * options.length)];
    const from = { x: Math.floor(this.x), y: Math.floor(this.y) };
    // the sofa tile itself is furniture: walk to the spot in front, then hop up
    const p = this.findPath(from, { x: spot.x, y: spot.y });
    if (!p || p.length === 0) {
      this.until = performance.now() / 1000 + 5;
      return;
    }
    this.path = p.slice(1);
    this.next = spot;
    this.sofa = false;
    this.mode = "walk";
  }

  /** An office event: Biscuit races around the floor for a while. */
  zoom(now: number, seconds: number) {
    this.zoomUntil = now + seconds;
    this.sofa = false;
    this.wander();
  }

  /** Clicked: Biscuit stops, sits and purrs for a few seconds. */
  pet(now: number) {
    this.path = [];
    this.mode = "purr";
    this.purrUntil = now + 4;
    this.sofa = false;
  }

  /** Where it is drawn: on top of the sofa when napping there. */
  drawPos() {
    return { x: this.x, y: this.y - (this.sofa ? 0.72 : 0) };
  }

  /** Screen hit test in world pixels (before the camera transform). */
  hitWorld(wx: number, wy: number) {
    const p = iso(this.drawPos().x, this.drawPos().y);
    return Math.hypot(wx - p.x, wy - (p.y - 6)) < 11;
  }
}

/** Draw Biscuit (an orange tabby) at its spot; world space, already depth-sorted. */
export function drawCat(ctx: CanvasRenderingContext2D, cat: OfficeCat, t: number, scarf = false) {
  const { x, y } = cat.drawPos();
  const p = iso(x, y);
  const lift = cat.sofa ? 13 : 0;
  const bx = p.x, by = p.y - lift;
  const d = cat.dir;
  const fur = "#F0A04B", dark = "#C26A1E", light = "#FCE7C8";
  ctx.save();
  // shadow
  ctx.fillStyle = "rgba(15,23,42,0.18)";
  ctx.beginPath();
  ctx.ellipse(bx, by, 9, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  const tail = Math.sin(t * (cat.mode === "purr" ? 6 : 2.2)) * 0.5;
  if (cat.mode === "sleep") {
    // curled up: one round body, the tail wrapped round, ears just showing
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(bx, by - 4, 8.5, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.1;
    for (const k of [-3, 0, 3]) { ctx.beginPath(); ctx.moveTo(bx + k, by - 8.6); ctx.lineTo(bx + k + 1, by - 6); ctx.stroke(); }
    ctx.strokeStyle = fur;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(bx, by - 3.5, 8.6, 0.2, 1.9);
    ctx.stroke();
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.arc(bx + 5.5 * d, by - 5, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx + 4 * d, by - 7.6); ctx.lineTo(bx + 5 * d, by - 10.4); ctx.lineTo(bx + 6.8 * d, by - 7.8);
    ctx.fill();
    // closed eye and a floating z
    ctx.strokeStyle = "#5B3A1A";
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(bx + 5.6 * d, by - 5.2); ctx.lineTo(bx + 7.4 * d, by - 5); ctx.stroke();
    const zt = (t * 0.6) % 1;
    ctx.globalAlpha = Math.sin(zt * Math.PI);
    ctx.fillStyle = "#475569";
    ctx.font = "700 6px Inter, sans-serif";
    ctx.fillText("z", bx + 9 * d, by - 12 - zt * 8);
    ctx.globalAlpha = 1;
    if (scarf) drawScarf(ctx, bx + 4.2 * d, by - 2.6, d);
    ctx.restore();
    return;
  }
  const walking = cat.mode === "walk";
  const bob = walking ? Math.abs(Math.sin(cat.walkPhase)) * 0.8 : 0;
  // tail
  ctx.strokeStyle = fur;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(bx - 6 * d, by - 6);
  ctx.quadraticCurveTo(bx - 11 * d, by - 9 - tail * 4, bx - 9 * d + tail * 3 * d, by - 16);
  ctx.stroke();
  if (walking) {
    // legs, a long body and the head in front
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.8;
    for (const [k, ph] of [[-4, 0], [-1.5, Math.PI], [2.5, Math.PI], [5, 0]] as const) {
      const sw = Math.sin(cat.walkPhase + ph) * 1.4;
      ctx.beginPath(); ctx.moveTo(bx + k * d, by - 4); ctx.lineTo(bx + (k + sw) * d, by - 0.6); ctx.stroke();
    }
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(bx, by - 6.5 - bob, 7.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // sitting upright (grooming licks a paw, purring shuts the eyes)
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(bx - 1 * d, by - 6, 5.6, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.ellipse(bx + 1.6 * d, by - 5.5, 2.4, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // stripes
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1;
  for (const k of [-3, 0]) { ctx.beginPath(); ctx.moveTo(bx + k * d, by - (walking ? 10 : 11.5)); ctx.lineTo(bx + (k + 1) * d, by - (walking ? 7.5 : 8.5)); ctx.stroke(); }
  // head
  const hx = bx + (walking ? 7 : 2.5) * d, hy = by - (walking ? 10 : 13.5) - bob + (cat.mode === "groom" ? Math.sin(t * 5) * 0.8 : 0);
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.arc(hx, hy, 4.2, 0, Math.PI * 2);
  ctx.fill();
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(hx + (s * 3.6 - 0.6), hy - 2);
    ctx.lineTo(hx + s * 3.2, hy - 6.6);
    ctx.lineTo(hx + (s * 0.8), hy - 3.6);
    ctx.fill();
  }
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.ellipse(hx + 1.3 * d, hy + 1.6, 2.2, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  if (cat.mode === "purr") {
    ctx.strokeStyle = "#5B3A1A";
    ctx.lineWidth = 0.8;
    for (const s of [-0.4, 1.9]) { ctx.beginPath(); ctx.arc(hx + s * d, hy - 0.6, 0.9, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke(); }
  } else {
    ctx.fillStyle = "#3F2A12";
    for (const s of [-0.4, 1.9]) { ctx.beginPath(); ctx.arc(hx + s * d, hy - 0.6, 0.75, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.fillStyle = "#E58A9A";
  ctx.beginPath();
  ctx.arc(hx + 1.6 * d, hy + 0.9, 0.6, 0, Math.PI * 2);
  ctx.fill();
  if (scarf) drawScarf(ctx, hx - 0.6 * d, hy + 4, d);
  ctx.restore();
}

/** Biscuit's holiday scarf: a red and white knitted band round the neck, one end hanging down. */
function drawScarf(ctx: CanvasRenderingContext2D, x: number, y: number, d: number) {
  ctx.fillStyle = "#DC2626";
  ctx.beginPath();
  ctx.ellipse(x, y, 4.4, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - 2.8 * d - (d < 0 ? 2 : 0), y, 2, 5.2);
  ctx.fillStyle = "#FFFFFF";
  for (const k of [-2.2, 0, 2.2]) ctx.fillRect(x + k - 0.4, y - 1.2, 0.8, 2.4);
  ctx.fillRect(x - 2.8 * d - (d < 0 ? 2 : 0), y + 2.6, 2, 0.8);
}
