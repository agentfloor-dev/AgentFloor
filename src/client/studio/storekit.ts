// App Studio level 2, in the browser: the prototype's real screens (opened in a locked sandbox and
// photographed one by one), the store screenshots and Google Play's feature graphic, the icon in every
// size, the demo video, the published prototype made installable, and the store kit as one ZIP.
import { create } from "zustand";
import { contrastRatio } from "../../shared/creative";
import {
  checkListing,
  demoOrder,
  demoTiming,
  ICON_SET,
  installableHtml,
  listingText,
  pngsToIco,
  projectServiceWorker,
  rgbPng,
  shortName,
  webManifest,
  xcodeContents,
  type PwaMeta,
  type StoreListing,
} from "../../shared/appstore";
import { previewHtml } from "../../shared/site";
import { api, ApiFailure } from "../api";
import { canRecordVideo, loadImage, musicBed, type VideoOut } from "../creative/media";
import { downloadBlob } from "../meeting/docx";
import { paint } from "../images/pablo";
import { actions, useStore, type Result } from "../store";
import { projectFiles, slug, type AppBuild } from "./studio";

// ---- what's made in this browser session (not saved: pictures and videos are big) ---------------------

export interface Snap {
  id: string;
  name: string;
  /** the screen as an image, 3× (1170 × 2532 for a 390 × 844 phone) */
  canvas: HTMLCanvasElement;
  /** where the user taps to go on, in phone points */
  tap: { x: number; y: number } | null;
}
export interface StoreShots {
  apple: Blob[];
  play: Blob[];
  feature: Blob;
  /** small previews for the page */
  previews: string[];
}
export interface AppMedia {
  snaps?: Snap[];
  /** the prototype the screens were photographed from (a new version is photographed again) */
  snapsOf?: string;
  shots?: StoreShots;
  icons?: { files: { path: string; data: Uint8Array }[]; preview: string };
  demo?: VideoOut;
  preview?: VideoOut;
}
interface Job {
  id: string;
  what: string;
  step: string;
  pct: number;
  canvas?: HTMLCanvasElement;
  ctrl: AbortController;
}

export const useAppMedia = create<{ media: Record<string, AppMedia>; job: Job | null; err: Record<string, string> }>(() => ({ media: {}, job: null, err: {} }));
const setMedia = (id: string, patch: Partial<AppMedia>) => useAppMedia.setState((s) => ({ media: { ...s.media, [id]: { ...s.media[id], ...patch } } }));
const setJob = (j: Job | null) => useAppMedia.setState({ job: j });
const setErr = (id: string, msg: string) => useAppMedia.setState((s) => ({ err: { ...s.err, [id]: msg } }));
// dev only: the test scripts read the media from here (like window.__store)
if (import.meta.env.DEV) (window as unknown as { __appMedia?: typeof useAppMedia }).__appMedia = useAppMedia;
export const stopAppJob = () => useAppMedia.getState().job?.ctrl.abort();

const appOf = (id: string): { r: Result; app: AppBuild } | null => {
  const r = useStore.getState().results.find((x) => x.id === id);
  return r && r.extra?.kind === "app" ? { r, app: r.extra } : null;
};
const patchApp = (id: string, patch: Partial<AppBuild>) => {
  const cur = appOf(id);
  if (cur) actions.updateExtra(id, { ...cur.app, ...patch });
};
export const errText = (e: unknown) => (e instanceof ApiFailure ? e.message : (e as Error)?.message || "That didn't work. Please try again.");

// ---- colours ---------------------------------------------------------------------------------------------

const hexRgb = (h: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1], 16) : 0x4f46e5;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: string, b: string, t: number) => {
  const x = hexRgb(a), y = hexRgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
};
export function appColors(app: AppBuild) {
  const p = app.design.palette ?? {};
  const primary = p.primary ?? "#4F46E5";
  const accent = p.accent ?? mix(primary, "#F59E0B", 0.6);
  const background = p.background ?? "#F7F7FB";
  // words on the primary colour: white unless dark text reads better
  const ink = contrastRatio(hexRgb(primary), [255, 255, 255]) >= 3 ? "#FFFFFF" : "#111827";
  return { primary, accent, background, deep: mix(primary, "#0B1020", 0.45), ink };
}

// ---- the real screens --------------------------------------------------------------------------------------

const PHONE = { w: 390, h: 844 };
const SCALE = 3;

/** Runs inside the prototype: visits each screen, freezes what is showing and sends it back as XHTML. */
function snapTail(plan: { screens: { id: string; next: string | null }[] }, nonce: string): string {
  const data = JSON.stringify(plan).replace(/</g, "\\u003c");
  return `<script>(function(){var P=${data},N=${JSON.stringify(nonce)};
function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
function ser(){var src=document.documentElement.querySelectorAll("*");var root=document.documentElement.cloneNode(true);var dst=root.querySelectorAll("*");
for(var i=0;i<src.length&&i<dst.length;i++){var a=src[i],b=dst[i];var cs=getComputedStyle(a);
if(cs.display==="none"){b.setAttribute("style",(b.getAttribute("style")||"")+";display:none!important");continue}
var t=a.tagName;if(t==="INPUT"){if(a.type==="checkbox"||a.type==="radio"){if(a.checked)b.setAttribute("checked","");else b.removeAttribute("checked")}else b.setAttribute("value",a.value)}
else if(t==="TEXTAREA"){b.textContent=a.value}
else if(t==="SELECT"){for(var k=0;k<a.options.length;k++){if(a.options[k].selected)b.options[k].setAttribute("selected","");else b.options[k].removeAttribute("selected")}}
else if(t==="CANVAS"){try{var im=document.createElement("img");im.src=a.toDataURL();im.setAttribute("style",(a.getAttribute("style")||"")+";width:"+a.clientWidth+"px;height:"+a.clientHeight+"px");if(a.className)im.className=a.className;b.parentNode.replaceChild(im,b)}catch(e){}}}
root.querySelectorAll("script,noscript,iframe,object,embed,base,meta[http-equiv]").forEach(function(n){n.remove()});
root.setAttribute("style",(root.getAttribute("style")||"")+";width:${PHONE.w}px;height:${PHONE.h}px;overflow:hidden");
return new XMLSerializer().serializeToString(root)}
function findTo(next){if(!next)return null;var sels=['[href="#'+next+'"]','[href^="#'+next+'/"]','[href^="#'+next+'?"]','[href^="#/'+next+'"]','[data-screen="'+next+'"]','[data-go="'+next+'"]','[data-nav="'+next+'"]','[data-target="'+next+'"]','[data-to="'+next+'"]'];
var cands=[];for(var q=0;q<sels.length;q++){try{cands=cands.concat([].slice.call(document.querySelectorAll(sels[q])))}catch(e){}}
var c=document.querySelectorAll("[onclick],button,a");for(var i=0;i<c.length;i++){var oc=c[i].getAttribute("onclick")||"";if(oc.indexOf("'"+next)>=0||oc.indexOf('"'+next)>=0)cands.push(c[i])}
for(var k=0;k<cands.length;k++){var r=cands[k].getBoundingClientRect();if(r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight)return{el:cands[k],x:r.left+r.width/2,y:r.top+r.height/2}}
return cands[0]?{el:cands[0],x:-1,y:-1}:null}
function at(id){var h=(location.hash||"").replace(/^#\\/?/,"");return h===id||h.indexOf(id+"/")===0||h.indexOf(id+"?")===0}
async function run(){await wait(900);var out=[],via=null;for(var j=0;j<P.screens.length;j++){var s=P.screens[j];
// the way a user gets here: the tap on the screen before (it carries the right id, e.g. #recipe/3)
if(via&&via.el){try{via.el.click()}catch(e){}await wait(500)}
if(!at(s.id)){var href=via&&via.el&&via.el.getAttribute&&via.el.getAttribute("href");try{location.hash=href&&href.charAt(0)==="#"&&href.replace(/^#\\/?/,"").indexOf(s.id)===0?href:"#"+s.id}catch(e){}}
await wait(650);try{scrollTo(0,0)}catch(e){}await wait(60);
var nx=findTo(s.next);var html="";try{html=ser()}catch(e){}
out.push({id:s.id,html:html,tap:nx&&nx.x>=0?{x:nx.x,y:nx.y}:null});via=nx}
parent.postMessage({snap:N,shots:out},"*")}
run().catch(function(){parent.postMessage({snap:N,shots:[]},"*")})})();</script>`;
}

/** The prototype with the photographer at the end of the page. */
function withSnap(html: string, plan: { screens: { id: string; next: string | null }[] }, nonce: string): string {
  const tail = snapTail(plan, nonce);
  const i = html.toLowerCase().lastIndexOf("</body>");
  return i >= 0 ? `${html.slice(0, i)}${tail}${html.slice(i)}` : `${html}${tail}`;
}

/** One frozen screen drawn at 3× (SVG foreignObject: the browser lays it out, nothing in it runs). */
async function drawSnap(xhtml: string): Promise<HTMLCanvasElement> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PHONE.w * SCALE}" height="${PHONE.h * SCALE}" viewBox="0 0 ${PHONE.w} ${PHONE.h}"><foreignObject x="0" y="0" width="${PHONE.w}" height="${PHONE.h}">${xhtml}</foreignObject></svg>`;
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const cv = document.createElement("canvas");
  cv.width = PHONE.w * SCALE;
  cv.height = PHONE.h * SCALE;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(img, 0, 0, cv.width, cv.height);
  // a browser that won't let a page read this kind of picture (Safari) stops here, with a clear message
  try {
    g.getImageData(0, 0, 1, 1);
  } catch {
    throw new Error("This browser won't photograph the screens. Try Chrome, Edge or Firefox.");
  }
  return cv;
}

/** Opens the prototype in a hidden locked sandbox and photographs each screen, in the order a new user meets them. */
export async function captureScreens(app: AppBuild, signal?: AbortSignal): Promise<Snap[]> {
  const order = demoOrder(app.design.screens.filter((s) => /^[\w-]{1,40}$/.test(s.id)), 7);
  if (!order.length) throw new Error("This app has no screens to photograph.");
  const plan = { screens: order.map((id, i) => ({ id, next: order[i + 1] ?? null })) };
  const nonce = `s${Math.random().toString(36).slice(2)}`;
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:0;top:0;width:${PHONE.w}px;height:${PHONE.h}px;border:0;opacity:0;pointer-events:none;z-index:-1`;
  const got = new Promise<{ id: string; html: string; tap: Snap["tap"] }[]>((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { snap?: string; shots?: unknown } | null;
      if (!d || d.snap !== nonce || e.source !== frame.contentWindow || !Array.isArray(d.shots)) return;
      cleanup();
      resolve(
        (d.shots as { id?: unknown; html?: unknown; tap?: { x?: unknown; y?: unknown } | null }[]).slice(0, 8).map((x) => ({
          id: String(x.id ?? ""),
          html: typeof x.html === "string" ? x.html.slice(0, 900_000) : "",
          tap: x.tap && Number.isFinite(Number(x.tap.x)) && Number.isFinite(Number(x.tap.y)) ? { x: Number(x.tap.x), y: Number(x.tap.y) } : null,
        })),
      );
    };
    const t = window.setTimeout(() => {
      cleanup();
      reject(new Error("The prototype didn't open within 30 seconds."));
    }, 30_000);
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Stopped", "AbortError"));
    };
    const cleanup = () => {
      removeEventListener("message", onMsg);
      window.clearTimeout(t);
      signal?.removeEventListener("abort", onAbort);
      frame.remove();
    };
    addEventListener("message", onMsg);
    signal?.addEventListener("abort", onAbort);
  });
  frame.srcdoc = previewHtml(withSnap(app.html, plan, nonce));
  document.body.appendChild(frame);
  const shots = await got;
  const out: Snap[] = [];
  for (const sh of shots) {
    if (!sh.html || !order.includes(sh.id)) continue;
    const canvas = await drawSnap(sh.html);
    out.push({ id: sh.id, name: app.design.screens.find((s) => s.id === sh.id)?.name || sh.id, canvas, tap: sh.tap });
  }
  if (!out.length) throw new Error("The prototype's screens came back empty.");
  return out;
}

// ---- drawing helpers ----------------------------------------------------------------------------------------

const FONT = (px: number, w = 800) => `${w} ${px}px "Space Grotesk", Inter, system-ui, sans-serif`;
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, start: number, maxLines: number, weight = 800): { lines: string[]; px: number } {
  for (let px = start; px >= 18; px -= 2) {
    g.font = FONT(px, weight);
    const lines: string[] = [];
    let cur = "";
    for (const w of text.split(/\s+/)) {
      const t = cur ? `${cur} ${w}` : w;
      if (g.measureText(t).width <= maxW || !cur) cur = t;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length <= maxLines && lines.every((l) => g.measureText(l).width <= maxW)) return { lines, px };
  }
  return { lines: [text], px: 18 };
}

/** The outer height of a phone drawn w wide. */
const PHONE_H = (w: number) => w * 0.93 * (PHONE.h / PHONE.w) + w * 0.2;

/** The colour at the top of a screen (for the status bar above it). */
function topColor(screen: HTMLCanvasElement): string {
  try {
    const d = screen.getContext("2d")!.getImageData(Math.round(screen.width * 0.02), 2, 1, 1).data;
    return `rgb(${d[0]},${d[1]},${d[2]})`;
  } catch {
    return "#ffffff";
  }
}
const isDark = (rgb: string) => {
  const [r, g, b] = (rgb.match(/\d+/g) ?? ["255", "255", "255"]).map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};

/** A phone with the screen in it, under a status bar as on a real iPhone: x, y the top left, w the outer width. */
function drawPhone(g: CanvasRenderingContext2D, screen: HTMLCanvasElement, x: number, y: number, w: number) {
  const bez = w * 0.035;
  // the screen keeps the phone's own proportions, under the status bar
  const h = (w - bez * 2) * (PHONE.h / PHONE.w) + w * 0.13 + bez * 2;
  const r = w * 0.15;
  g.save();
  g.shadowColor = "rgba(0,0,0,.28)";
  g.shadowBlur = w * 0.08;
  g.shadowOffsetY = w * 0.03;
  g.fillStyle = "#0B1020";
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.restore();
  const sx = x + bez, sy = y + bez, sw = w - bez * 2, sh = h - bez * 2;
  const bar = w * 0.13;
  const top = topColor(screen);
  g.save();
  g.beginPath();
  g.roundRect(sx, sy, sw, sh, r - bez);
  g.clip();
  g.fillStyle = top;
  g.fillRect(sx, sy, sw, bar);
  g.drawImage(screen, sx, sy + bar, sw, sh - bar);
  // the status bar: the time on the left, signal and battery on the right
  const ink = isDark(top) ? "#FFFFFF" : "#0B1020";
  g.fillStyle = ink;
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.font = `600 ${Math.round(w * 0.044)}px Inter, system-ui, sans-serif`;
  const cy = sy + bar * 0.52;
  g.fillText("9:41", sx + sw * 0.17, cy);
  const u = w * 0.012;
  const bx = sx + sw * 0.86;
  for (let i = 0; i < 4; i++) g.fillRect(bx - u * 9 + i * u * 1.6, cy + u * 1.4 - u * (0.8 + i * 0.6), u * 1.1, u * (0.8 + i * 0.6));
  g.strokeStyle = ink;
  g.lineWidth = u * 0.35;
  g.globalAlpha = 0.45;
  g.beginPath();
  g.roundRect(bx, cy - u * 1.15, u * 4.4, u * 2.3, u * 0.6);
  g.stroke();
  g.globalAlpha = 1;
  g.beginPath();
  g.roundRect(bx + u * 0.4, cy - u * 0.75, u * 3.2, u * 1.5, u * 0.35);
  g.fill();
  g.restore();
  // the camera island
  g.fillStyle = "#0B1020";
  g.beginPath();
  g.roundRect(x + w / 2 - w * 0.13, sy + bar * 0.24, w * 0.26, bar * 0.56, bar * 0.28);
  g.fill();
  return h;
}

function grad(g: CanvasRenderingContext2D, W: number, H: number, a: string, b: string) {
  const gr = g.createLinearGradient(0, 0, W * 0.4, H);
  gr.addColorStop(0, a);
  gr.addColorStop(1, b);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
}

const deflate = async (raw: Uint8Array): Promise<Uint8Array> => {
  const cs = new CompressionStream("deflate");
  const out = new Blob([raw as BlobPart]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(out).arrayBuffer());
};
/** A canvas as a PNG with no alpha channel (what both stores ask for screenshots and Apple for icons). */
export async function flatPng(cv: HTMLCanvasElement): Promise<Uint8Array> {
  const d = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height).data;
  return rgbPng(d, cv.width, cv.height, deflate);
}
const pngBytes = (cv: HTMLCanvasElement) =>
  new Promise<Uint8Array>((resolve, reject) => cv.toBlob((b) => (b ? b.arrayBuffer().then((x) => resolve(new Uint8Array(x)), reject) : reject(new Error("canvas export failed"))), "image/png"));
const u8blob = (u: Uint8Array, type = "image/png") => new Blob([u as BlobPart], { type });

// ---- the store screenshots ------------------------------------------------------------------------------------

export const SHOT_SIZES = {
  apple: { w: 1290, h: 2796, label: "App Store, iPhone 6.9″ (1290 × 2796)" },
  play: { w: 1080, h: 1920, label: "Google Play, phone (1080 × 1920)" },
} as const;

/** One store screenshot: the caption on top, the real screen in a phone below. */
export function storeShot(snap: Snap, caption: string, app: AppBuild, size: keyof typeof SHOT_SIZES, k: number): HTMLCanvasElement {
  const { w: W, h: H } = SHOT_SIZES[size];
  const c = appColors(app);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  // alternate the light and deep backgrounds so the row reads as a set
  const dark = k % 2 === 0;
  if (dark) grad(g, W, H, c.primary, c.deep);
  else grad(g, W, H, mix(c.background, "#FFFFFF", 0.4), mix(c.background, c.primary, 0.12));
  const ink = dark ? c.ink : "#111827";
  const pad = W * 0.08;
  const { lines, px } = wrap(g, caption, W - pad * 2, Math.round(W * 0.085), 2);
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "top";
  g.font = FONT(px);
  const top = H * 0.06;
  lines.forEach((l, i) => g.fillText(l, W / 2, top + i * px * 1.12));
  const textB = top + lines.length * px * 1.12 + H * 0.03;
  // the phone fills the rest, cut off at the bottom like store screenshots usually are
  const pw = Math.min(W * 0.8, ((H - textB) / PHONE_H(1)) * 1.08);
  drawPhone(g, snap.canvas, (W - pw) / 2, textB, pw);
  return cv;
}

/** Google Play's feature graphic (1024 × 500): the icon, the name and the short line. */
export async function featureGraphic(app: AppBuild, listing: StoreListing | undefined, icon: HTMLCanvasElement | null): Promise<HTMLCanvasElement> {
  const W = 1024, H = 500;
  const c = appColors(app);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  grad(g, W, H, c.primary, c.deep);
  // soft circles for depth
  g.fillStyle = "rgba(255,255,255,.07)";
  for (const [x, y, r] of [[880, 80, 220], [980, 460, 160], [120, 520, 180]]) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  const s = 220;
  if (icon) {
    g.save();
    g.shadowColor = "rgba(0,0,0,.3)";
    g.shadowBlur = 30;
    g.shadowOffsetY = 10;
    g.beginPath();
    g.roundRect(80, (H - s) / 2, s, s, s * 0.22);
    g.clip();
    g.drawImage(icon, 80, (H - s) / 2, s, s);
    g.restore();
  }
  const x = icon ? 350 : 80;
  const name = listing?.play.title || app.spec.title;
  const line = listing?.play.short || app.spec.pitch;
  g.fillStyle = c.ink;
  g.textBaseline = "top";
  const t = wrap(g, name, W - x - 70, 76, 2);
  g.font = FONT(t.px);
  let y = H / 2 - (t.lines.length * t.px * 1.05 + 70) / 2;
  for (const l of t.lines) {
    g.fillText(l, x, y);
    y += t.px * 1.05;
  }
  const sub = wrap(g, line, W - x - 70, 30, 2, 600);
  g.font = FONT(sub.px, 600);
  g.globalAlpha = 0.88;
  y += 14;
  for (const l of sub.lines) {
    g.fillText(l, x, y);
    y += sub.px * 1.3;
  }
  g.globalAlpha = 1;
  return cv;
}

// ---- the icon ---------------------------------------------------------------------------------------------------

export function iconPrompt(app: AppBuild): string {
  const c = appColors(app);
  return `A square emblem for "${app.spec.title}" (${app.spec.pitch.slice(0, 200)}): one bold, simple symbol that says what it does, large and centred, flat shapes with soft depth, placed directly on a solid ${c.primary} background that fills the whole square edge to edge. The symbol sits on the background itself: no tile, card, badge, plate or frame behind it. No text, no letters, no numbers, no border, no rounded corners, no phone or mockup. Readable when tiny.`;
}

/** An icon drawn by code from the app's colours and its first letter (when Pablo can't paint today). */
export function drawnIcon(app: AppBuild): string {
  const c = appColors(app);
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1024;
  const g = cv.getContext("2d")!;
  grad(g, 1024, 1024, mix(c.primary, "#FFFFFF", 0.12), c.deep);
  g.fillStyle = "rgba(255,255,255,.12)";
  g.beginPath();
  g.arc(800, 220, 300, 0, 7);
  g.fill();
  const letter = [...app.spec.title.trim()][0]?.toUpperCase() ?? "A";
  g.fillStyle = c.ink;
  g.font = FONT(600, 700);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(letter, 512, 548);
  return cv.toDataURL("image/png");
}

/** The art as a square canvas (cropped to the centre), optionally with space around it on the art's own edge colour. */
async function squareArt(dataUrl: string, size: number, pad = 0): Promise<HTMLCanvasElement> {
  const img = await loadImage(dataUrl);
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
  if (pad) {
    // the corner pixel's colour fills the padding, so the safe zone looks like part of the icon
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    const pg = probe.getContext("2d")!;
    pg.drawImage(img, sx + 2, sy + 2, 1, 1, 0, 0, 1, 1);
    const [r, gg, b] = pg.getImageData(0, 0, 1, 1).data;
    g.fillStyle = `rgb(${r},${gg},${b})`;
    g.fillRect(0, 0, size, size);
  }
  const inner = size * (1 - pad * 2);
  g.imageSmoothingQuality = "high";
  // big steps down lose detail; halve until close, then draw the last step
  let src: CanvasImageSource = img;
  let sw = side, sxx = sx, syy = sy;
  while (sw / 2 > inner) {
    const step = document.createElement("canvas");
    step.width = step.height = Math.round(sw / 2);
    const sg = step.getContext("2d")!;
    sg.imageSmoothingQuality = "high";
    sg.drawImage(src, sxx, syy, sw, sw, 0, 0, step.width, step.height);
    src = step;
    sw = step.width;
    sxx = syy = 0;
  }
  g.drawImage(src, sxx, syy, sw, sw, size * pad, size * pad, inner, inner);
  return cv;
}

/** Every size the stores and the web ask for, plus favicon.ico and Xcode's Contents.json. */
export async function iconFiles(dataUrl: string): Promise<{ path: string; data: Uint8Array }[]> {
  const out: { path: string; data: Uint8Array }[] = [];
  const cache = new Map<string, Uint8Array>();
  for (const spec of ICON_SET) {
    const key = `${spec.size}-${spec.kind}-${spec.pad ?? 0}`;
    let data = cache.get(key);
    if (!data) {
      const cv = await squareArt(dataUrl, spec.size, spec.pad ?? 0);
      data = spec.kind === "rgb" ? await flatPng(cv) : await pngBytes(cv);
      cache.set(key, data);
    }
    out.push({ path: spec.path, data });
  }
  const ico = await Promise.all([16, 32, 48].map(async (s) => ({ size: s, png: await pngBytes(await squareArt(dataUrl, s)) })));
  out.push({ path: "web/favicon.ico", data: pngsToIco(ico) });
  out.push({ path: "ios/AppIcon.appiconset/Contents.json", data: new TextEncoder().encode(xcodeContents()) });
  return out;
}

/** Pablo paints the icon (or code draws one when today's pictures are used up), then every size is made. */
export async function makeIcon(id: string, how: "pablo" | "drawn"): Promise<void> {
  const cur = appOf(id);
  if (!cur) return;
  setErr(id, "");
  let dataUrl: string;
  let by: "pablo" | "code" = "code";
  if (how === "pablo") {
    const out = await paint(iconPrompt(cur.app), "square", "high");
    if (!out.ok) throw new Error(out.reason === "quota" ? "Pablo has painted today's pictures. Use the icon drawn from your colours, or come back tomorrow." : out.message);
    dataUrl = out.image.dataUrl;
    by = "pablo";
  } else dataUrl = drawnIcon(cur.app);
  // keep a 512 copy with the result (small enough to save), the sizes in this session
  const keep = (await squareArt(dataUrl, 512)).toDataURL("image/png");
  patchApp(id, { icon: { dataUrl: keep, by } });
  setMedia(id, { icons: { files: await iconFiles(dataUrl), preview: keep } });
}

/** The sizes again from the saved icon (after a reload). */
export async function ensureIconFiles(id: string): Promise<AppMedia["icons"] | undefined> {
  const m = useAppMedia.getState().media[id];
  if (m?.icons) return m.icons;
  const icon = appOf(id)?.app.icon;
  if (!icon) return undefined;
  const icons = { files: await iconFiles(icon.dataUrl), preview: icon.dataUrl };
  setMedia(id, { icons });
  return icons;
}

// ---- Clara's listing --------------------------------------------------------------------------------------------

export async function writeListing(id: string): Promise<void> {
  const cur = appOf(id);
  if (!cur) return;
  const { app } = cur;
  const order = demoOrder(app.design.screens.filter((s) => /^[\w-]{1,40}$/.test(s.id)), 7);
  const brief = [
    `Pitch: ${app.spec.pitch}`,
    `Audience: ${app.spec.audience}`,
    `Features:\n${app.spec.features.map((f) => `- ${f.name} (${f.priority}): ${f.story}`).join("\n")}`,
    `Not in version 1: ${app.spec.outOfScope.join("; ")}`,
    `Screens:\n${app.design.screens.map((s) => `- ${s.id} (${s.name}): ${s.purpose}`).join("\n")}`,
    `Style: ${app.design.style}`,
    `Ada's review: ${app.review.summary}`,
  ]
    .join("\n\n")
    .slice(0, 13_000);
  const res = await api.appListing({
    visitorId: useStore.getState().visitorId,
    title: app.spec.title.slice(0, 80),
    brief,
    lang: app.spec.lang || "en",
    screens: order.map((sid) => ({ id: sid, name: app.design.screens.find((s) => s.id === sid)?.name.slice(0, 80) || sid })),
  });
  if (res.quota) actions.setQuota(res.quota);
  patchApp(id, { listing: res.listing });
}

export const updateListing = (id: string, listing: StoreListing) => patchApp(id, { listing });

// ---- screenshots and the feature graphic -----------------------------------------------------------------------

const captionFor = (app: AppBuild, snap: Snap) => app.listing?.captions.find((c) => c.screen === snap.id)?.text || snap.name;

export async function ensureSnaps(id: string, signal?: AbortSignal): Promise<Snap[]> {
  const m = useAppMedia.getState().media[id];
  const cur = appOf(id);
  if (!cur) throw new Error("This app isn't here any more.");
  if (m?.snaps && m.snapsOf === cur.app.html) return m.snaps;
  const snaps = await captureScreens(cur.app, signal);
  setMedia(id, { snaps, snapsOf: cur.app.html, shots: undefined });
  return snaps;
}

export async function makeShots(id: string, signal?: AbortSignal): Promise<StoreShots> {
  const cur = appOf(id);
  if (!cur) throw new Error("This app isn't here any more.");
  const snaps = await ensureSnaps(id, signal);
  const apple: Blob[] = [];
  const play: Blob[] = [];
  const previews: string[] = [];
  for (const [k, sn] of snaps.entries()) {
    const cap = captionFor(cur.app, sn);
    const a = storeShot(sn, cap, cur.app, "apple", k);
    apple.push(u8blob(await flatPng(a)));
    const small = document.createElement("canvas");
    small.width = 258;
    small.height = 559;
    small.getContext("2d")!.drawImage(a, 0, 0, small.width, small.height);
    previews.push(small.toDataURL("image/jpeg", 0.85));
    play.push(u8blob(await flatPng(storeShot(sn, cap, cur.app, "play", k))));
  }
  const icons = await ensureIconFiles(id);
  const iconCv = icons ? await squareArt(icons.preview, 512) : null;
  const feature = u8blob(await flatPng(await featureGraphic(cur.app, cur.app.listing, iconCv)));
  const shots = { apple, play, feature, previews };
  setMedia(id, { shots });
  return shots;
}

// ---- the demo video -------------------------------------------------------------------------------------------

export type DemoKind = "demo" | "preview";
export const DEMO_SIZES = { demo: { w: 1080, h: 1920, label: "For posts (1080 × 1920)" }, preview: { w: 886, h: 1920, label: "App Store preview (886 × 1920)" } } as const;

const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
let actx: AudioContext | null = null;

/**
 * The real screens, one after another as a new user meets them: a tap where they'd tap, a slide to the
 * next screen, a caption for each. "demo" is for posts (a phone on the app's colours, the name at the
 * start and end); "preview" is the screen only, at App Store's preview size. Recorded in real time.
 */
export async function renderDemo(app: AppBuild, snaps: Snap[], kind: DemoKind, icon: HTMLCanvasElement | null, onProgress: (sec: number, total: number, cv: HTMLCanvasElement) => void, signal?: AbortSignal): Promise<VideoOut> {
  if (!canRecordVideo()) throw new Error("This browser can't record video. Try Chrome or Edge.");
  await document.fonts?.ready;
  const { w: W, h: H } = DEMO_SIZES[kind];
  const c = appColors(app);
  const T = demoTiming(snaps.length);
  const intro = kind === "demo" ? T.intro : 0.6;
  const outro = kind === "demo" ? T.outro : 0.8;
  const total = intro + T.per * snaps.length + outro;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  // phone geometry for the "demo" look
  const capH = H * 0.2;
  const pw = Math.min(W * 0.74, (H - capH - H * 0.05) / PHONE_H(1));
  const px0 = (W - pw) / 2, py0 = capH;
  const screenBox = kind === "demo" ? { x: px0 + pw * 0.035, y: py0 + pw * 0.035 + pw * 0.13, w: pw * 0.93, h: pw * 0.93 * (PHONE.h / PHONE.w) } : { x: 0, y: (H - (W * PHONE.h) / PHONE.w) / 2, w: W, h: (W * PHONE.h) / PHONE.w };
  const stage = document.createElement("canvas");
  stage.width = Math.round(screenBox.w);
  stage.height = Math.round(screenBox.h);
  const sg = stage.getContext("2d")!;

  const brand = (alpha: number) => {
    g.globalAlpha = alpha;
    const s = W * 0.3;
    if (icon) {
      g.save();
      g.beginPath();
      g.roundRect((W - s) / 2, H * 0.32, s, s, s * 0.22);
      g.clip();
      g.drawImage(icon, (W - s) / 2, H * 0.32, s, s);
      g.restore();
    }
    g.fillStyle = c.ink;
    g.textAlign = "center";
    g.textBaseline = "top";
    const t = wrap(g, app.listing?.apple.name || app.spec.title, W * 0.84, Math.round(W * 0.1), 2);
    g.font = FONT(t.px);
    t.lines.forEach((l, i) => g.fillText(l, W / 2, H * 0.32 + s + H * 0.04 + i * t.px * 1.1));
    const sub = wrap(g, app.listing?.apple.subtitle || app.spec.pitch, W * 0.8, Math.round(W * 0.045), 2, 600);
    g.font = FONT(sub.px, 600);
    g.globalAlpha = alpha * 0.85;
    sub.lines.forEach((l, i) => g.fillText(l, W / 2, H * 0.32 + s + H * 0.06 + t.lines.length * t.px * 1.1 + i * sub.px * 1.3));
    g.globalAlpha = 1;
  };

  const drawScreen = (t: number) => {
    // which screen, and how far into it
    const u = (t - intro) / T.per;
    const i = Math.max(0, Math.min(snaps.length - 1, Math.floor(u)));
    const local = (t - intro) - i * T.per;
    const slide = 0.4;
    const leaving = i < snaps.length - 1 ? ease((local - (T.per - slide)) / slide) : 0;
    sg.fillStyle = "#fff";
    sg.fillRect(0, 0, stage.width, stage.height);
    sg.drawImage(snaps[i].canvas, -leaving * stage.width * 0.3, 0, stage.width, stage.height);
    if (leaving > 0) {
      sg.save();
      sg.shadowColor = "rgba(0,0,0,.25)";
      sg.shadowBlur = 30;
      sg.drawImage(snaps[i + 1].canvas, stage.width * (1 - leaving), 0, stage.width, stage.height);
      sg.restore();
    }
    // the tap, just before the slide
    const tap = snaps[i].tap;
    const tapAt = T.per - slide - 0.55;
    if (tap && i < snaps.length - 1 && local > tapAt && local < T.per - slide + 0.1) {
      const k = (local - tapAt) / 0.55;
      const x = (tap.x / PHONE.w) * stage.width, y = (tap.y / PHONE.h) * stage.height;
      const r = stage.width * (0.05 + 0.05 * Math.min(1, k));
      sg.fillStyle = `rgba(255,255,255,${0.55 * (1 - Math.min(1, k) * 0.6)})`;
      sg.strokeStyle = `rgba(17,24,39,${0.5 * (1 - Math.min(1, k) * 0.6)})`;
      sg.lineWidth = stage.width * 0.008;
      sg.beginPath();
      sg.arc(x, y, r, 0, 7);
      sg.fill();
      sg.stroke();
    }
    return { i, local, leaving };
  };

  const draw = (t: number) => {
    g.textAlign = "center";
    if (kind === "demo") {
      grad(g, W, H, c.primary, c.deep);
      if (t < intro) {
        brand(1 - ease((t - intro + 0.5) / 0.5));
        return;
      }
      if (t >= intro + T.per * snaps.length) {
        brand(ease((t - intro - T.per * snaps.length) / 0.5));
        g.font = FONT(Math.round(W * 0.03), 600);
        g.fillStyle = c.ink;
        g.globalAlpha = 0.7;
        g.fillText("Built with App Studio · agentfloor.works", W / 2, H * 0.9);
        g.globalAlpha = 1;
        return;
      }
      const { i, local, leaving } = drawScreen(Math.min(t, intro + T.per * snaps.length - 0.001));
      // the caption for the screen showing
      const cap = captionFor(app, snaps[leaving > 0.5 ? Math.min(snaps.length - 1, i + 1) : i]);
      const fade = Math.min(1, local / 0.3);
      g.globalAlpha = fade;
      g.fillStyle = c.ink;
      g.textBaseline = "middle";
      const tw = wrap(g, cap, W * 0.86, Math.round(W * 0.075), 2);
      g.font = FONT(tw.px);
      tw.lines.forEach((l, k) => g.fillText(l, W / 2, capH / 2 + (k - (tw.lines.length - 1) / 2) * tw.px * 1.12));
      g.globalAlpha = 1;
      drawPhone(g, stage, px0, py0, pw);
    } else {
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, H);
      const tt = Math.max(intro, Math.min(t, intro + T.per * snaps.length - 0.001));
      drawScreen(tt);
      g.drawImage(stage, screenBox.x, screenBox.y, screenBox.w, screenBox.h);
      const edge = Math.min(1, t / intro, (total - t) / outro);
      if (edge < 1) {
        g.fillStyle = `rgba(0,0,0,${1 - edge})`;
        g.fillRect(0, 0, W, H);
      }
    }
  };

  // the soundtrack: a light music bed in the app's mood
  const music = await musicBed(total, 104, false, []);
  draw(0);
  const stream = cv.captureStream(30);
  actx ??= new AudioContext();
  await actx.resume();
  const dest = actx.createMediaStreamDestination();
  const src = actx.createBufferSource();
  src.buffer = music;
  const gain = actx.createGain();
  gain.gain.value = 0.7;
  src.connect(gain).connect(dest);
  for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.start(1000);
  src.start();
  const t0 = performance.now();
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) return reject(new DOMException("Stopped", "AbortError"));
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, total));
      onProgress(Math.min(t, total), total, cv);
      if (t >= total) return resolve();
      window.setTimeout(tick, 1000 / 30);
    };
    tick();
  }).finally(() => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    rec.stop();
    stream.getTracks().forEach((tr) => tr.stop());
  });
  await done;
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: mime.startsWith("video/mp4") ? "mp4" : "webm", seconds: Math.round(total) };
}

async function runJob<T>(id: string, what: string, fn: (j: Job) => Promise<T>): Promise<T | undefined> {
  if (useAppMedia.getState().job) return undefined;
  const job: Job = { id, what, step: "", pct: 0, ctrl: new AbortController() };
  setJob(job);
  setErr(id, "");
  try {
    return await fn(job);
  } catch (e) {
    if ((e as Error).name !== "AbortError") setErr(id, errText(e));
    return undefined;
  } finally {
    setJob(null);
  }
}
const step = (j: Job, s: string, pct: number, canvas?: HTMLCanvasElement) => setJob({ ...j, step: s, pct, canvas });

export function makeDemo(id: string, kind: DemoKind) {
  return runJob(id, kind === "demo" ? "demo" : "preview", async (j) => {
    const cur = appOf(id);
    if (!cur) return;
    step(j, "Photographing the screens", 0.02);
    const snaps = await ensureSnaps(id, j.ctrl.signal);
    const icons = await ensureIconFiles(id);
    const iconCv = icons ? await squareArt(icons.preview, 512) : null;
    const v = await renderDemo(cur.app, snaps, kind, iconCv, (sec, total, cv) => step(j, `Recording ${Math.floor(sec)} of ${Math.round(total)} s`, sec / total, cv), j.ctrl.signal);
    setMedia(id, kind === "demo" ? { demo: v } : { preview: v });
    return v;
  });
}

export function makeScreenshots(id: string) {
  return runJob(id, "shots", async (j) => {
    step(j, "Photographing the screens", 0.1);
    await ensureSnaps(id, j.ctrl.signal);
    step(j, "Putting them in the store sizes", 0.6);
    return makeShots(id, j.ctrl.signal);
  });
}

// ---- installs on your phone ---------------------------------------------------------------------------------

export function pwaMeta(app: AppBuild): PwaMeta {
  const c = appColors(app);
  const name = (app.listing?.apple.name || app.spec.title).slice(0, 45);
  return { name, shortName: shortName(name), description: (app.listing?.play.short || app.spec.pitch).slice(0, 200), theme: c.primary, background: (app.design.palette?.background ?? "#FFFFFF").slice(0, 7) };
}

const b64 = (u: Uint8Array) => {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Sends the name, colours and icon for the published prototype, which then installs from its link. */
export async function makeInstallable(id: string): Promise<string> {
  const cur = appOf(id);
  const pub = cur?.app.published;
  if (!cur || !pub) throw new Error("Publish the prototype first.");
  let icons = await ensureIconFiles(id);
  if (!icons) {
    await makeIcon(id, "drawn");
    icons = await ensureIconFiles(id);
  }
  const f = (p: string) => icons!.files.find((x) => x.path === p)!.data;
  const res = await api.pageInstall(pub.slug, { token: pub.token, meta: pwaMeta(appOf(id)!.app), icon192: b64(f("web/icon-192.png")), icon512: b64(f("web/icon-512.png")) });
  patchApp(id, { installable: res.url });
  return res.url;
}

// ---- the project ZIP gets the files that make it installable --------------------------------------------------

/** Text files for the project (manifest, worker, the patched index.html), when the app has an icon. */
export function pwaProjectFiles(app: AppBuild): { path: string; content: string }[] {
  if (!app.icon) return [];
  const m = pwaMeta(app);
  return [
    { path: "frontend/index.html", content: installableHtml(app.html, m) },
    { path: "frontend/manifest.webmanifest", content: webManifest(m, "./", [{ src: "icons/icon-192.png", size: 192 }, { src: "icons/icon-512.png", size: 512 }, { src: "icons/icon-maskable-512.png", size: 512, maskable: true }]) },
    { path: "frontend/sw.js", content: projectServiceWorker(String((app.history?.length ?? 0) + 1)) },
  ];
}

/** The project ZIP: the files, made installable when there's an icon, with the icon files in frontend/icons/. */
export async function projectZipFull(id: string, specMd: string): Promise<Blob> {
  const cur = appOf(id);
  if (!cur) throw new Error("This app isn't here any more.");
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const root = slug(cur.app.spec.title);
  const files = new Map(projectFiles(cur.app, specMd).map((f) => [f.path, f.content]));
  for (const f of pwaProjectFiles(cur.app)) files.set(f.path, f.content);
  for (const [p, c] of files) zip.file(`${root}/${p}`, c);
  const icons = await ensureIconFiles(id);
  if (icons) {
    const pick: Record<string, string> = { "web/icon-192.png": "icon-192.png", "web/icon-512.png": "icon-512.png", "web/icon-maskable-512.png": "icon-maskable-512.png", "web/apple-touch-icon.png": "apple-touch-icon.png", "web/favicon.ico": "favicon.ico" };
    for (const f of icons.files) if (pick[f.path]) zip.file(`${root}/frontend/icons/${pick[f.path]}`, f.data);
  }
  return zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob;
}

// ---- the store kit: everything for the stores in one ZIP -------------------------------------------------------

export function storeZipPlan(app: AppBuild, m: AppMedia | undefined): { path: string; ready: boolean }[] {
  const n = m?.shots?.apple.length ?? 0;
  return [
    { path: "store-listing.txt", ready: !!app.listing },
    { path: `screenshots/app-store-6.9in/ (${n || "…"} PNG)`, ready: !!m?.shots },
    { path: `screenshots/google-play-phone/ (${n || "…"} PNG)`, ready: !!m?.shots },
    { path: "google-play-feature-graphic.png", ready: !!m?.shots },
    { path: "icons/ (iOS, Android, web, favicon.ico)", ready: !!(m?.icons || app.icon) },
    { path: "video/demo (1080 × 1920)", ready: !!m?.demo },
    { path: "video/app-store-preview (886 × 1920)", ready: !!m?.preview },
    { path: "README.txt", ready: true },
  ];
}

function readme(app: AppBuild, m: AppMedia | undefined): string {
  const l = app.listing;
  const check = l ? checkListing(l) : null;
  return [
    `${app.spec.title}: everything for the App Store and Google Play`,
    `Made by App Studio at AgentFloor (agentfloor.works).`,
    "",
    "What goes where",
    "- store-listing.txt: Clara's listing. App Store Connect > your app > the version page (name and subtitle under App Information), Google Play Console > Grow > Store presence > Main store listing.",
    check ? `  Checked by code: ${check.problems ? `${check.problems} field(s) still need a fix, marked in the app` : "every field within the stores' limits"}.` : "",
    "- screenshots/app-store-6.9in: 1290 × 2796, for the iPhone 6.9″ display (App Store Connect scales them for smaller iPhones). No transparency, as Apple asks.",
    "- screenshots/google-play-phone: 1080 × 1920 phone screenshots (24-bit PNG). Google Play needs at least 2.",
    "- google-play-feature-graphic.png: 1024 × 500, required for a Google Play listing.",
    "- icons/ios/AppIcon.appiconset: drop the folder into Assets.xcassets in Xcode. Icon-1024.png is the App Store icon (no alpha channel).",
    "- icons/android: the launcher icon for each screen density (res/mipmap-*), and playstore-icon.png (512 × 512) for the Play Console.",
    "- icons/web: favicons, apple-touch-icon and the icons for a web app manifest (one is maskable).",
    m?.demo ? `- video/demo.${m.demo.ext}: a ${m.demo.seconds}-second demo for posts and your site.` : "",
    m?.preview ? `- video/app-store-preview.${m.preview.ext}: a ${m.preview.seconds}-second App Store app preview at 886 × 1920. If App Store Connect turns the file down, open it in QuickTime Player and export it once as 1080p.` : "",
    "",
    "Before you submit",
    "- Both stores ask for a privacy policy link and answers about the data the app collects.",
    "- Version 1 runs on demo data. Connect the backend (API_BASE) and add sign-in before real users.",
    "- The screenshots show the prototype's real screens. The listing, icon and captions are AI-generated: check every claim.",
  ]
    .filter((x) => x !== "")
    .join("\n");
}

export function storeZip(id: string) {
  return runJob(id, "zip", async (j) => {
    const cur = appOf(id);
    if (!cur) return;
    const m0 = useAppMedia.getState().media[id];
    if (!m0?.shots) {
      step(j, "Photographing the screens", 0.2);
      await makeShots(id, j.ctrl.signal);
    }
    step(j, "Packing the ZIP", 0.8);
    const icons = await ensureIconFiles(id);
    const m = useAppMedia.getState().media[id];
    const app = appOf(id)!.app;
    const { default: PizZip } = await import("pizzip");
    const zip = new PizZip();
    const ab = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
    if (app.listing) zip.file("store-listing.txt", listingText(app.listing, app.spec.title));
    if (m?.shots) {
      const snaps = m.snaps ?? [];
      for (const [k, b] of m.shots.apple.entries()) zip.file(`screenshots/app-store-6.9in/${String(k + 1).padStart(2, "0")}-${snaps[k]?.id ?? "screen"}.png`, await ab(b));
      for (const [k, b] of m.shots.play.entries()) zip.file(`screenshots/google-play-phone/${String(k + 1).padStart(2, "0")}-${snaps[k]?.id ?? "screen"}.png`, await ab(b));
      zip.file("google-play-feature-graphic.png", await ab(m.shots.feature));
    }
    if (icons) for (const f of icons.files) zip.file(`icons/${f.path}`, f.data);
    if (m?.demo) zip.file(`video/demo.${m.demo.ext}`, await ab(m.demo.blob));
    if (m?.preview) zip.file(`video/app-store-preview.${m.preview.ext}`, await ab(m.preview.blob));
    zip.file("README.txt", readme(app, m));
    const blob = zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob;
    downloadBlob(blob, `${slug(app.spec.title)}-store-kit.zip`);
    return blob;
  });
}

/** One click: the listing, the icon, the screenshots, both videos, then the ZIP. Whatever is done already is kept. */
export function makeStoreKit(id: string) {
  return runJob(id, "all", async (j) => {
    let cur = appOf(id);
    if (!cur) return;
    if (!cur.app.listing) {
      step(j, "Clara is writing the listing", 0.04);
      await writeListing(id);
    }
    if (!(await ensureIconFiles(id))) {
      step(j, "Pablo is painting the icon", 0.12);
      try {
        await makeIcon(id, "pablo");
      } catch {
        // no picture today: the icon drawn from the app's colours, so the kit is still complete
        await makeIcon(id, "drawn");
      }
    }
    step(j, "Photographing the screens", 0.22);
    await makeShots(id, j.ctrl.signal);
    cur = appOf(id)!;
    const snaps = useAppMedia.getState().media[id]?.snaps ?? [];
    const icons = await ensureIconFiles(id);
    const iconCv = icons ? await squareArt(icons.preview, 512) : null;
    if (canRecordVideo()) {
      if (!useAppMedia.getState().media[id]?.demo) {
        const v = await renderDemo(cur.app, snaps, "demo", iconCv, (sec, total, cv) => step(j, `Recording the demo: ${Math.floor(sec)} of ${Math.round(total)} s`, 0.3 + 0.3 * (sec / total), cv), j.ctrl.signal);
        setMedia(id, { demo: v });
      }
      if (!useAppMedia.getState().media[id]?.preview) {
        const v = await renderDemo(cur.app, snaps, "preview", iconCv, (sec, total, cv) => step(j, `Recording the App Store preview: ${Math.floor(sec)} of ${Math.round(total)} s`, 0.6 + 0.3 * (sec / total), cv), j.ctrl.signal);
        setMedia(id, { preview: v });
      }
    }
    setJob(null);
    await storeZip(id);
  });
}
