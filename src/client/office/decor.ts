// Office upgrades unlocked by levelling up (purely visual): plants and a rug, a big espresso
// machine, floor lamps, framed wall art, a ping-pong table, a team photo board and window planters,
// a trophy shelf, a fish tank and a neon sign.
import { drawStatsScreen, STATS_SCREEN, type DayStats, type LobbyExtra } from "./statsboard";
import type { LobbyNews } from "../../shared/news";
import { TEAM, TEAM_BY_ID } from "../../shared/team";
import { box, drawFurniture, flatRect, iso, poly, shade, type BoxColors, type Pt } from "./draw";
import { NORTH_WINDOWS, WEST_WINDOWS, type Tile } from "./layout";

const tone = (c: string): BoxColors => ({ top: c, left: shade(c, -0.1), right: shade(c, -0.2) });
const DARK: BoxColors = { top: "#3A4458", left: "#2B3343", right: "#232A38" };

function dot(ctx: CanvasRenderingContext2D, p: Pt, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Tiles the upgrades stand on (blocked for walking). */
export function decorTiles(level: number): Tile[] {
  const t: Tile[] = [];
  if (level >= 2) t.push({ x: 0, y: 7 }, { x: 4, y: 12 });
  if (level >= 4) t.push({ x: 4, y: 7 }, { x: 9, y: 15 }, { x: 23, y: 8 });
  if (level >= 6) t.push({ x: 7, y: 13 }, { x: 8, y: 13 });
  if (level >= 9) t.push({ x: 19, y: 15 }, { x: 20, y: 15 });
  return t;
}

/** The trophy shelf replaces the cabinet in Jason's office at this tile. */
export const TROPHY_TILE = { x: 23, y: 14 };

export function trophyQuad(): Pt[] {
  const { x, y } = TROPHY_TILE;
  return [iso(x + 0.1, y + 0.9, 0), iso(x + 0.9, y + 0.9, 0), iso(x + 0.9, y + 0.15, 0), iso(x + 0.9, y + 0.15, 1.15), iso(x + 0.1, y + 0.15, 1.15), iso(x + 0.1, y + 0.9, 1.15)];
}

// ---------------------------------------------------------------------------------------------
// Floor (drawn with the floor tiles)

export function drawDecorFloor(ctx: CanvasRenderingContext2D, level: number) {
  if (level >= 2) {
    // a big patterned rug for the lounge
    flatRect(ctx, 0.45, 8.35, 4.2, 3.45, "#B4532A");
    flatRect(ctx, 0.62, 8.52, 3.86, 3.11, "#E9C58F");
    flatRect(ctx, 0.8, 8.7, 3.5, 2.75, "#C2693A");
    for (let i = 0; i < 4; i++) flatRect(ctx, 1.05 + i * 0.82, 9.6, 0.5, 0.9, i % 2 ? "#E9C58F" : "#F3DDB4", 0.007);
  } else {
    flatRect(ctx, 0.7, 8.55, 3.6, 3.1, "#D8E4FA");
    flatRect(ctx, 0.9, 8.75, 3.2, 2.7, "#E6EEFC");
  }
}

// ---------------------------------------------------------------------------------------------
// Walls (drawn right after the back walls, before depth-sorted furniture)

/** Draw in the plane of the x = 0 wall: local x runs left→right on screen (towards -y), 1 px = 1/32 tile; local y runs down, 1 px = 1/40 height. */
function onWallX(ctx: CanvasRenderingContext2D, yLeft: number, zTop: number, draw: () => void) {
  const o = iso(0.01, yLeft, zTop);
  ctx.save();
  ctx.transform(1, -0.5, 0, 1, o.x, o.y);
  draw();
  ctx.restore();
}

function wallArt(ctx: CanvasRenderingContext2D, art: HTMLImageElement | null) {
  const y0 = 8.35;
  const y1 = 11.15;
  const z0 = 0.95;
  const z1 = 1.9;
  const w = (y1 - y0) * 32;
  const h = (z1 - z0) * 40;
  onWallX(ctx, y1, z1, () => {
    ctx.fillStyle = "rgba(15,23,42,0.18)";
    ctx.fillRect(2, 2, w, h);
    ctx.fillStyle = "#3B2A1E";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#F8F4EC";
    ctx.fillRect(2.2, 2.2, w - 4.4, h - 4.4);
    const ix = 4.6;
    const iy = 4.6;
    const iw = w - 9.2;
    const ih = h - 9.2;
    if (art && art.complete && art.naturalWidth) {
      // cover-fit the image inside the mat
      const s = Math.max(iw / art.naturalWidth, ih / art.naturalHeight);
      const sw = iw / s;
      const sh = ih / s;
      ctx.drawImage(art, (art.naturalWidth - sw) / 2, (art.naturalHeight - sh) / 2, sw, sh, ix, iy, iw, ih);
    } else {
      // an abstract placeholder until the visitor frames one of Pablo's images
      const g = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
      g.addColorStop(0, "#FDE68A");
      g.addColorStop(1, "#F9A8D4");
      ctx.fillStyle = g;
      ctx.fillRect(ix, iy, iw, ih);
      ctx.fillStyle = "#2F5BEA";
      ctx.beginPath();
      ctx.arc(ix + iw * 0.32, iy + ih * 0.55, ih * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#14B8A6";
      ctx.fillRect(ix + iw * 0.55, iy + ih * 0.2, iw * 0.28, ih * 0.6);
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(ix + iw * 0.1, iy + ih * 0.82, iw * 0.8, 1.2);
    }
  });
}

function photoBoard(ctx: CanvasRenderingContext2D) {
  const y0 = 1.4;
  const y1 = 4.6;
  const z1 = 2.05;
  const w = (y1 - y0) * 32;
  const h = 46;
  onWallX(ctx, y1, z1, () => {
    ctx.fillStyle = "#8B5E3C";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#C9A274";
    ctx.fillRect(1.6, 1.6, w - 3.2, h - 3.2);
    ctx.fillStyle = "#1E293B";
    ctx.font = "800 4px Inter, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText("OUR TEAM", 4, 5.5);
    const people = TEAM.filter((e) => e.id !== "rosa").concat(TEAM_BY_ID.rosa);
    people.forEach((e, i) => {
      const col = i % 7;
      const row = Math.floor(i / 7);
      const x = 3 + col * ((w - 6) / 7);
      const y = 9 + row * 12;
      const tilt = ((i * 37) % 7) - 3;
      ctx.save();
      ctx.translate(x + 7, y + 5);
      ctx.rotate((tilt * Math.PI) / 180);
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(-6.2, -4.4, 13, 11);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-6.5, -5, 13, 11);
      ctx.fillStyle = shade(e.shirt, 0.55);
      ctx.fillRect(-5.3, -3.9, 10.6, 7);
      ctx.fillStyle = e.shirt;
      ctx.beginPath();
      ctx.ellipse(0, 3.1, 3.6, 2, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = e.skin;
      ctx.beginPath();
      ctx.arc(0, -0.4, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = e.hair;
      ctx.beginPath();
      ctx.arc(0, -1, 2, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#EF4444";
      ctx.beginPath();
      ctx.arc(0, -5, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  });
}

function neonSign(ctx: CanvasRenderingContext2D, t: number) {
  const y0 = 13.15;
  const y1 = 15.85;
  const z1 = 2.25; // above the lobby stats screen
  const w = (y1 - y0) * 32;
  const flicker = Math.sin(t * 23) > 0.985 ? 0.55 : 1;
  onWallX(ctx, y1, z1, () => {
    ctx.fillStyle = "#1E1B3A";
    ctx.beginPath();
    ctx.roundRect(0, 0, w, 22, 4);
    ctx.fill();
    ctx.font = "800 11px 'Space Grotesk', Inter, sans-serif";
    ctx.textBaseline = "middle";
    const agent = ctx.measureText("Agent").width;
    const total = agent + ctx.measureText("Floor").width;
    const x = (w - total) / 2;
    ctx.globalAlpha = flicker;
    ctx.shadowBlur = 9;
    ctx.shadowColor = "#60A5FA";
    ctx.fillStyle = "#DBEAFE";
    ctx.fillText("Agent", x, 11.5);
    ctx.shadowColor = "#FFB020";
    ctx.fillStyle = "#FFE7A8";
    ctx.fillText("Floor", x + agent, 11.5);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  });
}

const Y_WINDOWS = NORTH_WINDOWS;
const X_WINDOWS = WEST_WINDOWS;
const FLOWER = ["#F472B6", "#FBBF24", "#F87171", "#A78BFA", "#FFFFFF"];

function planters(ctx: CanvasRenderingContext2D) {
  for (const [a, b] of Y_WINDOWS) {
    box(ctx, a + 0.08, 0.01, 0.6, b - a - 0.16, 0.16, 0.14, tone("#9A6B4A"));
    for (let i = 0; i < 6; i++) {
      const p = iso(a + 0.22 + (i * (b - a - 0.44)) / 5, 0.09, 0.8);
      dot(ctx, { x: p.x, y: p.y + 1 }, 3.2, i % 2 ? "#3FA66B" : "#2F8F5B");
      dot(ctx, { x: p.x + 1, y: p.y - 1.6 }, 1.6, FLOWER[i % FLOWER.length]);
    }
  }
  for (const [a, b] of X_WINDOWS) {
    box(ctx, 0.01, a + 0.08, 0.6, 0.16, b - a - 0.16, 0.14, tone("#9A6B4A"));
    for (let i = 0; i < 6; i++) {
      const p = iso(0.09, a + 0.22 + (i * (b - a - 0.44)) / 5, 0.8);
      dot(ctx, { x: p.x, y: p.y + 1 }, 3.2, i % 2 ? "#3FA66B" : "#2F8F5B");
      dot(ctx, { x: p.x - 1, y: p.y - 1.6 }, 1.6, FLOWER[(i + 2) % FLOWER.length]);
    }
  }
}

/** The lobby stats screen behind reception (always there, from level 0). */
export function drawStatsWall(ctx: CanvasRenderingContext2D, stats: DayStats | null, t: number, news?: LobbyNews | null, extra?: LobbyExtra | null) {
  const S = STATS_SCREEN;
  const w = (S.y1 - S.y0) * 32;
  const h = (S.z1 - S.z0) * 40;
  onWallX(ctx, S.y1, S.z1, () => {
    ctx.fillStyle = "rgba(15,23,42,0.18)";
    ctx.fillRect(1.5, 1.5, w, h);
    drawStatsScreen(ctx, w, h, stats, t, news, extra);
  });
}

export function drawDecorWalls(ctx: CanvasRenderingContext2D, level: number, t: number, art: HTMLImageElement | null) {
  if (level >= 5) wallArt(ctx, art);
  if (level >= 7) {
    photoBoard(ctx);
    planters(ctx);
  }
  if (level >= 10) neonSign(ctx, t);
}

// ---------------------------------------------------------------------------------------------
// Standing items (depth-sorted with furniture and people)

function floorLamp(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  const base = iso(cx, cy, 0);
  ctx.fillStyle = "#1F2937";
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, 7, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const top = iso(cx, cy, 1.55);
  ctx.strokeStyle = "#374151";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  // warm glow
  const pulse = 0.9 + 0.1 * Math.sin(t * 1.7 + x);
  const g = ctx.createRadialGradient(top.x, top.y + 4, 1, top.x, top.y + 4, 34);
  g.addColorStop(0, `rgba(255,214,140,${0.45 * pulse})`);
  g.addColorStop(1, "rgba(255,214,140,0)");
  ctx.fillStyle = g;
  ctx.fillRect(top.x - 36, top.y - 30, 72, 72);
  // shade
  ctx.fillStyle = "#FDE7C1";
  ctx.beginPath();
  ctx.moveTo(top.x - 5, top.y - 9);
  ctx.lineTo(top.x + 5, top.y - 9);
  ctx.lineTo(top.x + 8.5, top.y + 1);
  ctx.lineTo(top.x - 8.5, top.y + 1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#E8C48C";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = "#FFF7E0";
  ctx.beginPath();
  ctx.ellipse(top.x, top.y + 1, 8.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function espresso(ctx: CanvasRenderingContext2D, t: number) {
  // replaces the small machine on the coffee bar at (5..7, 7)
  const x = 6.0;
  const y = 7.18;
  const z = 0.78;
  box(ctx, x, y, z, 0.8, 0.58, 0.62, { top: "#E5E7EB", left: "#B8BEC8", right: "#9CA3AF" });
  box(ctx, x + 0.04, y + 0.58, z + 0.36, 0.72, 0.04, 0.2, { top: "#1F2937", left: "#111827", right: "#111827" });
  // gauges and group heads
  dot(ctx, iso(x + 0.25, y + 0.6, z + 0.46), 2.2, "#FFFFFF");
  dot(ctx, iso(x + 0.55, y + 0.6, z + 0.46), 2.2, "#FFFFFF");
  dot(ctx, iso(x + 0.25, y + 0.6, z + 0.46), 0.8, "#EF4444");
  dot(ctx, iso(x + 0.55, y + 0.6, z + 0.46), 0.8, "#22C55E");
  for (const gx of [0.22, 0.58]) {
    box(ctx, x + gx - 0.06, y + 0.48, z + 0.22, 0.12, 0.14, 0.08, DARK);
    box(ctx, x + gx - 0.05, y + 0.66, z, 0.1, 0.1, 0.07, { top: "#FFFFFF", left: "#E2E8F0", right: "#CBD5E1" });
  }
  // cups warming on top
  for (let i = 0; i < 3; i++) box(ctx, x + 0.12 + i * 0.22, y + 0.2, z + 0.62, 0.1, 0.1, 0.07, { top: "#FFFFFF", left: "#E2E8F0", right: "#CBD5E1" });
  // steam
  const s = iso(x + 0.4, y + 0.66, z + 0.25);
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 2; i++) {
    const ph = (t * 0.8 + i * 0.5) % 1;
    ctx.globalAlpha = 1 - ph;
    ctx.beginPath();
    ctx.moveTo(s.x + (i ? 4 : -4), s.y - ph * 18);
    ctx.quadraticCurveTo(s.x + (i ? 7 : -1), s.y - ph * 18 - 5, s.x + (i ? 4 : -4), s.y - ph * 18 - 10);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function pingPong(ctx: CanvasRenderingContext2D, t: number) {
  const x = 7;
  const y = 13;
  for (const [lx, ly] of [
    [0.25, 0.2],
    [1.75, 0.2],
    [0.25, 0.75],
    [1.75, 0.75],
  ]) box(ctx, x + lx, y + ly, 0, 0.05, 0.05, 0.5, DARK);
  box(ctx, x + 0.05, y + 0.1, 0.5, 1.9, 0.8, 0.05, { top: "#1D6F4A", left: "#155A3B", right: "#124D33" });
  // white lines and net
  const line = (a: Pt, b: Pt) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 0.8;
  poly(ctx, [iso(x + 0.1, y + 0.15, 0.551), iso(x + 1.9, y + 0.15, 0.551), iso(x + 1.9, y + 0.85, 0.551), iso(x + 0.1, y + 0.85, 0.551)], undefined, "rgba(255,255,255,0.85)", 0.8);
  line(iso(x + 0.1, y + 0.5, 0.551), iso(x + 1.9, y + 0.5, 0.551));
  poly(ctx, [iso(x + 1, y + 0.08, 0.55), iso(x + 1, y + 0.92, 0.55), iso(x + 1, y + 0.92, 0.66), iso(x + 1, y + 0.08, 0.66)], "rgba(255,255,255,0.55)", "#E2E8F0", 0.6);
  // paddles resting on the table
  dot(ctx, iso(x + 0.45, y + 0.35, 0.56), 3.4, "#DC2626");
  dot(ctx, iso(x + 1.55, y + 0.68, 0.56), 3.4, "#1D4ED8");
  // a ball bouncing back and forth
  const ph = (t * 0.55) % 2;
  const u = ph < 1 ? ph : 2 - ph;
  const bx = x + 0.3 + u * 1.4;
  const hop = Math.abs(Math.sin(u * Math.PI * 2)) * 0.35;
  const shadow = iso(bx, y + 0.5, 0.552);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(shadow.x, shadow.y, 1.8, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  dot(ctx, iso(bx, y + 0.5, 0.6 + hop), 1.6, "#FFFFFF");
}

function trophyShelf(ctx: CanvasRenderingContext2D, trophies: number, t: number) {
  const { x, y } = TROPHY_TILE;
  box(ctx, x + 0.1, y + 0.15, 0, 0.8, 0.75, 1.1, { top: "#6B4A33", left: "#7A5134", right: "#5E3F2B" });
  // shelves seen through the open front (+y face)
  const shelves = [0.12, 0.58];
  for (const z of shelves) poly(ctx, [iso(x + 0.16, y + 0.89, z), iso(x + 0.84, y + 0.89, z), iso(x + 0.84, y + 0.89, z + 0.42), iso(x + 0.16, y + 0.89, z + 0.42)], "#3B2A1E");
  const n = Math.max(1, Math.min(6, trophies));
  for (let i = 0; i < n; i++) {
    const z = shelves[Math.floor(i / 3)] + 0.02;
    const u = 0.26 + (i % 3) * 0.24;
    const p = iso(x + u, y + 0.88, z);
    const gold = i % 3 === 1 ? "#C0C7D2" : i % 3 === 2 ? "#CD8B4A" : "#FFC531";
    ctx.fillStyle = shade(gold, -0.25);
    ctx.fillRect(p.x - 2.6, p.y - 2.2, 5.2, 2.2);
    ctx.fillStyle = gold;
    ctx.fillRect(p.x - 0.8, p.y - 6, 1.6, 3.8);
    ctx.beginPath();
    ctx.moveTo(p.x - 3.4, p.y - 11.5);
    ctx.lineTo(p.x + 3.4, p.y - 11.5);
    ctx.quadraticCurveTo(p.x + 3, p.y - 5.5, p.x, p.y - 5.5);
    ctx.quadraticCurveTo(p.x - 3, p.y - 5.5, p.x - 3.4, p.y - 11.5);
    ctx.fill();
    const glint = 0.5 + 0.5 * Math.sin(t * 2 + i);
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * glint})`;
    ctx.fillRect(p.x - 2, p.y - 10.8, 0.9, 3);
  }
  // glass front
  poly(ctx, [iso(x + 0.1, y + 0.9, 0), iso(x + 0.9, y + 0.9, 0), iso(x + 0.9, y + 0.9, 1.04), iso(x + 0.1, y + 0.9, 1.04)], "rgba(186,230,253,0.18)", "#7A5134", 1.2);
  box(ctx, x + 0.06, y + 0.12, 1.04, 0.88, 0.8, 0.08, tone("#7A5134"));
  // the biggest cup stands on top
  const top = iso(x + 0.5, y + 0.52, 1.12);
  ctx.fillStyle = "#D18C0B";
  ctx.fillRect(top.x - 4, top.y - 3, 8, 3);
  ctx.fillStyle = "#FFC531";
  ctx.fillRect(top.x - 1, top.y - 8, 2, 5);
  ctx.beginPath();
  ctx.moveTo(top.x - 5, top.y - 16);
  ctx.lineTo(top.x + 5, top.y - 16);
  ctx.quadraticCurveTo(top.x + 4.5, top.y - 7.5, top.x, top.y - 7.5);
  ctx.quadraticCurveTo(top.x - 4.5, top.y - 7.5, top.x - 5, top.y - 16);
  ctx.fill();
}

function fishTank(ctx: CanvasRenderingContext2D, t: number) {
  const x = 19;
  const y = 15;
  box(ctx, x + 0.1, y + 0.2, 0, 1.8, 0.6, 0.55, tone("#334155"));
  const z0 = 0.55;
  const h = 0.62;
  // water (back faces first, then the front glass)
  poly(ctx, [iso(x + 0.12, y + 0.22, z0), iso(x + 1.88, y + 0.22, z0), iso(x + 1.88, y + 0.22, z0 + h), iso(x + 0.12, y + 0.22, z0 + h)], "#1E6FA8");
  poly(ctx, [iso(x + 0.12, y + 0.22, z0), iso(x + 0.12, y + 0.78, z0), iso(x + 0.12, y + 0.78, z0 + h), iso(x + 0.12, y + 0.22, z0 + h)], "#2A86C4");
  // sand, plants, castle
  poly(ctx, [iso(x + 0.12, y + 0.22, z0 + 0.06), iso(x + 1.88, y + 0.22, z0 + 0.06), iso(x + 1.88, y + 0.78, z0 + 0.06), iso(x + 0.12, y + 0.78, z0 + 0.06)], "#E9D3A5");
  for (const [u, hgt] of [
    [0.35, 0.42],
    [0.55, 0.3],
    [1.5, 0.46],
    [1.7, 0.32],
  ]) {
    const b = iso(x + u, y + 0.45, z0 + 0.06);
    const sway = Math.sin(t * 1.6 + u * 5) * 2.5;
    ctx.strokeStyle = "#22A35A";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.quadraticCurveTo(b.x + sway, b.y - hgt * 20, b.x + sway * 0.6, b.y - hgt * 40);
    ctx.stroke();
  }
  box(ctx, x + 0.95, y + 0.4, z0 + 0.06, 0.18, 0.15, 0.2, tone("#A8A29E"));
  // fish
  const fish = [
    { c: "#FF8A3D", sp: 0.35, lane: 0.38, zz: 0.38, ph: 0 },
    { c: "#FACC15", sp: 0.5, lane: 0.6, zz: 0.25, ph: 1.7 },
    { c: "#F472B6", sp: 0.28, lane: 0.5, zz: 0.48, ph: 3.1 },
  ];
  for (const f of fish) {
    const k = (Math.sin(t * f.sp + f.ph) + 1) / 2;
    const dir = Math.cos(t * f.sp + f.ph) >= 0 ? 1 : -1;
    const p = iso(x + 0.3 + k * 1.4, y + f.lane, z0 + f.zz + Math.sin(t * 2 + f.ph) * 0.02);
    ctx.fillStyle = f.c;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 3.2, 1.9, dir > 0 ? 0.45 : -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x - dir * 2.6, p.y - dir * 1.1);
    ctx.lineTo(p.x - dir * 5.2, p.y - dir * 2.4 - 1.6);
    ctx.lineTo(p.x - dir * 5.2, p.y - dir * 2.4 + 1.8);
    ctx.closePath();
    ctx.fill();
  }
  // bubbles
  for (let i = 0; i < 4; i++) {
    const ph = (t * 0.45 + i * 0.27) % 1;
    const p = iso(x + 1.05 + Math.sin(i * 2.1 + t) * 0.03, y + 0.47, z0 + 0.25 + ph * (h - 0.3));
    ctx.strokeStyle = `rgba(255,255,255,${0.8 - ph * 0.6})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 0.9 + ph * 0.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  // front glass, rim and light
  poly(ctx, [iso(x + 0.12, y + 0.78, z0), iso(x + 1.88, y + 0.78, z0), iso(x + 1.88, y + 0.78, z0 + h), iso(x + 0.12, y + 0.78, z0 + h)], "rgba(125,211,252,0.22)", "#94A3B8", 0.8);
  poly(ctx, [iso(x + 1.88, y + 0.22, z0), iso(x + 1.88, y + 0.78, z0), iso(x + 1.88, y + 0.78, z0 + h), iso(x + 1.88, y + 0.22, z0 + h)], "rgba(125,211,252,0.3)", "#94A3B8", 0.8);
  box(ctx, x + 0.08, y + 0.18, z0 + h, 1.84, 0.64, 0.06, DARK);
}

export interface DecorItem {
  k: number;
  draw: () => void;
}

export function decorItems(ctx: CanvasRenderingContext2D, level: number, t: number, trophies: number): DecorItem[] {
  const items: DecorItem[] = [];
  if (level >= 2) {
    items.push({ k: 7.5 - 0.5 + 1, draw: () => drawFurniture(ctx, { kind: "bigPlant", x: 0, y: 7, w: 1, d: 1 }) });
    items.push({ k: 4 + 12 + 0.5, draw: () => drawFurniture(ctx, { kind: "plant", x: 4, y: 12, w: 1, d: 1 }) });
  }
  if (level >= 3) items.push({ k: 6.5 + 7.5 + 0.05, draw: () => espresso(ctx, t) });
  if (level >= 4) {
    for (const [x, y] of [
      [4, 7],
      [9, 15],
      [23, 8],
    ]) items.push({ k: x + y + 1, draw: () => floorLamp(ctx, x, y, t) });
  }
  if (level >= 6) items.push({ k: 7 + 13 + 1.4, draw: () => pingPong(ctx, t) });
  if (level >= 8) items.push({ k: TROPHY_TILE.x + TROPHY_TILE.y + 1, draw: () => trophyShelf(ctx, trophies, t) });
  if (level >= 9) items.push({ k: 19 + 15 + 1.4, draw: () => fishTank(ctx, t) });
  return items;
}
