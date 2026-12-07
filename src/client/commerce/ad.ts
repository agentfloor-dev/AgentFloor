// Commerce Desk level 2: a 15-second product ad, drawn on a canvas and recorded in the browser with an
// original music bed, at 9:16 (Reels, Stories, TikTok, Shorts) and 1:1 (feeds). The hook over the product
// photo, three benefits from Margot's bullets, Arjun's price and offer, and a closing card with the button.
// Only the words in the office go on it: nothing is invented, nothing is uploaded.
import { create } from "zustand";
import { canRecordVideo, musicBed, type VideoOut } from "../creative/media";
import { cover, fitText, inkOn, shade } from "../launch/media";
import { LISTING_THEMES, type ListingTheme } from "./media";

export const AD_SIZES = {
  tall: { w: 1080, h: 1920, label: "9:16 · Reels, Stories, TikTok, Shorts" },
  square: { w: 1080, h: 1080, label: "1:1 · Instagram and Facebook feed" },
} as const;
export type AdSize = keyof typeof AD_SIZES;
export const AD_SECONDS = 15;

export interface AdInput {
  shop: string;
  product: string;
  hook: string;
  benefits: string[];
  /** "$28", or "" for no price card */
  price: string;
  /** "Free shipping from $40", or "" */
  promo: string;
  cta: string;
  url: string;
  photo: ImageBitmap | HTMLImageElement | null;
  theme: ListingTheme;
}

type Clip = { url: string; blob: Blob; ext: VideoOut["ext"]; seconds: number };
interface Job {
  id: string;
  what: string;
  pct: number;
  ctrl: AbortController;
}
export const useCommerceMedia = create<{ ads: Record<string, Partial<Record<AdSize, Clip>>>; job: Job | null; err: Record<string, string> }>(() => ({ ads: {}, job: null, err: {} }));
export const stopCommerceJob = () => useCommerceMedia.getState().job?.ctrl.abort();

const HEAD = '"Space Grotesk", Inter, system-ui, sans-serif';
const BODY = "Inter, system-ui, sans-serif";
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
let actx: AudioContext | null = null;

/** A benefit short enough for a screen: the part before a dash or colon, when that part says enough. */
export function shortBenefit(b: string): string {
  const t = b.replace(/\s+/g, " ").trim();
  const head = t.split(/\s[—–-]\s|:\s|\.\s/)[0].trim();
  const pick = (head.length >= 10 ? head : t).replace(/[.;,]+$/, "");
  if (pick.length <= 48) return pick;
  // the first clause, when it says enough on its own ("12 oz capacity, sized for…" → "12 oz capacity")
  const clause = pick.split(/,\s+|\s+so\s+|\s+which\s+/)[0].trim();
  if (clause.length >= 14 && clause.length <= 48) return clause;
  if (pick.length <= 60) return pick;
  const cut = pick.slice(0, 60);
  return cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : 60).replace(/[\s,.;:]+$/, "");
}

/** The scenes on the ad's clock: hook, three benefits, the price (when there is one), the closing card. */
export function adScenes(benefits: number, price: boolean): { kind: "hook" | "benefit" | "price" | "end"; a: number; b: number; i: number }[] {
  const n = Math.max(1, Math.min(3, benefits));
  const hook = 3, end = 3;
  const priceD = price ? 2.4 : 0;
  const each = (AD_SECONDS - hook - end - priceD) / n;
  const out: { kind: "hook" | "benefit" | "price" | "end"; a: number; b: number; i: number }[] = [{ kind: "hook", a: 0, b: hook, i: 0 }];
  let t = hook;
  for (let i = 0; i < n; i++) {
    out.push({ kind: "benefit", a: t, b: t + each, i });
    t += each;
  }
  if (price) {
    out.push({ kind: "price", a: t, b: t + priceD, i: 0 });
    t += priceD;
  }
  out.push({ kind: "end", a: t, b: AD_SECONDS, i: 0 });
  return out;
}

/** Draw the ad at time t (seconds) onto a canvas of the given size: used for recording and for the preview. */
export function adPainter(o: AdInput, size: AdSize, eager = false) {
  const { w: W, h: H } = AD_SIZES[size];
  const tall = H > W;
  const S = Math.min(W, H);
  const th = LISTING_THEMES[o.theme];
  const benefits = o.benefits.map((b) => b.trim()).filter(Boolean).slice(0, 3);
  const scenes = adScenes(benefits.length, !!o.price.trim());
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const HF = (px: number) => `700 ${px}px ${HEAD}`;
  const BF = (px: number, w = 600) => `${w} ${px}px ${BODY}`;
  const text = (t: string, font: (px: number) => string, x: number, y: number, max: number, lines: number, start: number, min: number, fill: string, align: CanvasTextAlign = "center", lh = 1.1) => {
    const f = fitText(g, t, font, max, lines, start, min);
    g.font = font(f.px);
    g.fillStyle = fill;
    g.textAlign = align;
    g.textBaseline = "top";
    f.lines.forEach((l, k) => g.fillText(l, x, y + k * f.px * lh));
    return f.lines.length * f.px * lh;
  };
  const photoIn = (x: number, y: number, w: number, h: number, zoom: number, r: number) => {
    g.save();
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.clip();
    g.fillStyle = "#FFFFFF";
    g.fillRect(x, y, w, h);
    if (o.photo) {
      g.translate(x + w / 2, y + h / 2);
      g.scale(zoom, zoom);
      g.translate(-w / 2, -h / 2);
      const pw = "naturalWidth" in o.photo ? o.photo.naturalWidth : o.photo.width;
      const ph = "naturalHeight" in o.photo ? o.photo.naturalHeight : o.photo.height;
      const k = Math.max(w / pw, h / ph);
      g.drawImage(o.photo, (w - pw * k) / 2, (h - ph * k) / 2, pw * k, ph * k);
    } else {
      g.translate(x, y);
      g.fillStyle = th.accent;
      g.fillRect(0, 0, w, h);
      g.fillStyle = th.ink;
      g.font = HF(Math.round(Math.min(w, h) * 0.4));
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText([...o.product][0]?.toUpperCase() ?? "•", w / 2, h / 2);
    }
    g.restore();
  };
  const tag = (t: string, x: number, y: number, px: number, bg: string, fg: string) => {
    g.font = BF(px, 800);
    const w = g.measureText(t).width + px * 1.4;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(x - w / 2, y, w, px * 1.9, px * 0.95);
    g.fill();
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t, x, y + px * 0.97);
  };

  const scene = (sc: (typeof scenes)[number], t: number) => {
    const lt = t - sc.a, u = Math.max(0, Math.min(1, lt / (sc.b - sc.a)));
    if (sc.kind === "hook") {
      g.fillStyle = th.bg;
      g.fillRect(0, 0, W, H);
      if (o.photo) {
        g.save();
        const z = 1.12 - 0.08 * ease(u);
        g.translate(W / 2, H / 2);
        g.scale(z, z);
        g.translate(-W / 2, -H / 2);
        cover(g, o.photo, W, H);
        g.restore();
      } else photoIn(W * 0.2, H * 0.12, W * 0.6, W * 0.6, 1, S * 0.05);
      const gr = g.createLinearGradient(0, H * 0.35, 0, H);
      gr.addColorStop(0, "rgba(0,0,0,0)");
      gr.addColorStop(1, "rgba(0,0,0,.78)");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = ease(lt / 0.4);
      tag(o.shop.toUpperCase().slice(0, 40), W / 2, H * (tall ? 0.6 : 0.5), Math.round(S * 0.03), th.accent, th.ink);
      g.globalAlpha = ease((lt - 0.3) / 0.5);
      text(o.hook || o.product, HF, W / 2, H * (tall ? 0.66 : 0.6), W * 0.86, tall ? 4 : 3, Math.round(S * 0.1), 30, "#FFFFFF", "center", 1.08);
      g.globalAlpha = 1;
    } else if (sc.kind === "benefit") {
      g.fillStyle = th.soft;
      g.fillRect(0, 0, W, H);
      const slide = ease(lt / 0.45);
      const ph = tall ? H * 0.5 : H * 0.5;
      photoIn(W * 0.08, H * 0.06 + (1 - slide) * 40, W * 0.84, ph, 1.02 + 0.06 * u + sc.i * 0.04, S * 0.045);
      g.globalAlpha = ease((lt - 0.15) / 0.4);
      tag(`${sc.i + 1} / ${benefits.length}`, W * 0.08 + S * 0.08, H * 0.06 + ph + S * 0.04, Math.round(S * 0.026), th.bg, "#FFFFFF");
      g.globalAlpha = ease((lt - 0.3) / 0.45);
      text(benefits[sc.i] ?? "", HF, W * 0.08, H * 0.06 + ph + S * 0.12, W * 0.84, tall ? 4 : 2, Math.round(S * (tall ? 0.085 : 0.072)), 28, th.ink, "left", 1.08);
      g.globalAlpha = 1;
    } else if (sc.kind === "price") {
      g.fillStyle = th.bg;
      g.fillRect(0, 0, W, H);
      const k = ease(lt / 0.5);
      if (o.photo) {
        g.globalAlpha = 0.18;
        cover(g, o.photo, W, H);
        g.globalAlpha = 1;
      }
      g.globalAlpha = k;
      text(o.product, (px) => BF(px, 700), W / 2, H * (tall ? 0.3 : 0.18), W * 0.84, 2, Math.round(S * 0.05), 20, "#FFFFFF");
      g.save();
      const z = 0.85 + 0.15 * ease(lt / 0.45);
      g.translate(W / 2, H * (tall ? 0.45 : 0.45));
      g.scale(z, z);
      text(o.price, HF, 0, -S * 0.11, W * 0.84, 1, Math.round(S * 0.24), 40, th.accent);
      g.restore();
      if (o.promo) {
        g.globalAlpha = ease((lt - 0.5) / 0.45);
        text(o.promo, (px) => BF(px, 600), W / 2, H * (tall ? 0.58 : 0.66), W * 0.8, 2, Math.round(S * 0.048), 20, "#FFFFFF", "center", 1.25);
      }
      g.globalAlpha = 1;
    } else {
      g.fillStyle = th.bg;
      g.fillRect(0, 0, W, H);
      const k = ease(lt / 0.45);
      g.globalAlpha = k;
      const box = S * (tall ? 0.5 : 0.36);
      photoIn(W / 2 - box / 2, H * (tall ? 0.14 : 0.08), box, box, 1.04, S * 0.05);
      const y1 = H * (tall ? 0.14 : 0.08) + box + S * 0.06;
      const h1 = text(o.shop, HF, W / 2, y1, W * 0.84, 2, Math.round(S * 0.085), 26, "#FFFFFF");
      const h2 = text(o.product, (px) => BF(px, 500), W / 2, y1 + h1 + S * 0.01, W * 0.8, 2, Math.round(S * 0.04), 16, shade(th.soft, -0.1), "center", 1.25);
      g.globalAlpha = ease((lt - 0.4) / 0.4);
      g.font = BF(Math.round(S * 0.046), 800);
      const label = o.cta || "Shop now";
      const bw = g.measureText(label).width + S * 0.14, bh = S * 0.1;
      const by = y1 + h1 + h2 + S * 0.05;
      g.fillStyle = th.accent;
      g.beginPath();
      g.roundRect(W / 2 - bw / 2, by, bw, bh, bh / 2);
      g.fill();
      g.fillStyle = inkOn(th.accent);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, W / 2, by + bh / 2);
      if (o.url) text(o.url.replace(/^https?:\/\//, "").replace(/\/$/, ""), (px) => BF(px, 600), W / 2, by + bh + S * 0.04, W * 0.86, 1, Math.round(S * 0.034), 14, "#FFFFFF");
      g.globalAlpha = 1;
    }
  };

  const firsts = new Map<number, HTMLCanvasElement>();
  const first = (k: number) => {
    let c = firsts.get(k);
    if (!c) {
      c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      scene(scenes[k], scenes[k].a + 0.001);
      c.getContext("2d")!.drawImage(cv, 0, 0);
      firsts.set(k, c);
    }
    return c;
  };
  // the next scene's opening frames, for the crossfades: all up front when recording, else when first needed
  if (eager) scenes.forEach((_, k) => k && first(k));
  const draw = (t: number) => {
    const k = Math.max(0, scenes.findIndex((s) => t >= s.a && t < s.b));
    const sc = t >= AD_SECONDS ? scenes.at(-1)! : scenes[k];
    const nk = scenes.indexOf(sc) + 1;
    const X = 0.3;
    // made before this frame is drawn: making it draws on the same canvas
    const next = nk < scenes.length && t > sc.b - X ? first(nk) : null;
    scene(sc, t);
    if (next) {
      g.save();
      g.globalAlpha = ease((t - (sc.b - X)) / X);
      g.drawImage(next, 0, 0);
      g.restore();
    }
    if (t > AD_SECONDS - 0.35) {
      g.fillStyle = `rgba(0,0,0,${ease((t - (AD_SECONDS - 0.35)) / 0.35)})`;
      g.fillRect(0, 0, W, H);
    }
    return cv;
  };
  return { cv, draw, scenes };
}

/** Record the ad in real time (15 seconds) with the music bed. */
export async function renderAd(o: AdInput, size: AdSize, onProgress: (sec: number, total: number, cv: HTMLCanvasElement) => void, signal?: AbortSignal): Promise<VideoOut> {
  if (!canRecordVideo()) throw new Error("This browser can't record video. Try Chrome or Edge.");
  await Promise.all([document.fonts.load(`700 80px ${HEAD}`), document.fonts.load(`600 40px ${BODY}`), document.fonts.load(`800 40px ${BODY}`)]).catch(() => {});
  const { cv, draw } = adPainter(o, size, true);
  const total = AD_SECONDS;
  const music = await musicBed(total, 118, false, []);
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
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: mime.startsWith("video/mp4") ? "mp4" : "webm", seconds: total };
}

/** Record an ad for a store kit (one job at a time), keeping the clip for the kit's card. */
export async function makeAd(id: string, input: AdInput, size: AdSize, onFrame?: (cv: HTMLCanvasElement) => void): Promise<void> {
  if (useCommerceMedia.getState().job) return;
  const job: Job = { id, what: `Recording the ${size === "tall" ? "9:16" : "1:1"} ad…`, pct: 0, ctrl: new AbortController() };
  useCommerceMedia.setState((s) => ({ job, err: { ...s.err, [id]: "" } }));
  try {
    const out = await renderAd(input, size, (sec, total, cv) => {
      const pct = Math.round((sec / total) * 100);
      if (pct !== useCommerceMedia.getState().job?.pct) useCommerceMedia.setState({ job: { ...job, pct } });
      onFrame?.(cv);
    }, job.ctrl.signal);
    useCommerceMedia.setState((s) => {
      const old = s.ads[id]?.[size];
      if (old) URL.revokeObjectURL(old.url);
      return { ads: { ...s.ads, [id]: { ...s.ads[id], [size]: { url: URL.createObjectURL(out.blob), blob: out.blob, ext: out.ext, seconds: out.seconds } } } };
    });
  } catch (e) {
    const msg = (e as Error)?.name === "AbortError" ? "Stopped." : (e as Error)?.message || "The ad didn't record. Please try again.";
    useCommerceMedia.setState((s) => ({ err: { ...s.err, [id]: msg } }));
  } finally {
    useCommerceMedia.setState({ job: null });
  }
}
