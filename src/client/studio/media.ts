// App Studio's pictures, drawn in the browser from what the team handed over: Henrik's architecture
// diagram, Aiko's map of every screen, and Priya's database diagram. No AI and no limit used.
import { tableLinks } from "../../shared/appkit";
import { canvas, fit1, fonts, round, wrap } from "../onchain/media";
import type { AppBuild } from "./studio";

export { canvasBlob } from "../commerce/media";

const FONT = '"Space Grotesk", Inter, system-ui, sans-serif';
const BODY = "Inter, system-ui, sans-serif";
const MONO = '"SF Mono", Menlo, Consolas, monospace';
const INK = "#0F172A";
const MUTED = "#64748B";
const LINE = "#E2E8F0";
const SOFT = "#F8FAFC";
const AMBER = "#D97706";
const METHOD: Record<string, string> = { GET: "#2563EB", POST: "#16A34A", PUT: "#D97706", PATCH: "#D97706", DELETE: "#DC2626" };

const hex = (s: string | undefined, fallback: string) => (s && /^#[0-9a-f]{6}$/i.test(s) ? s : fallback);

function header(g: CanvasRenderingContext2D, W: number, title: string, sub: string) {
  g.fillStyle = INK;
  g.font = `700 46px ${FONT}`;
  g.fillText(fit1(g, title, W - 140), 70, 74);
  g.fillStyle = MUTED;
  g.font = `500 22px ${BODY}`;
  wrap(g, sub, W - 140, 2).forEach((l, i) => g.fillText(l, 70, 122 + i * 30));
}

function footer(g: CanvasRenderingContext2D, W: number, H: number, who: string) {
  g.fillStyle = MUTED;
  g.font = `600 18px ${BODY}`;
  g.textAlign = "right";
  g.fillText(`${who} · App Studio at AgentFloor`, W - 70, H - 36);
  g.textAlign = "left";
}

function arrow(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, label?: string) {
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2 - 12, y2);
  g.stroke();
  g.beginPath();
  g.moveTo(x2, y2);
  g.lineTo(x2 - 16, y2 - 9);
  g.lineTo(x2 - 16, y2 + 9);
  g.closePath();
  g.fill();
  if (label) {
    g.font = `700 15px ${BODY}`;
    g.textAlign = "center";
    g.fillText(label, (x1 + x2) / 2, y1 - 18);
    g.textAlign = "left";
  }
}

function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title: string, sub: string, color: string) {
  g.fillStyle = "#FFFFFF";
  round(g, x, y, w, h, 22);
  g.fill();
  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = color;
  round(g, x, y, w, 8, 4);
  g.fill();
  g.fillStyle = INK;
  g.font = `700 28px ${FONT}`;
  g.fillText(fit1(g, title, w - 48), x + 24, y + 46);
  g.fillStyle = MUTED;
  g.font = `500 17px ${BODY}`;
  g.fillText(fit1(g, sub, w - 48), x + 24, y + 80);
}

// ---------------------------------------------------------------------------------------------
// Henrik: the architecture

export async function architectureDiagram(b: Pick<AppBuild, "spec" | "arch" | "design">): Promise<HTMLCanvasElement> {
  await fonts();
  const W = 1600, H = 1000;
  const [cv, g] = canvas(W, H);
  g.fillStyle = SOFT;
  g.fillRect(0, 0, W, H);
  const primary = hex(b.design.palette.primary, "#2563EB");
  header(g, W, `${b.spec.title}: architecture`, b.arch.summary || b.spec.pitch);
  const top = 210, bh = 600;

  // the prototype
  box(g, 70, top, 380, bh, "Prototype", "frontend/index.html", primary);
  g.font = `600 19px ${BODY}`;
  b.design.screens.slice(0, 9).forEach((s, i) => {
    g.fillStyle = "#EEF2FF";
    round(g, 94, top + 112 + i * 48, 332, 38, 10);
    g.fill();
    g.fillStyle = INK;
    g.fillText(fit1(g, s.name || s.id, 300), 110, top + 131 + i * 48);
  });
  g.fillStyle = MUTED;
  g.font = `500 16px ${BODY}`;
  g.fillText(fit1(g, `${b.design.screens.length} screens · demo data built in`, 330), 94, top + bh - 30);

  // the API
  box(g, 560, top, 480, bh, "API", b.arch.stack.backend || "Hono on Node.js 20", "#16A34A");
  const api = b.arch.api.slice(0, 12);
  api.forEach((e, i) => {
    const y = top + 112 + i * 38;
    const m = (e.method || "GET").toUpperCase();
    g.fillStyle = METHOD[m] ?? MUTED;
    round(g, 584, y, 74, 28, 6);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.font = `800 14px ${MONO}`;
    g.textAlign = "center";
    g.fillText(m.slice(0, 6), 621, y + 15);
    g.textAlign = "left";
    g.fillStyle = INK;
    g.font = `600 17px ${MONO}`;
    g.fillText(fit1(g, e.path, 340), 672, y + 15);
  });
  if (b.arch.api.length > api.length) {
    g.fillStyle = MUTED;
    g.font = `500 16px ${BODY}`;
    g.fillText(`+ ${b.arch.api.length - api.length} more endpoints`, 584, top + bh - 30);
  }

  // the database
  box(g, 1150, top, 380, bh, "Database", b.arch.stack.database || "SQLite", AMBER);
  const links = tableLinks(b.arch.entities);
  b.arch.entities.slice(0, 9).forEach((e, i) => {
    const y = top + 112 + i * 48;
    g.fillStyle = "#FFF7ED";
    round(g, 1174, y, 332, 38, 10);
    g.fill();
    g.fillStyle = INK;
    g.font = `700 18px ${MONO}`;
    g.fillText(fit1(g, e.name, 220), 1190, y + 19);
    g.fillStyle = MUTED;
    g.font = `500 15px ${BODY}`;
    g.textAlign = "right";
    g.fillText(`${e.fields.length} fields`, 1490, y + 19);
    g.textAlign = "left";
  });
  g.fillStyle = MUTED;
  g.font = `500 16px ${BODY}`;
  g.fillText(fit1(g, `${b.arch.entities.length} tables · ${links.length} links between them`, 330), 1174, top + bh - 30);

  arrow(g, 450, top + bh / 2, 560, top + bh / 2, INK, "JSON");
  arrow(g, 1040, top + bh / 2, 1150, top + bh / 2, INK, "SQL");

  // tooling and the first decisions
  const chips = [b.arch.stack.tooling || "Vitest · GitHub Actions · Docker", ...b.arch.decisions.slice(0, 2)].filter(Boolean);
  let x = 70;
  g.font = `600 17px ${BODY}`;
  for (const c of chips) {
    const t = fit1(g, c, 600);
    const w = g.measureText(t).width + 36;
    if (x + w > W - 70) break;
    g.fillStyle = "#FFFFFF";
    round(g, x, 850, w, 44, 22);
    g.fill();
    g.strokeStyle = LINE;
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = INK;
    g.fillText(t, x + 18, 872);
    x += w + 14;
  }
  footer(g, W, H, "Drawn by Henrik");
  return cv;
}

// ---------------------------------------------------------------------------------------------
// Aiko: every screen, linked as a flow

export async function screenMap(b: Pick<AppBuild, "spec" | "design">): Promise<HTMLCanvasElement> {
  await fonts();
  const screens = b.design.screens.slice(0, 8);
  const cols = Math.min(4, Math.max(1, screens.length));
  const rows = Math.max(1, Math.ceil(screens.length / 4));
  const pw = 300, ph = 540, gap = 66;
  const W = 1600, H = 230 + rows * (ph + 90) + 150;
  const [cv, g] = canvas(W, H);
  g.fillStyle = SOFT;
  g.fillRect(0, 0, W, H);
  const primary = hex(b.design.palette.primary, "#2563EB");
  const surface = hex(b.design.palette.surface, "#FFFFFF");
  header(g, W, `${b.spec.title}: every screen`, `${screens.length} screens${b.design.style ? ` · ${b.design.style}` : ""}. Lines link the screens that lead to each other.`);
  const left = (W - (cols * pw + (cols - 1) * gap)) / 2;
  const pos = new Map<string, { x: number; y: number }>();
  screens.forEach((s, i) => pos.set(s.id, { x: left + (i % 4) * (pw + gap), y: 210 + Math.floor(i / 4) * (ph + 90) }));

  // arrows first, under the phones: to the next screen in the same row, or a short stub with the name
  g.lineWidth = 3;
  const drawn = new Set<string>();
  screens.forEach((s) => {
    const a = pos.get(s.id)!;
    for (const to of s.navigatesTo.slice(0, 3)) {
      const t = pos.get(to);
      const pair = [s.id, to].sort().join("|");
      if (!t || to === s.id || drawn.has(pair)) continue;
      drawn.add(pair);
      g.strokeStyle = primary;
      g.globalAlpha = 0.55;
      g.beginPath();
      const x1 = a.x + pw / 2, y1 = a.y + ph;
      const x2 = t.x + pw / 2, y2 = t.y + ph;
      const dip = 40 + Math.min(120, Math.abs(x2 - x1) / 6);
      if (a.y === t.y) {
        g.moveTo(x1, y1 + 4);
        g.bezierCurveTo(x1, y1 + dip, x2, y2 + dip, x2, y2 + 10);
      } else {
        g.moveTo(x1, y1 + 4);
        g.bezierCurveTo(x1, y1 + 60, x2, t.y - 60, x2, t.y - 8);
      }
      g.stroke();
      g.globalAlpha = 1;
    }
  });

  screens.forEach((s, i) => {
    const { x, y } = pos.get(s.id)!;
    // the phone
    g.fillStyle = "#111827";
    round(g, x, y, pw, ph, 38);
    g.fill();
    g.fillStyle = surface;
    round(g, x + 12, y + 12, pw - 24, ph - 24, 28);
    g.fill();
    g.fillStyle = "#111827";
    round(g, x + pw / 2 - 40, y + 20, 80, 16, 8);
    g.fill();
    // what is on it
    g.fillStyle = primary;
    g.font = `800 14px ${BODY}`;
    g.fillText(`${i + 1}`, x + 32, y + 62);
    g.fillStyle = INK;
    g.font = `700 22px ${FONT}`;
    g.fillText(fit1(g, s.name || s.id, pw - 90), x + 54, y + 62);
    g.fillStyle = MUTED;
    g.font = `500 14px ${BODY}`;
    wrap(g, s.purpose, pw - 64, 2).forEach((l, k) => g.fillText(l, x + 32, y + 92 + k * 20));
    g.font = `500 14px ${BODY}`;
    s.elements.slice(0, 8).forEach((el, k) => {
      const ey = y + 140 + k * 42;
      g.fillStyle = k === 0 ? `${primary}22` : "#F1F5F9";
      round(g, x + 28, ey, pw - 56, 34, 8);
      g.fill();
      g.fillStyle = INK;
      g.fillText(fit1(g, el, pw - 80), x + 40, ey + 17);
    });
    const goes = s.navigatesTo.map((id) => screens.find((x2) => x2.id === id)?.name ?? id).filter(Boolean);
    if (goes.length) {
      g.fillStyle = primary;
      g.font = `700 14px ${BODY}`;
      g.fillText(fit1(g, `Goes to: ${goes.join(", ")}`, pw - 64), x + 32, y + ph - 44);
    }
  });
  footer(g, W, H, "Drawn by Aiko");
  return cv;
}

// ---------------------------------------------------------------------------------------------
// Priya: the database

export async function schemaDiagram(b: Pick<AppBuild, "spec" | "arch">): Promise<HTMLCanvasElement> {
  await fonts();
  const ents = b.arch.entities.slice(0, 9);
  const links = tableLinks(ents);
  const bw = 440, rowH = 32, head = 58, gap = 60;
  const cols = Math.min(3, Math.max(1, ents.length));
  const colY = Array(cols).fill(200);
  const place = new Map<string, { x: number; y: number; h: number; fields: string[] }>();
  const left = (1600 - (cols * bw + (cols - 1) * gap)) / 2;
  for (const e of ents) {
    const c = colY.indexOf(Math.min(...colY));
    const fields = e.fields.slice(0, 12).map((f) => f.name);
    const h = head + fields.length * rowH + 16;
    place.set(e.name, { x: left + c * (bw + gap), y: colY[c], h, fields });
    colY[c] += h + 50;
  }
  const linkRows = Math.ceil(Math.min(links.length, 12) / 2);
  const listTop = Math.max(...colY) + 10;
  const W = 1600, H = Math.max(700, listTop + (links.length ? 60 + linkRows * 34 : 0) + 80);
  const [cv, g] = canvas(W, H);
  g.fillStyle = SOFT;
  g.fillRect(0, 0, W, H);
  header(g, W, `${b.spec.title}: database`, `${ents.length} tables, ${links.length} link${links.length === 1 ? "" : "s"} between them. PK is the primary key, FK points at another table.`);

  for (const e of ents) {
    const p = place.get(e.name)!;
    g.fillStyle = "#FFFFFF";
    round(g, p.x, p.y, bw, p.h, 16);
    g.fill();
    g.strokeStyle = LINE;
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = INK;
    round(g, p.x, p.y, bw, head - 8, 16);
    g.fill();
    g.fillRect(p.x, p.y + head - 24, bw, 16);
    g.fillStyle = "#FFFFFF";
    g.font = `700 22px ${MONO}`;
    g.fillText(fit1(g, e.name, bw - 40), p.x + 20, p.y + 26);
    e.fields.slice(0, 12).forEach((f, i) => {
      const y = p.y + head + i * rowH + rowH / 2;
      const fk = links.find((l) => l.from === e.name && l.field === f.name);
      const pk = /^id$/i.test(f.name);
      g.fillStyle = pk ? AMBER : fk ? "#2563EB" : INK;
      g.font = `${pk || fk ? 700 : 500} 17px ${MONO}`;
      g.fillText(fit1(g, f.name, 200), p.x + 20, y);
      g.fillStyle = MUTED;
      g.font = `500 15px ${MONO}`;
      g.fillText(fit1(g, f.type, 110), p.x + 232, y);
      if (pk || fk) {
        g.fillStyle = pk ? AMBER : "#2563EB";
        g.font = `800 12px ${BODY}`;
        g.textAlign = "right";
        g.fillText(pk ? "PK" : fit1(g, `FK → ${fk!.to}`, 90), p.x + bw - 18, y);
        g.textAlign = "left";
      }
    });
    if (e.fields.length > 12) {
      g.fillStyle = MUTED;
      g.font = `500 14px ${BODY}`;
      g.fillText(`+ ${e.fields.length - 12} more`, p.x + 20, p.y + p.h - 10);
    }
  }
  // the links, written out
  if (links.length) {
    g.fillStyle = INK;
    g.font = `700 22px ${FONT}`;
    g.fillText("Links", 70, listTop + 20);
    links.slice(0, 12).forEach((l, i) => {
      const x = 70 + (i % 2) * 740, y = listTop + 62 + Math.floor(i / 2) * 34;
      g.fillStyle = "#2563EB";
      g.font = `600 18px ${MONO}`;
      const t = fit1(g, `${l.from}.${l.field}`, 330);
      g.fillText(t, x, y);
      const w = g.measureText(t).width;
      g.fillStyle = AMBER;
      g.fillText(" → ", x + w, y);
      g.fillStyle = INK;
      g.fillText(fit1(g, `${l.to}.id`, 300), x + w + g.measureText(" → ").width, y);
    });
  }
  footer(g, W, H, "Drawn by Priya");
  return cv;
}
