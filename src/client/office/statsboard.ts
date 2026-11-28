// The lobby screen behind reception: what visitors did on the floor today. One drawing routine,
// used on the 2D wall (tiny local pixels) and as the 3D wall texture (scaled up).

export interface DayStats {
  day: string;
  visitors: number;
  tasks: number;
  sites: number;
  meetings: number;
  images: number;
  chats: number;
}

/** Where the screen hangs on the x = 0 wall, in tiles (y) and height units (z). */
export const STATS_SCREEN = { y0: 13.3, y1: 15.7, z0: 0.85, z1: 1.6 };

const CELLS: { key: keyof Omit<DayStats, "day">; label: string; color: string }[] = [
  { key: "visitors", label: "VISITORS", color: "#60A5FA" },
  { key: "tasks", label: "TASKS", color: "#FBBF24" },
  { key: "sites", label: "SITES", color: "#34D399" },
  { key: "meetings", label: "MEETINGS", color: "#C4B5FD" },
  { key: "images", label: "IMAGES", color: "#F9A8D4" },
  { key: "chats", label: "CHATS", color: "#FDBA74" },
];

const fmt = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** Draw the screen into a w × h box at the origin. `t` drives the live dot. */
export function drawStatsScreen(ctx: CanvasRenderingContext2D, w: number, h: number, stats: DayStats | null, t: number) {
  const u = h / 30; // design grid: 30 units tall
  ctx.save();
  // bezel and glass
  ctx.fillStyle = "#0B1220";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 1.6 * u);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#14233F");
  g.addColorStop(1, "#0E1A30");
  ctx.fillStyle = g;
  ctx.fillRect(1.2 * u, 1.2 * u, w - 2.4 * u, h - 2.4 * u);

  // header
  ctx.textBaseline = "middle";
  ctx.font = `800 ${3.1 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#E2E8F0";
  ctx.fillText("TODAY ON THE FLOOR", 3 * u, 4.6 * u);
  const live = 0.55 + 0.45 * Math.sin(t * 3);
  ctx.fillStyle = `rgba(239,68,68,${live})`;
  ctx.beginPath();
  ctx.arc(w - 9.4 * u, 4.6 * u, 1 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `700 ${2.5 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#FCA5A5";
  ctx.fillText("LIVE", w - 7.8 * u, 4.7 * u);

  // 3 × 2 grid of numbers
  const top = 8 * u;
  const pad = 3 * u;
  const gap = 1.4 * u;
  const cw = (w - pad * 2 - gap * 2) / 3;
  const ch = (h - top - 2.6 * u - gap) / 2;
  CELLS.forEach((c, i) => {
    const x = pad + (i % 3) * (cw + gap);
    const y = top + Math.floor(i / 3) * (ch + gap);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(x, y, cw, ch);
    ctx.fillStyle = c.color;
    ctx.fillRect(x, y, 0.6 * u, ch);
    ctx.font = `800 ${5.2 * u}px 'Space Grotesk', Inter, sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(stats ? fmt(stats[c.key]) : "–", x + 2 * u, y + ch * 0.42);
    ctx.font = `700 ${2.1 * u}px Inter, sans-serif`;
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(c.label, x + 2 * u, y + ch * 0.8);
  });
  ctx.restore();
}
