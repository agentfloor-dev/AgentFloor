// Launch Studio level 2, in the browser: the launch trailer (recorded from a canvas with a music bed, 9:16
// and 16:9), the Product Hunt gallery (1270 × 760 images and the 240 × 240 thumbnail, from Sienna's brand
// and pillars), and the Product Hunt kit as one ZIP. Nothing here leaves the browser.
import { create } from "zustand";
import { canRecordVideo, loadImage, musicBed, type VideoOut } from "../creative/media";
import { communityText, PH_LIMITS, type CommunityKit } from "../../shared/launchday";
import { canvasBlob, cover, fitText, inkOn, palette, shade, useFont, type BrandKit } from "./media";

export const TRAILER_SIZES = {
  tall: { w: 1080, h: 1920, label: "9:16 · stories, reels, Shorts" },
  wide: { w: 1920, h: 1080, label: "16:9 · X, YouTube, your page" },
} as const;
export type TrailerSize = keyof typeof TRAILER_SIZES;

export interface TrailerInput {
  brand: BrandKit;
  pillars: { title: string; line: string }[];
  /** the button on the closing card ("Join the waitlist", "Try it free") */
  cta: string;
  url: string;
  picture?: string | null;
}

type Clip = { url: string; blob: Blob; ext: VideoOut["ext"]; seconds: number };
interface Job {
  id: string;
  what: string;
  pct: number;
  ctrl: AbortController;
}
export const useLaunchMedia = create<{ trailers: Record<string, Partial<Record<TrailerSize, Clip>>>; job: Job | null; err: Record<string, string> }>(() => ({ trailers: {}, job: null, err: {} }));
export const stopLaunchJob = () => useLaunchMedia.getState().job?.ctrl.abort();

const LIGHT = (b: BrandKit) => b.colours.map((c) => c.hex).find((h, i) => i >= 2 && /^#[0-9a-f]{6}$/i.test(h) && parseInt(h.slice(1, 3), 16) > 200 && parseInt(h.slice(3, 5), 16) > 200) ?? "#F8FAFC";
const ACCENT = (b: BrandKit) => b.colours.map((c) => c.hex).find((h, i) => i === 2 && /^#[0-9a-f]{6}$/i.test(h)) ?? "#F97316";
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const clamp = (u: number) => Math.max(0, Math.min(1, u));
let actx: AudioContext | null = null;
const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

/** The scenes on the trailer's clock: the name, the tagline over the picture, a beat per pillar, the closing card. */
export function trailerScenes(pillars: number): { kind: "name" | "tagline" | "pillar" | "end"; a: number; b: number; i: number }[] {
  const out: { kind: "name" | "tagline" | "pillar" | "end"; a: number; b: number; i: number }[] = [];
  let t = 0;
  const push = (kind: (typeof out)[number]["kind"], d: number, i = 0) => {
    out.push({ kind, a: t, b: t + d, i });
    t += d;
  };
  push("name", 2.4);
  push("tagline", 3.4);
  for (let i = 0; i < Math.min(3, pillars); i++) push("pillar", 2.3, i);
  push("end", 3.6);
  return out;
}

/**
 * The launch trailer: the name, the tagline word by word over Pablo's picture (or the brand's colours),
 * one beat for each of Sienna's pillars, and a closing card with the button and the link. In the brand's
 * colours and fonts, with an original music bed; recorded in real time, so it takes as long as it runs.
 */
export async function renderTrailer(o: TrailerInput, size: TrailerSize, onProgress: (sec: number, total: number, cv: HTMLCanvasElement) => void, signal?: AbortSignal): Promise<VideoOut> {
  if (!canRecordVideo()) throw new Error("This browser can't record video. Try Chrome or Edge.");
  const { w: W, h: H } = TRAILER_SIZES[size];
  const tall = H > W;
  const S = Math.min(W, H);
  const [main, dark] = palette(o.brand);
  const light = LIGHT(o.brand), accent = ACCENT(o.brand);
  const head = await useFont(o.brand.fonts.heading, "600;700;800");
  const body = await useFont(o.brand.fonts.body || o.brand.fonts.heading, "500;600;700");
  await document.fonts?.ready;
  const HF = (px: number) => `800 ${px}px ${head}`;
  const BF = (px: number, w = 600) => `${w} ${px}px ${body}`;
  const pic = o.picture ? await loadImage(o.picture).catch(() => null) : null;
  const scenes = trailerScenes(o.pillars.length);
  const total = scenes.at(-1)!.b;
  const name = o.brand.name || "Your product";
  const tagline = o.brand.tagline || o.pillars[0]?.title || name;

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;

  const bg = (c1: string, c2: string) => {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, c1);
    gr.addColorStop(1, c2);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  };
  const text = (t: string, font: (px: number) => string, x: number, y: number, max: number, lines: number, start: number, min: number, fill: string, align: CanvasTextAlign = "center", lh = 1.08) => {
    const f = fitText(g, t, font, max, lines, start, min);
    g.font = font(f.px);
    g.fillStyle = fill;
    g.textAlign = align;
    g.textBaseline = "top";
    f.lines.forEach((l, k) => g.fillText(l, x, y + k * f.px * lh));
    return f.lines.length * f.px * lh;
  };
  const tile = (x: number, y: number, s: number, alpha: number) => {
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = accent;
    g.beginPath();
    g.roundRect(x - s / 2, y - s / 2, s, s, s * 0.24);
    g.fill();
    g.fillStyle = inkOn(accent);
    g.font = HF(Math.round(s * 0.56));
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText([...name][0]?.toUpperCase() ?? "•", x, y + s * 0.03);
    g.restore();
  };

  const drawScene = (sc: (typeof scenes)[number], t: number) => {
    const lt = t - sc.a, d = sc.b - sc.a, u = clamp(lt / d);
    if (sc.kind === "name") {
      bg(main, shade(main, -0.35));
      const k = ease(lt / 0.6);
      tile(W / 2, H * (tall ? 0.38 : 0.34), S * 0.22 * (0.7 + 0.3 * k), k);
      g.globalAlpha = ease((lt - 0.35) / 0.5);
      text("INTRODUCING", (px) => BF(px, 700), W / 2, H * (tall ? 0.48 : 0.52), W * 0.8, 1, Math.round(S * 0.032), 12, inkOn(main));
      text(name, HF, W / 2, H * (tall ? 0.51 : 0.58), W * 0.84, 2, Math.round(S * 0.13), 28, inkOn(main));
      g.globalAlpha = 1;
    } else if (sc.kind === "tagline") {
      if (pic) {
        g.save();
        const z = 1.04 + 0.08 * u;
        g.translate(W / 2, H / 2);
        g.scale(z, z);
        g.translate(-W / 2, -H / 2);
        cover(g, pic, W, H);
        g.restore();
        const gr = g.createLinearGradient(0, H * 0.25, 0, H);
        gr.addColorStop(0, "rgba(0,0,0,0)");
        gr.addColorStop(1, "rgba(0,0,0,.72)");
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
      } else bg(dark, shade(main, -0.2));
      const all = tagline.split(/\s+/);
      const n = Math.min(all.length, Math.floor(lt / 0.28) + 1);
      // lay out the full line so words don't jump as they appear
      const f = fitText(g, tagline, HF, W * 0.84, tall ? 4 : 2, Math.round(S * 0.11), 26);
      g.font = HF(f.px);
      g.fillStyle = "#FFFFFF";
      g.textAlign = "center";
      g.textBaseline = "top";
      const y0 = H * (tall ? 0.6 : 0.56);
      let left = n;
      f.lines.forEach((l, k) => {
        const ws = l.split(/\s+/);
        const take = Math.max(0, Math.min(ws.length, left));
        left -= take;
        if (take) {
          const full = g.measureText(l).width;
          const part = ws.slice(0, take).join(" ");
          g.textAlign = "left";
          g.fillText(part, W / 2 - full / 2, y0 + k * f.px * 1.08);
        }
      });
    } else if (sc.kind === "pillar") {
      const p = o.pillars[sc.i];
      bg(light, shade(light, -0.06));
      const band = ease(lt / 0.45);
      g.fillStyle = main;
      if (tall) g.fillRect(0, 0, W, H * 0.12 * band + 8);
      else g.fillRect(0, 0, W * 0.035 * band + 6, H);
      g.globalAlpha = ease((lt - 0.15) / 0.4);
      const x = tall ? W / 2 : W * 0.12;
      const al: CanvasTextAlign = tall ? "center" : "left";
      text(`0${sc.i + 1}`, (px) => BF(px, 800), x, H * (tall ? 0.32 : 0.24), W * 0.8, 1, Math.round(S * 0.05), 14, main, al);
      g.globalAlpha = ease((lt - 0.3) / 0.45);
      const h1 = text(p.title, HF, x, H * (tall ? 0.38 : 0.34), tall ? W * 0.84 : W * 0.72, tall ? 3 : 2, Math.round(S * 0.12), 26, dark, al);
      if (p.line) {
        g.globalAlpha = ease((lt - 0.6) / 0.45);
        text(p.line, (px) => BF(px, 500), x, H * (tall ? 0.38 : 0.34) + h1 + S * 0.04, tall ? W * 0.8 : W * 0.6, 3, Math.round(S * 0.042), 14, shade(dark, 0.25), al, 1.3);
      }
      g.globalAlpha = 1;
    } else {
      bg(main, shade(main, -0.35));
      const k = ease(lt / 0.5);
      g.globalAlpha = k;
      tile(W / 2, H * (tall ? 0.3 : 0.22), S * 0.16, 1);
      const y1 = H * (tall ? 0.39 : 0.34);
      const h1 = text(name, HF, W / 2, y1, W * 0.84, 2, Math.round(S * 0.1), 26, inkOn(main));
      const h2 = text(tagline, (px) => BF(px, 600), W / 2, y1 + h1 + S * 0.02, W * 0.8, 3, Math.round(S * 0.042), 14, inkOn(main), "center", 1.25);
      // the button
      g.globalAlpha = ease((lt - 0.45) / 0.45);
      g.font = BF(Math.round(S * 0.042), 800);
      const label = o.cta || "Learn more";
      const bw = g.measureText(label).width + S * 0.12, bh = S * 0.095;
      const by = y1 + h1 + h2 + S * 0.08;
      g.fillStyle = accent;
      g.beginPath();
      g.roundRect(W / 2 - bw / 2, by, bw, bh, bh / 2);
      g.fill();
      g.fillStyle = inkOn(accent);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, W / 2, by + bh / 2);
      if (o.url) text(o.url.replace(/^https?:\/\//, "").replace(/\/$/, ""), (px) => BF(px, 600), W / 2, by + bh + S * 0.045, W * 0.86, 1, Math.round(S * 0.034), 12, inkOn(main));
      g.globalAlpha = 1;
    }
  };

  const draw = (t: number) => {
    const i = Math.max(0, scenes.findIndex((s) => t >= s.a && t < s.b));
    const sc = t >= total ? scenes.at(-1)! : scenes[i];
    drawScene(sc, t);
    // a short crossfade into the next scene
    const next = scenes[scenes.indexOf(sc) + 1];
    const X = 0.35;
    if (next && t > sc.b - X) {
      g.save();
      g.globalAlpha = ease((t - (sc.b - X)) / X);
      g.drawImage(snapshot(next, next.a + 0.001), 0, 0);
      g.restore();
    }
    // fade out at the very end
    if (t > total - 0.4) {
      g.fillStyle = `rgba(0,0,0,${ease((t - (total - 0.4)) / 0.4)})`;
      g.fillRect(0, 0, W, H);
    }
  };
  // the first frame of each scene, for the crossfades
  const firsts = new Map<number, HTMLCanvasElement>();
  const snapshot = (sc: (typeof scenes)[number], t: number) => {
    const k = scenes.indexOf(sc);
    let c = firsts.get(k);
    if (!c) {
      c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      // draw the scene's opening frame on the main canvas and copy it (the next draw overwrites it)
      drawScene(sc, t);
      c.getContext("2d")!.drawImage(cv, 0, 0);
      firsts.set(k, c);
    }
    return c;
  };
  for (const sc of scenes.slice(1)) snapshot(sc, sc.a);

  const music = await musicBed(total, 112, false, []);
  draw(0);
  const stream = cv.captureStream(30);
  actx ??= new AudioContext();
  await actx.resume();
  const dest = actx.createMediaStreamDestination();
  const src = actx.createBufferSource();
  src.buffer = music;
  const gain = actx.createGain();
  gain.gain.value = 0.75;
  src.connect(gain).connect(dest);
  for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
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

/** Record a trailer for a launch kit (one job at a time), keeping the clip for the kit's card. */
export async function makeTrailer(id: string, input: TrailerInput, size: TrailerSize, onFrame?: (cv: HTMLCanvasElement) => void): Promise<void> {
  if (useLaunchMedia.getState().job) return;
  const job: Job = { id, what: `Recording the ${size === "tall" ? "9:16" : "16:9"} trailer…`, pct: 0, ctrl: new AbortController() };
  useLaunchMedia.setState((s) => ({ job, err: { ...s.err, [id]: "" } }));
  try {
    const out = await renderTrailer(input, size, (sec, total, cv) => {
      const pct = Math.round((sec / total) * 100);
      if (pct !== useLaunchMedia.getState().job?.pct) useLaunchMedia.setState({ job: { ...job, pct } });
      onFrame?.(cv);
    }, job.ctrl.signal);
    useLaunchMedia.setState((s) => {
      const old = s.trailers[id]?.[size];
      if (old) URL.revokeObjectURL(old.url);
      return { trailers: { ...s.trailers, [id]: { ...s.trailers[id], [size]: { url: URL.createObjectURL(out.blob), blob: out.blob, ext: out.ext, seconds: out.seconds } } } };
    });
  } catch (e) {
    const msg = (e as Error)?.name === "AbortError" ? "Stopped." : (e as Error)?.message || "The trailer didn't record. Please try again.";
    useLaunchMedia.setState((s) => ({ err: { ...s.err, [id]: msg } }));
  } finally {
    useLaunchMedia.setState({ job: null });
  }
}

// ---- Product Hunt's gallery and thumbnail --------------------------------------------------------------------

/** The gallery: a hero image (name, tagline, Pablo's picture) and one image per pillar, 1270 × 760 each. */
export async function phGallery(b: BrandKit, pillars: { title: string; line: string }[], picture?: string | null, fallback = ""): Promise<HTMLCanvasElement[]> {
  const { w: W, h: H } = PH_LIMITS.gallery;
  const [main, dark] = palette(b);
  const light = LIGHT(b), accent = ACCENT(b);
  const head = await useFont(b.fonts.heading, "600;700;800");
  const body = await useFont(b.fonts.body || b.fonts.heading, "500;600;700");
  const HF = (px: number) => `800 ${px}px ${head}`;
  const BF = (px: number) => `500 ${px}px ${body}`;
  const pic = picture ? await loadImage(picture).catch(() => null) : null;
  const make = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return [c, c.getContext("2d")!] as const;
  };
  const write = (g: CanvasRenderingContext2D, t: string, font: (px: number) => string, x: number, y: number, max: number, lines: number, start: number, fill: string, lh = 1.1) => {
    const f = fitText(g, t, font, max, lines, start, 18);
    g.font = font(f.px);
    g.fillStyle = fill;
    g.textAlign = "left";
    g.textBaseline = "top";
    f.lines.forEach((l, k) => g.fillText(l, x, y + k * f.px * lh));
    return f.lines.length * f.px * lh;
  };
  const out: HTMLCanvasElement[] = [];
  // 1: the hero
  {
    const [c, g] = make();
    g.fillStyle = main;
    g.fillRect(0, 0, W, H);
    if (pic) {
      g.save();
      g.beginPath();
      g.rect(W * 0.52, 0, W * 0.48, H);
      g.clip();
      g.translate(W * 0.52, 0);
      cover(g, pic, W * 0.48, H);
      g.restore();
    } else {
      g.fillStyle = shade(main, -0.25);
      g.beginPath();
      g.arc(W * 0.82, H * 0.5, H * 0.42, 0, 7);
      g.fill();
      // the brand's monogram in the circle, as on the trailer
      const s = H * 0.3;
      g.fillStyle = accent;
      g.beginPath();
      g.roundRect(W * 0.82 - s / 2, H * 0.5 - s / 2, s, s, s * 0.24);
      g.fill();
      g.fillStyle = inkOn(accent);
      g.font = HF(Math.round(s * 0.56));
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText([...(b.name || "•")][0].toUpperCase(), W * 0.82, H * 0.5 + s * 0.03);
    }
    const h1 = write(g, b.name, HF, 70, 150, W * 0.42, 2, 92, inkOn(main));
    write(g, b.tagline || fallback, BF, 72, 150 + h1 + 24, W * 0.4, 4, 38, inkOn(main), 1.3);
    out.push(c);
  }
  // 2–4: the pillars (or the description when there are none)
  const beats = pillars.length ? pillars.slice(0, 3) : fallback ? [{ title: b.name, line: fallback }] : [];
  beats.forEach((p, i) => {
    const [c, g] = make();
    g.fillStyle = light;
    g.fillRect(0, 0, W, H);
    g.fillStyle = main;
    g.fillRect(0, 0, 26, H);
    g.fillStyle = accent;
    g.font = `800 34px ${body}`;
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillText(`0${i + 1}`, 90, 120);
    const h1 = write(g, p.title, HF, 88, 180, W * 0.8, 2, 96, dark);
    if (p.line) write(g, p.line, BF, 90, 180 + h1 + 28, W * 0.72, 3, 40, shade(dark, 0.25), 1.35);
    g.fillStyle = shade(dark, 0.45);
    g.font = `700 24px ${body}`;
    g.fillText(b.name, 90, H - 80);
    out.push(c);
  });
  return out;
}

/** Product Hunt's 240 × 240 thumbnail: the first letter on the brand's colours (or Pablo's picture). */
export async function phThumbnail(b: BrandKit, picture?: string | null): Promise<HTMLCanvasElement> {
  const S = PH_LIMITS.thumbnail;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d")!;
  const [main] = palette(b);
  const pic = picture ? await loadImage(picture).catch(() => null) : null;
  if (pic) cover(g, pic, S, S);
  else {
    g.fillStyle = main;
    g.fillRect(0, 0, S, S);
    const head = await useFont(b.fonts.heading, "700;800");
    g.fillStyle = inkOn(main);
    g.font = `800 ${Math.round(S * 0.58)}px ${head}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText([...(b.name || "•")][0].toUpperCase(), S / 2, S / 2 + 6);
  }
  return c;
}

/** The Product Hunt kit as one ZIP: the posts with their counts, the gallery and the thumbnail. */
export async function communityZip(k: CommunityKit, o: { tryable: boolean; url: string }, gallery: HTMLCanvasElement[], thumb: HTMLCanvasElement): Promise<Blob> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  zip.file("product-hunt-and-show-hn.txt", communityText(k, o));
  for (let i = 0; i < gallery.length; i++) zip.file(`gallery/${String(i + 1).padStart(2, "0")}-${PH_LIMITS.gallery.w}x${PH_LIMITS.gallery.h}.png`, new Uint8Array(await (await canvasBlob(gallery[i])).arrayBuffer()));
  zip.file(`thumbnail-${PH_LIMITS.thumbnail}.png`, new Uint8Array(await (await canvasBlob(thumb)).arrayBuffer()));
  return zip.generate({ type: "blob", mimeType: "application/zip" });
}
