// The world around the office: a diorama with a city skyline behind, a street in front and a park on the right.
import type { Employee, HairStyle } from "../../shared/team";
import { box, drawCharacter, iso, poly, shade, type Pt } from "./draw";
import { GRID_H, GRID_W, type Facing } from "./layout";

/** Ground level outside (the office floor slab is 0.35 high). */
const G = -0.35;
export const WORLD = { x0: -9, x1: GRID_W + 10, y0: -9, y1: GRID_H + 11 };

const ROAD = { y0: GRID_H + 4, y1: GRID_H + 8 };
const WALK_NEAR = { y0: GRID_H + 2.6, y1: ROAD.y0 };
const WALK_FAR = { y0: ROAD.y1, y1: ROAD.y1 + 1.4 };
const POND = { x: GRID_W + 5.5, y: 7.2, r: 2.5 };
const PARK_LOT = { x0: GRID_W + 1.6, x1: GRID_W + 8.6, y0: GRID_H - 1.8, y1: GRID_H + 2.4 };

type Drawable = { k: number; draw: (ctx: CanvasRenderingContext2D, t: number) => void };

const g = (x: number, y: number, dz = 0.004) => iso(x, y, G + dz);

function rect(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, fill: string, dz = 0.004, stroke?: string) {
  poly(ctx, [g(x0, y0, dz), g(x1, y0, dz), g(x1, y1, dz), g(x0, y1, dz)], fill, stroke, 0.6);
}

/** Circle of radius r (in tiles) on the ground, as an iso ellipse. */
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string, dz = 0.004, ry = r) {
  const pts: Pt[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    pts.push(g(cx + Math.cos(a) * r, cy + Math.sin(a) * ry, dz));
  }
  poly(ctx, pts, fill);
}

// seeded pseudo-random, so the city looks the same every frame
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ---------------------------------------------------------------------------------------------
// Sky (screen space, drawn before the camera transform)

const CLOUDS = Array.from({ length: 7 }, (_, i) => {
  const r = rng(91 + i * 7);
  return { x: r() * 1600, y: 0.05 + r() * 0.3, s: 0.6 + r() * 0.9, v: 6 + r() * 10 };
});

export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dpr: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#8EC9F5");
  sky.addColorStop(0.55, "#CFE9FB");
  sky.addColorStop(1, "#EEF7FD");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // soft sun glow
  const sun = ctx.createRadialGradient(w * 0.82, h * 0.1, 0, w * 0.82, h * 0.1, h * 0.45);
  sun.addColorStop(0, "rgba(255,247,214,0.85)");
  sun.addColorStop(1, "rgba(255,247,214,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);
  const span = w + 400 * dpr;
  for (const c of CLOUDS) {
    const x = ((c.x * dpr + t * c.v * dpr) % span) - 200 * dpr;
    const y = c.y * h;
    const s = c.s * dpr;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(x, y, 46 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 22 * s, y + 3 * s, 26 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 10 * s, y - 9 * s, 26 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 30 * s, y + 2 * s, 22 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------------------------
// Ground: grass, street, sidewalks, paths, pond (flat, drawn before everything else)

export function drawGround(ctx: CanvasRenderingContext2D, t: number) {
  const { x0, x1, y0, y1 } = WORLD;
  // the diorama block
  box(ctx, x0, y0, G - 1.1, x1 - x0, y1 - y0, 1.1, { top: "#8BC965", left: "#8A6A4A", right: "#6F5338" });
  // soil layers on the sides
  poly(ctx, [iso(x0, y1, G - 0.25), iso(x1, y1, G - 0.25), iso(x1, y1, G - 0.05), iso(x0, y1, G - 0.05)], "#5E9E43");
  poly(ctx, [iso(x1, y0, G - 0.25), iso(x1, y1, G - 0.25), iso(x1, y1, G - 0.05), iso(x1, y0, G - 0.05)], "#4F8A37");
  // mowed lawn stripes
  for (let x = x0; x < x1; x += 2) {
    if (((x - x0) / 2) % 2 === 0) rect(ctx, x, y0, Math.min(x + 2, x1), y1, "rgba(255,255,255,0.06)", 0.001);
  }

  // sidewalks
  rect(ctx, x0, WALK_NEAR.y0, x1, WALK_NEAR.y1, "#D6DCE4");
  rect(ctx, x0, WALK_FAR.y0, x1, WALK_FAR.y1, "#D6DCE4");
  ctx.strokeStyle = "rgba(100,116,139,0.25)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let x = x0 + 1; x < x1; x += 1.2) {
    for (const [a, b] of [
      [WALK_NEAR.y0, WALK_NEAR.y1],
      [WALK_FAR.y0, WALK_FAR.y1],
    ]) {
      const p = g(x, a, 0.006);
      const q = g(x, b, 0.006);
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
  }
  ctx.stroke();
  // road with curbs and lane markings
  rect(ctx, x0, ROAD.y0, x1, ROAD.y1, "#4B5563");
  rect(ctx, x0, ROAD.y0, x1, ROAD.y0 + 0.12, "#9CA3AF", 0.006);
  rect(ctx, x0, ROAD.y1 - 0.12, x1, ROAD.y1, "#9CA3AF", 0.006);
  const mid = (ROAD.y0 + ROAD.y1) / 2;
  for (let x = x0 + 0.5; x < x1 - 1; x += 1.8) rect(ctx, x, mid - 0.05, x + 0.9, mid + 0.05, "#F8FAFC", 0.006);
  // zebra crossing in front of the entrance
  for (let x = 0.2; x < 2.4; x += 0.42) rect(ctx, x, ROAD.y0 + 0.25, x + 0.22, ROAD.y1 - 0.25, "rgba(248,250,252,0.92)", 0.007);

  // paths: entrance → sidewalk, walkway along the building, park path
  rect(ctx, 0.15, GRID_H, 2.05, WALK_NEAR.y0, "#E7D7B6", 0.005, "rgba(120,100,70,0.25)");
  rect(ctx, GRID_W + 0.15, -0.6, GRID_W + 1.1, WALK_NEAR.y0, "#E7D7B6", 0.005);
  rect(ctx, -0.6, GRID_H + 0.15, GRID_W + 1.1, GRID_H + 0.9, "#E7D7B6", 0.005);
  rect(ctx, POND.x - 0.55, POND.y + POND.r + 0.3, POND.x + 0.55, PARK_LOT.y0, "#E7D7B6", 0.005);
  disc(ctx, POND.x, POND.y, POND.r + 0.75, "#E7D7B6", 0.005);

  // parking lot
  rect(ctx, PARK_LOT.x0, PARK_LOT.y0, PARK_LOT.x1, WALK_NEAR.y0, "#6B7280");
  for (let x = PARK_LOT.x0 + 0.2; x <= PARK_LOT.x1; x += 1.7) rect(ctx, x, PARK_LOT.y0 + 0.2, x + 0.07, PARK_LOT.y1 - 0.4, "#F1F5F9", 0.006);

  // pond with stone rim, ripples and sparkle
  disc(ctx, POND.x, POND.y, POND.r + 0.25, "#A8A29E", 0.006);
  disc(ctx, POND.x, POND.y, POND.r, "#4F9FE8", 0.008);
  disc(ctx, POND.x - 0.3, POND.y - 0.3, POND.r * 0.72, "#6BB4F0", 0.009);
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.35 + i / 3) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.45 * (1 - ph)})`;
    ctx.lineWidth = 1;
    const pts: Pt[] = [];
    for (let a = 0; a <= 28; a++) {
      const th = (a / 28) * Math.PI * 2;
      pts.push(g(POND.x + Math.cos(th) * (0.55 + ph * 1.6), POND.y + Math.sin(th) * (0.55 + ph * 1.6), 0.01));
    }
    ctx.beginPath();
    pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  // lily pads
  for (const [dx, dy] of [
    [-1.4, 0.6],
    [1.2, -1.1],
    [0.9, 1.3],
  ]) {
    disc(ctx, POND.x + dx, POND.y + dy, 0.28, "#3F9142", 0.011);
  }

  // flower beds (flat soil, the flowers are drawn as props)
  for (const b of FLOWER_BEDS) rect(ctx, b.x0, b.y0, b.x1, b.y1, "#7A5536", 0.006, "#5E3F27");
}

const FLOWER_BEDS = [
  { x0: 3, y0: GRID_H + 1.2, x1: 9, y1: GRID_H + 2.1 },
  { x0: 11, y0: GRID_H + 1.2, x1: 17, y1: GRID_H + 2.1 },
  { x0: GRID_W + 1.6, y0: 1, x1: GRID_W + 2.6, y1: 4.2 },
];
const FLOWER_COLORS = ["#F43F5E", "#FACC15", "#F472B6", "#FB923C", "#A78BFA", "#F8FAFC"];

// ---------------------------------------------------------------------------------------------
// Props

function tree(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, hue: number, t: number, kind: "round" | "pine") {
  const base = g(x, y);
  ctx.fillStyle = "rgba(15,23,42,0.16)";
  ctx.beginPath();
  ctx.ellipse(base.x + 6 * size, base.y + 2, 22 * size, 10 * size, 0, 0, Math.PI * 2);
  ctx.fill();
  const sway = Math.sin(t * 0.9 + x * 1.7 + y) * 1.2 * size;
  const trunkTop = iso(x, y, G + 0.9 * size);
  ctx.fillStyle = "#7A5230";
  ctx.beginPath();
  ctx.moveTo(base.x - 3 * size, base.y);
  ctx.lineTo(trunkTop.x - 2 * size + sway * 0.3, trunkTop.y);
  ctx.lineTo(trunkTop.x + 2 * size + sway * 0.3, trunkTop.y);
  ctx.lineTo(base.x + 3 * size, base.y);
  ctx.fill();
  ctx.fillStyle = "#5C3D22";
  ctx.fillRect(base.x + 0.5 * size, trunkTop.y, 2.4 * size, base.y - trunkTop.y);
  const greens = [
    ["#2F8F3A", "#3FAE4A", "#6BCB5C"],
    ["#1F7A3A", "#2E9A4E", "#57BD6A"],
    ["#4C8C2B", "#64A93A", "#93CF5B"],
  ][hue % 3];
  if (kind === "pine") {
    for (let i = 0; i < 3; i++) {
      const cy = trunkTop.y - (8 + i * 13) * size;
      const wdt = (21 - i * 5) * size;
      ctx.fillStyle = greens[i === 2 ? 1 : 0];
      ctx.beginPath();
      ctx.moveTo(base.x - wdt + sway * (i + 1) * 0.3, cy + 10 * size);
      ctx.lineTo(base.x + sway * (i + 1) * 0.4, cy - 16 * size);
      ctx.lineTo(base.x + wdt + sway * (i + 1) * 0.3, cy + 10 * size);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.moveTo(base.x - wdt * 0.8 + sway * 0.3, cy + 8 * size);
      ctx.lineTo(base.x + sway * 0.4, cy - 14 * size);
      ctx.lineTo(base.x - wdt * 0.1 + sway * 0.3, cy + 9 * size);
      ctx.fill();
    }
    return;
  }
  const cx = base.x + sway;
  const cy = trunkTop.y - 14 * size;
  const blobs: [number, number, number, number][] = [
    [-11, 4, 13, 0],
    [11, 5, 12, 0],
    [0, -6, 16, 1],
    [-7, -12, 11, 1],
    [8, -11, 11, 1],
    [-3, -18, 9, 2],
  ];
  for (const [dx, dy, r, tone] of blobs) {
    const gr = ctx.createRadialGradient(cx + (dx - r * 0.4) * size, cy + (dy - r * 0.4) * size, 1, cx + dx * size, cy + dy * size, r * size);
    gr.addColorStop(0, greens[Math.min(2, tone + 1)]);
    gr.addColorStop(1, greens[tone]);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(cx + dx * size, cy + dy * size, r * size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bush(ctx: CanvasRenderingContext2D, x: number, y: number, s = 1) {
  const p = g(x, y);
  ctx.fillStyle = "rgba(15,23,42,0.12)";
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 1, 12 * s, 5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [dx, dy, r, c] of [
    [-6, -4, 6.5, "#2E8B3E"],
    [6, -4, 6.5, "#2E8B3E"],
    [0, -8, 8, "#3FAE4A"],
    [-2, -11, 4, "#6BCB5C"],
  ] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(p.x + dx * s, p.y + dy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function flowers(ctx: CanvasRenderingContext2D, b: (typeof FLOWER_BEDS)[number], seed: number) {
  const r = rng(seed);
  for (let x = b.x0 + 0.2; x < b.x1 - 0.1; x += 0.32) {
    for (let y = b.y0 + 0.2; y < b.y1 - 0.1; y += 0.3) {
      const p = iso(x + (r() - 0.5) * 0.12, y + (r() - 0.5) * 0.12, G + 0.1);
      ctx.fillStyle = "#3F8F3A";
      ctx.fillRect(p.x - 0.5, p.y, 1, 4);
      ctx.fillStyle = FLOWER_COLORS[Math.floor(r() * FLOWER_COLORS.length)];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FDE68A";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function bench(ctx: CanvasRenderingContext2D, x: number, y: number) {
  box(ctx, x, y, G + 0.25, 1.4, 0.45, 0.07, { top: "#B7793F", left: "#9A6232", right: "#7F4F27" });
  box(ctx, x, y - 0.05, G + 0.32, 1.4, 0.08, 0.32, { top: "#B7793F", left: "#A86C37", right: "#7F4F27" });
  for (const lx of [x + 0.1, x + 1.22]) box(ctx, lx, y + 0.1, G, 0.08, 0.3, 0.25, { top: "#374151", left: "#1F2937", right: "#111827" });
}

function lamp(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const b = g(x, y);
  const top = iso(x, y, G + 1.55);
  ctx.fillStyle = "rgba(15,23,42,0.15)";
  ctx.beginPath();
  ctx.ellipse(b.x, b.y, 5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#334155";
  ctx.fillRect(b.x - 1.2, top.y, 2.4, b.y - top.y);
  ctx.fillRect(b.x - 2.5, b.y - 4, 5, 4);
  ctx.beginPath();
  ctx.ellipse(top.x, top.y - 1, 5, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  const glow = 0.55 + Math.sin(t * 2 + x) * 0.05;
  ctx.fillStyle = `rgba(255,214,120,${glow})`;
  ctx.beginPath();
  ctx.ellipse(top.x, top.y + 2, 3.4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function car(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, alongX: boolean) {
  const L = 1.7;
  const W = 0.85;
  const [w, d] = alongX ? [L, W] : [W, L];
  const x0 = x - w / 2;
  const y0 = y - d / 2;
  const sh = g(x, y);
  ctx.fillStyle = "rgba(15,23,42,0.22)";
  ctx.beginPath();
  ctx.ellipse(sh.x + 2, sh.y + 2, 34, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // wheels
  const wheels = alongX
    ? [
        [x0 + 0.35, y0 + d],
        [x0 + w - 0.35, y0 + d],
        [x0 + w, y0 + 0.2],
      ]
    : [
        [x0 + w, y0 + 0.35],
        [x0 + w, y0 + d - 0.35],
        [x0 + 0.2, y0 + d],
      ];
  ctx.fillStyle = "#111827";
  for (const [wx, wy] of wheels) {
    const p = iso(wx, wy, G + 0.12);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 4.2, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  box(ctx, x0, y0, G + 0.1, w, d, 0.3, { top: shade(color, 0.08), left: color, right: shade(color, -0.18) });
  const [cw, cd] = alongX ? [L * 0.55, W * 0.86] : [W * 0.86, L * 0.55];
  const cx0 = x - cw / 2 + (alongX ? -0.08 : 0);
  const cy0 = y - cd / 2 + (alongX ? 0 : -0.08);
  box(ctx, cx0, cy0, G + 0.4, cw, cd, 0.24, { top: shade(color, 0.12), left: "#BFDBFE", right: "#93C5FD" });
  // headlights on the front face
  const fl = alongX ? iso(x0 + w, y0 + d * 0.25, G + 0.25) : iso(x0 + w * 0.25, y0 + d, G + 0.25);
  const fr = alongX ? iso(x0 + w, y0 + d * 0.75, G + 0.25) : iso(x0 + w * 0.75, y0 + d, G + 0.25);
  ctx.fillStyle = "#FEF3C7";
  for (const p of [fl, fr]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function fountain(ctx: CanvasRenderingContext2D, t: number) {
  const { x, y } = POND;
  box(ctx, x - 0.45, y - 0.45, G, 0.9, 0.9, 0.22, { top: "#E7E5E4", left: "#D6D3D1", right: "#A8A29E" });
  box(ctx, x - 0.12, y - 0.12, G + 0.22, 0.24, 0.24, 0.45, { top: "#E7E5E4", left: "#D6D3D1", right: "#A8A29E" });
  const top = iso(x, y, G + 0.72);
  ctx.strokeStyle = "rgba(186,230,253,0.9)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + t * 0.4;
    const ex = Math.cos(a) * 15;
    const ey = Math.sin(a) * 7;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(top.x + ex * 0.5, top.y - 14 - Math.sin(t * 6 + i) * 1.5, top.x + ex, top.y + 18 + ey);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(224,242,254,0.9)";
  ctx.beginPath();
  ctx.arc(top.x, top.y - 2, 2.6 + Math.sin(t * 8) * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

/** AgentFloor sign on the lawn by the entrance. */
function sign(ctx: CanvasRenderingContext2D, x: number, y: number) {
  box(ctx, x, y, G, 3, 0.3, 0.12, { top: "#CBD5E1", left: "#94A3B8", right: "#64748B" });
  box(ctx, x + 0.1, y + 0.05, G + 0.12, 2.8, 0.2, 0.62, { top: "#2549C8", left: "#2F5BEA", right: "#1E3FAE" });
  const o = iso(x + 0.1, y + 0.25, G + 0.74);
  ctx.save();
  ctx.transform(0.5, 0.25, 0, 1, o.x, o.y);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 15px 'Space Grotesk', system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("AgentFloor", 22, 12.5);
  ctx.fillStyle = "#FFB020";
  ctx.beginPath();
  ctx.moveTo(10, 12.5);
  ctx.lineTo(16, 9.5);
  ctx.lineTo(16, 15.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---- city behind the office ------------------------------------------------------------------

interface Building {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  body: string;
  glass: string;
  seed: number;
}

const BUILDINGS: Building[] = (() => {
  const r = rng(2024);
  const palettes = [
    { body: "#CBD5E1", glass: "#7DB3E8" },
    { body: "#E7DCC8", glass: "#8FB8DE" },
    { body: "#94A3B8", glass: "#A5C9EE" },
    { body: "#F1F5F9", glass: "#6EA8DE" },
    { body: "#D6C3B0", glass: "#9CC3E6" },
    { body: "#B6C4D6", glass: "#C3DDF5" },
  ];
  const out: Building[] = [];
  // row behind the long back wall (y < 0)
  for (let x = -2; x < GRID_W + 8; ) {
    const w = 2.6 + r() * 2.4;
    const p = palettes[Math.floor(r() * palettes.length)];
    out.push({ x, y: -8.4, w: Math.min(w, GRID_W + 9.6 - x), d: 3.2 + r() * 2, h: 3.5 + r() * 6, ...p, seed: Math.floor(r() * 1e6) });
    x += w + 0.5 + r() * 0.6;
  }
  // row behind the short back wall (x < 0)
  for (let y = -2; y < GRID_H + 2.5; ) {
    const d = 2.6 + r() * 2.2;
    const p = palettes[Math.floor(r() * palettes.length)];
    out.push({ x: -8.4, y, w: 3.2 + r() * 2, d: Math.min(d, GRID_H + 2.6 - y), h: 3 + r() * 5.5, ...p, seed: Math.floor(r() * 1e6) });
    y += d + 0.5 + r() * 0.6;
  }
  // corner tower
  out.push({ x: -8.4, y: -8.4, w: 4.6, d: 4.6, h: 11, body: "#64748B", glass: "#8EC5F0", seed: 7 });
  return out;
})();

function building(ctx: CanvasRenderingContext2D, b: Building) {
  const { x, y, w, d, h } = b;
  box(ctx, x, y, G, w, d, h, { top: shade(b.body, 0.1), left: b.body, right: shade(b.body, -0.14) });
  const r = rng(b.seed + 1);
  // floors as glass bands on the two visible faces
  for (let z = 0.45; z < h - 0.3; z += 0.62) {
    const z0 = G + z;
    const z1 = z0 + 0.36;
    poly(ctx, [iso(x + 0.15, y + d, z0), iso(x + w - 0.15, y + d, z0), iso(x + w - 0.15, y + d, z1), iso(x + 0.15, y + d, z1)], b.glass);
    poly(ctx, [iso(x + w, y + 0.15, z0), iso(x + w, y + d - 0.15, z0), iso(x + w, y + d - 0.15, z1), iso(x + w, y + 0.15, z1)], shade(b.glass, -0.12));
    // a few lit / reflective panes
    for (let u = x + 0.3; u < x + w - 0.5; u += 0.55) {
      if (r() < 0.22) {
        poly(ctx, [iso(u, y + d, z0 + 0.04), iso(u + 0.35, y + d, z0 + 0.04), iso(u + 0.35, y + d, z1 - 0.04), iso(u, y + d, z1 - 0.04)], "rgba(255,255,255,0.45)");
      }
    }
  }
  // mullions
  ctx.strokeStyle = shade(b.body, -0.08);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let u = x + 0.8; u < x + w - 0.2; u += 0.8) {
    const p = iso(u, y + d, G + 0.4);
    const q = iso(u, y + d, G + h - 0.3);
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
  // rooftop bits
  if (h > 6) {
    box(ctx, x + w * 0.3, y + d * 0.3, G + h, w * 0.3, d * 0.3, 0.4, { top: "#E2E8F0", left: "#CBD5E1", right: "#94A3B8" });
    if (b.seed % 3 === 0) {
      const a = iso(x + w * 0.45, y + d * 0.45, G + h + 0.4);
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x, a.y - 26);
      ctx.stroke();
      ctx.fillStyle = "#EF4444";
      ctx.beginPath();
      ctx.arc(a.x, a.y - 27, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Moving things: cars and people on the sidewalk

const CARS = [
  { color: "#EF4444", lane: 0, speed: 2.6, off: 0 },
  { color: "#F8FAFC", lane: 0, speed: 2.1, off: 17 },
  { color: "#2563EB", lane: 1, speed: 2.4, off: 6 },
  { color: "#FACC15", lane: 1, speed: 3, off: 26 },
];
const PARKED = [
  { x: PARK_LOT.x0 + 1.05, color: "#0EA5E9" },
  { x: PARK_LOT.x0 + 4.45, color: "#475569" },
];

const PEDESTRIAN_LOOKS: Employee[] = ([
  { shirt: "#F97316", hair: "#1F1A17", hairStyle: "ponytail", skin: "#E8B996" },
  { shirt: "#0EA5E9", hair: "#3B2416", hairStyle: "short", skin: "#C68A63" },
  { shirt: "#84CC16", hair: "#D6B370", hairStyle: "long", skin: "#F3D2B5" },
  { shirt: "#A855F7", hair: "#111827", hairStyle: "bald", skin: "#8D5A3B" },
] as { shirt: string; hair: string; hairStyle: HairStyle; skin: string }[]).map((p, i) => ({
  id: `walker${i}` as Employee["id"],
  name: "",
  role: "",
  bio: "",
  room: "open" as const,
  tier: "none" as const,
  delegatable: false,
  chattable: false,
  skills: "",
  workingStatus: "",
  ...p,
}));
const WALKERS = PEDESTRIAN_LOOKS.map((e, i) => ({ e, dirn: i % 2 === 0 ? 1 : -1, speed: 0.7 + i * 0.12, off: i * 11, y: i % 2 === 0 ? WALK_NEAR.y0 + 0.45 : WALK_NEAR.y1 - 0.4 }));

function wrap(v: number, a: number, b: number) {
  const span = b - a;
  return a + (((v - a) % span) + span) % span;
}

// ---------------------------------------------------------------------------------------------
// Static layout of props

const BACK_TREES: [number, number, number, "round" | "pine"][] = [
  ...Array.from({ length: 9 }, (_, i) => [1.5 + i * 2.7, -1.6, 1.6 + (i % 3) * 0.15, i % 4 === 1 ? "pine" : "round"] as [number, number, number, "round" | "pine"]),
  ...Array.from({ length: 5 }, (_, i) => [-1.6, 1.8 + i * 3.1, 1.55 + (i % 2) * 0.2, i % 3 === 2 ? "pine" : "round"] as [number, number, number, "round" | "pine"]),
];
const PARK_TREES: [number, number, number, "round" | "pine"][] = [
  [GRID_W + 4.2, -1.8, 1.6, "round"],
  [GRID_W + 8, -0.6, 1.45, "pine"],
  [GRID_W + 8.4, 3.6, 1.55, "round"],
  [GRID_W + 9, 6.8, 1.35, "pine"],
  [GRID_W + 8.6, 10.2, 1.5, "round"],
  [GRID_W + 3.4, 11, 1.3, "round"],
  [GRID_W + 7.6, 12.8, 1.25, "pine"],
];
const FRONT_BUSHES: [number, number][] = [
  [-5.2, GRID_H + 1.6],
  [9.9, GRID_H + 1.7],
  [18.2, GRID_H + 1.6],
  [21.6, GRID_H + 1.8],
  [GRID_W + 9, GRID_H + 0.6],
];

/** Behind the office (drawn before it): city and the tree line behind the walls. */
export function backDrawables(): Drawable[] {
  const items: Drawable[] = BUILDINGS.map((b) => ({ k: b.x + b.w + b.y + b.d, draw: (ctx) => building(ctx, b) }));
  for (const [x, y, s, kind] of BACK_TREES) items.push({ k: x + y, draw: (ctx, t) => tree(ctx, x, y, s, Math.round(x + y), t, kind) });
  return items;
}

/** In front of / beside the office (drawn after it). */
export function frontDrawables(t: number): Drawable[] {
  const items: Drawable[] = [];
  for (const [x, y, s, kind] of PARK_TREES) items.push({ k: x + y, draw: (ctx) => tree(ctx, x, y, s, Math.round(x * 3 + y), t, kind) });
  for (const [x, y] of FRONT_BUSHES) items.push({ k: x + y, draw: (ctx) => bush(ctx, x, y) });
  FLOWER_BEDS.forEach((b, i) => items.push({ k: b.x0 + b.y0, draw: (ctx) => flowers(ctx, b, 300 + i) }));
  items.push({ k: POND.x + POND.y, draw: (ctx) => fountain(ctx, t) });
  items.push({ k: POND.x + POND.y + POND.r + 2.4, draw: (ctx) => bench(ctx, POND.x + 1.3, POND.y + POND.r + 1.1) });
  items.push({ k: GRID_W + 5 + 1, draw: (ctx) => bench(ctx, GRID_W + 1.4, 12.8) });
  items.push({ k: -2 + GRID_H + 1, draw: (ctx) => sign(ctx, -3.8, GRID_H + 1.1) });
  for (let x = -6; x < WORLD.x1 - 1; x += 5.5) items.push({ k: x + WALK_NEAR.y0 + 0.2, draw: (ctx) => lamp(ctx, x, WALK_NEAR.y0 + 0.2, t) });
  for (const p of PARKED) items.push({ k: p.x + PARK_LOT.y0 + 1.3, draw: (ctx) => car(ctx, p.x, PARK_LOT.y0 + 1.3, p.color, false) });
  for (const c of CARS) {
    const y = c.lane === 0 ? ROAD.y0 + 1 : ROAD.y1 - 1;
    const travel = c.off + t * c.speed;
    const x = c.lane === 0 ? wrap(WORLD.x0 + travel, WORLD.x0 + 1, WORLD.x1 - 1) : wrap(WORLD.x1 - travel, WORLD.x0 + 1, WORLD.x1 - 1);
    items.push({ k: x + y, draw: (ctx) => car(ctx, x, y, c.color, true) });
  }
  for (const w of WALKERS) {
    const x = wrap(w.dirn > 0 ? WORLD.x0 + w.off + t * w.speed : WORLD.x1 - w.off - t * w.speed, WORLD.x0 + 0.5, WORLD.x1 - 0.5);
    const facing: Facing = w.dirn > 0 ? "+x" : "-x";
    items.push({
      k: x + w.y,
      draw: (ctx) => {
        const p = iso(x, w.y, G);
        drawCharacter(ctx, p.x, p.y, w.e, { facing, sitting: false, walkPhase: t * 7 + w.off, working: false, t, jump: 0 });
      },
    });
  }
  return items;
}
