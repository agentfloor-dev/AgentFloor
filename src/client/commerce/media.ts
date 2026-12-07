// Commerce Desk's pictures, drawn in the browser: listing images from the visitor's product photo
// (main image, feature card, size card, promo card) and Beatriz's review chart. Nothing is uploaded.
import type { ListingProduct } from "../../shared/commerce";

export const LISTING_SIZE = 2000;

/** Product photos picked in this visit, per kit (kept out of storage: they're big). */
export const photos = new Map<string, ImageBitmap>();

export const LISTING_THEMES = {
  mint: { label: "Mint", bg: "#134E4A", soft: "#ECFDF5", accent: "#5EEAD4", ink: "#0F172A" },
  coral: { label: "Coral", bg: "#9F1239", soft: "#FFF1F2", accent: "#FDA4AF", ink: "#1F2937" },
  navy: { label: "Navy", bg: "#1E293B", soft: "#F1F5F9", accent: "#FBBF24", ink: "#0F172A" },
  sand: { label: "Sand", bg: "#78350F", soft: "#FEF7ED", accent: "#FCD34D", ink: "#292524" },
} as const;
export type ListingTheme = keyof typeof LISTING_THEMES;

export type ListingImageKind = "main" | "features" | "specs" | "promo";
export const LISTING_IMAGES: { kind: ListingImageKind; label: string; note: string }[] = [
  { kind: "main", label: "Main image", note: "Your photo on pure white, filling 85% of the frame: what most marketplaces ask for" },
  { kind: "features", label: "Feature card", note: "Three benefits from Margot's bullets" },
  { kind: "specs", label: "Size card", note: "The specs from Margot's table (anything still a [placeholder] is left out)" },
  { kind: "promo", label: "Promo card", note: "Arjun's bundle or free-shipping line, or your own words" },
];

export interface ListingInput {
  photo: ImageBitmap;
  product: ListingProduct;
  theme: ListingTheme;
  heading: string;
  promo: { headline: string; sub: string };
}

const FONT = '"Space Grotesk", Inter, system-ui, sans-serif';
const BODY = 'Inter, system-ui, sans-serif';

/** Read a product photo (PNG, JPG, WebP), keeping it sharp: at most 2400 px on its longest side. */
export async function readPhoto(file: File): Promise<ImageBitmap> {
  if (file.size > 20 * 1024 * 1024) throw new Error("That photo is larger than 20 MB.");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("That photo couldn't be read. Try a PNG or JPG.");
  }
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  if (k === 1) return bmp;
  const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: "high" });
  bmp.close();
  return small;
}

/** Words that still need the shop's input ("[size]") aren't printed on a picture. */
const filled = (s: string) => !!s.trim() && !/\[[^\]]*\]/.test(s);

function wrap(g: CanvasRenderingContext2D, text: string, max: number, lines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width <= max || !line) line = t;
    else {
      out.push(line);
      line = w;
      if (out.length === lines) break;
    }
  }
  if (out.length < lines && line) out.push(line);
  if (out.length === lines && words.join(" ").length > out.join(" ").length) {
    let last = out[lines - 1];
    while (last.length > 1 && g.measureText(`${last}…`).width > max) last = last.slice(0, -1);
    out[lines - 1] = `${last.replace(/[\s,.;:]+$/, "")}…`;
  }
  return out;
}

/** Draw the photo inside a box, keeping its shape (contain). */
function fit(g: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, w: number, h: number) {
  const k = Math.min(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export async function drawListingImage(kind: ListingImageKind, input: ListingInput): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`700 80px ${FONT}`), document.fonts.load(`500 40px ${BODY}`)]).catch(() => {});
  const S = LISTING_SIZE;
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const g = cv.getContext("2d")!;
  const t = LISTING_THEMES[input.theme];
  const { photo, product } = input;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, S, S);
  g.textBaseline = "top";

  if (kind === "main") {
    fit(g, photo, S * 0.075, S * 0.075, S * 0.85, S * 0.85);
    return cv;
  }

  if (kind === "features") {
    // the photo on a white card across the top, the heading and three benefits under it
    g.fillStyle = t.soft;
    g.fillRect(0, 0, S, S);
    round(g, 100, 100, S - 200, 880, 48);
    g.fillStyle = "#FFFFFF";
    g.fill();
    g.save();
    g.clip();
    fit(g, photo, 160, 140, S - 320, 800);
    g.restore();
    const x = 150, w = S - 300;
    g.fillStyle = t.bg;
    g.font = `700 96px ${FONT}`;
    let y = 1060;
    for (const l of wrap(g, input.heading || "Why you'll love it", w, 1)) {
      g.fillText(l, x, y);
      y += 110;
    }
    y += 40;
    for (const b of product.bullets.filter(filled).slice(0, 3)) {
      g.fillStyle = t.bg;
      g.beginPath();
      g.arc(x + 38, y + 38, 38, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = t.accent;
      g.lineWidth = 10;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x + 20, y + 39);
      g.lineTo(x + 33, y + 53);
      g.lineTo(x + 57, y + 23);
      g.stroke();
      g.fillStyle = t.ink;
      g.font = `600 56px ${BODY}`;
      for (const l of wrap(g, b, w - 120, 2)) {
        g.fillText(l, x + 120, y + 6);
        y += 70;
      }
      y += 46;
      if (y > S - 150) break;
    }
    return cv;
  }

  if (kind === "specs") {
    g.fillStyle = "#FFFFFF";
    g.fillRect(0, 0, S, S);
    const specs = product.specs.filter(([k, v]) => filled(k) && filled(v)).slice(0, 5);
    const tableH = specs.length ? 130 + specs.length * 120 : 0;
    fit(g, photo, 200, 120, S - 400, S - 240 - tableH - (specs.length ? 60 : 0));
    if (specs.length) {
      const top = S - 120 - tableH;
      round(g, 140, top, S - 280, tableH, 40);
      g.fillStyle = t.soft;
      g.fill();
      g.fillStyle = t.bg;
      g.font = `700 64px ${FONT}`;
      g.fillText(product.name.length > 40 ? "Size and details" : product.name, 220, top + 44);
      specs.forEach(([k, v], i) => {
        const y = top + 150 + i * 120;
        g.fillStyle = "rgba(15,23,42,.12)";
        g.fillRect(220, y - 22, S - 440, 3);
        g.fillStyle = "#475569";
        g.font = `600 48px ${BODY}`;
        g.fillText(wrap(g, k, 640, 1)[0] ?? "", 220, y + 12);
        g.fillStyle = t.ink;
        g.font = `700 52px ${BODY}`;
        g.fillText(wrap(g, v, S - 440 - 700, 1)[0] ?? "", 920, y + 10);
      });
    }
    return cv;
  }

  // promo: a bold colour field, the photo on a white card, the headline and a line under it
  const grad = g.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, t.bg);
  grad.addColorStop(1, shade(t.bg, -0.35));
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  round(g, 260, 140, S - 520, 1060, 60);
  g.fillStyle = "#FFFFFF";
  g.fill();
  g.save();
  g.clip();
  fit(g, photo, 320, 200, S - 640, 940);
  g.restore();
  g.textAlign = "center";
  g.fillStyle = "#FFFFFF";
  g.font = `700 150px ${FONT}`;
  let y = 1290;
  for (const l of wrap(g, input.promo.headline || "Now in the shop", S - 240, 2)) {
    g.fillText(l, S / 2, y);
    y += 165;
  }
  if (input.promo.sub.trim()) {
    g.font = `700 64px ${BODY}`;
    const sub = wrap(g, input.promo.sub, S - 500, 1)[0] ?? "";
    const w = g.measureText(sub).width + 120;
    round(g, (S - w) / 2, y + 30, w, 120, 60);
    g.fillStyle = t.accent;
    g.fill();
    g.fillStyle = t.ink;
    g.fillText(sub, S / 2, y + 58);
  }
  g.textAlign = "left";
  return cv;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

export function canvasBlob(cv: HTMLCanvasElement, type = "image/png", q?: number): Promise<Blob> {
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture couldn't be made."))), type, q));
}

/** Beatriz's chart: the rating spread on the left, the themes (how many reviews touch each) on the right. */
export async function reviewChart(spread: { count: number; avg: number | null; buckets: { stars: number; n: number }[] }, themes: { name: string; tone: "good" | "bad" | "mixed"; n: number }[], shop: string): Promise<HTMLCanvasElement> {
  await document.fonts.load(`700 40px ${FONT}`).catch(() => {});
  const W = 1600, H = 900;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, W, H);
  g.textBaseline = "middle";
  g.fillStyle = "#0F172A";
  g.font = `700 46px ${FONT}`;
  g.fillText(wrap(g, `Reviews: ${shop}`, W - 140, 1)[0] ?? "Reviews", 70, 80);
  g.fillStyle = "#64748B";
  g.font = `500 26px ${BODY}`;
  g.fillText(`${spread.count} ratings${spread.avg != null ? ` · average ${spread.avg.toFixed(1)} of 5` : ""} · counted by code, themes read by Beatriz (Commerce Desk)`, 70, 132);

  // ratings
  const colors = ["#10B981", "#84CC16", "#F59E0B", "#F97316", "#EF4444"];
  const max = Math.max(1, ...spread.buckets.map((b) => b.n));
  g.font = `700 30px ${BODY}`;
  g.fillStyle = "#0F172A";
  g.fillText("Ratings", 70, 220);
  spread.buckets.forEach((b, i) => {
    const y = 290 + i * 100;
    g.fillStyle = "#334155";
    g.font = `700 30px ${BODY}`;
    g.fillText(`${b.stars}★`, 70, y);
    g.fillStyle = "#F1F5F9";
    round(g, 140, y - 22, 480, 44, 22);
    g.fill();
    g.fillStyle = colors[i];
    round(g, 140, y - 22, Math.max(b.n ? 22 : 0, (480 * b.n) / max), 44, 22);
    g.fill();
    g.fillStyle = "#475569";
    g.font = `600 26px ${BODY}`;
    g.fillText(`${b.n}${spread.count ? ` (${Math.round((b.n / spread.count) * 100)}%)` : ""}`, 640, y);
  });

  // themes
  const tone = { good: "#10B981", bad: "#EF4444", mixed: "#F59E0B" };
  const tmax = Math.max(1, ...themes.map((t) => t.n));
  g.fillStyle = "#0F172A";
  g.font = `700 30px ${BODY}`;
  g.fillText("What buyers talk about", 860, 220);
  themes.slice(0, 7).forEach((t, i) => {
    const y = 290 + i * 80;
    g.fillStyle = "#334155";
    g.font = `600 26px ${BODY}`;
    g.fillText(wrap(g, t.name, 300, 1)[0] ?? "", 860, y);
    g.fillStyle = "#F1F5F9";
    round(g, 1180, y - 18, 280, 36, 18);
    g.fill();
    g.fillStyle = tone[t.tone];
    round(g, 1180, y - 18, Math.max(t.n ? 18 : 0, (280 * t.n) / tmax), 36, 18);
    g.fill();
    g.fillStyle = "#475569";
    g.fillText(String(t.n), 1480, y);
  });
  g.fillStyle = "#94A3B8";
  g.font = `500 22px ${BODY}`;
  g.fillText("Green: praised · Red: complained about · Amber: mixed", 860, H - 60);
  g.fillText("AgentFloor · agentfloor.works", 70, H - 60);
  return cv;
}
