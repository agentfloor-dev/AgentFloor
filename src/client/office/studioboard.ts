// The App Studio screen on the east wing's back wall: which of the ten is working on the app right
// now, the bugs and security findings so far, and the tech lead's verdict. One drawing routine,
// used on the 2D wall and as the 3D wall texture.
import { COMMERCE_IDS, CREATIVE_IDS, LAUNCH_IDS, STUDIO_IDS, TEAM_BY_ID, type EmployeeId } from "../../shared/team";

export interface StudioState {
  /** The app being built, or null while the studio waits for one. */
  project: string | null;
  /** 1–10 while someone works (position in STUDIO_IDS + 1), 11 when it's delivered. */
  step: number;
  who: EmployeeId | null;
  label: string;
  bugs: number;
  security: number;
  verdict: "approved" | "revise" | null;
}

/** What a division's screen shows: its name, its people in order, and two counters. */
export interface BoardStyle {
  title: string;
  accent: string;
  ids: EmployeeId[];
  idle: string;
  /** shown while nothing is in the works */
  waiting: string;
  delivered: string;
  counters: [string, (s: StudioState) => number][];
  verdict: boolean;
}
export const STUDIO_BOARD: BoardStyle = {
  title: "APP STUDIO",
  accent: "#7DD3C0",
  ids: STUDIO_IDS,
  idle: "Pick Output: App in the composer",
  waiting: "Waiting for your app idea",
  delivered: "Prototype, code and spec are ready",
  counters: [["BUGS", (s) => s.bugs], ["SECURITY", (s) => s.security]],
  verdict: true,
};
export const LAUNCH_BOARD: BoardStyle = {
  title: "LAUNCH STUDIO",
  accent: "#FBCFE8",
  ids: LAUNCH_IDS,
  idle: "Pick Output: Launch kit in the composer",
  waiting: "Waiting for something to launch",
  delivered: "The launch kit is ready",
  counters: [["POSTS", (s) => s.bugs], ["EMAILS", (s) => s.security]],
  verdict: false,
};
export const COMMERCE_BOARD: BoardStyle = {
  title: "COMMERCE DESK",
  accent: "#A7F3D0",
  ids: COMMERCE_IDS,
  idle: "Pick Output: Store kit in the composer",
  waiting: "Waiting for a shop to help",
  delivered: "The store kit is ready",
  counters: [["PRODUCTS", (s) => s.bugs], ["REPLIES", (s) => s.security]],
  verdict: false,
};
export const CREATIVE_BOARD: BoardStyle = {
  title: "CREATIVE STUDIO",
  accent: "#DDD6FE",
  ids: CREATIVE_IDS,
  idle: "Pick Output: Video kit in the composer",
  waiting: "Waiting for an idea to film",
  delivered: "The video kit is ready",
  counters: [["SCENES", (s) => s.bugs], ["THUMBNAILS", (s) => s.security]],
  verdict: false,
};

export const STUDIO_IDLE: StudioState = { project: null, step: 0, who: null, label: "", bugs: 0, security: 0, verdict: null };

const fit = (ctx: CanvasRenderingContext2D, text: string, max: number) => {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
};

/** Draw the screen into a w × h box at the origin. `t` drives the blinking dot. */
export function drawStudioScreen(ctx: CanvasRenderingContext2D, w: number, h: number, s: StudioState, t: number, b: BoardStyle = STUDIO_BOARD) {
  const n = b.ids.length;
  const u = h / 30; // design grid: 30 units tall
  ctx.save();
  ctx.fillStyle = "#0B1220";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 1.6 * u);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#10283A");
  g.addColorStop(1, "#0B1B2A");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(u, u, w - 2 * u, h - 2 * u, 1.1 * u);
  ctx.fill();

  // header: APP STUDIO and the project
  const pad = 2.4 * u;
  ctx.textBaseline = "middle";
  ctx.font = `700 ${3.4 * u}px "Space Grotesk", Inter, sans-serif`;
  ctx.fillStyle = b.accent;
  ctx.fillText(b.title, pad, 4.6 * u);
  const live = s.project && s.step >= 1 && s.step <= n;
  ctx.font = `600 ${2.5 * u}px Inter, sans-serif`;
  ctx.textAlign = "right";
  if (live) {
    ctx.fillStyle = Math.floor(t * 2) % 2 ? "#F87171" : "#7F1D1D";
    ctx.beginPath();
    ctx.arc(w - pad - 0.8 * u, 4.6 * u, 0.8 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FCA5A5";
    ctx.fillText("BUILDING", w - pad - 2.4 * u, 4.6 * u);
  } else {
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(s.step > n ? "DELIVERED" : "READY", w - pad, 4.6 * u);
  }
  ctx.textAlign = "left";
  ctx.font = `600 ${2.7 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#E2E8F0";
  ctx.fillText(fit(ctx, s.project ?? b.waiting, w - 2 * pad), pad, 9.2 * u);

  // the ten, in the order the work moves through them
  const gap = 0.8 * u;
  const cw = (w - 2 * pad - gap * (n - 1)) / n;
  const cy = 12.4 * u, ch = 7.6 * u;
  b.ids.forEach((id, i) => {
    const x = pad + i * (cw + gap);
    const done = s.step > i + 1 || s.step > n;
    const now = s.step === i + 1;
    ctx.fillStyle = now ? "#FFB020" : done ? "#1F4D45" : "#1A2A3D";
    ctx.beginPath();
    ctx.roundRect(x, cy, cw, ch, 0.9 * u);
    ctx.fill();
    ctx.fillStyle = now ? "#0F172A" : done ? "#7DD3C0" : "#64748B";
    ctx.textAlign = "center";
    ctx.font = `700 ${2.6 * u}px "Space Grotesk", Inter, sans-serif`;
    ctx.fillText(done && !now ? "✓" : String(i + 1), x + cw / 2, cy + 2.6 * u);
    ctx.font = `600 ${1.65 * u}px Inter, sans-serif`;
    ctx.fillText(fit(ctx, TEAM_BY_ID[id].name, cw - 0.4 * u), x + cw / 2, cy + 5.6 * u);
  });
  ctx.textAlign = "left";

  // status line and counters
  ctx.font = `600 ${2.3 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#CBD5E1";
  const status = live && s.who ? `${s.step}/${n} · ${TEAM_BY_ID[s.who].name}: ${s.label}` : s.step > n ? b.delivered : b.idle;
  ctx.fillText(fit(ctx, status, w * 0.56), pad, 23.6 * u);
  const chip = (x: number, label: string, value: string, color: string) => {
    ctx.font = `600 ${1.6 * u}px Inter, sans-serif`;
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(label, x, 22.4 * u);
    ctx.font = `700 ${2.6 * u}px "Space Grotesk", Inter, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(value, x, 25.4 * u);
  };
  b.counters.forEach(([label, get], i) => {
    const v = get(s);
    chip(w * (0.62 + i * 0.12), label, String(v), v ? (i ? "#FDBA74" : "#FCA5A5") : "#E2E8F0");
  });
  if (b.verdict && s.verdict) {
    const label = s.verdict === "approved" ? "APPROVED" : "REVISION";
    ctx.font = `800 ${2.2 * u}px Inter, sans-serif`;
    const tw = ctx.measureText(label).width + 2 * u;
    const x = w - pad - tw, y = 21.6 * u;
    ctx.strokeStyle = s.verdict === "approved" ? "#4ADE80" : "#F87171";
    ctx.lineWidth = 0.35 * u;
    ctx.beginPath();
    ctx.roundRect(x, y, tw, 4 * u, 0.6 * u);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillText(label, x + u, y + 2 * u);
  }
  ctx.restore();
}
