// The task board on the back wall (y = 0): three columns of sticky cards that slide between
// columns as work moves. Drawn in the wall's plane so it reads as part of the office.
import { TEAM_BY_ID } from "../../shared/team";
import type { Card, Column } from "../board/cards";
import { iso, poly, shade, type Pt } from "./draw";

/** Board extent on the y = 0 wall, in tiles (x) and height units (z). */
export const BOARD = { x0: 15.2, x1: 19.45, z0: 0.9, z1: 2.2 };

/** Wall quad in world (pre-camera) coordinates, for hit testing. */
export function boardQuad(): Pt[] {
  return [iso(BOARD.x0, 0, BOARD.z0), iso(BOARD.x1, 0, BOARD.z0), iso(BOARD.x1, 0, BOARD.z1), iso(BOARD.x0, 0, BOARD.z1)];
}

const W = (BOARD.x1 - BOARD.x0) * 32; // local px (1 px = 1/32 tile along the wall)
const H = (BOARD.z1 - BOARD.z0) * 40; // local px (1 px = 1/40 height unit)
const COL_ORDER: Column[] = ["todo", "doing", "done"];
const HEAD: Record<Column, string> = { todo: "TO DO", doing: "IN PROGRESS", done: "DONE" };
const HEAD_COLOR: Record<Column, string> = { todo: "#64748B", doing: "#2F5BEA", done: "#16A34A" };
const PAD = 3;
const GAP = 2;
const COL_W = (W - PAD * 2 - GAP * 2) / 3;
const CARD_H = 8.2;
const CARD_GAP = 1.5;
const TOP = 11;
const MAX_VISIBLE = 4;

const fitted = new Map<string, string>();
function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  const key = `${max}|${text}`;
  const hit = fitted.get(key);
  if (hit !== undefined) return hit;
  let t = text;
  if (ctx.measureText(t).width > max) {
    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    t = `${t.trimEnd()}…`;
  }
  if (fitted.size > 500) fitted.clear();
  fitted.set(key, t);
  return t;
}

function cardColor(c: Card): string {
  if (c.source === "manual") return c.color ?? "#FFE58A";
  if (c.who) return shade(TEAM_BY_ID[c.who].shirt, 0.72);
  return "#FFF4C2";
}

/** Card slots per column; the newest cards are on top. */
export function boardLayout(cards: Card[]) {
  const slots = new Map<string, { x: number; y: number }>();
  const more: Record<Column, number> = { todo: 0, doing: 0, done: 0 };
  COL_ORDER.forEach((col, ci) => {
    const list = cards.filter((c) => c.col === col).sort((a, b) => b.updatedAt - a.updatedAt);
    const fit = list.length > MAX_VISIBLE ? MAX_VISIBLE - 1 : MAX_VISIBLE;
    list.slice(0, fit).forEach((c, i) => slots.set(c.id, { x: PAD + ci * (COL_W + GAP), y: TOP + i * (CARD_H + CARD_GAP) }));
    more[col] = Math.max(0, list.length - fit);
  });
  return { slots, more };
}

export class WallBoard {
  private cards: Card[] = [];
  private pos = new Map<string, { x: number; y: number; a: number }>();
  private layout = boardLayout([]);

  set(cards: Card[]) {
    this.cards = cards;
    this.layout = boardLayout(cards);
  }

  draw(ctx: CanvasRenderingContext2D, dt: number, highlight: boolean) {
    // frame and surface on the wall
    const q = boardQuad();
    poly(ctx, q, "#FFFFFF", highlight ? "#2F5BEA" : "#94A3B8", highlight ? 3.2 : 2.6);
    const o = iso(BOARD.x0, 0.01, BOARD.z1);
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, o.x, o.y);

    // columns
    ctx.textBaseline = "middle";
    COL_ORDER.forEach((col, ci) => {
      const x = PAD + ci * (COL_W + GAP);
      ctx.fillStyle = "#F1F5F9";
      ctx.fillRect(x, PAD, COL_W, H - PAD * 2);
      ctx.fillStyle = HEAD_COLOR[col];
      ctx.fillRect(x, PAD, COL_W, 1.2);
      ctx.font = "800 4.2px Inter, sans-serif";
      ctx.fillText(HEAD[col], x + 2, PAD + 4.6);
      const n = this.cards.filter((c) => c.col === col).length;
      if (n) {
        ctx.fillStyle = "#94A3B8";
        ctx.textAlign = "right";
        ctx.fillText(String(n), x + COL_W - 2, PAD + 4.6);
        ctx.textAlign = "start";
      }
      const more = this.layout.more[col];
      if (more) {
        ctx.fillStyle = "#64748B";
        ctx.font = "600 3.4px Inter, sans-serif";
        ctx.fillText(`+${more} more`, x + 2, TOP + (MAX_VISIBLE - 1) * (CARD_H + CARD_GAP) + CARD_H / 2);
      }
    });

    // cards glide to their slot
    const k = 1 - Math.exp(-dt * 9);
    for (const id of [...this.pos.keys()]) if (!this.layout.slots.has(id)) this.pos.delete(id);
    for (const c of this.cards) {
      const slot = this.layout.slots.get(c.id);
      if (!slot) continue;
      let p = this.pos.get(c.id);
      if (!p) {
        p = { x: slot.x, y: slot.y - 4, a: 0 };
        this.pos.set(c.id, p);
      }
      p.x += (slot.x - p.x) * k;
      p.y += (slot.y - p.y) * k;
      p.a += (1 - p.a) * k;
      ctx.globalAlpha = p.a;
      this.drawCard(ctx, c, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawCard(ctx: CanvasRenderingContext2D, c: Card, x: number, y: number) {
    const w = COL_W;
    ctx.fillStyle = "rgba(15,23,42,0.12)";
    ctx.fillRect(x + 0.5, y + 0.7, w, CARD_H);
    ctx.fillStyle = cardColor(c);
    ctx.fillRect(x, y, w, CARD_H);
    if (c.col === "doing") {
      ctx.fillStyle = "#2F5BEA";
      ctx.fillRect(x, y, 0.9, CARD_H);
    }
    let tx = x + 1.8;
    if (c.who) {
      const e = TEAM_BY_ID[c.who];
      ctx.fillStyle = e.shirt;
      ctx.beginPath();
      ctx.arc(x + 4, y + CARD_H / 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = e.hair;
      ctx.beginPath();
      ctx.arc(x + 4, y + CARD_H / 2 - 0.6, 1.7, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = e.skin;
      ctx.beginPath();
      ctx.arc(x + 4, y + CARD_H / 2 + 0.2, 1.3, 0, Math.PI * 2);
      ctx.fill();
      tx = x + 7.6;
    }
    ctx.fillStyle = "#1E293B";
    ctx.font = "600 3.5px Inter, sans-serif";
    ctx.fillText(fitText(ctx, c.title, x + w - 1.2 - tx), tx, y + CARD_H / 2 + 0.2);
    if (c.col === "done") {
      ctx.fillStyle = "#16A34A";
      ctx.font = "800 3.6px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("✓", x + w - 1, y + 2.4);
      ctx.textAlign = "start";
    }
  }
}
