// Launch Studio's pictures and emails, made in the browser: tagline cards for the posts (three
// layouts, three sizes), Sienna's brand kit sheet, and Oscar's emails as email-safe HTML and text.
export { canvasBlob } from "../commerce/media";

export interface BrandKit {
  name: string;
  tagline: string;
  colours: { hex: string; name: string }[];
  fonts: { heading: string; body: string };
  voice: string[];
  positioning: string;
}
export interface LaunchEmail {
  name: string;
  subjects: string[];
  preview: string;
  /** paragraphs separated by blank lines; may contain **bold**, [text](url) links and [placeholders] */
  body: string;
}

export const CARD_SIZES = {
  square: { w: 1080, h: 1080, label: "1:1 feed" },
  portrait: { w: 1080, h: 1350, label: "4:5 feed" },
  story: { w: 1080, h: 1920, label: "9:16 story" },
} as const;
export type CardSize = keyof typeof CARD_SIZES;

const FALLBACK = '"Space Grotesk", Inter, system-ui, sans-serif';
const BODY = "Inter, system-ui, sans-serif";
const HEX = /^#[0-9a-f]{6}$/i;

/** The brand's first two colours (main, second), with fallbacks for missing or odd values. */
export function palette(b: BrandKit): [string, string] {
  const ok = b.colours.map((c) => c.hex.trim()).filter((h) => HEX.test(h));
  return [ok[0] ?? "#16A34A", ok[1] ?? "#0F172A"];
}

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}
/** White or near-black, whichever reads better on this colour. */
export const inkOn = (hex: string) => (lum(hex) > 0.36 ? "#0F172A" : "#FFFFFF");

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

const loaded = new Set<string>();
/** Load a Google Font once (a <link> in the head), then wait for it; the stack falls back if it never comes. */
export async function useFont(family: string, weights = "600;700"): Promise<string> {
  const f = family.replace(/[^A-Za-z0-9 ]/g, "").trim();
  if (!f) return FALLBACK;
  if (!loaded.has(f)) {
    loaded.add(f);
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@${weights}&display=swap`;
    document.head.appendChild(l);
  }
  const stack = `"${f}", ${FALLBACK}`;
  await Promise.race([document.fonts.load(`700 40px "${f}"`), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  return stack;
}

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

/** The biggest size (down to `min`) at which the text fits `max` wide in at most `lines` lines. */
export function fitText(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, max: number, lines: number, start: number, min: number) {
  for (let px = start; px >= min; px -= 4) {
    g.font = font(px);
    const words = text.split(/\s+/).filter(Boolean);
    let n = 1, line = "";
    let fits = true;
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(w).width > max) fits = false;
      if (g.measureText(t).width <= max || !line) line = t;
      else {
        n++;
        line = w;
      }
    }
    if (fits && n <= lines) return { px, lines: wrap(g, text, max, lines) };
  }
  g.font = font(min);
  return { px: min, lines: wrap(g, text, max, lines) };
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function cover(g: CanvasRenderingContext2D, img: HTMLImageElement | ImageBitmap, w: number, h: number) {
  const iw = "naturalWidth" in img ? img.naturalWidth : img.width;
  const ih = "naturalHeight" in img ? img.naturalHeight : img.height;
  const k = Math.max(w / iw, h / ih);
  g.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
}

/** A social post card with the text on it: 0 centred on colour, 1 over a picture, 2 light with a colour band. */
export async function taglineCard(o: { text: string; kicker?: string; brand: BrandKit; size: CardSize; layout: 0 | 1 | 2; image?: HTMLImageElement | ImageBitmap | null }): Promise<HTMLCanvasElement> {
  const { w: W, h: H } = CARD_SIZES[o.size];
  const head = await useFont(o.brand.fonts.heading);
  await document.fonts.load(`600 30px ${BODY}`).catch(() => {});
  const [main, second] = palette(o.brand);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  g.textBaseline = "top";
  const text = o.text.replace(/\s+/g, " ").trim() || o.brand.tagline || o.brand.name;
  const kicker = (o.kicker ?? o.brand.name).toUpperCase();
  const pad = Math.round(W * 0.09);
  const big = (px: number) => `700 ${px}px ${head}`;
  const small = (ink: string, y: number, align: CanvasTextAlign, x: number) => {
    g.font = `700 ${Math.round(W * 0.028)}px ${BODY}`;
    g.fillStyle = ink;
    g.textAlign = align;
    g.globalAlpha = 0.85;
    g.fillText(kicker.split("").join(String.fromCharCode(8202)), x, y);
    g.globalAlpha = 1;
  };
  const name = (ink: string, align: CanvasTextAlign, x: number) => {
    g.font = `600 ${Math.round(W * 0.03)}px ${BODY}`;
    g.fillStyle = ink;
    g.textAlign = align;
    g.fillText(o.brand.name, x, H - pad - Math.round(W * 0.03));
  };

  if (o.layout === 0) {
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, main);
    grad.addColorStop(1, shade(main, -0.3));
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const ink = inkOn(main);
    const t = fitText(g, text, big, W - pad * 2, 5, Math.round(W * 0.12), Math.round(W * 0.05));
    const lh = t.px * 1.12;
    let y = (H - lh * t.lines.length) / 2;
    small(ink, y - Math.round(W * 0.07), "center", W / 2);
    g.font = big(t.px);
    g.fillStyle = ink;
    g.textAlign = "center";
    for (const l of t.lines) {
      g.fillText(l, W / 2, y);
      y += lh;
    }
    name(ink, "center", W / 2);
  } else if (o.layout === 1) {
    g.fillStyle = second;
    g.fillRect(0, 0, W, H);
    if (o.image) cover(g, o.image, W, H);
    const fade = g.createLinearGradient(0, H * 0.3, 0, H);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,.82)");
    g.fillStyle = fade;
    g.fillRect(0, 0, W, H);
    const t = fitText(g, text, big, W - pad * 2, 5, Math.round(W * 0.1), Math.round(W * 0.05));
    const lh = t.px * 1.12;
    let y = H - pad - Math.round(W * 0.08) - lh * t.lines.length;
    g.fillStyle = main;
    g.fillRect(pad, y - Math.round(W * 0.05), Math.round(W * 0.09), Math.round(W * 0.012));
    g.font = big(t.px);
    g.fillStyle = "#FFFFFF";
    g.textAlign = "left";
    for (const l of t.lines) {
      g.fillText(l, pad, y);
      y += lh;
    }
    small("#FFFFFF", pad, "left", pad);
    name("#FFFFFF", "left", pad);
  } else {
    g.fillStyle = "#F8FAFC";
    g.fillRect(0, 0, W, H);
    const band = Math.round(H * 0.16);
    g.fillStyle = main;
    g.fillRect(0, 0, W, band);
    small(inkOn(main), band / 2 - Math.round(W * 0.014), "left", pad);
    g.fillStyle = second;
    g.fillRect(pad, band + pad, Math.round(W * 0.016), H - band - pad * 2 - Math.round(W * 0.08));
    const tx = pad + Math.round(W * 0.06);
    const t = fitText(g, text, big, W - tx - pad, 5, Math.round(W * 0.1), Math.round(W * 0.05));
    const lh = t.px * 1.12;
    let y = band + (H - band - lh * t.lines.length) / 2 - Math.round(W * 0.03);
    g.font = big(t.px);
    g.fillStyle = "#0F172A";
    g.textAlign = "left";
    for (const l of t.lines) {
      g.fillText(l, tx, y);
      y += lh;
    }
    name(second === "#FFFFFF" ? "#0F172A" : second, "left", tx);
  }
  g.textAlign = "left";
  return cv;
}

/** Sienna's brand kit as one picture: name, tagline, colours, type, voice and positioning. */
export async function brandSheet(b: BrandKit): Promise<HTMLCanvasElement> {
  const W = 1600, H = 1000;
  const head = await useFont(b.fonts.heading);
  const bodyFam = b.fonts.body.replace(/[^A-Za-z0-9 ]/g, "").trim();
  const body = bodyFam ? (await useFont(bodyFam, "400;600")).replace(FALLBACK, BODY) : BODY;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, W, H);
  g.textBaseline = "top";
  const [main] = palette(b);
  g.fillStyle = main;
  g.fillRect(0, 0, W, 14);
  g.fillStyle = "#0F172A";
  g.font = `700 64px ${head}`;
  g.fillText(wrap(g, b.name || "Brand", W - 140, 1)[0] ?? "", 70, 60);
  g.fillStyle = "#475569";
  g.font = `500 28px ${body}`;
  g.fillText(wrap(g, b.tagline, W - 140, 1)[0] ?? "", 70, 140);

  // colours
  const label = (t: string, x: number, y: number) => {
    g.fillStyle = "#94A3B8";
    g.font = `800 16px ${BODY}`;
    g.fillText(t.split("").join(String.fromCharCode(8202)), x, y);
  };
  label("COLOURS", 70, 220);
  const cols = b.colours.filter((c) => HEX.test(c.hex.trim())).slice(0, 5);
  const sw = cols.length ? Math.min(180, (760 - (cols.length - 1) * 16) / cols.length) : 0;
  cols.forEach((c, i) => {
    const x = 70 + i * (sw + 16);
    round(g, x, 252, sw, 150, 16);
    g.fillStyle = c.hex;
    g.fill();
    g.strokeStyle = "rgba(15,23,42,.08)";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = "#0F172A";
    g.font = `700 20px ${BODY}`;
    g.fillText(wrap(g, c.name || "Colour", sw, 1)[0] ?? "", x, 418);
    g.fillStyle = "#64748B";
    g.font = `600 17px "SF Mono", Menlo, monospace`;
    g.fillText(c.hex.toUpperCase(), x, 446);
  });

  // type
  label("TYPE", 900, 220);
  g.fillStyle = "#0F172A";
  g.font = `700 140px ${head}`;
  g.fillText("Aa", 900, 248);
  g.font = `700 22px ${BODY}`;
  g.fillText(b.fonts.heading || "Heading", 1110, 270);
  g.fillStyle = "#64748B";
  g.font = `500 17px ${BODY}`;
  g.fillText("Headings", 1110, 302);
  g.fillStyle = "#334155";
  g.font = `400 21px ${body}`;
  const sample = wrap(g, "The quick brown fox jumps over the lazy dog. Clear words, said simply, in a voice people remember.", 620, 3);
  sample.forEach((l, i) => g.fillText(l, 900, 410 + i * 30));
  g.fillStyle = "#64748B";
  g.font = `600 17px ${BODY}`;
  g.fillText(`${b.fonts.body || "Body"} · body text`, 900, 410 + sample.length * 30 + 8);

  // voice
  label("VOICE", 70, 520);
  let x = 70;
  g.font = `700 22px ${BODY}`;
  for (const v of b.voice.slice(0, 6)) {
    const w = g.measureText(v).width + 40;
    if (x + w > W - 70) break;
    round(g, x, 552, w, 48, 24);
    g.fillStyle = shade(main, 0.85);
    g.fill();
    g.fillStyle = "#0F172A";
    g.fillText(v, x + 20, 564);
    x += w + 12;
  }

  // positioning
  label("POSITIONING", 70, 650);
  g.fillStyle = "#1E293B";
  g.font = `500 26px ${body}`;
  wrap(g, b.positioning.replace(/\s+/g, " ").trim(), W - 140, 4).forEach((l, i) => g.fillText(l, 70, 684 + i * 38));

  g.fillStyle = "#94A3B8";
  g.font = `600 16px ${BODY}`;
  g.fillText("Brand kit · Sienna, Launch Studio · AgentFloor", 70, H - 50);
  return cv;
}

// ---- email --------------------------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

/** One paragraph of escaped text: **bold**, http(s) links, highlighted [placeholders]. */
function inline(s: string, link: string): string {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, t: string, u: string) => `<a href="${u}" style="color:${link};text-decoration:underline">${t}</a>`)
    .replace(/\[([^\]]+)\]\(([^)]*)\)/g, "$1")
    .replace(/\[([^\]]+)\]/g, '<span style="background:#FEF08A;padding:0 3px;border-radius:3px">[$1]</span>');
}

/** Oscar's email as a standalone, email-client-safe HTML document (tables, inline styles, 600px). */
export function emailHtml(e: LaunchEmail, b: BrandKit, opts?: { subject?: string; cta?: { text: string; url: string } }): string {
  const [main] = palette(b);
  const ink = inkOn(main);
  const font = `${b.fonts.body ? `'${b.fonts.body.replace(/[^A-Za-z0-9 ]/g, "")}', ` : ""}Arial, Helvetica, sans-serif`;
  const subject = opts?.subject ?? e.subjects[0] ?? e.name;
  const paras = e.body.replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  // the call to action: the one given, or the last link in the body (that paragraph becomes the button)
  let cta = opts?.cta && /^https?:\/\//.test(opts.cta.url) ? opts.cta : null;
  let ctaIdx = -1;
  if (!cta) {
    for (let i = paras.length - 1; i >= 0 && ctaIdx < 0; i--) {
      const m = [...paras[i].matchAll(LINK)];
      if (m.length) {
        cta = { text: m[m.length - 1][1], url: m[m.length - 1][2] };
        if (paras[i].replace(LINK, "").replace(/[\s*:.→-]/g, "").length < 3) ctaIdx = i;
      }
    }
  }
  const p = (s: string) => `<p style="margin:0 0 16px;font-family:${font};font-size:16px;line-height:1.6;color:#1F2937">${inline(s, main).replace(/\n/g, "<br>")}</p>`;
  const button = cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px"><tr><td align="center" bgcolor="${main}" style="border-radius:8px;background:${main}"><a href="${esc(cta.url)}" style="display:inline-block;padding:14px 26px;font-family:${font};font-size:16px;font-weight:bold;color:${ink};text-decoration:none;border-radius:8px">${esc(cta.text)}</a></td></tr></table>`
    : "";
  const bodyHtml = paras.map((s, i) => (i === ctaIdx ? "" : p(s))).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F1F5F9">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(e.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F1F5F9">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border-radius:12px;overflow:hidden">
<tr><td bgcolor="${main}" style="background:${main};padding:20px 32px;font-family:${font};font-size:20px;font-weight:bold;color:${ink}">${esc(b.name || "Your brand")}</td></tr>
<tr><td style="padding:32px">
${bodyHtml}
${button}
</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid #E5E7EB;font-family:Arial, Helvetica, sans-serif;font-size:12px;line-height:1.5;color:#6B7280">${inline("[Your address] · Unsubscribe: [unsubscribe link]", main)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** The same email as plain text (for the text part, or to paste). */
export function emailText(e: LaunchEmail): string {
  return e.body
    .replace(/\r/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)")
    .replace(/\[([^\]]+)\]\(([^)]*)\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
