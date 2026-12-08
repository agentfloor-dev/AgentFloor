// The lobby screen behind reception: what visitors did on the floor today, and (when there is any)
// verified Robinhood Chain news from our partner Paparazzi, taking turns. One drawing routine, used on
// the 2D wall (tiny local pixels) and as the 3D wall texture (scaled up).
import { contestDaysLeft, daysLeftLabel } from "../../shared/contest";
import { ago, type LobbyNews } from "../../shared/news";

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

/** Seconds of the 30-second loop given to the day's numbers; the rest is the news. */
const STATS_PART = 12;
const NEWS_SLOT = 6;

/** Extra pages for the lobby screen: last week's Employee of the Week, and the party countdown in December. */
export interface LobbyExtra {
  eotw?: { name: string; role: string } | null;
  /** ms until the year-end party (0 while it's on), or null */
  partyIn?: number | null;
  contest?: LobbyContest | null;
}
/** The Office Contest on the lobby screen. */
export interface LobbyContest {
  phase: "soon" | "open" | "judging" | "revealed";
  entries: number;
  winner: { title: string; nick: string } | null;
  /** the newest entry, while entries are open */
  latest?: { title: string; nick: string } | null;
}
type Page =
  | { kind: "stats" }
  | { kind: "news"; breaking: boolean; title: string; when: string }
  | { kind: "eotw"; name: string; role: string }
  | { kind: "party"; inMs: number }
  | { kind: "contest"; c: LobbyContest };

/** What the screen shows at time t: the numbers, or one of the other pages (the office's own first, then news). */
export function screenPage(t: number, news: LobbyNews | null | undefined, extra?: LobbyExtra | null): Page {
  const items: Page[] = [];
  if (extra?.eotw) items.push({ kind: "eotw", ...extra.eotw });
  if (extra?.partyIn != null) items.push({ kind: "party", inMs: extra.partyIn });
  if (extra?.contest && (extra.contest.phase !== "revealed" || extra.contest.winner)) items.push({ kind: "contest", c: extra.contest });
  if (news) items.push(...news.breaking.map((b) => ({ kind: "news" as const, breaking: true, title: b.title, when: b.at })), ...news.stories.map((s) => ({ kind: "news" as const, breaking: false, title: s.headline, when: s.publishedAt })));
  const p = ((t % 30) + 30) % 30;
  if (!items.length || p < STATS_PART) return { kind: "stats" };
  const loop = Math.floor(t / 30);
  const i = (loop * 3 + Math.floor((p - STATS_PART) / NEWS_SLOT)) % items.length;
  return items[i];
}

/** Lines of at most `max` px, at most `lines` of them (the last trimmed with …). */
function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const tryLine = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(tryLine).width <= max || !cur) cur = tryLine;
    else {
      out.push(cur);
      cur = words[i];
      if (out.length === lines) {
        let last = out[lines - 1];
        while (last.length > 1 && ctx.measureText(`${last}…`).width > max) last = last.slice(0, -1);
        out[lines - 1] = `${last}…`;
        return out;
      }
    }
  }
  if (cur) out.push(cur);
  return out.slice(0, lines);
}

/** Draw the screen into a w × h box at the origin. `t` drives the live dot and which page shows. */
export function drawStatsScreen(ctx: CanvasRenderingContext2D, w: number, h: number, stats: DayStats | null, t: number, news?: LobbyNews | null, extra?: LobbyExtra | null) {
  const u = h / 30; // design grid: 30 units tall
  const page = screenPage(t, news, extra);
  if (page.kind === "news") return drawNewsPage(ctx, w, h, u, page, t);
  if (page.kind === "eotw" || page.kind === "party") return drawOfficePage(ctx, w, h, u, page, t);
  if (page.kind === "contest") return drawContestPage(ctx, w, h, u, page.c, t);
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

/** One news item: a BREAKING chip for alerts, the headline, when, and the credit. */
function drawNewsPage(ctx: CanvasRenderingContext2D, w: number, h: number, u: number, page: { breaking: boolean; title: string; when: string }, t: number) {
  ctx.save();
  ctx.fillStyle = "#0B1220";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 1.6 * u);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#1E3A8A");
  g.addColorStop(1, "#0F1B44");
  ctx.fillStyle = g;
  ctx.fillRect(1.2 * u, 1.2 * u, w - 2.4 * u, h - 2.4 * u);
  ctx.textBaseline = "middle";
  ctx.font = `800 ${2.6 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#93C5FD";
  ctx.fillText(page.breaking ? "BREAKING" : "ROBINHOOD CHAIN NEWS", 3 * u, 4.6 * u);
  if (page.breaking) {
    const on = Math.floor(t * 2) % 2 === 0;
    ctx.fillStyle = on ? "#DC2626" : "#991B1B";
    const bw = ctx.measureText("BREAKING").width;
    ctx.fillRect(2.2 * u, 2.6 * u, bw + 1.6 * u, 4 * u);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("BREAKING", 3 * u, 4.6 * u);
  }
  ctx.font = `700 ${2.1 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#FDE68A";
  const credit = "VIA PAPARAZZI";
  ctx.fillText(credit, w - 3 * u - ctx.measureText(credit).width, 4.6 * u);
  ctx.font = `700 ${3.5 * u}px 'Space Grotesk', Inter, sans-serif`;
  ctx.fillStyle = "#FFFFFF";
  wrapText(ctx, page.title, w - 6 * u, 3).forEach((l, i) => ctx.fillText(l, 3 * u, 11 * u + i * 4.6 * u));
  ctx.font = `600 ${2.1 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#94A3B8";
  ctx.fillText(ago(page.when) || "today", 3 * u, h - 3.6 * u);
  ctx.restore();
}

/** The office's own pages: the Employee of the Week, or the countdown to the year-end party. */
function drawOfficePage(ctx: CanvasRenderingContext2D, w: number, h: number, u: number, page: { kind: "eotw"; name: string; role: string } | { kind: "party"; inMs: number }, t: number) {
  ctx.save();
  ctx.fillStyle = "#0B1220";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 1.6 * u);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, page.kind === "eotw" ? "#78350F" : "#14532D");
  g.addColorStop(1, page.kind === "eotw" ? "#451A03" : "#052E16");
  ctx.fillStyle = g;
  ctx.fillRect(1.2 * u, 1.2 * u, w - 2.4 * u, h - 2.4 * u);
  ctx.textBaseline = "middle";
  ctx.font = `800 ${2.6 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#FDE68A";
  if (page.kind === "eotw") {
    ctx.fillText("EMPLOYEE OF THE WEEK", 3 * u, 4.6 * u);
    // a trophy on the right
    const cx = w - 9 * u, cy = 16 * u, k = u * 0.9;
    ctx.fillStyle = "#F5B82E";
    ctx.beginPath();
    ctx.moveTo(cx - 5 * k, cy - 7 * k);
    ctx.lineTo(cx + 5 * k, cy - 7 * k);
    ctx.quadraticCurveTo(cx + 4.6 * k, cy + 1 * k, cx, cy + 1.6 * k);
    ctx.quadraticCurveTo(cx - 4.6 * k, cy + 1 * k, cx - 5 * k, cy - 7 * k);
    ctx.fill();
    ctx.fillRect(cx - 1 * k, cy + 1.4 * k, 2 * k, 3.4 * k);
    ctx.fillRect(cx - 3.6 * k, cy + 4.6 * k, 7.2 * k, 1.8 * k);
    const glint = (Math.sin(t * 2) + 1) / 2;
    ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * glint})`;
    ctx.fillRect(cx - 3 * k, cy - 6 * k, 1 * k, 4 * k);
    ctx.font = `700 ${5.6 * u}px 'Space Grotesk', Inter, sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(page.name, 3 * u, 13 * u);
    ctx.font = `600 ${2.4 * u}px Inter, sans-serif`;
    ctx.fillStyle = "#FCD34D";
    ctx.fillText(page.role, 3 * u, 18.5 * u);
    ctx.font = `600 ${2.1 * u}px Inter, sans-serif`;
    ctx.fillStyle = "#E7C9A0";
    ctx.fillText("VOTED BY VISITORS · /WEEKLY", 3 * u, h - 3.6 * u);
  } else {
    ctx.fillText(page.inMs > 0 ? "YEAR-END PARTY" : "THE PARTY IS ON", 3 * u, 4.6 * u);
    const s = Math.floor(page.inMs / 1000);
    const days = Math.floor(s / 86400), hrs = Math.floor((s % 86400) / 3600), mins = Math.floor((s % 3600) / 60);
    ctx.font = `700 ${5.6 * u}px 'Space Grotesk', Inter, sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(page.inMs <= 0 ? "In the lounge now" : days > 0 ? `${days}d ${hrs}h to go` : `${hrs}h ${mins}m to go`, 3 * u, 13 * u);
    ctx.font = `600 ${2.4 * u}px Inter, sans-serif`;
    ctx.fillStyle = "#BBF7D0";
    ctx.fillText("DEC 19 · 18:00 UTC · IN THE LOUNGE", 3 * u, 18.5 * u);
    // a few twinkling lights along the bottom
    for (let i = 0; i < 12; i++) {
      const k2 = (Math.sin(t * 4 + i * 1.9) + 1) / 2;
      ctx.fillStyle = ["#F87171", "#FDE047", "#4ADE80", "#60A5FA"][i % 4];
      ctx.globalAlpha = 0.4 + 0.6 * k2;
      ctx.beginPath();
      ctx.arc(3 * u + i * ((w - 6 * u) / 11), h - 4 * u, 0.9 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** The Office Contest: open for entries, waiting for the party, or the winner. */
function drawContestPage(ctx: CanvasRenderingContext2D, w: number, h: number, u: number, c: LobbyContest, t: number) {
  ctx.save();
  ctx.fillStyle = "#0B1220";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 1.6 * u);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#991B1B");
  g.addColorStop(1, "#450A0A");
  ctx.fillStyle = g;
  ctx.fillRect(1.2 * u, 1.2 * u, w - 2.4 * u, h - 2.4 * u);
  ctx.textBaseline = "middle";
  ctx.font = `800 ${2.6 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#FDE68A";
  ctx.fillText(c.phase === "revealed" ? "CONTEST WINNER" : "HOLIDAY BUILD CONTEST", 3 * u, 4.6 * u);
  const big = c.phase === "soon" ? "Opens Dec 7" : c.phase === "open" ? (c.entries ? `${c.entries} ${c.entries === 1 ? "entry" : "entries"}` : "Enter yours") : c.phase === "judging" ? "Winner at the party" : (c.winner?.title ?? "");
  const size = big.length > 18 ? 4 : 5;
  ctx.font = `700 ${size * u}px 'Space Grotesk', Inter, sans-serif`;
  ctx.fillStyle = "#FFFFFF";
  const lines = wrapText(ctx, big, w - 18 * u, 2);
  lines.forEach((l, i) => ctx.fillText(l, 3 * u, (lines.length > 1 ? 10.5 : 13) * u + i * (size + 0.6) * u));
  ctx.font = `600 ${2.2 * u}px Inter, sans-serif`;
  ctx.fillStyle = "#FECACA";
  const fresh = c.phase === "open" && c.latest && Math.floor(t / 3) % 2 === 1 ? `NEW: ${c.latest.title} BY ${c.latest.nick}`.toUpperCase() : null;
  const sub = fresh ?? (c.phase === "revealed" ? `BY ${(c.winner?.nick ?? "").toUpperCase()}` : c.phase === "open" ? `${daysLeftLabel(contestDaysLeft()).toUpperCase()} · ENTER FROM ANY RESULT · /CONTEST` : c.phase === "judging" ? "DEC 19 · 18:00 UTC · IN THE LOUNGE" : "BUILD ANYTHING · /CONTEST");
  ctx.fillText(wrapText(ctx, sub, w - 16 * u, 1)[0] ?? "", 3 * u, h - 3.6 * u);
  // a little trophy on the right
  const cx = w - 8 * u, cy = 13 * u, k = u * 0.8;
  ctx.fillStyle = "#F5B82E";
  ctx.beginPath();
  ctx.moveTo(cx - 5 * k, cy - 7 * k);
  ctx.lineTo(cx + 5 * k, cy - 7 * k);
  ctx.quadraticCurveTo(cx + 4.6 * k, cy + 1 * k, cx, cy + 1.6 * k);
  ctx.quadraticCurveTo(cx - 4.6 * k, cy + 1 * k, cx - 5 * k, cy - 7 * k);
  ctx.fill();
  ctx.fillRect(cx - 1 * k, cy + 1.4 * k, 2 * k, 3.4 * k);
  ctx.fillRect(cx - 3.6 * k, cy + 4.6 * k, 7.2 * k, 1.8 * k);
  ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * ((Math.sin(t * 2) + 1) / 2)})`;
  ctx.fillRect(cx - 3 * k, cy - 6 * k, 1 * k, 4 * k);
  ctx.restore();
}
