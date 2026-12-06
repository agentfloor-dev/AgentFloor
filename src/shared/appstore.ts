// App Studio level 2: from a prototype to an app you can put in the stores. Clara's store listing
// (with every limit checked by code), the icon in every size, the prototype as an installable web app,
// a demo video of the real screens, and "Ask the code". Shared by the worker and the browser.
import { z } from "zod";
import { visitorIdSchema } from "./api";

// ---------------------------------------------------------------------------------------------
// Clara: the store listing

/** The stores' own limits, in characters. */
export const STORE_LIMITS = {
  apple: { name: 30, subtitle: 30, promo: 170, keywords: 100, description: 4000, whatsNew: 4000 },
  play: { title: 30, short: 80, full: 4000 },
  caption: 40,
} as const;

export type AppleField = keyof typeof STORE_LIMITS.apple;
export type PlayField = keyof typeof STORE_LIMITS.play;

export const APPLE_FIELDS: { key: AppleField; label: string; rows: number }[] = [
  { key: "name", label: "App name", rows: 1 },
  { key: "subtitle", label: "Subtitle", rows: 1 },
  { key: "promo", label: "Promotional text", rows: 2 },
  { key: "keywords", label: "Keywords", rows: 2 },
  { key: "description", label: "Description", rows: 8 },
  { key: "whatsNew", label: "What's new", rows: 2 },
];
export const PLAY_FIELDS: { key: PlayField; label: string; rows: number }[] = [
  { key: "title", label: "App name", rows: 1 },
  { key: "short", label: "Short description", rows: 2 },
  { key: "full", label: "Full description", rows: 8 },
];

/** Store categories both stores have (Apple's names; Google's are close). */
export const STORE_CATEGORIES = [
  "Books", "Business", "Education", "Entertainment", "Finance", "Food & Drink", "Games", "Health & Fitness", "Lifestyle", "Medical", "Music",
  "Navigation", "News", "Photo & Video", "Productivity", "Shopping", "Social Networking", "Sports", "Travel", "Utilities", "Weather",
] as const;

export interface StoreListing {
  apple: Record<AppleField, string>;
  play: Record<PlayField, string>;
  category: string;
  /** one caption per screenshot, by screen id */
  captions: { screen: string; text: string }[];
}

const s = (max: number) => z.unknown().optional().transform((v) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\r/g, "").slice(0, max));

/** What Clara hands back, read leniently (a field a little long stays, so the checker can show it). */
export const listingSchema = z.object({
  apple: z.object({ name: s(80), subtitle: s(80), promo: s(400), keywords: s(240), description: s(6000), whatsNew: s(2000) }).catch({ name: "", subtitle: "", promo: "", keywords: "", description: "", whatsNew: "" }),
  play: z.object({ title: s(80), short: s(200), full: s(6000) }).catch({ title: "", short: "", full: "" }),
  category: s(40),
  captions: z
    .unknown()
    .optional()
    .transform((v) => (Array.isArray(v) ? v : []))
    .transform((a) =>
      a
        .map((x) => (x && typeof x === "object" ? { screen: String((x as { screen?: unknown }).screen ?? "").slice(0, 40), text: String((x as { text?: unknown }).text ?? "").slice(0, 120) } : null))
        .filter((x): x is { screen: string; text: string } => !!x && !!x.text.trim())
        .slice(0, 10),
    ),
});

export const listingReqSchema = z.object({
  visitorId: visitorIdSchema,
  title: z.string().trim().min(1).max(80),
  /** the spec, the screens and Ada's review, put together by the browser */
  brief: z.string().max(14_000),
  screens: z.array(z.object({ id: z.string().max(40), name: z.string().max(80) })).max(10),
  /** the language the app is written in */
  lang: z.string().max(12).default("en"),
});
export type ListingReq = z.infer<typeof listingReqSchema>;
export interface ListingRes {
  listing: StoreListing;
  mode: "normal" | "fallback" | "demo";
  quota?: import("./api").QuotaInfo;
}

/**
 * One caption per screen, in the screens' order. The model may name a screen by its id, its name or its
 * number; a caption it left out (or one that only repeats the screen's name) falls back to the name.
 */
export function matchCaptions(screens: { id: string; name: string }[], captions: { screen: string; text: string }[]): { screen: string; text: string }[] {
  const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const used = new Set<number>();
  const find = (sc: { id: string; name: string }, i: number) => {
    const tries = [(c: { screen: string }) => c.screen === sc.id, (c: { screen: string }) => norm(c.screen) === norm(sc.id) || norm(c.screen) === norm(sc.name), (c: { screen: string }) => c.screen.trim() === String(i + 1)];
    for (const t of tries) {
      const k = captions.findIndex((c, j) => !used.has(j) && t(c));
      if (k >= 0) return k;
    }
    // same count and no names matched: by order
    return captions.length === screens.length && !used.has(i) ? i : -1;
  };
  return screens.map((sc, i) => {
    const k = find(sc, i);
    if (k < 0) return { screen: sc.id, text: sc.name };
    used.add(k);
    return { screen: sc.id, text: captions[k].text.trim() };
  });
}

/** Characters as the stores count them (an emoji is one, not two). */
export const charCount = (t: string) => [...t].length;

const EMOJI = /\p{Extended_Pictographic}/u;
/** Words Google Play doesn't allow in an app's name or icon (performance, price and promotion claims). */
const PLAY_BANNED = /\b(best|#1|number one|top|free|new|sale|discount|download now|install now|no ads|million downloads|app of the year)\b/i;
const SHOUTY = (t: string) => {
  const letters = t.replace(/[^A-Za-z]/g, "");
  return letters.length >= 6 && letters === letters.toUpperCase();
};

export interface FieldCheck {
  len: number;
  max: number;
  ok: boolean;
  notes: string[];
}

const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Apple's keywords the way they work best: commas, no spaces, nothing that's already in the name or subtitle, no repeats. */
export function tidyKeywords(keywords: string, name: string, subtitle = ""): string {
  const taken = new Set([...words(name), ...words(subtitle)]);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of keywords.split(/[,;\n]+/)) {
    const k = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!k || seen.has(k)) continue;
    // a phrase made only of words already in the name adds nothing
    const ws = words(k);
    if (ws.length && ws.every((w) => taken.has(w))) continue;
    seen.add(k);
    out.push(k);
  }
  // keep whole keywords that fit in 100 characters
  let line = "";
  for (const k of out) {
    const next = line ? `${line},${k}` : k;
    if (charCount(next) > STORE_LIMITS.apple.keywords) continue;
    line = next;
  }
  return line;
}

/** Every field checked against the store's rules. Counting and rules by code, never by the model. */
export function checkListing(l: StoreListing): { apple: Record<AppleField, FieldCheck>; play: Record<PlayField, FieldCheck>; captions: FieldCheck[]; problems: number } {
  const field = (text: string, max: number, extra: (string | false)[] = []): FieldCheck => {
    const len = charCount(text);
    const notes = extra.filter((x): x is string => !!x);
    if (len > max) notes.unshift(`${len - max} over the limit`);
    if (!text.trim()) notes.unshift("empty");
    return { len, max, ok: notes.length === 0, notes };
  };
  const A = STORE_LIMITS.apple;
  const P = STORE_LIMITS.play;
  const kw = l.apple.keywords;
  const kwList = kw.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);
  const nameWords = new Set([...words(l.apple.name), ...words(l.apple.subtitle)]);
  const repeats = kwList.filter((k) => words(k).length && words(k).every((w) => nameWords.has(w)));
  const dupes = kwList.filter((k, i) => kwList.indexOf(k) !== i);
  const apple = {
    name: field(l.apple.name, A.name, [EMOJI.test(l.apple.name) && "no emoji in the name"]),
    subtitle: field(l.apple.subtitle, A.subtitle, [
      !!l.apple.subtitle && l.apple.subtitle.trim().toLowerCase() === l.apple.name.trim().toLowerCase() && "repeats the name",
      EMOJI.test(l.apple.subtitle) && "no emoji in the subtitle",
    ]),
    promo: field(l.apple.promo, A.promo),
    keywords: field(kw, A.keywords, [
      /,\s/.test(kw) && "spaces after commas use up characters",
      repeats.length > 0 && `already in the name or subtitle: ${repeats.slice(0, 3).join(", ")}`,
      dupes.length > 0 && `repeated: ${[...new Set(dupes)].slice(0, 3).join(", ")}`,
    ]),
    description: field(l.apple.description, A.description),
    whatsNew: field(l.apple.whatsNew, A.whatsNew),
  };
  const play = {
    title: field(l.play.title, P.title, [
      EMOJI.test(l.play.title) && "Google Play doesn't allow emoji in the name",
      PLAY_BANNED.test(l.play.title) && `Google Play doesn't allow words like “${PLAY_BANNED.exec(l.play.title)?.[0]}” in the name`,
      SHOUTY(l.play.title) && "all capitals (Google Play asks for normal case)",
    ]),
    short: field(l.play.short, P.short, [
      EMOJI.test(l.play.short) && "no emoji in the short description",
      PLAY_BANNED.test(l.play.short) && `promotional words (“${PLAY_BANNED.exec(l.play.short)?.[0]}”) aren't allowed here`,
      SHOUTY(l.play.short) && "all capitals",
    ]),
    full: field(l.play.full, P.full, [/(.)\1{5,}/u.test(l.play.full) && "repeated characters"]),
  };
  const captions = l.captions.map((c) => field(c.text, STORE_LIMITS.caption));
  const problems = [...Object.values(apple), ...Object.values(play), ...captions].filter((f) => !f.ok).length;
  return { apple, play, captions, problems };
}

/** The listing as one text file to copy from. */
export function listingText(l: StoreListing, title: string): string {
  const block = (label: string, max: number, v: string) => `${label} (${charCount(v)}/${max})\n${v.trim()}\n`;
  return [
    `${title}: store listing, written by Clara (App Studio, AgentFloor)`,
    `Category: ${l.category}`,
    "",
    "=== App Store (Apple) ===",
    ...APPLE_FIELDS.map((f) => block(f.label, STORE_LIMITS.apple[f.key], l.apple[f.key])),
    "=== Google Play ===",
    ...PLAY_FIELDS.map((f) => block(f.label, STORE_LIMITS.play[f.key], l.play[f.key])),
    "=== Screenshot captions ===",
    ...l.captions.map((c, i) => `${i + 1}. ${c.text}`),
    "",
    "Before you submit: both stores ask for a privacy policy link and answers about the data your app collects. AI-generated: check every claim.",
  ].join("\n");
}

// ---------------------------------------------------------------------------------------------
// The icon in every size

export interface IconSpec {
  path: string;
  size: number;
  /** "rgb" = no alpha channel (Apple's rule for icons) */
  kind: "rgb" | "rgba";
  /** extra space around the art (a maskable icon keeps its art in the safe circle) */
  pad?: number;
}

const IOS_SIZES: [string, number][] = [
  ["Icon-20@2x.png", 40], ["Icon-20@3x.png", 60], ["Icon-29@2x.png", 58], ["Icon-29@3x.png", 87], ["Icon-40@2x.png", 80], ["Icon-40@3x.png", 120],
  ["Icon-60@2x.png", 120], ["Icon-60@3x.png", 180], ["Icon-20.png", 20], ["Icon-29.png", 29], ["Icon-40.png", 40], ["Icon-76.png", 76],
  ["Icon-76@2x.png", 152], ["Icon-83.5@2x.png", 167], ["Icon-1024.png", 1024],
];
const ANDROID: [string, number][] = [["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]];

export const ICON_SET: IconSpec[] = [
  ...IOS_SIZES.map(([f, size]) => ({ path: `ios/AppIcon.appiconset/${f}`, size, kind: "rgb" as const })),
  ...ANDROID.map(([d, size]) => ({ path: `android/mipmap-${d}/ic_launcher.png`, size, kind: "rgba" as const })),
  { path: "android/playstore-icon.png", size: 512, kind: "rgba" },
  { path: "web/favicon-16.png", size: 16, kind: "rgba" },
  { path: "web/favicon-32.png", size: 32, kind: "rgba" },
  { path: "web/apple-touch-icon.png", size: 180, kind: "rgb" },
  { path: "web/icon-192.png", size: 192, kind: "rgba" },
  { path: "web/icon-512.png", size: 512, kind: "rgba" },
  { path: "web/icon-maskable-512.png", size: 512, kind: "rgba", pad: 0.12 },
];

/** Xcode's AppIcon.appiconset/Contents.json for the iOS files above. */
export function xcodeContents(): string {
  const e = (idiom: string, size: string, scale: string, filename: string) => ({ filename, idiom, scale, size });
  const images = [
    e("iphone", "20x20", "2x", "Icon-20@2x.png"), e("iphone", "20x20", "3x", "Icon-20@3x.png"), e("iphone", "29x29", "2x", "Icon-29@2x.png"), e("iphone", "29x29", "3x", "Icon-29@3x.png"),
    e("iphone", "40x40", "2x", "Icon-40@2x.png"), e("iphone", "40x40", "3x", "Icon-40@3x.png"), e("iphone", "60x60", "2x", "Icon-60@2x.png"), e("iphone", "60x60", "3x", "Icon-60@3x.png"),
    e("ipad", "20x20", "1x", "Icon-20.png"), e("ipad", "20x20", "2x", "Icon-20@2x.png"), e("ipad", "29x29", "1x", "Icon-29.png"), e("ipad", "29x29", "2x", "Icon-29@2x.png"),
    e("ipad", "40x40", "1x", "Icon-40.png"), e("ipad", "40x40", "2x", "Icon-40@2x.png"), e("ipad", "76x76", "1x", "Icon-76.png"), e("ipad", "76x76", "2x", "Icon-76@2x.png"),
    e("ipad", "83.5x83.5", "2x", "Icon-83.5@2x.png"), e("ios-marketing", "1024x1024", "1x", "Icon-1024.png"),
  ];
  return `${JSON.stringify({ images, info: { author: "AgentFloor App Studio", version: 1 } }, null, 2)}\n`;
}

/** A .ico with PNG images inside (every browser and Windows since Vista read these). */
export function pngsToIco(images: { size: number; png: Uint8Array }[]): Uint8Array {
  const head = 6 + 16 * images.length;
  const total = head + images.reduce((n, i) => n + i.png.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0, true);
  v.setUint16(2, 1, true);
  v.setUint16(4, images.length, true);
  let off = head;
  images.forEach((im, k) => {
    const e = 6 + 16 * k;
    out[e] = im.size >= 256 ? 0 : im.size;
    out[e + 1] = im.size >= 256 ? 0 : im.size;
    v.setUint16(e + 4, 1, true);
    v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, im.png.length, true);
    v.setUint32(e + 12, off, true);
    out.set(im.png, off);
    off += im.png.length;
  });
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * A PNG with no alpha channel (colour type 2), from RGBA pixels: the canvas always writes RGBA, and
 * App Store Connect turns away an icon that has an alpha channel. `deflate` is zlib (RFC 1950).
 */
export async function rgbPng(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, deflate: (raw: Uint8Array) => Promise<Uint8Array>): Promise<Uint8Array> {
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const row = y * (1 + w * 3);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = rgba[i + 3] / 255;
      // anything see-through goes onto white
      raw[row + 1 + x * 3] = Math.round(rgba[i] * a + 255 * (1 - a));
      raw[row + 2 + x * 3] = Math.round(rgba[i + 1] * a + 255 * (1 - a));
      raw[row + 3 + x * 3] = Math.round(rgba[i + 2] * a + 255 * (1 - a));
    }
  }
  const idat = await deflate(raw);
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, w);
  hv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Reads a PNG's size and colour type (for checks and tests). */
export function pngInfo(b: Uint8Array): { w: number; h: number; colorType: number } | null {
  if (b.length < 33 || b[0] !== 137 || b[1] !== 80 || b[2] !== 78 || b[3] !== 71) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { w: v.getUint32(16), h: v.getUint32(20), colorType: b[25] };
}

// ---------------------------------------------------------------------------------------------
// Installs on your phone: the web app manifest and the offline worker

export interface PwaMeta {
  name: string;
  shortName: string;
  description: string;
  theme: string;
  background: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export const pwaMetaSchema = z.object({
  name: z.string().trim().min(1).max(45),
  shortName: z.string().trim().min(1).max(12),
  description: z.string().trim().max(200).default(""),
  theme: z.string().regex(HEX),
  background: z.string().regex(HEX),
});

/** Up to 12 characters, cut at a word: what fits under an icon on a home screen. */
export function shortName(title: string): string {
  const trim = (x: string) => x.replace(/[\s:;,.\-–—|·]+$/u, "");
  const t = title.trim().replace(/\s+/g, " ");
  if (charCount(t) <= 12) return trim(t);
  let out = "";
  for (const w of t.split(" ")) {
    const next = out ? `${out} ${w}` : w;
    if (charCount(trim(next)) > 12) break;
    out = next;
  }
  return trim(out) || [...t].slice(0, 12).join("");
}

export function webManifest(m: PwaMeta, base: string, icons: { src: string; size: number; maskable?: boolean }[]): string {
  return `${JSON.stringify(
    {
      name: m.name,
      short_name: m.shortName,
      description: m.description,
      start_url: base,
      scope: base,
      display: "standalone",
      orientation: "portrait",
      theme_color: m.theme,
      background_color: m.background,
      icons: icons.map((i) => ({ src: i.src, sizes: `${i.size}x${i.size}`, type: "image/png", purpose: i.maskable ? "maskable" : "any" })),
    },
    null,
    2,
  )}\n`;
}

/** The project's own offline worker (frontend/sw.js): the prototype is one file, so caching it is all it takes. */
export function projectServiceWorker(version: string): string {
  return `// Offline support for the prototype: the page and its icons are kept on the phone.
const CACHE = "app-${version}";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // the network first, so a new version shows up; the saved copy when offline
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("./index.html"))));
});
`;
}

/** The prototype with what makes it installable: the manifest, the icons, the theme colour and the worker. */
export function installableHtml(html: string, m: PwaMeta): string {
  if (/rel=["']manifest["']/i.test(html)) return html;
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const head = `<link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="${m.theme}"><link rel="icon" href="icons/favicon.ico" sizes="any"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${esc(m.shortName)}">`;
  const reg = `<script>if("serviceWorker" in navigator&&location.protocol!=="file:")addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){})});</script>`;
  const withHead = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${head}</head>`) : `${head}${html}`;
  return /<\/body>/i.test(withHead) ? withHead.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${reg}</body>`) : `${withHead}${reg}`;
}

/** What the browser sends to make a published prototype installable. */
export const pageInstallSchema = z.object({
  token: z.string().min(10).max(200),
  meta: pwaMetaSchema,
  /** base64 PNGs, 192 and 512 pixels square */
  icon192: z.string().max(120_000),
  icon512: z.string().max(700_000),
});
export type PageInstallReq = z.infer<typeof pageInstallSchema>;

// ---------------------------------------------------------------------------------------------
// The demo video

/** The screens in the order a first-time user meets them: the first screen, then where each one leads. */
export function demoOrder(screens: { id: string; navigatesTo: string[] }[], max = 7): string[] {
  const ids = new Set(screens.map((s) => s.id));
  const out: string[] = [];
  const visit = (id: string) => {
    if (!ids.has(id) || out.includes(id) || out.length >= max) return;
    out.push(id);
    for (const n of screens.find((s) => s.id === id)?.navigatesTo ?? []) visit(n);
  };
  if (screens[0]) visit(screens[0].id);
  for (const sc of screens) visit(sc.id);
  return out;
}

/** Seconds per screen so the whole video stays within App Store's 15 to 30 seconds. */
export function demoTiming(screens: number): { intro: number; per: number; outro: number; total: number } {
  const intro = 2;
  const outro = 2.5;
  const per = Math.max(2.4, Math.min(3.6, (29 - intro - outro) / Math.max(1, screens)));
  const total = Math.max(15, intro + outro + per * screens);
  return { intro, per: (total - intro - outro) / Math.max(1, screens), outro, total };
}

// ---------------------------------------------------------------------------------------------
// Ask the code

export const ASK_LIMITS = { question: 500, chars: 90_000, files: 24 } as const;

export const askReqSchema = z.object({
  visitorId: visitorIdSchema,
  title: z.string().trim().min(1).max(80),
  question: z.string().trim().min(3).max(ASK_LIMITS.question),
  files: z.array(z.object({ path: z.string().max(160), text: z.string().max(ASK_LIMITS.chars) })).min(1).max(ASK_LIMITS.files),
  /** every file in the project, so the answer can say where to look even when a file wasn't sent */
  tree: z.array(z.string().max(160)).max(60).default([]),
});
export type AskReq = z.infer<typeof askReqSchema>;

export interface CodeRef {
  path: string;
  line: number;
  end?: number;
  why: string;
}
export interface AskRes {
  answer: string;
  refs: CodeRef[];
  mode: "normal" | "fallback" | "demo";
  quota?: import("./api").QuotaInfo;
}

/** Which files go with a question: the ones whose path or text share its words, best first, within the limit. */
export function pickFiles(files: { path: string; content: string }[], question: string, maxChars: number = ASK_LIMITS.chars): { path: string; content: string }[] {
  const qs = new Set(words(question).filter((w) => w.length > 2 && !STOP.has(w)));
  const score = (f: { path: string; content: string }) => {
    let n = 0;
    const p = f.path.toLowerCase();
    const body = f.content.toLowerCase();
    for (const w of qs) {
      if (p.includes(w)) n += 6;
      const hits = body.split(w).length - 1;
      n += Math.min(8, hits);
    }
    // the parts people ask about most
    if (/backend\/src\/(app|index|routes?)/.test(p)) n += 2;
    if (/^frontend\/index\.html$/.test(p)) n += 1;
    if (/^docs\/|readme/i.test(p)) n -= 2;
    return n;
  };
  const ranked = files.map((f) => ({ f, n: score(f) })).sort((a, b) => b.n - a.n || a.f.content.length - b.f.content.length);
  const out: { path: string; content: string }[] = [];
  let used = 0;
  for (const { f } of ranked) {
    if (out.length >= ASK_LIMITS.files) break;
    const take = f.content.length <= maxChars - used ? f.content : used < maxChars * 0.6 ? f.content.slice(0, maxChars - used) : "";
    if (!take) continue;
    out.push({ path: f.path, content: take });
    used += take.length;
  }
  return out;
}
const STOP = new Set(["the", "and", "for", "are", "how", "what", "where", "when", "which", "who", "why", "does", "this", "that", "with", "from", "into", "can", "app", "code", "file", "files", "there", "will", "should", "would", "have", "has", "use", "used", "get"]);

/** Each line numbered, so the answer can point at one. */
export const numbered = (text: string) =>
  text
    .split("\n")
    .map((l, i) => `${i + 1}| ${l}`)
    .join("\n");

/** The places the answer points at, kept only if the file and line exist; each with the lines around it. */
export function checkRefs(refs: CodeRef[], files: { path: string; content: string }[]): (CodeRef & { snippet: { n: number; text: string }[] })[] {
  const out: (CodeRef & { snippet: { n: number; text: string }[] })[] = [];
  for (const r of refs) {
    const f = files.find((x) => x.path === r.path) ?? files.find((x) => x.path.endsWith(`/${r.path}`) || r.path.endsWith(`/${x.path}`));
    if (!f) continue;
    const lines = f.content.split("\n");
    const line = Math.floor(r.line);
    if (!(line >= 1 && line <= lines.length)) continue;
    const end = r.end && r.end >= line ? Math.min(lines.length, Math.floor(r.end), line + 14) : line;
    const a = Math.max(1, line - 1);
    const b = Math.min(lines.length, Math.max(end, line + 2) + 1);
    const snippet = lines.slice(a - 1, b).map((text, i) => ({ n: a + i, text: text.slice(0, 220) }));
    if (out.some((o) => o.path === f.path && o.line === line)) continue;
    out.push({ path: f.path, line, ...(end > line ? { end } : {}), why: r.why.slice(0, 200), snippet });
    if (out.length >= 6) break;
  }
  return out;
}

/** Reads "path:12" or "path:12-20" references out of an answer's text (when the model wrote them inline). */
export function inlineRefs(text: string): CodeRef[] {
  const out: CodeRef[] = [];
  const re = /`?([\w./-]+\.(?:ts|tsx|js|mjs|html|sql|json|ya?ml|md|css))(?::|#L| line )(\d{1,5})(?:[-–](\d{1,5}))?`?/g;
  for (const m of text.matchAll(re)) out.push({ path: m[1], line: Number(m[2]), ...(m[3] ? { end: Number(m[3]) } : {}), why: "" });
  return out;
}
