// Portraits for the chat page: the office's own character, framed head and shoulders. The frame is
// found from the drawing itself (top of the hair, width of the head), so buns, ponytails, glasses
// and beards all fit, and every face sits in the same place.
import { drawCharacter } from "../office/draw";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";

const cache = new Map<string, string>();
const S = 6; // drawing scale in the work canvas

/** Mix a colour with white (k = how much of the colour is left). */
function tint(hex: string, k: number): string {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  if (!Number.isFinite(n)) return "#E8EEFF";
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(255 - (255 - v) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** A square portrait as a data URL, `px` CSS pixels wide (drawn for sharp screens). */
export function portrait(id: EmployeeId, px: number): string {
  const e = TEAM_BY_ID[id];
  if (!e) return "";
  const dpr = Math.min(3, Math.max(2, Math.ceil(globalThis.devicePixelRatio || 2)));
  const key = `${id}:${px}:${dpr}:${e.shirt}:${e.hair}:${e.skin}:${e.hairStyle}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // 1. draw the whole character large on a work canvas
  const W = 80 * S, H = 90 * S;
  const work = document.createElement("canvas");
  work.width = W;
  work.height = H;
  const g = work.getContext("2d", { willReadFrequently: true })!;
  g.setTransform(S, 0, 0, S, 0, 0);
  drawCharacter(g, 40, 84, e, { facing: "+y", sitting: false, walkPhase: 0, working: false, t: 0.2, jump: 0 });
  // 2. find the top of the head and how wide it is
  const data = g.getImageData(0, 0, W, H).data;
  const solid = (x: number, y: number) => data[(y * W + x) * 4 + 3] > 200;
  let top = -1;
  for (let y = 0; y < H && top < 0; y++) for (let x = 0; x < W; x++) if (solid(x, y)) { top = y; break; }
  if (top < 0) return "";
  let minX = W, maxX = 0;
  for (let y = top; y < Math.min(H, top + 16 * S); y++) for (let x = 0; x < W; x++) if (solid(x, y)) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  const headW = Math.max(10 * S, maxX - minX);
  // 3. frame: the head fills about half the width, a little room above the hair
  const size = Math.round(Math.max(headW * 1.85, 22 * S));
  const cx = (minX + maxX) / 2;
  const sx = Math.round(cx - size / 2), sy = Math.round(top - size * 0.1);
  const out = document.createElement("canvas");
  out.width = out.height = px * dpr;
  const o = out.getContext("2d")!;
  const r = (px * dpr) / 2;
  o.beginPath();
  o.arc(r, r, r, 0, Math.PI * 2);
  o.closePath();
  const grad = o.createLinearGradient(0, 0, 0, px * dpr);
  grad.addColorStop(0, tint(e.shirt, 0.12));
  grad.addColorStop(1, tint(e.shirt, 0.3));
  o.fillStyle = grad;
  o.fill();
  o.clip();
  o.imageSmoothingQuality = "high";
  o.drawImage(work, sx, sy, size, size, 0, 0, px * dpr, px * dpr);
  const url = out.toDataURL("image/png");
  cache.set(key, url);
  return url;
}

/** Forget cached portraits (a hire's look changed). */
export const clearPortraits = () => cache.clear();
