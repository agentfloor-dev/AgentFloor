// The link preview card for a shared page (1200 × 630 JPEG), drawn in the browser when the link is
// made and stored with the share. X, Slack, Discord and others show it when the link is posted.
import { TEAM } from "../../shared/team";
import type { ShareKind } from "../../shared/share";
import { markdownToPlainText } from "../markdown";

const W = 1200;
const H = 630;
const KIND: Record<ShareKind, string> = { text: "TEAM RESULT", minutes: "MEETING MINUTES", analysis: "DATA ANALYSIS", image: "AI IMAGE" };

export function lines(ctx: CanvasRenderingContext2D, text: string, max: number, count: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= max) {
      cur = next;
      continue;
    }
    if (cur) out.push(cur);
    cur = words[i];
    if (out.length === count) break;
  }
  if (out.length < count && cur) out.push(cur);
  if (out.length > count) out.length = count;
  // ellipsis when words were left over
  const used = out.join(" ").split(/\s+/).length;
  if (used < words.length && out.length) {
    let last = out[out.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > max) last = last.slice(0, -1);
    out[out.length - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** A tiny team face: shirt, head and hair, like the office characters. */
export function face(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, e: (typeof TEAM)[number]) {
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(x, y, r + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#E8EEFF";
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.fillStyle = e.shirt;
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.95, r * 0.8, r * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = e.skin;
  ctx.beginPath();
  ctx.arc(x, y - r * 0.08, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = e.hair;
  ctx.beginPath();
  ctx.arc(x, y - r * 0.18, r * 0.45, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  ctx.restore();
}

/** Draw the card. `picture` (a data URL) fills the right side when the share has one. */
export async function makeOgCard(o: { kind: ShareKind; title: string; markdown: string; picture?: string }): Promise<string | undefined> {
  try {
    await Promise.all([document.fonts.load("800 60px 'Space Grotesk'"), document.fonts.load("500 26px Inter"), document.fonts.load("700 20px Inter")]).catch(() => {});
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    if (!ctx) return undefined;

    // background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#F7F9FF");
    bg.addColorStop(1, "#E6EDFF");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(47,91,234,0.06)";
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(W - 520 + i * 90, H);
      ctx.lineTo(W + i * 90, H - 260);
      ctx.lineTo(W + 40 + i * 90, H - 240);
      ctx.lineTo(W - 480 + i * 90, H);
      ctx.fill();
    }

    // picture on the right (AI images, the first chart)
    const pic = o.picture ? await loadImage(o.picture) : null;
    const textW = pic ? 620 : 1040;
    if (pic) {
      const px = 720;
      const py = 70;
      const pw = 420;
      const ph = 490;
      ctx.save();
      ctx.shadowColor = "rgba(15,23,42,0.18)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.roundRect(px - 10, py - 10, pw + 20, ph + 20, 26);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 18);
      ctx.clip();
      cover(ctx, pic, px, py, pw, ph);
      ctx.restore();
    }

    // brand
    const logo = await loadImage("/favicon.svg");
    if (logo) ctx.drawImage(logo, 80, 62, 54, 54);
    ctx.textBaseline = "middle";
    ctx.font = "700 34px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = "#0F172A";
    ctx.fillText("Agent", 146, 90);
    const aw = ctx.measureText("Agent").width;
    ctx.fillStyle = "#2F5BEA";
    ctx.fillText("Floor", 146 + aw, 90);

    // kind badge
    ctx.font = "700 20px Inter, sans-serif";
    const label = KIND[o.kind];
    const lw = ctx.measureText(label).width + 36;
    ctx.fillStyle = "#2F5BEA";
    ctx.beginPath();
    ctx.roundRect(80, 158, lw, 42, 21);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(label, 98, 180);

    // title
    ctx.font = "800 60px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = "#0F172A";
    const title = lines(ctx, o.title, textW, 3);
    title.forEach((l, i) => ctx.fillText(l, 80, 262 + i * 70));
    let y = 262 + title.length * 70 + 14;

    // excerpt
    const body = markdownToPlainText(o.markdown).replace(/\s+/g, " ").replace(o.title, "").trim();
    if (body && title.length < 3) {
      ctx.font = "500 26px Inter, sans-serif";
      ctx.fillStyle = "#475569";
      lines(ctx, body, textW, title.length === 1 ? 3 : 2).forEach((l, i) => ctx.fillText(l, 80, y + i * 38));
    }

    // the team at the bottom
    y = H - 74;
    const crew = TEAM.slice(0, pic ? 4 : 6);
    crew.forEach((e, i) => face(ctx, 104 + i * 40, y, 22, e));
    ctx.font = "600 24px Inter, sans-serif";
    ctx.fillStyle = "#334155";
    ctx.fillText("Made by the AI team at AgentFloor", 104 + crew.length * 40 + 8, y - 13);
    ctx.font = "500 20px Inter, sans-serif";
    ctx.fillStyle = "#64748B";
    ctx.fillText("agentfloor.works", 104 + crew.length * 40 + 8, y + 17);

    let url = cv.toDataURL("image/jpeg", 0.86);
    if (url.length > 390_000) url = cv.toDataURL("image/jpeg", 0.7);
    return url.length <= 390_000 ? url : undefined;
  } catch {
    return undefined; // the share still works without a card
  }
}
