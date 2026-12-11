// Procedural isometric drawing: projection, boxes, furniture and characters.
import { TEAM_BY_ID, type Employee, type HairStyle } from "../../shared/team";
import type { Facing, Furniture } from "./layout";
import { FLOOR3_Y, FLOOR4_Y, FLOOR5_Y } from "../../shared/grid";
import { F3_BEANBAGS } from "./theme";
import { PERSONAS, type DeskProp, type DeskStyle, type Look, type Slot } from "./personas";

export const TW = 64; // tile width in px
export const TH = 32; // tile height in px
export const ZPX = 40; // px per height unit

export interface Pt {
  x: number;
  y: number;
}

export function iso(x: number, y: number, z = 0): Pt {
  return { x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) - z * ZPX };
}

export function poly(ctx: CanvasRenderingContext2D, pts: Pt[], fill?: string, stroke?: string, lw = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export interface BoxColors {
  top: string;
  left: string; // +y face
  right: string; // +x face
  stroke?: string;
}

/** Axis-aligned box in tile space. Only the three faces visible to the viewer are drawn. */
export function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  c: BoxColors,
) {
  const top = [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
  const right = [iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x + w, y, z + h)];
  const left = [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
  poly(ctx, left, c.left, c.stroke, 0.6);
  poly(ctx, right, c.right, c.stroke, 0.6);
  poly(ctx, top, c.top, c.stroke, 0.6);
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const tone = (base: string): BoxColors => ({ top: base, left: shade(base, -0.1), right: shade(base, -0.18) });

// ---------------------------------------------------------------------------------------------
// Floor & walls

export function floorTile(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, line = "rgba(0,0,0,0.05)") {
  poly(ctx, [iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)], color, line, 1);
}

export function flatRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, color: string, z = 0.005) {
  poly(ctx, [iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)], color);
}

const WALL_H = 2.3;

/** Back wall along y = 0 (x from a to b), seen from the interior (+y face). */
export function backWallY(ctx: CanvasRenderingContext2D, a: number, b: number, windows: [number, number][], face = "#F6F2EC") {
  box(ctx, a, -0.18, 0, b - a, 0.18, WALL_H, { top: "#D9D4CC", left: face, right: "#E7E1D8" });
  for (const [wa, wb] of windows) {
    poly(ctx, [iso(wa, 0, 0.75), iso(wb, 0, 0.75), iso(wb, 0, 1.9), iso(wa, 0, 1.9)], "#CFE6FF", "#B9C7D8", 2);
    poly(ctx, [iso(wa + 0.15, 0, 0.9), iso(wa + 0.45, 0, 0.9), iso(wa + 0.85, 0, 1.75), iso(wa + 0.55, 0, 1.75)], "rgba(255,255,255,0.55)");
    const mid = (wa + wb) / 2;
    poly(ctx, [iso(mid - 0.02, 0, 0.75), iso(mid + 0.02, 0, 0.75), iso(mid + 0.02, 0, 1.9), iso(mid - 0.02, 0, 1.9)], "#B9C7D8");
  }
  // skirting
  poly(ctx, [iso(a, 0, 0), iso(b, 0, 0), iso(b, 0, 0.1), iso(a, 0, 0.1)], "#DCD5CA");
}

/** Back wall along x = 0 (y from a to b), seen from the interior (+x face). */
export function backWallX(ctx: CanvasRenderingContext2D, a: number, b: number, windows: [number, number][], face = "#EFEAE2") {
  box(ctx, -0.18, a, 0, 0.18, b - a, WALL_H, { top: "#D9D4CC", left: "#E7E1D8", right: face });
  for (const [wa, wb] of windows) {
    poly(ctx, [iso(0, wa, 0.75), iso(0, wb, 0.75), iso(0, wb, 1.9), iso(0, wa, 1.9)], "#CFE6FF", "#B9C7D8", 2);
    poly(ctx, [iso(0, wa + 0.15, 0.9), iso(0, wa + 0.45, 0.9), iso(0, wa + 0.85, 1.75), iso(0, wa + 0.55, 1.75)], "rgba(255,255,255,0.55)");
  }
  poly(ctx, [iso(0, a, 0), iso(0, b, 0), iso(0, b, 0.1), iso(0, a, 0.1)], "#DCD5CA");
}

/** Wall-mounted flat things on the y = 0 wall (screen, whiteboard, art). */
export function wallPanelY(ctx: CanvasRenderingContext2D, a: number, b: number, z0: number, z1: number, fill: string, frame: string) {
  poly(ctx, [iso(a, 0.01, z0), iso(b, 0.01, z0), iso(b, 0.01, z1), iso(a, 0.01, z1)], fill, frame, 3);
}

/** One 1-tile segment of a glass partition. */
/** Interior partitions (glass and solid walls) share one height and thickness so they line up. */
export const PARTITION_H = 1.3;
const PARTITION_T = 0.1;

export function glassSegment(ctx: CanvasRenderingContext2D, axis: "x" | "y", at: number, i: number, tint: string) {
  const h = PARTITION_H;
  const t = PARTITION_T;
  const pts =
    axis === "x"
      ? { x: at - t / 2, y: i, w: t, d: 1 }
      : { x: i, y: at - t / 2, w: 1, d: t };
  ctx.save();
  ctx.globalAlpha = 0.28;
  box(ctx, pts.x, pts.y, 0, pts.w, pts.d, h, { top: tint, left: tint, right: tint });
  ctx.restore();
  // frame lines
  const a = axis === "x" ? iso(at, i, h) : iso(i, at, h);
  const b = axis === "x" ? iso(at, i + 1, h) : iso(i + 1, at, h);
  const a0 = axis === "x" ? iso(at, i, 0) : iso(i, at, 0);
  ctx.strokeStyle = shade(tint, -0.25);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.moveTo(a0.x, a0.y);
  ctx.lineTo(a.x, a.y);
  ctx.stroke();
  // frosted band
  ctx.save();
  ctx.globalAlpha = 0.35;
  const f0 = axis === "x" ? [iso(at, i, 0.55), iso(at, i + 1, 0.55), iso(at, i + 1, 0.75), iso(at, i, 0.75)] : [iso(i, at, 0.55), iso(i + 1, at, 0.55), iso(i + 1, at, 0.75), iso(i, at, 0.75)];
  poly(ctx, f0, "#FFFFFF");
  ctx.restore();
}

/** One 1-tile segment of a solid interior wall (kept low so rooms stay visible, like a dollhouse). */
export function wallSegment(ctx: CanvasRenderingContext2D, axis: "x" | "y", at: number, i: number) {
  const h = PARTITION_H;
  const t = PARTITION_T;
  const b = axis === "x" ? { x: at - t / 2, y: i, w: t, d: 1 } : { x: i, y: at - t / 2, w: 1, d: t };
  box(ctx, b.x, b.y, 0, b.w, b.d, h, { top: "#CFC8BC", left: "#F3EEE6", right: "#E4DDD2", stroke: "rgba(15,23,42,0.06)" });
  // skirting board on the visible faces
  if (axis === "x") {
    poly(ctx, [iso(at + t / 2, i, 0), iso(at + t / 2, i + 1, 0), iso(at + t / 2, i + 1, 0.08), iso(at + t / 2, i, 0.08)], "#D6CDBF");
  } else {
    poly(ctx, [iso(i, at + t / 2, 0), iso(i + 1, at + t / 2, 0), iso(i + 1, at + t / 2, 0.08), iso(i, at + t / 2, 0.08)], "#D6CDBF");
  }
}

/** Door frame posts for a gap in a partition. */
export function doorPosts(ctx: CanvasRenderingContext2D, axis: "x" | "y", at: number, i: number, tint: string) {
  const h = PARTITION_H;
  ctx.strokeStyle = shade(tint, -0.25);
  ctx.lineWidth = 2;
  for (const j of [i, i + 1]) {
    const p0 = axis === "x" ? iso(at, j, 0) : iso(j, at, 0);
    const p1 = axis === "x" ? iso(at, j, h) : iso(j, at, h);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
}

/**
 * A sliding glass door in a partition opening: two framed panels that part when someone comes near
 * (`open` 0–1), a lintel on top and a handle on each panel.
 */
export function glassDoor(ctx: CanvasRenderingContext2D, axis: "x" | "y", at: number, i: number, tint: string, open: number) {
  const h = PARTITION_H - 0.05;
  const t = 0.05;
  const slide = open * 0.42;
  const edge = shade(tint, -0.32);
  const P = (u: number, z: number) => (axis === "x" ? iso(at, u, z) : iso(u, at, z));
  for (const [a, b, handle] of [
    [i + 0.02 - slide, i + 0.5 - slide, i + 0.44 - slide],
    [i + 0.5 + slide, i + 0.98 + slide, i + 0.56 + slide],
  ] as const) {
    ctx.save();
    ctx.globalAlpha = 0.34;
    const bx = axis === "x" ? { x: at - t / 2, y: a, w: t, d: b - a } : { x: a, y: at - t / 2, w: b - a, d: t };
    box(ctx, bx.x, bx.y, 0, bx.w, bx.d, h, { top: tint, left: tint, right: tint });
    ctx.restore();
    // frame
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const c = [P(a, 0), P(b, 0), P(b, h), P(a, h)];
    ctx.moveTo(c[0].x, c[0].y);
    for (const q of c.slice(1)) ctx.lineTo(q.x, q.y);
    ctx.closePath();
    ctx.stroke();
    // frosted band, like the glass walls
    ctx.save();
    ctx.globalAlpha = 0.4;
    poly(ctx, [P(a, 0.55), P(b, 0.55), P(b, 0.75), P(a, 0.75)], "#FFFFFF");
    ctx.restore();
    // handle
    const h0 = P(handle, 0.42), h1 = P(handle, 0.78);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(h0.x, h0.y);
    ctx.lineTo(h1.x, h1.y);
    ctx.stroke();
  }
  // posts and lintel
  doorPosts(ctx, axis, at, i, tint);
  const l0 = P(i, PARTITION_H), l1 = P(i + 1, PARTITION_H);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(l0.x, l0.y);
  ctx.lineTo(l1.x, l1.y);
  ctx.stroke();
}

// ---------------------------------------------------------------------------------------------
// Furniture

const DARK: BoxColors = { top: "#3A4458", left: "#2B3343", right: "#232A38" };

function legs(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, h: number) {
  const c = { top: "#9AA4B5", left: "#8A94A6", right: "#7B8597" };
  const s = 0.05;
  for (const [lx, ly] of [
    [x + 0.04, y + 0.04],
    [x + w - 0.04 - s, y + 0.04],
    [x + 0.04, y + d - 0.04 - s],
    [x + w - 0.04 - s, y + d - 0.04 - s],
  ]) {
    box(ctx, lx, ly, 0, s, s, h, c);
  }
}

const MZ = 0.68; // desk surface height

function flat(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, z: number, fill: string) {
  poly(ctx, [iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)], fill);
}

type ScreenKind = "code" | "text" | "chart" | "canvas";
const SCREEN: Partial<Record<string, ScreenKind>> = {
  omar: "code", ravi: "code", hana: "text", leo: "text", elena: "text", grace: "text", chloe: "text", jason: "text", sofia: "chart", kenji: "canvas", pablo: "canvas",
  lucia: "text", lukas: "chart", amara: "text", diego: "text", yuna: "canvas", ingrid: "text", viktor: "code",
  clara: "text", henrik: "chart", aiko: "canvas", mateo: "code", felix: "code", priya: "chart", zoe: "code", kofi: "code", bruno: "code", ada: "code",
  marcus: "chart", sienna: "canvas", hugo: "text", freya: "canvas", rafael: "chart", oscar: "text", camille: "text", jonas: "chart",
  owen: "chart", margot: "text", arjun: "chart", elif: "text", sven: "chart", beatriz: "text",
  dante: "canvas", hazel: "text", soren: "canvas", valentina: "canvas", kwame: "chart",
  nadia: "code", felipe: "chart", ines: "chart", tobias: "code", mei: "text",
};
const CODE_COLORS = ["#C792EA", "#82AAFF", "#C3E88D", "#FFCB6B", "#F78C6C", "#89DDFF"];

/** Moving content on a screen that faces the viewer, while its owner is working. */
function screenContent(ctx: CanvasRenderingContext2D, kind: ScreenKind, x0: number, x1: number, y: number, z0: number, z1: number, t: number, seed: number) {
  const W = x1 - x0;
  const H = z1 - z0;
  const pt = (u: number, v: number) => iso(x0 + u * W, y + 0.002, z1 - v * H);
  const bar = (u: number, v: number, len: number, th: number, color: string) =>
    poly(ctx, [pt(u, v), pt(u + len, v), pt(u + len, v + th), pt(u, v + th)], color);
  if (kind === "code" || kind === "text") {
    // lines appear one by one and scroll up, like someone typing
    const rows = 6;
    const speed = kind === "code" ? 2.6 : 1.8;
    const scroll = (t * speed) % 1;
    const first = Math.floor(t * speed);
    for (let i = 0; i < rows; i++) {
      const n = first + i;
      const h = Math.abs(Math.sin(n * 12.9898 + seed) * 43758.5453) % 1;
      const indent = kind === "code" ? (Math.floor(h * 3) * 0.08) : 0;
      let len = 0.25 + h * 0.6 - indent;
      if (i === rows - 1) len *= Math.min(1, scroll * 1.4); // the line being typed
      const v = 0.08 + (i - scroll) * (0.84 / rows);
      if (v < 0.04 || len <= 0.02) continue;
      bar(0.06 + indent, v, Math.min(0.88 - indent, len), 0.07, kind === "code" ? CODE_COLORS[(n + Math.floor(seed)) % CODE_COLORS.length] : "rgba(255,255,255,0.85)");
    }
    // blinking cursor
    if (Math.sin(t * 8) > 0) bar(0.06, 0.08 + (rows - 1 - scroll) * (0.84 / rows), 0.03, 0.08, "#FFFFFF");
  } else if (kind === "chart") {
    for (let i = 0; i < 5; i++) {
      const h = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.7 + seed));
      bar(0.1 + i * 0.17, 0.92 - h, 0.11, h, i % 2 ? "#FFB020" : "#34D399");
    }
  } else {
    // a sketch being drawn
    const k = (t * 0.35 + seed) % 1;
    ctx.strokeStyle = "#FDE68A";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    const steps = Math.max(2, Math.floor(k * 24));
    for (let i = 0; i <= steps; i++) {
      const u = 0.1 + (i / 24) * 0.8;
      const v = 0.5 + Math.sin(i * 0.9 + seed) * 0.25;
      const p = pt(u, v);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
}

/** A monitor of width `w` starting at mx. Screen faces the sitter. */
function monitorAt(ctx: CanvasRenderingContext2D, f: Furniture, mx: number, w: number, glow: number, t = 0) {
  const screenOn = glow > 0;
  const screenColor = screenOn ? `rgba(${120 + 40 * glow},${175 + 30 * glow},255,1)` : "#5B6B85";
  const stand = mx + w / 2 - 0.03;
  if (f.seatSide === "+y") {
    const my = f.y + 0.28;
    box(ctx, stand, my + 0.02, MZ, 0.06, 0.06, 0.12, DARK);
    box(ctx, mx, my, MZ + 0.1, w, 0.06, 0.36, { top: "#2B3343", left: "#2B3343", right: "#1E2533" });
    poly(ctx, [iso(mx + 0.03, my + 0.061, MZ + 0.13), iso(mx + w - 0.03, my + 0.061, MZ + 0.13), iso(mx + w - 0.03, my + 0.061, MZ + 0.43), iso(mx + 0.03, my + 0.061, MZ + 0.43)], screenColor);
    const kind = f.owner ? SCREEN[f.owner] : undefined;
    if (glow > 0.6 && kind) {
      poly(ctx, [iso(mx + 0.05, my + 0.062, MZ + 0.15), iso(mx + w - 0.05, my + 0.062, MZ + 0.15), iso(mx + w - 0.05, my + 0.062, MZ + 0.41), iso(mx + 0.05, my + 0.062, MZ + 0.41)], kind === "code" ? "#1E2433" : "rgba(30,64,175,0.55)");
      screenContent(ctx, kind, mx + 0.05, mx + w - 0.05, my + 0.062, MZ + 0.15, MZ + 0.41, t, mx * 7.3);
    }
  } else {
    const my = f.y + 0.62;
    box(ctx, stand, my - 0.02, MZ, 0.06, 0.06, 0.12, DARK);
    box(ctx, mx, my, MZ + 0.1, w, 0.07, 0.36, { top: "#2B3343", left: "#3A4458", right: "#2B3343" });
    if (screenOn) {
      const p = iso(mx + w / 2, my, MZ + 0.5);
      const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 22);
      g.addColorStop(0, `rgba(150,195,255,${0.35 * glow})`);
      g.addColorStop(1, "rgba(150,195,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(p.x - 24, p.y - 24, 48, 48);
    }
  }
}

function laptop(ctx: CanvasRenderingContext2D, f: Furniture, glow: number) {
  const back = f.seatSide === "+y";
  const ly = back ? f.y + 0.34 : f.y + 0.3;
  box(ctx, f.x + 0.28, ly, MZ, 0.44, 0.3, 0.025, { top: "#CBD5E1", left: "#94A3B8", right: "#7C8BA1" });
  const sy = back ? ly : ly + 0.3;
  box(ctx, f.x + 0.28, sy - (back ? 0 : 0.03), MZ + 0.025, 0.44, 0.03, 0.27, { top: "#CBD5E1", left: back ? `rgba(${120 + 40 * glow},${175 + 30 * glow},255,1)` : "#E2E8F0", right: "#94A3B8" });
  if (!back) {
    const p = iso(f.x + 0.5, sy + 0.03, MZ + 0.16);
    ctx.fillStyle = "#94A3B8";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function keyPresses(ctx: CanvasRenderingContext2D, x: number, ky: number, w: number, z: number, t: number) {
  // two or three keys flash at a time, moving around like real typing
  for (let i = 0; i < 3; i++) {
    const n = Math.floor(t * 9 + i * 3.3);
    const h = Math.abs(Math.sin(n * 78.233 + i) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(n * 12.989 + i * 5) * 9631.17) % 1;
    flat(ctx, x + 0.02 + h * (w - 0.1), ky + 0.025 + h2 * 0.08, 0.06, 0.04, z, "rgba(255,255,255,0.95)");
  }
}

function keyboardAt(ctx: CanvasRenderingContext2D, f: Furniture, kind: DeskStyle["keyboard"], t: number, typing = false) {
  const ky = f.seatSide === "+y" ? f.y + 0.62 : f.y + 0.22;
  if (kind === "rgb") {
    box(ctx, f.x + 0.26, ky, MZ, 0.48, 0.16, 0.03, { top: "#111827", left: "#0B1220", right: "#0B1220" });
    const hue = (t * 60) % 360;
    for (let i = 0; i < 4; i++) flat(ctx, f.x + 0.29 + i * 0.11, ky + 0.03, 0.1, 0.1, MZ + 0.031, `hsl(${(hue + i * 50) % 360} 90% 60%)`);
    if (typing) keyPresses(ctx, f.x + 0.26, ky, 0.48, MZ + 0.032, t);
    return;
  }
  const w = kind === "compact" ? 0.34 : 0.42;
  const x = kind === "compact" ? f.x + 0.1 : f.x + 0.29;
  box(ctx, x, ky, MZ, w, 0.14, 0.02, { top: "#E8ECF2", left: "#C9D0DB", right: "#BCC4D0" });
  if (typing) {
    // key rows, and the keys being pressed
    for (let r = 0; r < 3; r++) flat(ctx, x + 0.03, ky + 0.025 + r * 0.035, w - 0.06, 0.012, MZ + 0.021, "rgba(100,116,139,0.35)");
    keyPresses(ctx, x, ky, w, MZ + 0.022, t);
  }
}

function drawingTablet(ctx: CanvasRenderingContext2D, f: Furniture, glow: number, t = 0) {
  const ty = f.seatSide === "+y" ? f.y + 0.5 : f.y + 0.3;
  const tx = f.x + 0.56;
  box(ctx, tx, ty, MZ, 0.38, 0.28, 0.025, { top: "#1F2937", left: "#111827", right: "#0B1220" });
  flat(ctx, tx + 0.04, ty + 0.04, 0.3, 0.2, MZ + 0.026, glow > 0.5 ? `rgba(255,176,32,${0.35 + 0.25 * glow})` : "#374151");
  if (glow > 0.6) {
    const k = (t * 0.4) % 1;
    ctx.strokeStyle = ["#2F5BEA", "#E11D48", "#14B8A6"][Math.floor(t * 0.4) % 3];
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i <= Math.floor(k * 16); i++) {
      const p = iso(tx + 0.07 + (i / 16) * 0.24, ty + 0.14 + Math.sin(i * 0.8 + Math.floor(t * 0.4)) * 0.05, MZ + 0.027);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  const s0 = iso(tx + 0.1, ty + 0.12, MZ + 0.04);
  const s1 = iso(tx + 0.3, ty + 0.2, MZ + 0.04);
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y);
  ctx.lineTo(s1.x, s1.y);
  ctx.stroke();
  ctx.lineCap = "butt";
}

function slotXY(f: Furniture, slot: Slot) {
  const backV = f.seatSide === "+y" ? 0.2 : 0.7;
  const frontV = f.seatSide === "+y" ? 0.66 : 0.24;
  return { x: f.x + (slot.endsWith("Left") ? 0.14 : 0.86), y: f.y + (slot.startsWith("back") ? backV : frontV) };
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, z: number, r: number, fill: string) {
  const p = iso(x, y, z);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Small personal items on a desk, centred at (x, y) on the desk surface. */
function deskProp(ctx: CanvasRenderingContext2D, kind: DeskProp, x: number, y: number, accent: string) {
  const z = MZ;
  switch (kind) {
    case "books":
      ["#B91C1C", "#1D4ED8", "#15803D"].forEach((c, i) => box(ctx, x - 0.11 + i * 0.01, y - 0.08, z + i * 0.05, 0.2, 0.15, 0.05, { top: shade(c, 0.25), left: c, right: shade(c, -0.15) }));
      return;
    case "globe":
      box(ctx, x - 0.04, y - 0.04, z, 0.08, 0.08, 0.04, DARK);
      circle(ctx, x, y, z + 0.17, 5.5, "#38BDF8");
      circle(ctx, x - 0.02, y, z + 0.19, 2.6, "#22C55E");
      return;
    case "notebook":
      box(ctx, x - 0.1, y - 0.07, z, 0.2, 0.14, 0.015, { top: "#FFFFFF", left: "#E2E8F0", right: "#CBD5E1" });
      flat(ctx, x - 0.1, y - 0.07, 0.025, 0.14, z + 0.016, accent);
      return;
    case "bigMug":
      box(ctx, x - 0.06, y - 0.06, z, 0.12, 0.12, 0.16, { top: "#4B2E1E", left: accent, right: shade(accent, -0.15) });
      return;
    case "mug":
      box(ctx, x - 0.045, y - 0.045, z, 0.09, 0.09, 0.1, { top: "#4B2E1E", left: accent, right: shade(accent, -0.15) });
      return;
    case "tea":
      flat(ctx, x - 0.07, y - 0.07, 0.14, 0.14, z + 0.005, "#F1F5F9");
      box(ctx, x - 0.04, y - 0.04, z + 0.01, 0.08, 0.08, 0.06, { top: "#C2A36B", left: "#FFFFFF", right: "#E2E8F0" });
      return;
    case "plant":
    case "cactus":
      box(ctx, x - 0.05, y - 0.05, z, 0.1, 0.1, 0.08, { top: "#7C5A43", left: "#E9E4DB", right: "#D8D1C5" });
      if (kind === "cactus") {
        const p = iso(x, y, z + 0.08);
        ctx.fillStyle = "#16A34A";
        ctx.beginPath();
        ctx.roundRect(p.x - 2.5, p.y - 11, 5, 11, 2.5);
        ctx.roundRect(p.x + 1.5, p.y - 7, 3.5, 3, 1.5);
        ctx.fill();
      } else {
        circle(ctx, x - 0.02, y, z + 0.16, 4.5, "#2F8F5B");
        circle(ctx, x + 0.03, y + 0.01, z + 0.2, 3.8, "#3FA66B");
      }
      return;
    case "penCup": {
      box(ctx, x - 0.04, y - 0.04, z, 0.08, 0.08, 0.1, { top: "#334155", left: "#475569", right: "#334155" });
      const p = iso(x, y, z + 0.1);
      ["#EF4444", "#2F5BEA", "#FFB020"].forEach((c, i) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x - 1.5 + i * 1.5, p.y);
        ctx.lineTo(p.x - 3 + i * 3, p.y - 7);
        ctx.stroke();
      });
      return;
    }
    case "calculator":
      box(ctx, x - 0.06, y - 0.08, z, 0.12, 0.16, 0.02, { top: "#374151", left: "#1F2937", right: "#111827" });
      flat(ctx, x - 0.045, y - 0.065, 0.09, 0.04, z + 0.021, "#A7F3D0");
      return;
    case "chart":
      flat(ctx, x - 0.11, y - 0.08, 0.22, 0.16, z + 0.004, "#FFFFFF");
      [0.04, 0.07, 0.1, 0.06].forEach((h, i) => flat(ctx, x - 0.08 + i * 0.045, y + 0.05 - h, 0.03, h, z + 0.006, i === 2 ? "#2F5BEA" : "#93C5FD"));
      return;
    case "swatches":
      ["#EF4444", "#FFB020", "#22C55E", "#2F5BEA", "#A855F7"].forEach((c, i) => flat(ctx, x - 0.1 + i * 0.04, y - 0.07 + i * 0.01, 0.05, 0.12, z + 0.004 + i * 0.002, c));
      return;
    case "figurine":
      box(ctx, x - 0.035, y - 0.035, z, 0.07, 0.07, 0.03, DARK);
      circle(ctx, x, y, z + 0.09, 3.2, "#F97316");
      circle(ctx, x, y, z + 0.17, 2.8, "#FDE68A");
      return;
    case "sketchbook":
      box(ctx, x - 0.11, y - 0.08, z, 0.22, 0.16, 0.015, { top: "#1F2937", left: "#111827", right: "#0B1220" });
      flat(ctx, x - 0.08, y - 0.05, 0.16, 0.1, z + 0.016, "#F5F0E6");
      return;
    case "brushes": {
      box(ctx, x - 0.045, y - 0.045, z, 0.09, 0.09, 0.11, { top: "#94A3B8", left: "#CBD5E1", right: "#94A3B8" });
      const p = iso(x, y, z + 0.11);
      ["#EF4444", "#2F5BEA", "#22C55E", "#FFB020"].forEach((c, i) => {
        ctx.strokeStyle = "#8B5E3C";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x - 2 + i * 1.3, p.y);
        ctx.lineTo(p.x - 4 + i * 2.6, p.y - 8);
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(p.x - 4 + i * 2.6, p.y - 8.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      });
      return;
    }
    case "duck":
      circle(ctx, x, y, z + 0.05, 4, "#FACC15");
      circle(ctx, x + 0.03, y - 0.03, z + 0.13, 2.8, "#FACC15");
      circle(ctx, x + 0.06, y - 0.06, z + 0.13, 1.2, "#F97316");
      return;
    case "energy":
      box(ctx, x - 0.035, y - 0.035, z, 0.07, 0.07, 0.17, { top: "#A3E635", left: "#111827", right: "#0B1220" });
      return;
    case "phone":
      box(ctx, x - 0.05, y - 0.08, z, 0.1, 0.16, 0.012, { top: "#111827", left: "#0B1220", right: "#0B1220" });
      flat(ctx, x - 0.04, y - 0.07, 0.08, 0.14, z + 0.013, "#F9A8D4");
      return;
    case "flowers":
      box(ctx, x - 0.04, y - 0.04, z, 0.08, 0.08, 0.12, { top: "#BAE6FD", left: "#E0F2FE", right: "#BAE6FD" });
      circle(ctx, x - 0.03, y, z + 0.24, 2.6, "#F472B6");
      circle(ctx, x + 0.03, y - 0.02, z + 0.26, 2.6, "#FB7185");
      circle(ctx, x, y + 0.02, z + 0.29, 2.6, "#FDE047");
      return;
    case "flags": {
      [["#DC2626", "#FFFFFF"], ["#1D4ED8", "#FFFFFF"], ["#FFFFFF", "#DC2626"]].forEach(([a, b], i) => {
        const p = iso(x - 0.06 + i * 0.06, y, z);
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x, p.y - 12);
        ctx.stroke();
        ctx.fillStyle = a;
        ctx.fillRect(p.x, p.y - 12, 6, 2);
        ctx.fillStyle = b;
        ctx.fillRect(p.x, p.y - 10, 6, 2);
      });
      return;
    }
    case "clock":
      box(ctx, x - 0.05, y - 0.03, z, 0.1, 0.06, 0.1, { top: "#E2E8F0", left: "#F8FAFC", right: "#CBD5E1" });
      circle(ctx, x, y + 0.03, z + 0.05, 2.4, "#1F2937");
      return;
    case "photo":
      box(ctx, x - 0.06, y - 0.02, z, 0.12, 0.03, 0.13, { top: "#8B5E3C", left: "#FDE68A", right: "#8B5E3C" });
      return;
  }
}

function deskSplats(ctx: CanvasRenderingContext2D, f: Furniture) {
  const spots: [number, number, string][] = [
    [0.15, 0.35, "#EF4444"],
    [0.72, 0.18, "#2F5BEA"],
    [0.4, 0.8, "#FFB020"],
    [0.85, 0.75, "#22C55E"],
    [0.25, 0.6, "#A855F7"],
  ];
  for (const [u, v, c] of spots) {
    const p = iso(f.x + u, f.y + v, MZ + 0.003);
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 3, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/** A desk turned sideways: the sitter is on the -x or +x side and faces along x. */
function sideDesk(ctx: CanvasRenderingContext2D, f: Furniture, style: DeskStyle, glow: number, t: number, accent: string) {
  const west = f.seatSide === "-x"; // sitter on the west side, facing +x (towards the viewer's right)
  const mx = west ? f.x + 0.64 : f.x + 0.29;
  const items: { k: number; draw: () => void }[] = [];
  items.push({
    k: mx + 0.04 + f.y + 0.5,
    draw: () => {
      box(ctx, mx + 0.01, f.y + 0.47, MZ, 0.06, 0.06, 0.12, DARK);
      box(ctx, mx, f.y + 0.2, MZ + 0.1, 0.07, 0.6, 0.36, { top: "#2B3343", left: "#3A4458", right: "#2B3343" });
      if (!west) {
        const on = glow > 0;
        poly(ctx, [iso(mx + 0.071, f.y + 0.23, MZ + 0.13), iso(mx + 0.071, f.y + 0.77, MZ + 0.13), iso(mx + 0.071, f.y + 0.77, MZ + 0.43), iso(mx + 0.071, f.y + 0.23, MZ + 0.43)], on ? `rgba(${120 + 40 * glow},${175 + 30 * glow},255,1)` : "#5B6B85");
      } else if (glow > 0) {
        // the screen faces the sitter: we only see its glow
        const p = iso(mx - 0.02, f.y + 0.5, MZ + 0.5);
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 22);
        g.addColorStop(0, `rgba(150,195,255,${0.35 * glow})`);
        g.addColorStop(1, "rgba(150,195,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(p.x - 24, p.y - 24, 48, 48);
      }
    },
  });
  const kx = west ? f.x + 0.22 : f.x + 0.64;
  items.push({
    k: kx + 0.07 + f.y + 0.5,
    draw: () => {
      box(ctx, kx, f.y + 0.29, MZ, 0.14, 0.42, 0.02, { top: "#E8ECF2", left: "#C9D0DB", right: "#BCC4D0" });
      if (glow > 0.6) {
        for (let i = 0; i < 3; i++) {
          const n = Math.floor(t * 9 + i * 3.3);
          const h = Math.abs(Math.sin(n * 78.233 + i) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin(n * 12.989 + i * 5) * 9631.17) % 1;
          flat(ctx, kx + 0.02 + h2 * 0.08, f.y + 0.31 + h * 0.32, 0.04, 0.06, MZ + 0.022, "rgba(255,255,255,0.95)");
        }
      }
    },
  });
  const back = west ? 0.82 : 0.18;
  const front = west ? 0.34 : 0.66;
  for (const [slot, prop] of Object.entries(style.props) as [Slot, DeskProp][]) {
    const x = f.x + (slot.startsWith("back") ? back : front);
    const y = f.y + (slot.endsWith("Left") ? 0.16 : 0.84);
    items.push({ k: x + y, draw: () => deskProp(ctx, prop, x, y, accent) });
  }
  items.sort((a, b) => a.k - b.k);
  for (const it of items) it.draw();
}

/** A personal desk: top colour, monitors/laptop, keyboard and props, depth-sorted on the surface. */
// ---- visitors' own desks (App Studio's free desk ends) ------------------------------------------------
let claimedDesks = new Set<string>();
/** The desk ends visitors claimed ("x,y"): they lose the shared clutter. */
export function setClaimedDesks(keys: string[]) {
  claimedDesks = new Set(keys);
}

/** A visitor's desk: the thing they picked, their pinned work on a little stand, and a name tag above. */
export function drawVisitorDesk(
  ctx: CanvasRenderingContext2D,
  f: { x: number; y: number; seatSide: string },
  d: { name: string; thing: string; color: string; pin?: { kind: string } },
  t: number,
  mine: boolean,
) {
  deskProp(ctx, d.thing as DeskProp, f.x + 0.28, f.y + 0.5, d.color);
  if (d.pin) {
    // the pinned work on a small stand, facing the room
    const x = f.x + 0.66, y = f.y + 0.5;
    box(ctx, x - 0.15, y - 0.03, MZ, 0.3, 0.05, 0.32, { top: shade(d.color, -0.25), left: d.color, right: shade(d.color, -0.2) });
    const fy = y + 0.022;
    poly(ctx, [iso(x - 0.11, fy, MZ + 0.05), iso(x + 0.11, fy, MZ + 0.05), iso(x + 0.11, fy, MZ + 0.28), iso(x - 0.11, fy, MZ + 0.28)], "#FFFFFF");
    const band = d.pin.kind === "game" ? "#7C3AED" : d.pin.kind === "poster" ? "#F59E0B" : d.pin.kind === "app" ? "#0EA5E9" : d.pin.kind === "website" ? "#22C55E" : "#94A3B8";
    poly(ctx, [iso(x - 0.08, fy, MZ + 0.15), iso(x + 0.08, fy, MZ + 0.15), iso(x + 0.08, fy, MZ + 0.25), iso(x - 0.08, fy, MZ + 0.25)], band);
    poly(ctx, [iso(x - 0.08, fy, MZ + 0.08), iso(x + 0.04, fy, MZ + 0.08), iso(x + 0.04, fy, MZ + 0.11), iso(x - 0.08, fy, MZ + 0.11)], "#CBD5E1");
  }
  // the name tag, floating over the desk (a gentle bob)
  const p = iso(f.x + 0.5, f.y + 0.5, 1.32);
  const label = d.name.length > 16 ? `${d.name.slice(0, 15)}…` : d.name;
  ctx.save();
  ctx.font = "700 6.4px Inter, sans-serif";
  const w = ctx.measureText(label).width + (mine ? 15 : 9);
  const yy = p.y + Math.sin(t * 1.6 + f.x) * 0.8;
  ctx.fillStyle = "rgba(15,23,42,0.18)";
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, yy - 5 + 1.2, w, 10, 5);
  ctx.fill();
  ctx.fillStyle = d.color;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, yy - 5, w, 10, 5);
  ctx.fill();
  // the little pointer down to the desk
  ctx.beginPath();
  ctx.moveTo(p.x - 2.2, yy + 4.6);
  ctx.lineTo(p.x + 2.2, yy + 4.6);
  ctx.lineTo(p.x, yy + 7.4);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, p.x + (mine ? 3 : 0), yy + 0.3);
  if (mine) {
    ctx.fillStyle = "#FDE68A";
    ctx.beginPath();
    ctx.arc(p.x - w / 2 + 5.2, yy, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function personalDesk(ctx: CanvasRenderingContext2D, f: Furniture, glow: number, t: number) {
  const style: DeskStyle = (f.owner && PERSONAS[f.owner]?.desk) || { top: "#FFFFFF", monitors: 1, keyboard: "normal", props: {} };
  const accent = f.owner ? TEAM_BY_ID[f.owner].shirt : "#FFB020";
  if (f.joined) {
    // part of a shared desk: the top runs edge to edge, so the pieces look like one table
    box(ctx, f.x + 0.06, f.y + 0.06, 0, 0.88, 0.88, 0.62, { top: "#5B4636", left: "#6B5442", right: "#57412F" });
    box(ctx, f.x, f.y, 0.62, 1, 1, 0.06, { top: "#D9C3A0", left: "#BFA683", right: "#A88F6E" });
    // a thin centre line where the two sides meet
    if (f.seatSide === "-y") flat(ctx, f.x, f.y + 0.985, 1, 0.03, MZ + 0.001, "rgba(91,70,54,0.35)");
    if (!f.owner) {
      // a desk end a visitor claimed: their own things are drawn by the scene (drawVisitorDesk)
      if (claimedDesks.has(`${f.x},${f.y}`)) return;
      // the shared middle of the table: a plant, papers and coffee
      const v = (Math.round(f.x) + (f.seatSide === "-y" ? 0 : 1)) % 2;
      if (f.seatSide === "-y") deskProp(ctx, v ? "plant" : "books", f.x + 0.5, f.y + 0.55, "#FFB020");
      else {
        deskProp(ctx, v ? "notebook" : "mug", f.x + 0.35, f.y + 0.45, "#2F5BEA");
        deskProp(ctx, v ? "mug" : "notebook", f.x + 0.7, f.y + 0.6, "#EC4899");
      }
      return;
    }
  } else if (f.kind === "podDesk") {
    // a round pod desk on one pedestal (floor 3)
    const c0 = iso(f.x + 0.5, f.y + 0.5, 0), c1 = iso(f.x + 0.5, f.y + 0.5, 0.62), c2 = iso(f.x + 0.5, f.y + 0.5, 0.68);
    ctx.fillStyle = "rgba(15,23,42,0.14)";
    ctx.beginPath();
    ctx.ellipse(c0.x, c0.y, 15, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    box(ctx, f.x + 0.44, f.y + 0.44, 0, 0.12, 0.12, 0.62, { top: "#CBD5E1", left: "#E2E8F0", right: "#CBD5E1" });
    ctx.fillStyle = shade(style.top, -0.16);
    ctx.beginPath();
    ctx.ellipse(c1.x, c1.y, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(c1.x - 24, c2.y, 48, c1.y - c2.y);
    ctx.fillStyle = style.top;
    ctx.strokeStyle = "rgba(15,23,42,0.1)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(c2.x, c2.y, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    legs(ctx, f.x + 0.06, f.y + 0.1, 0.88, 0.8, 0.62);
    box(ctx, f.x + 0.04, f.y + 0.08, 0.62, 0.92, 0.84, 0.06, { top: style.top, left: shade(style.top, -0.1), right: shade(style.top, -0.18), stroke: "rgba(15,23,42,0.08)" });
  }
  if (style.splats) deskSplats(ctx, f);
  if (f.seatSide === "-x" || f.seatSide === "+x") return sideDesk(ctx, f, style, glow, t, accent);

  const items: { k: number; draw: () => void }[] = [];
  const monV = f.seatSide === "+y" ? 0.3 : 0.64;
  if (style.laptop) items.push({ k: f.x + 0.5 + f.y + 0.45, draw: () => laptop(ctx, f, glow) });
  else if (style.monitors === 2) {
    items.push({ k: f.x + 0.27 + f.y + monV, draw: () => monitorAt(ctx, f, f.x + 0.05, 0.43, glow, t) });
    items.push({ k: f.x + 0.73 + f.y + monV, draw: () => monitorAt(ctx, f, f.x + 0.52, 0.43, glow, t + 0.37) });
  } else {
    const mx = style.tablet ? f.x + 0.06 : f.x + 0.22;
    items.push({ k: mx + 0.28 + f.y + monV, draw: () => monitorAt(ctx, f, mx, 0.56, glow, t) });
  }
  if (!style.laptop) {
    const kv = f.seatSide === "+y" ? 0.69 : 0.29;
    items.push({ k: f.x + 0.5 + f.y + kv, draw: () => keyboardAt(ctx, f, style.keyboard, t, glow > 0.6 && f.owner !== "pablo") });
  }
  if (style.tablet) items.push({ k: f.x + 0.75 + f.y + (f.seatSide === "+y" ? 0.64 : 0.44), draw: () => drawingTablet(ctx, f, glow, t) });
  for (const [slot, prop] of Object.entries(style.props) as [Slot, DeskProp][]) {
    const p = slotXY(f, slot);
    items.push({ k: p.x + p.y, draw: () => deskProp(ctx, prop, p.x, p.y, accent) });
  }
  items.sort((a, b) => a.k - b.k);
  for (const it of items) it.draw();
}

export function drawFurniture(ctx: CanvasRenderingContext2D, f: Furniture, glow = 0, t = 0) {
  switch (f.kind) {
    case "desk":
    case "podDesk":
      personalDesk(ctx, f, glow, t);
      return;
    case "ringLight": {
      // a ring light on a tripod
      const rx = f.x + 0.5, ry = f.y + 0.5;
      for (const [dx, dy] of [[-0.2, 0.15], [0.2, 0.15], [0, -0.2]]) poly(ctx, [iso(rx, ry, 1.0), iso(rx + dx, ry + dy, 0), iso(rx + dx + 0.03, ry + dy, 0)], undefined, "#94A3B8", 1.5);
      box(ctx, rx - 0.015, ry - 0.015, 0.9, 0.03, 0.03, 0.75, { top: "#CBD5E1", left: "#94A3B8", right: "#94A3B8" });
      const c = iso(rx, ry, 1.85);
      ctx.save();
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = "#FFF7E0";
      ctx.shadowColor = "rgba(255,240,190,0.95)";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 8, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      box(ctx, rx - 0.04, ry - 0.02, 1.72, 0.08, 0.04, 0.14, DARK); // the phone in the middle
      return;
    }
    case "bobaBar": {
      // a pastel counter with the tea dispensers, cups of boba and a little menu
      box(ctx, f.x + 0.05, f.y + 0.1, 0, f.w - 0.1, 0.8, 0.8, { top: "#FDF2F8", left: "#F8C9B0", right: "#EFB79B" });
      box(ctx, f.x + 0.02, f.y + 0.06, 0.8, f.w - 0.04, 0.88, 0.05, { top: "#FFFDF9", left: "#E7DCCF", right: "#D9CDBF" });
      ["#C4B5FD", "#A7F3D0", "#FDE68A"].forEach((col, i) => {
        box(ctx, f.x + 0.18 + i * 0.32, f.y + 0.2, 0.85, 0.22, 0.22, 0.42, { top: "#F1F5F9", left: col, right: shade(col, -0.1) });
      });
      for (const [cx, cy] of [[f.x + 1.35, f.y + 0.55], [f.x + 1.62, f.y + 0.4]]) {
        box(ctx, cx, cy, 0.85, 0.13, 0.13, 0.22, { top: "#F8FAFC", left: "#E9D5C2", right: "#DCC4AE" });
        circle(ctx, cx + 0.06, cy + 0.12, 0.88, 1.4, "#3B2A1E");
        poly(ctx, [iso(cx + 0.065, cy + 0.065, 1.07), iso(cx + 0.1, cy + 0.03, 1.27)], undefined, "#F472B6", 1.6);
      }
      // the menu card on the counter's front
      const m = iso(f.x + 0.9, f.y + 0.9, 0.5);
      ctx.fillStyle = "#2B2540";
      ctx.fillRect(m.x - 10, m.y - 8, 20, 14);
      ctx.fillStyle = "#F6E7A8";
      ctx.font = "700 5px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("BOBA", m.x, m.y + 1);
      ctx.textAlign = "start";
      return;
    }
    case "swingChair": {
      // a rattan egg chair hanging from the ceiling, with a mint cushion
      const top = iso(f.x + 0.5, f.y + 0.4, 2.25), hook = iso(f.x + 0.5, f.y + 0.4, 1.45);
      ctx.strokeStyle = "#7C5A43";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(hook.x, hook.y);
      ctx.stroke();
      const c = iso(f.x + 0.5, f.y + 0.45, 0.75);
      ctx.fillStyle = "#E9C98F";
      ctx.strokeStyle = "#B88A4A";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 6, 17, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.ellipse(c.x, c.y - 6, Math.abs(k) * 6 + 1, 22, 0, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(184,138,74,0.35)";
        ctx.stroke();
      }
      ctx.fillStyle = "#3B2A1E";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 2, 12, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#CBEBDD";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 6, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case "mushroomLamp": {
      // a peach mushroom lamp with a warm glow
      const g = iso(f.x + 0.5, f.y + 0.5, 1.0);
      const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, 34);
      grad.addColorStop(0, "rgba(255,214,170,0.5)");
      grad.addColorStop(1, "rgba(255,214,170,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(g.x - 34, g.y - 34, 68, 68);
      box(ctx, f.x + 0.42, f.y + 0.42, 0, 0.16, 0.16, 0.7, { top: "#FFFDF9", left: "#F1E9DC", right: "#E3D8C6" });
      const c = iso(f.x + 0.5, f.y + 0.5, 0.95);
      ctx.fillStyle = "#F8C9B0";
      ctx.strokeStyle = "#E3A98A";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 15, 11, 0, Math.PI, 0);
      ctx.lineTo(c.x + 15, c.y + 2);
      ctx.ellipse(c.x, c.y + 2, 15, 4, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      for (const [dx, dy, r] of [[-6, -5, 2.2], [4, -7, 1.8], [8, -2, 1.4]]) {
        ctx.fillStyle = "#FFFDF9";
        ctx.beginPath();
        ctx.arc(c.x + dx, c.y + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    case "vinylStand": {
      // a low record cabinet with a turntable and a crate of records
      box(ctx, f.x + 0.05, f.y + 0.15, 0, f.w - 0.1, 0.7, 0.55, { top: "#C49A6C", left: "#B08756", right: "#9A7447" });
      for (let i = 0; i < 6; i++) box(ctx, f.x + 0.15 + i * 0.12, f.y + 0.2, 0.1, 0.06, 0.6, 0.38, { top: ["#2B2540", "#C4B5FD", "#F8C9B0", "#A7F3D0", "#2B2540", "#FDE68A"][i], left: "#1F1A33", right: "#1F1A33" });
      box(ctx, f.x + 1.05, f.y + 0.25, 0.55, 0.7, 0.55, 0.08, { top: "#F1F5F9", left: "#CBD5E1", right: "#94A3B8" });
      const r = iso(f.x + 1.35, f.y + 0.52, 0.64);
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#F8C9B0";
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, 3.5, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case "consoleTable": {
      // a low media table under the gaming TV: two consoles and controllers
      box(ctx, f.x + 0.05, f.y + 0.2, 0, f.w - 0.1, 0.6, 0.45, { top: "#FFFDF9", left: "#E9E1F7", right: "#D9CCF5" });
      box(ctx, f.x + 0.4, f.y + 0.3, 0.45, 0.6, 0.35, 0.12, DARK);
      box(ctx, f.x + 1.3, f.y + 0.3, 0.45, 0.25, 0.35, 0.42, { top: "#F8FAFC", left: "#E2E8F0", right: "#CBD5E1" });
      for (const [cx, col] of [[f.x + 2.0, "#A7F3D0"], [f.x + 2.4, "#F8C9B0"]] as [number, string][]) box(ctx, cx, f.y + 0.4, 0.45, 0.22, 0.12, 0.05, { top: col, left: shade(col, -0.1), right: shade(col, -0.18) });
      return;
    }
    case "arcade": {
      // a retro arcade cabinet, screen glowing
      box(ctx, f.x + 0.15, f.y + 0.2, 0, 0.7, 0.65, 1.75, { top: "#2B2540", left: "#8B5CF6", right: "#6D48D7" });
      const s = [iso(f.x + 0.25, f.y + 0.85, 1.05), iso(f.x + 0.75, f.y + 0.85, 1.05), iso(f.x + 0.75, f.y + 0.85, 1.55), iso(f.x + 0.25, f.y + 0.85, 1.55)];
      poly(ctx, s, Math.floor(t * 2) % 2 ? "#22D3EE" : "#67E8F9");
      box(ctx, f.x + 0.15, f.y + 0.85, 0.8, 0.7, 0.22, 0.08, { top: "#1F1A33", left: "#2B2540", right: "#1F1A33" });
      circle(ctx, f.x + 0.35, f.y + 0.95, 0.9, 1.8, "#F472B6");
      circle(ctx, f.x + 0.6, f.y + 0.95, 0.9, 1.5, "#FDE68A");
      return;
    }
    case "bossDesk": {
      box(ctx, f.x + 0.05, f.y + 0.1, 0, f.w - 0.1, f.d - 0.2, 0.62, { top: "#8B5E3C", left: "#7A5134", right: "#6A452C" });
      box(ctx, f.x, f.y + 0.05, 0.62, f.w, f.d - 0.1, 0.07, { top: "#A0714C", left: "#8B5E3C", right: "#7A5134" });
      monitorAt(ctx, { ...f, x: f.x + 0.6, w: 1 }, f.x + 0.82, 0.56, glow);
      box(ctx, f.x + 0.2, f.y + 0.3, 0.69, 0.3, 0.22, 0.03, { top: "#F8FAFC", left: "#E2E8F0", right: "#CBD5E1" });
      deskProp(ctx, "photo", f.x + 0.18, f.y + 0.7, "#FFB020");
      // trophy (on Jason's side when he faces the door, otherwise at the back)
      const ty = f.seatSide === "+y" ? f.y + 0.62 : f.y + 0.28;
      box(ctx, f.x + 1.72, ty, 0.69, 0.12, 0.12, 0.04, DARK);
      box(ctx, f.x + 1.75, ty + 0.03, 0.73, 0.06, 0.06, 0.08, { top: "#FFD34D", left: "#FFB020", right: "#D18C0B" });
      circle(ctx, f.x + 1.78, ty + 0.06, 0.9, 4.2, "#FFB020");
      // name plate (a two-sided tent sign): its letters sit on the face we can see, in perspective
      {
        const px = f.seatSide === "+y" ? f.x + 1.34 : f.x + 0.68;
        const py = f.seatSide === "+y" ? f.y + 0.06 : f.y + 0.74;
        const w = 0.64;
        const h = 0.13;
        box(ctx, px, py, 0.69, w, 0.08, h, { top: "#334155", left: "#1E293B", right: "#0F172A" });
        const o = iso(px, py + 0.08, 0.69 + h); // top-left corner of the front (+y) face
        ctx.save();
        ctx.transform(1, 0.5, 0, 1, o.x, o.y); // x runs along the desk edge, y straight down
        const fw = w * 32;
        const fh = h * 40;
        ctx.fillStyle = "#D18C0B";
        ctx.fillRect(0.6, 0.6, fw - 1.2, 0.35);
        ctx.fillRect(0.6, fh - 0.95, fw - 1.2, 0.35);
        ctx.fillStyle = "#FFC94D";
        ctx.font = "800 3.6px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("JASON", fw / 2, fh / 2 + 0.2);
        ctx.restore();
        ctx.textAlign = "start";
        ctx.textBaseline = "alphabetic";
      }
      return;
    }
    case "meetingTable": {
      legs(ctx, f.x + 0.2, f.y + 0.2, f.w - 0.4, f.d - 0.4, 0.6);
      box(ctx, f.x + 0.1, f.y + 0.1, 0.6, f.w - 0.2, f.d - 0.2, 0.07, { top: "#F8F4EC", left: "#E4DCCD", right: "#D5CBB9" });
      for (let i = 0; i < 3; i++) box(ctx, f.x + 0.6 + i * 0.9, f.y + 0.8, 0.67, 0.25, 0.18, 0.02, { top: "#FFFFFF", left: "#E2E8F0", right: "#CBD5E1" });
      return;
    }
    case "sofa": {
      // floor 3's sofa is lavender
      const base = f.y >= FLOOR5_Y ? "#9A4A2E" : f.y >= FLOOR4_Y ? "#475F8F" : f.y >= FLOOR3_Y ? "#B9A7F0" : "#5B7FD6";
      // an L-shaped sofa's back run leaves out the right arm and runs on into its corner seat
      const open = f.arms === "left";
      const w = open ? f.w - 0.05 : f.w - 0.1;
      // turned round ("-y"), everything is mirrored front to back: the back on the south side
      const yy = (off: number, d: number) => f.y + (f.faces === "-y" ? 1 - off - d : off);
      const back = () => box(ctx, f.x + 0.05, yy(0.05, 0.22), 0.32, w, 0.22, 0.42, tone(shade(base, -0.05)));
      if (f.faces !== "-y") back();
      box(ctx, f.x + 0.05, yy(0.15, 0.8), 0, w, 0.8, 0.32, tone(base));
      box(ctx, f.x + 0.05, yy(0.15, 0.8), 0.32, 0.2, 0.8, 0.22, tone(shade(base, -0.08)));
      if (!open) box(ctx, f.x + f.w - 0.25, yy(0.15, 0.8), 0.32, 0.2, 0.8, 0.22, tone(shade(base, -0.08)));
      for (let i = 0; i < f.w; i++) box(ctx, f.x + 0.3 + i * 0.95, yy(0.35, 0.5), 0.32, 0.55, 0.5, 0.06, tone(shade(base, 0.08)));
      if (f.faces === "-y") back();
      return;
    }
    case "sofaCorner": {
      // the corner of an L: backs on the north and east sides, no arms
      const base = "#5B7FD6";
      box(ctx, f.x, f.y + 0.15, 0, 0.75, 0.85, 0.32, tone(base));
      box(ctx, f.x, f.y + 0.05, 0.32, 0.95, 0.22, 0.42, tone(shade(base, -0.05)));
      box(ctx, f.x + 0.73, f.y + 0.05, 0.32, 0.22, 0.95, 0.42, tone(shade(base, -0.05)));
      box(ctx, f.x + 0.1, f.y + 0.35, 0.32, 0.55, 0.5, 0.06, tone(shade(base, 0.08)));
      return;
    }
    case "sofaSide": {
      // the east run of an L: it runs along y, its back on the east side, an arm at the far end
      const base = "#5B7FD6";
      box(ctx, f.x + 0.05, f.y, 0, 0.7, f.d - 0.05, 0.32, tone(base));
      box(ctx, f.x + 0.73, f.y, 0.32, 0.22, f.d - 0.05, 0.42, tone(shade(base, -0.05)));
      box(ctx, f.x + 0.05, f.y + f.d - 0.25, 0.32, 0.7, 0.2, 0.22, tone(shade(base, -0.08)));
      for (let i = 0; i < f.d; i++) box(ctx, f.x + 0.12, f.y + 0.2 + i * 0.95, 0.32, 0.5, 0.55, 0.06, tone(shade(base, 0.08)));
      return;
    }
    case "coffeeTable": {
      legs(ctx, f.x + 0.4, f.y + 0.25, f.w - 0.8, 0.5, 0.3);
      box(ctx, f.x + 0.35, f.y + 0.2, 0.3, f.w - 0.7, 0.6, 0.05, { top: "#D6B48A", left: "#C29D72", right: "#AD8A61" });
      box(ctx, f.x + 1.2, f.y + 0.4, 0.35, 0.12, 0.12, 0.12, { top: "#FFFFFF", left: "#E2E8F0", right: "#CBD5E1" });
      return;
    }
    case "coffeeBar": {
      box(ctx, f.x + 0.05, f.y + 0.1, 0, f.w - 0.1, 0.8, 0.78, { top: "#F8F4EC", left: "#B7C3D6", right: "#A3B0C5" });
      box(ctx, f.x + 1.15, f.y + 0.25, 0.78, 0.45, 0.45, 0.55, { top: "#334155", left: "#1F2937", right: "#111827" });
      box(ctx, f.x + 1.25, f.y + 0.62, 0.95, 0.2, 0.1, 0.12, { top: "#64748B", left: "#475569", right: "#334155" });
      box(ctx, f.x + 0.3, f.y + 0.3, 0.78, 0.12, 0.12, 0.1, { top: "#FFFFFF", left: "#E2E8F0", right: "#CBD5E1" });
      box(ctx, f.x + 0.55, f.y + 0.35, 0.78, 0.12, 0.12, 0.1, { top: "#FFB020", left: "#E89E12", right: "#D18C0B" });
      return;
    }
    case "plant":
    case "bigPlant": {
      const big = f.kind === "bigPlant";
      box(ctx, f.x + 0.3, f.y + 0.3, 0, 0.4, 0.4, big ? 0.45 : 0.35, { top: "#7C5A43", left: "#E9E4DB", right: "#D8D1C5" });
      const c = iso(f.x + 0.5, f.y + 0.5, big ? 1.05 : 0.7);
      const r = big ? 18 : 12;
      const leaves = big ? 7 : 5;
      for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(c.x + Math.cos(a) * r * 0.55, c.y + Math.sin(a) * r * 0.35, r * 0.55, r * 0.38, a, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 ? "#3FA66B" : "#2F8F5B";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(c.x, c.y - r * 0.4, r * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = "#4CBF7C";
      ctx.fill();
      return;
    }
    case "reception": {
      box(ctx, f.x, f.y + 0.1, 0, f.w, 0.8, 0.85, { top: "#FFFFFF", left: "#2F5BEA", right: "#2549C8" });
      box(ctx, f.x - 0.02, f.y + 0.05, 0.85, f.w + 0.04, 0.9, 0.06, { top: "#F8FAFC", left: "#E2E8F0", right: "#CBD5E1" });
      // logo stripe on the front
      const p = iso(f.x + f.w / 2, f.y + 0.9, 0.45);
      ctx.fillStyle = "#FFB020";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      box(ctx, f.x + 0.4, f.y + 0.2, 0.91, 0.3, 0.2, 0.18, DARK);
      // service bell
      box(ctx, f.x + 1.45, f.y + 0.45, 0.91, 0.14, 0.14, 0.02, { top: "#334155", left: "#1F2937", right: "#111827" });
      circle(ctx, f.x + 1.52, f.y + 0.52, 0.97, 3.6, "#FFB020");
      circle(ctx, f.x + 1.52, f.y + 0.52, 1.04, 1.1, "#D18C0B");
      return;
    }
    case "cabinet": {
      box(ctx, f.x + 0.1, f.y + 0.15, 0, 0.8, 0.7, 1.05, { top: "#E2E8F0", left: "#CBD5E1", right: "#B8C3D3" });
      for (const z of [0.3, 0.65]) {
        const p = iso(f.x + 0.5, f.y + 0.85, z);
        ctx.fillStyle = "#94A3B8";
        ctx.fillRect(p.x - 6, p.y - 1, 12, 2);
      }
      box(ctx, f.x + 0.3, f.y + 0.3, 1.05, 0.3, 0.25, 0.25, { top: "#FFB020", left: "#E89E12", right: "#D18C0B" });
      return;
    }
    case "beanbag": {
      const c = iso(f.x + 0.5, f.y + 0.5, 0);
      const col = f.y >= FLOOR3_Y ? F3_BEANBAGS[(f.x + f.y) % 4] : f.x < 27 ? "#14B8A6" : "#F59E0B";
      ctx.fillStyle = "rgba(15,23,42,0.18)";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 1, 17, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shade(col, -0.18);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 4, 16, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(c.x - 1, c.y - 8, 14, 8, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath();
      ctx.ellipse(c.x - 5, c.y - 11, 5, 2.4, -0.3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case "printer": {
      box(ctx, f.x + 0.15, f.y + 0.2, 0, 0.7, 0.6, 0.55, { top: "#CBD5E1", left: "#94A3B8", right: "#64748B" });
      box(ctx, f.x + 0.2, f.y + 0.25, 0.55, 0.6, 0.5, 0.25, { top: "#F1F5F9", left: "#E2E8F0", right: "#CBD5E1" });
      box(ctx, f.x + 0.3, f.y + 0.35, 0.8, 0.4, 0.3, 0.02, { top: "#FFFFFF", left: "#F1F5F9", right: "#E2E8F0" });
      return;
    }
    case "podcastBooth": {
      // a padded corner booth: foam walls, a little desk with two mics and an ON AIR light
      // (floor 3's booth is lavender, with peach foam)
      const soft = f.y >= FLOOR3_Y;
      const wall = soft ? { top: "#D8CCFA", left: "#C4B5FD", right: "#B3A1F5" } : { top: "#475569", left: "#334155", right: "#1E293B" };
      const foam = soft ? { top: "#FDE2D3", left: "#FBCFB8", right: "#F5BFA3" } : { top: "#64748B", left: "#526174", right: "#3E4A5C" };
      box(ctx, f.x + 0.05, f.y + 0.05, 0, f.w - 0.1, f.d - 0.1, 0.04, soft ? { top: "#EDE7F6", left: "#DCD3EA", right: "#CEC3E0" } : { top: "#1E293B", left: "#0F172A", right: "#0F172A" });
      box(ctx, f.x + 0.05, f.y + 0.05, 0.04, f.w - 0.1, 0.12, 1.55, wall);
      box(ctx, f.x + 0.05, f.y + 0.05, 0.04, 0.12, f.d - 0.1, 1.55, wall);
      // foam squares on both walls
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        box(ctx, f.x + 0.25 + i * 0.42, f.y + 0.17, 0.3 + j * 0.42, 0.3, 0.03, 0.3, foam);
        box(ctx, f.x + 0.17, f.y + 0.25 + i * 0.42, 0.3 + j * 0.42, 0.03, 0.3, 0.3, foam);
      }
      // ON AIR
      box(ctx, f.x + 0.75, f.y + 0.18, 1.66, 0.5, 0.04, 0.16, { top: "#7F1D1D", left: "#991B1B", right: "#7F1D1D" });
      circle(ctx, f.x + 1.0, f.y + 0.22, 1.74, 2.4, Math.floor(t * 1.2) % 2 ? "#F87171" : "#EF4444");
      // desk, mics on arms, a mug
      box(ctx, f.x + 0.55, f.y + 0.6, 0, 1.1, 0.7, 0.5, { top: "#A0714C", left: "#8B5E3C", right: "#7A5134" });
      for (const mx of [0.75, 1.4]) {
        box(ctx, f.x + mx, f.y + 0.8, 0.5, 0.03, 0.03, 0.3, { top: "#1F2937", left: "#111827", right: "#111827" });
        box(ctx, f.x + mx - 0.04, f.y + 0.76, 0.8, 0.1, 0.1, 0.18, { top: "#374151", left: "#111827", right: "#1F2937" });
      }
      box(ctx, f.x + 1.05, f.y + 0.95, 0.5, 0.1, 0.1, 0.1, { top: "#F8FAFC", left: "#E2E8F0", right: "#CBD5E1" });
      return;
    }
    case "micTable": {
      // Podcast Studio's hosts' table: a walnut top on two legs, a felt mat, a mic on an arm at each end turned
      // towards its host, a pair of headphones and a mug in the middle
      legs(ctx, f.x + 0.18, f.y + 0.2, f.w - 0.36, f.d - 0.4, 0.62);
      box(ctx, f.x + 0.06, f.y + 0.1, 0.62, f.w - 0.12, f.d - 0.2, 0.06, { top: "#7A4A32", left: "#633B27", right: "#52301F", stroke: "rgba(15,23,42,0.12)" });
      flat(ctx, f.x + 0.5, f.y + 0.28, f.w - 1, f.d - 0.56, MZ + 0.002, "#3F2A22");
      for (const [mx, lean] of [[f.x + 0.32, -1], [f.x + f.w - 0.32, 1]] as const) {
        box(ctx, mx - 0.05, f.y + 0.45, MZ, 0.1, 0.1, 0.03, { top: "#1F2937", left: "#111827", right: "#111827" });
        box(ctx, mx - 0.015, f.y + 0.485, MZ + 0.03, 0.03, 0.03, 0.26, { top: "#374151", left: "#1F2937", right: "#1F2937" });
        box(ctx, mx - 0.055 + lean * 0.05, f.y + 0.445, MZ + 0.27, 0.11, 0.11, 0.17, { top: "#4B5563", left: "#1F2937", right: "#111827" });
        circle(ctx, mx + lean * 0.12, f.y + 0.5, MZ + 0.36, 2.2, "rgba(15,23,42,0.55)");
      }
      // headphones (a band and two cups) and a mug
      box(ctx, f.x + 0.78, f.y + 0.42, MZ + 0.002, 0.12, 0.14, 0.05, { top: "#DC2626", left: "#B91C1C", right: "#991B1B" });
      box(ctx, f.x + 1.02, f.y + 0.42, MZ + 0.002, 0.12, 0.14, 0.05, { top: "#DC2626", left: "#B91C1C", right: "#991B1B" });
      box(ctx, f.x + 0.86, f.y + 0.46, MZ + 0.05, 0.22, 0.04, 0.03, { top: "#111827", left: "#111827", right: "#111827" });
      box(ctx, f.x + 1.22, f.y + 0.6, MZ, 0.1, 0.1, 0.1, { top: "#FFF7ED", left: "#FDE7D6", right: "#F8D8C2" });
      return;
    }
    case "greenScreen": {
      // a green backdrop on stands along the glass, and a ring light on a tripod
      box(ctx, f.x + 0.06, f.y + 0.05, 0, 0.05, 0.05, 1.95, { top: "#94A3B8", left: "#64748B", right: "#475569" });
      box(ctx, f.x + 0.06, f.y + f.d - 0.1, 0, 0.05, 0.05, 1.95, { top: "#94A3B8", left: "#64748B", right: "#475569" });
      box(ctx, f.x + 0.1, f.y + 0.1, 0.02, 0.05, f.d - 0.2, 1.82, { top: "#22C55E", left: "#16A34A", right: "#22C55E" });
      box(ctx, f.x + 0.06, f.y + 0.05, 1.9, 0.08, f.d - 0.1, 0.06, { top: "#1F2937", left: "#111827", right: "#111827" });
      // the ring light
      const rx = f.x + 0.72, ry = f.y + f.d * 0.55;
      box(ctx, rx, ry, 0, 0.03, 0.03, 1.35, { top: "#CBD5E1", left: "#94A3B8", right: "#94A3B8" });
      const c = iso(rx + 0.015, ry + 0.015, 1.55);
      ctx.save();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = "#FFF7E0";
      ctx.shadowColor = "rgba(255,240,190,0.9)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 7, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
  }
}

/** Office chair at a seat tile. Back rest is drawn separately so it can sort around the sitter. */
export function chairSeat(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const c = iso(x + 0.5, y + 0.5, 0);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  box(ctx, x + 0.47, y + 0.47, 0, 0.06, 0.06, 0.3, { top: "#475569", left: "#334155", right: "#1E293B" });
  box(ctx, x + 0.28, y + 0.28, 0.3, 0.44, 0.44, 0.07, { top: "#475569", left: "#334155", right: "#273244" });
}

export function chairBack(ctx: CanvasRenderingContext2D, x: number, y: number, facing: Facing) {
  const col = { top: "#3B4659", left: "#2E3848", right: "#263040" };
  switch (facing) {
    case "-y": // sitter looks north: backrest on the south side
      box(ctx, x + 0.28, y + 0.7, 0.37, 0.44, 0.06, 0.42, col);
      return;
    case "+y":
      box(ctx, x + 0.28, y + 0.24, 0.37, 0.44, 0.06, 0.42, col);
      return;
    case "-x":
      box(ctx, x + 0.7, y + 0.28, 0.37, 0.06, 0.44, 0.42, col);
      return;
    case "+x":
      box(ctx, x + 0.24, y + 0.28, 0.37, 0.06, 0.44, 0.42, col);
      return;
  }
}

/** Depth offset of a chair back relative to the sitter: positive = drawn in front. */
export function chairBackDepth(facing: Facing): number {
  return facing === "-y" || facing === "-x" ? 0.3 : -0.3;
}

// ---------------------------------------------------------------------------------------------
// Characters

export interface CharPose {
  facing: Facing;
  sitting: boolean;
  walkPhase: number; // radians, advances while walking
  working: boolean;
  t: number; // seconds, for small idle motion
  jump: number; // px upward
  /** Talking: one hand gestures. */
  talk?: boolean;
  /** Holding a coffee mug (sips now and then). */
  mug?: boolean;
  /** How the hands move while working at a desk. */
  workStyle?: "type" | "draw" | "mouse";
  /** A holiday hat: 1 a red Santa hat, 2 a green elf hat. */
  hat?: 0 | 1 | 2;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---- hair & beard (shaded, with strands) -------------------------------------------------------

function hairFill(ctx: CanvasRenderingContext2D, hx: number, hy: number, color: string, top = -14, bottom = 12) {
  const g = ctx.createLinearGradient(hx - 5, hy + top, hx + 4, hy + bottom);
  g.addColorStop(0, shade(color, 0.2));
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, -0.2));
  return g;
}

/** Curved strand lines; each entry is [x0, y0, cx, cy, x1, y1] relative to the head centre. */
function strands(ctx: CanvasRenderingContext2D, hx: number, hy: number, lines: number[][], color: string, lw = 0.7, alpha = 0.55) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  for (const [x0, y0, cx, cy, x1, y1] of lines) {
    ctx.beginPath();
    ctx.moveTo(hx + x0, hy + y0);
    ctx.quadraticCurveTo(hx + cx, hy + cy, hx + x1, hy + y1);
    ctx.stroke();
  }
  ctx.restore();
}

function shine(ctx: CanvasRenderingContext2D, hx: number, hy: number, r = 8, alpha = 0.3) {
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(hx - 1.5, hy - 2, r, Math.PI * 1.18, Math.PI * 1.45);
  ctx.stroke();
  ctx.restore();
}

/** Dome over the head plus a fringe line through `fringe` (left temple → right temple). */
function capPath(ctx: CanvasRenderingContext2D, hx: number, hy: number, fringe: [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(hx + 10.7, hy + 0.5);
  ctx.bezierCurveTo(hx + 11.8, hy - 8.6, hx + 6.6, hy - 13, hx, hy - 13.1);
  ctx.bezierCurveTo(hx - 6.6, hy - 13, hx - 11.8, hy - 8.6, hx - 10.7, hy + 0.5);
  let [px, py] = [-10.7, 0.5];
  for (const [x, y] of fringe) {
    ctx.quadraticCurveTo(hx + (px + x) / 2, hy + Math.min(py, y) - 1.2, hx + x, hy + y);
    [px, py] = [x, y];
  }
  ctx.quadraticCurveTo(hx + (px + 10.7) / 2, hy + Math.min(py, 0.5) - 1, hx + 10.7, hy + 0.5);
  ctx.closePath();
}

function drawBackHair(ctx: CanvasRenderingContext2D, style: HairStyle, color: string, hx: number, hy: number, front: boolean, dir: number) {
  if (!front) return;
  const dark = shade(color, -0.25);
  if (style === "long") {
    ctx.fillStyle = hairFill(ctx, hx, hy, shade(color, -0.08), -4, 18);
    ctx.beginPath();
    ctx.moveTo(hx - 10.8, hy - 3);
    ctx.quadraticCurveTo(hx - 14, hy + 8, hx - 12.5, hy + 16);
    ctx.quadraticCurveTo(hx - 9, hy + 18.5, hx - 6, hy + 16.5);
    ctx.quadraticCurveTo(hx, hy + 19, hx + 6, hy + 16.5);
    ctx.quadraticCurveTo(hx + 9, hy + 18.5, hx + 12.5, hy + 16);
    ctx.quadraticCurveTo(hx + 14, hy + 8, hx + 10.8, hy - 3);
    ctx.closePath();
    ctx.fill();
    strands(ctx, hx, hy, [[-11, 2, -13, 9, -11, 15], [11, 2, 13, 9, 11, 15]], dark, 0.7, 0.5);
  } else if (style === "ponytail") {
    const sx = -dir;
    ctx.fillStyle = hairFill(ctx, hx, hy, color, -6, 16);
    ctx.beginPath();
    ctx.moveTo(hx + sx * 7.5, hy - 7);
    ctx.bezierCurveTo(hx + sx * 15.5, hy - 5, hx + sx * 15, hy + 7, hx + sx * 11.5, hy + 15);
    ctx.quadraticCurveTo(hx + sx * 11.5, hy + 6, hx + sx * 8.5, hy - 1);
    ctx.closePath();
    ctx.fill();
    strands(ctx, hx, hy, [[sx * 9, -5, sx * 14, 2, sx * 11.6, 13]], dark, 0.6, 0.5);
    ctx.fillStyle = "#EC4899";
    ctx.beginPath();
    ctx.ellipse(hx + sx * 9.2, hy - 5.4, 1.9, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === "bob" || style === "curly") {
    ctx.fillStyle = shade(color, style === "curly" ? -0.06 : -0.18);
    ctx.beginPath();
    ctx.ellipse(hx, hy - (style === "curly" ? 1.5 : -0.5), style === "curly" ? 11.8 : 12.3, style === "curly" ? 10.5 : 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFrontHair(ctx: CanvasRenderingContext2D, style: HairStyle, color: string, hx: number, hy: number, front: boolean, dir: number) {
  const dark = shade(color, -0.28);
  if (style === "bald") {
    // buzzed sides and a shiny scalp
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(hx, hy, 10.15, Math.PI * 0.88, Math.PI * 1.18);
    ctx.arc(hx, hy, 8.4, Math.PI * 1.15, Math.PI * 0.9, true);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx, hy, 10.15, Math.PI * 1.82, Math.PI * 2.12);
    ctx.arc(hx, hy, 8.4, Math.PI * 2.1, Math.PI * 1.85, true);
    ctx.fill();
    if (!front) {
      ctx.beginPath();
      ctx.arc(hx, hy, 10.15, Math.PI * 0.1, Math.PI * 0.9);
      ctx.arc(hx, hy, 7.5, Math.PI * 0.85, Math.PI * 0.15, true);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.26)";
    ctx.beginPath();
    ctx.ellipse(hx - 2.8, hy - 6.4, 4.4, 2, -0.45, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (!front) {
    // back of the head: full coverage with strands flowing down from the crown
    ctx.fillStyle = hairFill(ctx, hx, hy, color, -12, 11);
    ctx.beginPath();
    ctx.arc(hx, hy, 10.9, 0, Math.PI * 2);
    ctx.fill();
    if (style === "long" || style === "bob") {
      const end = style === "long" ? 16 : 7.5;
      ctx.beginPath();
      ctx.moveTo(hx - 10.9, hy);
      ctx.quadraticCurveTo(hx - 12.4, hy + end * 0.6, hx - 10.5, hy + end);
      ctx.quadraticCurveTo(hx, hy + end + (style === "bob" ? 2.5 : 3.5), hx + 10.5, hy + end);
      ctx.quadraticCurveTo(hx + 12.4, hy + end * 0.6, hx + 10.9, hy);
      ctx.closePath();
      ctx.fill();
      strands(ctx, hx, hy, [[-4, 2, -6, end * 0.6, -5, end], [2, 2, 3, end * 0.6, 4, end + 1], [8, 0, 10, end * 0.5, 9, end]], dark, 0.7, 0.45);
    }
    strands(ctx, hx, hy, [[1, -6, -6, -5, -9, 3], [1, -6, 0, 0, -2, 9], [1, -6, 6, -3, 8, 5], [1, -6, -3, -9, -8, -5]], dark, 0.7, 0.5);
    shine(ctx, hx, hy, 8.5, 0.22);
    if (style === "bun") bun(ctx, hx, hy - 11.5, color);
    if (style === "ponytail") {
      ctx.fillStyle = hairFill(ctx, hx, hy, color, 0, 16);
      ctx.beginPath();
      ctx.moveTo(hx - 3, hy + 1);
      ctx.quadraticCurveTo(hx - 4.5, hy + 10, hx, hy + 15.5);
      ctx.quadraticCurveTo(hx + 4.5, hy + 10, hx + 3, hy + 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#EC4899";
      ctx.fillRect(hx - 2.6, hy - 0.5, 5.2, 2);
    }
    if (style === "spiky") spikes(ctx, hx, hy, color, false);
    if (style === "curly") curls(ctx, hx, hy, color, true);
    return;
  }

  switch (style) {
    case "short": {
      const part = -dir * 3.6;
      ctx.fillStyle = hairFill(ctx, hx, hy, color);
      capPath(ctx, hx, hy, [
        [-9.2, -3.6],
        [part - 1.5, -6.2],
        [part, -8.2],
        [part + dir * 2.8, -5.6],
        [6.5, -4.4],
        [9.6, -2.6],
      ]);
      ctx.fill();
      rr(ctx, hx - 10.9, hy - 2, 2, 5.5, 1, color);
      rr(ctx, hx + 8.9, hy - 2, 2, 5.5, 1, color);
      strands(ctx, hx, hy, [[part, -8, part + dir * 5, -10, part + dir * 9, -4], [part, -8, part - dir * 3, -11, part - dir * 7, -6], [part, -9, part + dir * 3, -12.5, part + dir * 7, -10]], dark);
      shine(ctx, hx, hy);
      return;
    }
    case "spiky":
      spikes(ctx, hx, hy, color, true);
      return;
    case "curly":
      curls(ctx, hx, hy, color, false);
      return;
    case "bob": {
      ctx.fillStyle = hairFill(ctx, hx, hy, color);
      capPath(ctx, hx, hy, [
        [-9.4, -2.4],
        [-6, -3.3],
        [-2.5, -2.8],
        [1, -3.4],
        [4.5, -2.9],
        [8, -3.3],
        [9.6, -2.2],
      ]);
      ctx.fill();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + side * 10.6, hy - 3);
        ctx.quadraticCurveTo(hx + side * 13.2, hy + 3, hx + side * 11.6, hy + 8.4);
        ctx.quadraticCurveTo(hx + side * 9.6, hy + 9.2, hx + side * 8.6, hy + 6.4);
        ctx.quadraticCurveTo(hx + side * 9.4, hy + 2, hx + side * 8.8, hy - 1.2);
        ctx.closePath();
        ctx.fill();
      }
      strands(ctx, hx, hy, [[-5, -11, -5.5, -7, -5, -3.4], [0, -12, 0, -7, 0.5, -3], [5, -11, 5.5, -7, 5, -3.2], [-11, 0, -12.2, 4, -10.8, 7.8], [11, 0, 12.2, 4, 10.8, 7.8]], dark, 0.65);
      shine(ctx, hx, hy);
      return;
    }
    case "long": {
      ctx.fillStyle = hairFill(ctx, hx, hy, color);
      capPath(ctx, hx, hy, [
        [-8.5, -3],
        [-4.5, -6.6],
        [0, -9.4],
        [4.5, -6.6],
        [8.5, -3],
      ]);
      ctx.fill();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + side * 10.6, hy - 2.5);
        ctx.quadraticCurveTo(hx + side * 12.8, hy + 5, hx + side * 11.4, hy + 12);
        ctx.lineTo(hx + side * 8.8, hy + 10.8);
        ctx.quadraticCurveTo(hx + side * 9.8, hy + 4.5, hx + side * 8.9, hy - 1);
        ctx.closePath();
        ctx.fill();
      }
      strands(ctx, hx, hy, [[0, -9.4, -5, -11, -9.5, -4], [0, -9.4, 5, -11, 9.5, -4], [-10.8, 0, -12.4, 6, -10.6, 11], [10.8, 0, 12.4, 6, 10.6, 11]], dark, 0.65);
      shine(ctx, hx, hy);
      return;
    }
    case "bun": {
      bun(ctx, hx, hy - 12.6, color);
      ctx.fillStyle = hairFill(ctx, hx, hy, color);
      capPath(ctx, hx, hy, [
        [-8.8, -4.5],
        [-5, -7.4],
        [0, -8.5],
        [5, -7.4],
        [8.8, -4.5],
      ]);
      ctx.fill();
      strands(ctx, hx, hy, [[-7, -6, -6, -10, -2, -12.4], [0, -8.3, 0.5, -11, 1, -12.8], [7, -6, 6, -10, 2.5, -12.4]], dark, 0.6);
      // a few loose strands framing the face
      strands(ctx, hx, hy, [[-9.6, -3, -10.8, 1, -9.8, 4.5], [9.6, -3, 10.8, 1, 9.8, 4.5]], color, 0.8, 0.9);
      shine(ctx, hx, hy);
      return;
    }
    case "ponytail": {
      ctx.fillStyle = hairFill(ctx, hx, hy, color);
      capPath(ctx, hx, hy, [
        [-9, -3],
        [-dir * 5.5, -8],
        [dir * 1.5, -5.6],
        [dir * 6, -3.8],
        [9.2, -2],
      ].map(([x, y]) => [x, y] as [number, number]).sort((a, b) => a[0] - b[0]));
      ctx.fill();
      strands(ctx, hx, hy, [[-dir * 5.5, -8.5, dir * 1, -9, dir * 8, -4], [-dir * 5.5, -8.5, -dir * 1, -12, dir * 5, -11.5], [-dir * 6, -8, -dir * 9, -9, -dir * 10, -5]], dark, 0.65);
      shine(ctx, hx, hy);
      return;
    }
  }
}

function bun(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = hairFill(ctx, x, y + 4, color, -6, 4);
  ctx.beginPath();
  ctx.arc(x, y, 4.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.3);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(x - 1, y + 0.5, 3, Math.PI * 1.1, Math.PI * 1.9);
  ctx.arc(x + 1, y - 0.5, 2.2, Math.PI * 0.1, Math.PI * 0.9);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.ellipse(x - 1.8, y - 2, 1.6, 0.9, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

const SPIKE_LEN = [4.6, 5.8, 6.4, 5.2, 6.8, 5.5, 4.4];

function spikes(ctx: CanvasRenderingContext2D, hx: number, hy: number, color: string, front: boolean) {
  ctx.fillStyle = hairFill(ctx, hx, hy, color, -18, 6);
  if (front) {
    capPath(ctx, hx, hy, [
      [-9, -3],
      [-6.5, -5.8],
      [-4, -3.8],
      [-1.5, -6.4],
      [1.5, -4],
      [4, -6.6],
      [6.5, -4.2],
      [9, -2.8],
    ]);
    ctx.fill();
  }
  SPIKE_LEN.forEach((len, i) => {
    const a = Math.PI * (1.08 + (i / (SPIKE_LEN.length - 1)) * 0.84);
    const lean = (i - 3) * 0.06;
    const bx = hx + Math.cos(a) * 9.6;
    const by = hy + Math.sin(a) * 9.6;
    const tx = hx + Math.cos(a + lean) * (9.6 + len);
    const ty = hy + Math.sin(a + lean) * (9.6 + len);
    const nx = -Math.sin(a) * 2.3;
    const ny = Math.cos(a) * 2.3;
    ctx.beginPath();
    ctx.moveTo(bx - nx, by - ny);
    ctx.quadraticCurveTo((bx + tx) / 2 - nx * 0.4, (by + ty) / 2 - ny * 0.4, tx, ty);
    ctx.quadraticCurveTo((bx + tx) / 2 + nx * 0.6, (by + ty) / 2 + ny * 0.6, bx + nx, by + ny);
    ctx.closePath();
    ctx.fill();
  });
  // a soft highlight inside the spikes, not sticking out of them
  strands(ctx, hx, hy, [[-4, -9.5, -4.6, -11, -5.4, -12.4], [1, -10.2, 1.2, -11.8, 1.4, -13.2], [5.5, -8.6, 6.2, -10, 7, -11.2]], shade(color, 0.32), 0.8, 0.45);
}

const CURLS_FRONT: [number, number, number][] = [
  [-10.6, -2.5, 2.5], [-10.4, -6.4, 2.7], [-8.4, -9.8, 2.8], [-5, -12, 2.9], [-1.2, -13.1, 2.9], [2.7, -12.8, 2.9], [6.3, -11, 2.8], [9.2, -8, 2.7], [10.8, -4.2, 2.6], [11, -0.6, 2.4],
  [-6.8, -5, 2.3], [-3.2, -6.4, 2.4], [0.6, -6.8, 2.4], [4.3, -6, 2.3], [7.6, -4.2, 2.2],
];
const CURLS_BACK: [number, number, number][] = [
  ...CURLS_FRONT,
  [-9.5, 2.5, 2.5], [-6.5, 5.5, 2.6], [-2.5, 7.5, 2.6], [1.8, 7.6, 2.6], [5.8, 5.8, 2.6], [9.2, 2.8, 2.5], [-4.5, 1, 2.4], [0, 2, 2.4], [4.5, 1, 2.4], [-2, -2.5, 2.3], [2.5, -2.5, 2.3],
];

function curls(ctx: CanvasRenderingContext2D, hx: number, hy: number, color: string, back: boolean) {
  // the hair mass first, so curls read as texture rather than separate balls
  ctx.fillStyle = hairFill(ctx, hx, hy, color);
  if (back) {
    ctx.beginPath();
    ctx.arc(hx, hy, 11.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    capPath(ctx, hx, hy, [
      [-9.4, -3],
      [-6, -4.8],
      [-2.5, -4.2],
      [1, -5],
      [4.5, -4.4],
      [8, -4.6],
      [9.8, -2.6],
    ]);
    ctx.fill();
  }
  const dark = shade(color, -0.32);
  const light = shade(color, 0.38);
  for (const [x, y, r] of back ? CURLS_BACK : CURLS_FRONT) {
    ctx.fillStyle = shade(color, y < -9 ? 0.06 : -0.04);
    ctx.beginPath();
    ctx.arc(hx + x, hy + y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(hx + x, hy + y, r * 0.62, Math.PI * 0.2, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(hx + x - 0.3, hy + y - 0.3, r * 0.75, Math.PI * 1.1, Math.PI * 1.55);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

// deterministic texture points for beards (no flicker between frames)
const BEARD_TEXTURE: [number, number][] = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pts: [number, number][] = [];
  for (let i = 0; i < 70; i++) pts.push([rnd() * 20 - 10, rnd() * 15 - 1.5]);
  return pts;
})();

function drawBeard(ctx: CanvasRenderingContext2D, hx: number, hy: number, ex: number, color: string, style: "trim" | "full") {
  const full = style === "full";
  const chin = full ? 14.2 : 10.7;
  const under = full ? 8.8 : 8.1;
  const cheekY = full ? 4 : 5.8; // trimmed beards hug the jaw
  const cornerY = full ? 4.7 : 6.1;
  const g = ctx.createLinearGradient(hx, hy - 1, hx, hy + chin + 2);
  g.addColorStop(0, shade(color, 0.14));
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.12));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(hx - 10, hy - 2.2);
  ctx.bezierCurveTo(hx - 10.9, hy + 6, hx - 6.8 + ex * 0.3, hy + chin, hx + ex * 0.4, hy + chin);
  ctx.bezierCurveTo(hx + 6.8 + ex * 0.3, hy + chin, hx + 10.9, hy + 6, hx + 10, hy - 2.2);
  ctx.lineTo(hx + (full ? 8.5 : 9.1), hy - 1.8);
  ctx.quadraticCurveTo(hx + (full ? 8.3 : 8.9), hy + cheekY, hx + 4.7 + ex, hy + cornerY);
  ctx.quadraticCurveTo(hx + ex, hy + under, hx - 4.7 + ex, hy + cornerY);
  ctx.quadraticCurveTo(hx - (full ? 8.3 : 8.9), hy + cheekY, hx - (full ? 8.5 : 9.1), hy - 1.8);
  ctx.closePath();
  ctx.fill();

  if (full) {
    // bushy, uneven lower edge: little tufts pointing down along the jaw
    ctx.fillStyle = g;
    for (let i = -4; i <= 4; i++) {
      const t = i / 4.6;
      const bx = hx + t * 8.4 + ex * 0.3;
      const by = hy + chin - 0.9 - Math.pow(Math.abs(t), 1.8) * 6.6;
      const len = 1.8 + ((i * 7 + 11) % 3) * 0.55;
      ctx.beginPath();
      ctx.moveTo(bx - 1.5, by - 0.6);
      ctx.quadraticCurveTo(bx - 0.4 + t, by + len, bx + t * 0.8, by + len + 0.3);
      ctx.quadraticCurveTo(bx + 0.6 + t, by + len * 0.5, bx + 1.5, by - 0.6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // hair texture: short dark strokes and a few light ones
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 0.55;
  BEARD_TEXTURE.forEach(([u, v], i) => {
    const inBeard = v > cornerY + 0.6 || Math.abs(u) > (full ? 7.8 : 8.7);
    const insideFace = u * u + (v - 1) * (v - 1) < 9.4 * 9.4 || (v > 7 && Math.abs(u) < 7.5);
    if (!inBeard || !insideFace || v > chin - 1.2) return;
    if (!full && i % 2) return;
    ctx.strokeStyle = i % 3 === 0 ? shade(color, 0.3) : shade(color, -0.3);
    ctx.globalAlpha = i % 3 === 0 ? 0.5 : 0.55;
    ctx.beginPath();
    ctx.moveTo(hx + u, hy + v);
    ctx.lineTo(hx + u + u * 0.04, hy + v + 1.2);
    ctx.stroke();
  });
  ctx.restore();

  // moustache
  const mt = full ? 0 : 0.5;
  ctx.fillStyle = shade(color, -0.06);
  ctx.beginPath();
  ctx.moveTo(hx - 4.8 + ex, hy + 4.6);
  ctx.quadraticCurveTo(hx - 2.6 + ex, hy + 2.1 + mt, hx + ex, hy + 3 + mt);
  ctx.quadraticCurveTo(hx + 2.6 + ex, hy + 2.1 + mt, hx + 4.8 + ex, hy + 4.6);
  ctx.quadraticCurveTo(hx + 2.3 + ex, hy + 4, hx + ex, hy + 4.4);
  ctx.quadraticCurveTo(hx - 2.3 + ex, hy + 4, hx - 4.8 + ex, hy + 4.6);
  ctx.fill();
  // lips
  ctx.fillStyle = "#B9675A";
  ctx.beginPath();
  ctx.ellipse(hx + ex, hy + 5.3, 2, 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
}

// ---- body parts ---------------------------------------------------------------------------------

/** A tapered capsule from (x1, y1) to (x2, y2): thighs, shins, arms. */
function limb(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w1: number, w2: number, fill: string) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const nx = Math.cos(a + Math.PI / 2);
  const ny = Math.sin(a + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(x1 + (nx * w1) / 2, y1 + (ny * w1) / 2);
  ctx.lineTo(x2 + (nx * w2) / 2, y2 + (ny * w2) / 2);
  ctx.arc(x2, y2, w2 / 2, a + Math.PI / 2, a - Math.PI / 2, true);
  ctx.lineTo(x1 - (nx * w1) / 2, y1 - (ny * w1) / 2);
  ctx.arc(x1, y1, w1 / 2, a - Math.PI / 2, a + Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = shade(fill, -0.22);
  ctx.lineWidth = 0.45;
  ctx.stroke();
}

/** Knee (or elbow) of a two-bone limb; it bends towards the facing direction. */
function kneePoint(hx: number, hy: number, fx: number, fy: number, bone: number, dir: number) {
  const dx = fx - hx;
  const dy = fy - hy;
  const d = Math.max(0.01, Math.hypot(dx, dy));
  const half = Math.min(d / 2, bone);
  const off = Math.sqrt(Math.max(0, bone * bone - half * half));
  let px = -dy / d;
  let py = dx / d;
  if (Math.sign(px) !== Math.sign(dir)) {
    px = -px;
    py = -py;
  }
  return { x: hx + dx / 2 + px * off, y: hy + dy / 2 + py * off };
}

function shoe(ctx: CanvasRenderingContext2D, x: number, ground: number, dir: number, front: boolean, color: string) {
  const toe = dir * (front ? 1.6 : 1.1);
  const light = parseInt(color.slice(1, 3), 16) > 200;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x + toe, ground - 1.9, 3.5, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shade(color, light ? -0.25 : -0.4);
  ctx.lineWidth = 0.45;
  ctx.stroke();
  rr(ctx, x + toe - 3.5, ground - 1.1, 7, 1.2, 0.6, light ? "#CBD5E1" : shade(color, -0.45));
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.ellipse(x + toe - 0.8, ground - 2.7, 1.5, 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function hand(ctx: CanvasRenderingContext2D, x: number, y: number, skin: string, side: number, dir: number) {
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(x, y, 1.7, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  // thumb towards the front
  ctx.beginPath();
  ctx.ellipse(x + dir * 1.5 - side * 0.2, y - 0.6, 0.75, 1.1, dir * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shade(skin, -0.22);
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(x, y, 1.7, 2, 0, 0, Math.PI * 2);
  ctx.stroke();
  // finger creases
  ctx.beginPath();
  ctx.moveTo(x - 0.9, y + 1.1);
  ctx.lineTo(x - 0.9, y + 1.9);
  ctx.moveTo(x + 0.2, y + 1.3);
  ctx.lineTo(x + 0.2, y + 2.1);
  ctx.stroke();
}

function torsoPath(ctx: CanvasRenderingContext2D, sx: number, top: number, bottom: number, sh: number, wa: number) {
  const mid = (top + bottom) / 2 + 1;
  ctx.beginPath();
  ctx.moveTo(sx - sh + 2.6, top);
  ctx.lineTo(sx + sh - 2.6, top);
  ctx.quadraticCurveTo(sx + sh + 0.2, top + 0.2, sx + sh, top + 3.4);
  ctx.quadraticCurveTo(sx + wa + 0.7, mid, sx + wa, bottom - 1.6);
  ctx.quadraticCurveTo(sx + wa, bottom, sx + wa - 1.6, bottom);
  ctx.lineTo(sx - wa + 1.6, bottom);
  ctx.quadraticCurveTo(sx - wa, bottom, sx - wa, bottom - 1.6);
  ctx.quadraticCurveTo(sx - wa - 0.7, mid, sx - sh, top + 3.4);
  ctx.quadraticCurveTo(sx - sh - 0.2, top + 0.2, sx - sh + 2.6, top);
  ctx.closePath();
}

/** Draw a character with feet at screen point (sx, sy). */
export function drawCharacter(ctx: CanvasRenderingContext2D, sx: number, sy: number, e: Employee, pose: CharPose) {
  // visitors (holder guests) carry their own look; staff use their persona's
  const look: Look = (e as Employee & { look?: Look }).look ?? PERSONAS[e.id]?.look ?? {};
  const front = pose.facing === "+x" || pose.facing === "+y";
  // screen direction: +x and -y point right on screen, +y and -x point left
  const dir = pose.facing === "+x" || pose.facing === "-y" ? 1 : -1;
  const bob = pose.sitting ? 0 : Math.abs(Math.sin(pose.walkPhase)) * 1.6;
  const breathe = Math.sin(pose.t * 2) * 0.4;
  const y0 = sy - pose.jump;
  const hijab = look.headwear === "hijab";
  const hw = look.headwearColor ?? "#334155";

  // shadow
  ctx.fillStyle = "rgba(15,23,42,0.18)";
  ctx.beginPath();
  ctx.ellipse(sx, sy, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const lift = pose.sitting ? 13 : 0;
  const LEG = 18;
  const HEAD = 0.84; // head scale: closer to real proportions than the old chibi look
  const hipY = pose.sitting ? y0 - 10 - lift : y0 - LEG - bob;
  const bodyBottom = hipY;
  const bodyTop = bodyBottom - 17 + breathe;
  const headY = bodyTop - 9.6 + (pose.working && pose.sitting ? Math.sin(pose.t * 2.3) * 0.45 : 0);
  const pants = look.pants ?? "#334155";
  const outer = look.jacket ?? e.shirt;
  const sleeve = shade(outer, -0.06);
  const shoes = look.shoes ?? "#1F2937";
  const build = look.build ?? "regular";
  const sh = build === "broad" ? 9.2 : build === "slim" ? 7.8 : 8.4; // half shoulder width
  const wa = build === "broad" ? 7.2 : build === "slim" ? 5.9 : 6.5; // half waist width
  const s = Math.sin(pose.walkPhase);

  // legs: thigh + shin with a knee, shoes on the floor
  if (!pose.sitting) {
    const order = [-dir, dir]; // far leg first
    for (const side of order) {
      const ph = side * s * dir; // > 0: this leg swings forward
      const hx = sx + side * 2.9;
      const fx = hx + dir * ph * 4;
      const fy = y0 - 1.4 - Math.max(0, -ph) * 2.2;
      const knee = kneePoint(hx, hipY, fx, fy, (LEG - 1.4) / 2 + 0.05, dir);
      const col = side === order[0] ? shade(pants, -0.1) : pants;
      limb(ctx, hx, hipY, knee.x, knee.y, 5, 4, col);
      limb(ctx, knee.x, knee.y, fx, fy - 0.6, 4, 3.3, col);
      shoe(ctx, fx, fy + 1.4, dir, front, shoes);
    }
    rr(ctx, sx - wa, hipY - 3, wa * 2, 5.5, 2.5, pants); // hips
  } else {
    rr(ctx, sx - wa - 0.3, hipY - 3, (wa + 0.3) * 2, 6, 3, pants);
    if (front) {
      for (const side of [-dir, dir]) {
        const hx = sx + side * 2.9;
        const kx = hx + dir * 6.4;
        const ky = hipY + 3.4;
        const col = side === -dir ? shade(pants, -0.1) : pants;
        limb(ctx, hx, hipY + 0.5, kx, ky, 5.4, 4.4, col);
        limb(ctx, kx, ky, kx + dir * 0.8, ky + 11.5, 4, 3.3, col);
        shoe(ctx, kx + dir * 0.8, ky + 13.5, dir, true, shoes);
      }
    }
  }

  // things behind the body: hijab drape, long hair, hood
  if (hijab) rr(ctx, sx - 10.5, headY - 2, 21, bodyTop - headY + 8, 8, hw);
  else {
    ctx.save();
    scaleAround(ctx, sx, headY, HEAD);
    drawBackHair(ctx, e.hairStyle, e.hair, sx, headY, front, dir);
    ctx.restore();
  }
  if (look.hoodie && !hijab) {
    ctx.fillStyle = shade(e.shirt, -0.1);
    ctx.beginPath();
    ctx.ellipse(sx, bodyTop + 1, 10, front ? 4.5 : 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // arms: shoulder → elbow → hand
  const shY = bodyTop + 2.8;
  type Arm = { side: number; ex: number; ey: number; hx: number; hy: number };
  const gestureSide = dir;
  const mugSide = pose.talk ? -dir : dir;
  const arms: Arm[] = [-1, 1].map((side) => {
    const shx = sx + side * (sh - 1.4);
    if (pose.talk && side === gestureSide) {
      // forearm up, hand moving with the words
      const ex = shx + side * 1.6 + dir * 1.2;
      const ey = shY + 6.6;
      return { side, ex, ey, hx: ex + dir * 3.6 + Math.sin(pose.t * 7) * 1.3, hy: ey - 2.2 + Math.sin(pose.t * 9.5) * 1.8 };
    }
    if (pose.mug && side === mugSide) {
      // mug at chest height; every few seconds a sip
      const cyc = (pose.t % 6.5) / 6.5;
      const sip = cyc > 0.82 ? Math.sin(((cyc - 0.82) / 0.18) * Math.PI) : 0;
      const ex = shx + side * 1.2;
      const ey = shY + 7.4 - sip * 2.4;
      return { side, ex, ey, hx: sx + side * 2.2 + dir * 3.2, hy: shY + 8.6 - sip * 7.5 };
    }
    if (pose.sitting && pose.working) {
      const style = pose.workStyle ?? "type";
      if (style === "draw" && side === dir) {
        // stylus hand sweeping across the tablet
        const u = Math.sin(pose.t * 3.1);
        return { side, ex: shx + side * 2, ey: shY + 7, hx: sx + side * 4.5 + dir * 3 + u * 2.4, hy: shY + 10.6 + Math.cos(pose.t * 6.2) * 0.9 };
      }
      if (style === "mouse" && side === dir) {
        // one hand on the mouse, small moves and clicks
        const click = Math.max(0, Math.sin(pose.t * 5)) > 0.97 ? 0.8 : 0;
        return { side, ex: shx + side * 2.4, ey: shY + 7.4, hx: sx + side * 6.4 + dir * 2.4 + Math.sin(pose.t * 1.7) * 0.8, hy: shY + 10.8 + click };
      }
      // typing: each hand lifts and presses on its own rhythm
      const press = Math.max(0, Math.sin(pose.t * 15 + (side > 0 ? 0 : Math.PI))) * 1.7;
      const drift = Math.sin(pose.t * 4.3 + side) * 0.7;
      return { side, ex: shx + side * 1.8, ey: shY + 7.4 - press * 0.3, hx: sx + side * 3.4 + dir * 2.6 + drift, hy: shY + 11.2 - press };
    }
    if (pose.sitting) return { side, ex: shx + side * 0.8, ey: shY + 7.8, hx: shx - side * 0.8 + dir * 3.2, hy: hipY + 1.4 };
    const ph = -side * s * dir; // arms swing opposite to the legs
    const sway = Math.sin(pose.t * 2 + side) * 0.25;
    const ex = shx + side * 0.9 + dir * ph * 0.9 + sway;
    const ey = shY + 7.8 - Math.max(0, ph) * 0.4;
    return { side, ex, ey, hx: ex + dir * ph * 1.7 + side * 0.4, hy: ey + 7.2 - Math.max(0, ph) * 1.2 };
  });
  const drawArm = (a: Arm, behind: boolean) => {
    const shx = sx + a.side * (sh - 1.4);
    const col = behind ? shade(sleeve, -0.1) : sleeve;
    limb(ctx, shx, shY, a.ex, a.ey, 4.1, 3.5, col);
    limb(ctx, a.ex, a.ey, a.hx, a.hy - 0.8, 3.5, 2.9, col);
    hand(ctx, a.hx, a.hy, e.skin, a.side, dir);
    if (pose.mug && a.side === mugSide) {
      const mx = a.hx + dir * 0.6;
      const my = a.hy - 1.2;
      ctx.strokeStyle = "#94A3B8";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(mx + dir * 2.6, my - 1.6, 1.3, -Math.PI / 2, Math.PI / 2, dir < 0);
      ctx.stroke();
      rr(ctx, mx - 2.2, my - 4.2, 4.4, 5, 1, "#FFFFFF");
      ctx.strokeStyle = "rgba(15,23,42,0.25)";
      ctx.lineWidth = 0.6;
      ctx.strokeRect(mx - 2.2, my - 4.2, 4.4, 5);
      ctx.fillStyle = shade(e.shirt, 0.1);
      ctx.fillRect(mx - 2.2, my - 2.4, 4.4, 1.2);
    }
  };
  // typing with the back to us: the hands are hidden in front of the body
  const armsBehind = !front && pose.sitting;
  if (armsBehind) arms.forEach((a) => drawArm(a, true));

  // neck
  if (!hijab) {
    rr(ctx, sx - 2.3, headY + 5, 4.6, bodyTop - headY - 4, 2, shade(e.skin, -0.06));
    ctx.fillStyle = "rgba(0,0,0,0.13)";
    ctx.fillRect(sx - 2.3, headY + 7.4, 4.6, 1.4);
  }

  // torso: shoulders taper to the waist, lit from the top left
  torsoPath(ctx, sx, bodyTop, bodyBottom + 0.5, sh, wa);
  ctx.fillStyle = outer;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const lg = ctx.createLinearGradient(sx - sh, 0, sx + sh, 0);
  lg.addColorStop(0, "rgba(255,255,255,0.14)");
  lg.addColorStop(0.45, "rgba(255,255,255,0)");
  lg.addColorStop(1, "rgba(15,23,42,0.2)");
  ctx.fillStyle = lg;
  ctx.fillRect(sx - sh - 1, bodyTop - 1, sh * 2 + 2, bodyBottom - bodyTop + 3);
  // fabric folds
  ctx.strokeStyle = shade(outer, -0.22);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(sx - wa + 1, bodyBottom - 4);
  ctx.quadraticCurveTo(sx - wa + 3, bodyBottom - 2.5, sx - wa + 2, bodyBottom - 0.5);
  ctx.moveTo(sx + wa - 1, bodyBottom - 5);
  ctx.quadraticCurveTo(sx + wa - 3, bodyBottom - 3, sx + wa - 2.2, bodyBottom - 0.5);
  ctx.stroke();
  ctx.restore();

  if (front) {
    if (look.jacket) {
      // shirt showing in the jacket's V, lapels and buttons
      ctx.fillStyle = look.tie ? "#F8FAFC" : e.shirt;
      ctx.beginPath();
      ctx.moveTo(sx - 4, bodyTop + 0.4);
      ctx.lineTo(sx + 4, bodyTop + 0.4);
      ctx.lineTo(sx, bodyTop + 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = shade(outer, -0.28);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(sx - 4.6, bodyTop + 0.2);
      ctx.lineTo(sx - 2.2, bodyTop + 5.2);
      ctx.lineTo(sx, bodyTop + 9);
      ctx.lineTo(sx + 2.2, bodyTop + 5.2);
      ctx.lineTo(sx + 4.6, bodyTop + 0.2);
      ctx.moveTo(sx, bodyTop + 9);
      ctx.lineTo(sx, bodyBottom - 0.5);
      ctx.stroke();
      ctx.fillStyle = shade(outer, -0.35);
      for (const by of [bodyTop + 10.5, bodyTop + 13]) {
        ctx.beginPath();
        ctx.arc(sx + 0.9, by, 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (!look.hoodie) {
      ctx.fillStyle = shade(e.shirt, 0.18);
      ctx.beginPath();
      ctx.moveTo(sx - 3.4, bodyTop + 0.3);
      ctx.lineTo(sx - 1.6, bodyTop + 3.2);
      ctx.lineTo(sx, bodyTop + 1.6);
      ctx.lineTo(sx + 1.6, bodyTop + 3.2);
      ctx.lineTo(sx + 3.4, bodyTop + 0.3);
      ctx.fill();
      ctx.fillStyle = shade(e.shirt, -0.3);
      for (const by of [bodyTop + 5, bodyTop + 8.5, bodyTop + 12]) {
        ctx.beginPath();
        ctx.arc(sx, by, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (look.tie) {
      ctx.fillStyle = look.tie;
      ctx.beginPath();
      ctx.moveTo(sx - 1.2, bodyTop + 1.5);
      ctx.lineTo(sx + 1.2, bodyTop + 1.5);
      ctx.lineTo(sx + 1.8, bodyTop + 8.5);
      ctx.lineTo(sx, bodyTop + 10.5);
      ctx.lineTo(sx - 1.8, bodyTop + 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = shade(look.tie, -0.2);
      ctx.beginPath();
      ctx.moveTo(sx - 1.3, bodyTop + 0.6);
      ctx.lineTo(sx + 1.3, bodyTop + 0.6);
      ctx.lineTo(sx + 0.8, bodyTop + 2.4);
      ctx.lineTo(sx - 0.8, bodyTop + 2.4);
      ctx.fill();
    }
    if (look.hoodie) {
      ctx.strokeStyle = "#F8FAFC";
      ctx.lineWidth = 0.9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx - 2.5, bodyTop + 1);
      ctx.lineTo(sx - 2.7, bodyTop + 6.5);
      ctx.moveTo(sx + 2.5, bodyTop + 1);
      ctx.lineTo(sx + 2.7, bodyTop + 6.5);
      ctx.stroke();
      ctx.lineCap = "butt";
      rr(ctx, sx - 5, bodyBottom - 5.5, 10, 4, 1.8, shade(e.shirt, -0.12));
    }
  }
  // hem / belt where the top meets the trousers
  if (!look.hoodie && !look.jacket) {
    rr(ctx, sx - wa + 0.3, bodyBottom - 1.4, (wa - 0.3) * 2, 1.5, 0.6, "#2A2420");
    if (front) rr(ctx, sx - 1, bodyBottom - 1.6, 2, 1.9, 0.4, "#C9A227");
  } else {
    ctx.fillStyle = "rgba(15,23,42,0.18)";
    ctx.fillRect(sx - wa + 0.5, bodyBottom - 0.6, (wa - 0.5) * 2, 1);
  }

  if (!armsBehind) arms.forEach((a) => drawArm(a, false));
  if (look.scarf) {
    rr(ctx, sx - 7.5, bodyTop - 1.5, 15, 4.5, 2.2, look.scarf);
    if (front) rr(ctx, sx + dir * 2.5 - 1.75, bodyTop + 2, 3.5, 7, 1.5, shade(look.scarf, -0.1));
  }

  // head (drawn at HEAD scale around its centre)
  ctx.save();
  scaleAround(ctx, sx, headY, HEAD);
  const faceY = hijab ? headY + 1 : headY;
  if (hijab) {
    ctx.beginPath();
    ctx.arc(sx, headY, 12, 0, Math.PI * 2);
    ctx.fillStyle = hw;
    ctx.fill();
    if (front) {
      ctx.beginPath();
      ctx.ellipse(sx + dir * 0.8, faceY, 8.2, 8.8, 0, 0, Math.PI * 2);
      ctx.fillStyle = e.skin;
      ctx.fill();
    } else {
      ctx.save();
      ctx.strokeStyle = shade(hw, -0.14);
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 0.9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx - 4, headY + 4);
      ctx.quadraticCurveTo(sx - 6.5, headY + 9, sx - 6, headY + 15);
      ctx.moveTo(sx + 3, headY + 5);
      ctx.quadraticCurveTo(sx + 5.5, headY + 10, sx + 5, headY + 15);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath();
      ctx.ellipse(sx - 3, headY - 6, 5, 2.4, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(sx, headY, 10, 0, Math.PI * 2);
    ctx.fillStyle = e.skin;
    ctx.fill();
  }

  if (front) {
    const ex = dir * 1.5;
    if (look.beard && !hijab) drawBeard(ctx, sx, headY, ex, look.beard, look.beardStyle ?? "full");
    // eyes with a tiny highlight
    ctx.fillStyle = "#1F2937";
    ctx.beginPath();
    ctx.ellipse(sx - 3.6 + ex, faceY + 1, 1.3, 1.7, 0, 0, Math.PI * 2);
    ctx.ellipse(sx + 3.6 + ex, faceY + 1, 1.3, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(sx - 3.2 + ex, faceY + 0.4, 0.45, 0, Math.PI * 2);
    ctx.arc(sx + 4 + ex, faceY + 0.4, 0.45, 0, Math.PI * 2);
    ctx.fill();
    // eyebrows
    ctx.strokeStyle = hijab ? "#3B2416" : shade(e.hair, -0.05);
    ctx.lineWidth = 1.15;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx - 5.3 + ex, faceY - 2.2);
    ctx.quadraticCurveTo(sx - 3.6 + ex, faceY - 3.2, sx - 2.1 + ex, faceY - 2.5);
    ctx.moveTo(sx + 2.1 + ex, faceY - 2.5);
    ctx.quadraticCurveTo(sx + 3.6 + ex, faceY - 3.2, sx + 5.3 + ex, faceY - 2.2);
    ctx.stroke();
    ctx.lineCap = "butt";
    // nose
    ctx.strokeStyle = shade(e.skin, -0.2);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(sx + ex * 1.3, faceY + 2.3, 0.9, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    if (!look.beard) {
      ctx.fillStyle = "rgba(244,114,182,0.32)";
      ctx.beginPath();
      ctx.ellipse(sx - 6 + ex, faceY + 4, 2, 1.2, 0, 0, Math.PI * 2);
      ctx.ellipse(sx + 6 + ex, faceY + 4, 2, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7C2D12";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx + ex, faceY + 4.2, 1.8, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    if (look.glasses) {
      ctx.strokeStyle = "#1F2937";
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1.1;
      for (const gx of [sx - 3.6 + ex, sx + 3.6 + ex]) {
        ctx.beginPath();
        if (look.glasses === "round") ctx.arc(gx, faceY + 1, 2.9, 0, Math.PI * 2);
        else ctx.roundRect(gx - 3, faceY - 1.2, 6, 4.4, 1);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(sx - 0.8 + ex, faceY + 0.6);
      ctx.lineTo(sx + 0.8 + ex, faceY + 0.6);
      ctx.stroke();
    }
  }
  if (look.earrings && !hijab) {
    ctx.fillStyle = look.earrings;
    for (const ox of front ? [-9.6, 9.6] : [-9.8, 9.8]) {
      ctx.beginPath();
      ctx.arc(sx + ox, headY + 5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (!hijab) drawFrontHair(ctx, e.hairStyle, e.hair, sx, headY, front, dir);

  // headwear
  switch (look.headwear) {
    case "beanie":
      rr(ctx, sx - 11, headY - 12.5, 22, 11, 7, hw);
      rr(ctx, sx - 11.4, headY - 4.6, 22.8, 3.8, 1.8, shade(hw, 0.18));
      ctx.fillStyle = shade(hw, 0.3);
      ctx.beginPath();
      ctx.arc(sx, headY - 13, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "beret":
      ctx.fillStyle = hw;
      ctx.beginPath();
      ctx.ellipse(sx - dir * 2, headY - 9, 12, 4.4, -dir * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx - dir * 1, headY - 13.2, 1.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "headphones":
      ctx.strokeStyle = hw;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(sx, headY, 12, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      rr(ctx, sx - 13.5, headY - 4, 4.6, 8.5, 2.2, hw);
      rr(ctx, sx + 8.9, headY - 4, 4.6, 8.5, 2.2, hw);
      ctx.fillStyle = "#22D3EE";
      ctx.fillRect(sx + (dir > 0 ? 10.4 : -12), headY - 1, 1.6, 2);
      break;
    case "headset": {
      ctx.strokeStyle = hw;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, headY, 11.2, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      const side = -dir;
      rr(ctx, sx + side * 10.5 - 2, headY - 2.5, 4, 6, 2, hw);
      if (front) {
        ctx.beginPath();
        ctx.moveTo(sx + side * 10.5, headY + 3);
        ctx.quadraticCurveTo(sx + side * 8, headY + 7.5, sx + side * 3.5, headY + 6.5);
        ctx.stroke();
        ctx.fillStyle = hw;
        ctx.beginPath();
        ctx.arc(sx + side * 3.3, headY + 6.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  if (pose.hat && !hijab) holidayHat(ctx, sx, headY, dir, pose.hat === 2);
  ctx.restore();
}

/** A Santa hat (red, white trim and bobble) or an elf hat (green, taller, a little bell), over the hair. */
function holidayHat(ctx: CanvasRenderingContext2D, sx: number, headY: number, dir: number, elf: boolean) {
  const body = elf ? "#16A34A" : "#DC2626";
  const trim = elf ? "#FACC15" : "#F8FAFC";
  const tipX = sx - dir * (elf ? 5 : 9), tipY = headY - (elf ? 26 : 21);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(sx - 10.5, headY - 8);
  ctx.quadraticCurveTo(sx - 6, headY - 17, tipX, tipY);
  ctx.quadraticCurveTo(sx + 4, headY - 16, sx + 10.5, headY - 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(body, -0.18);
  ctx.beginPath();
  ctx.moveTo(sx + 2, headY - 9);
  ctx.quadraticCurveTo(sx + 4, headY - 15, tipX, tipY);
  ctx.quadraticCurveTo(sx + 6, headY - 14, sx + 10.5, headY - 8);
  ctx.closePath();
  ctx.fill();
  rr(ctx, sx - 11.6, headY - 10.2, 23.2, 4.4, 2.2, trim);
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.arc(tipX, tipY, elf ? 1.8 : 2.8, 0, Math.PI * 2);
  ctx.fill();
}

function scaleAround(ctx: CanvasRenderingContext2D, x: number, y: number, k: number) {
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.translate(-x, -y);
}

/** Height (px above the feet) where a status bubble should sit. */
export function headTopOffset(sitting: boolean): number {
  return sitting ? 64 : 60;
}
