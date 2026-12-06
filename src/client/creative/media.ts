// Creative Studio's media, made in the browser from the kit: thumbnails with their title words
// (Valentina), the voice-over (Hazel) and the two-voice cold open (Kwame) from Deepgram voices,
// Pablo's frame sheet cut into panels (Soren), and a draft video cut from all of it.
import { coldOpen, contrastRatio, panelForShots, scriptCues, storyboardShots, type Cue, type Shot, type VoiceoverVoice } from "../../shared/creative";
import type { GeneratedImage } from "../../shared/images";
import { api } from "../api";
import { useStore } from "../store";

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = src;
  });
}

const canvasBlob = (cv: HTMLCanvasElement, type = "image/png", q?: number) =>
  new Promise<Blob>((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas export failed"))), type, q));

/** Draw an image to cover the box (cropped, centred), with an optional zoom and pan. */
function cover(g: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, zoom = 1, panX = 0, panY = 0) {
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * s, dh = img.height * s;
  g.drawImage(img, x + (w - dw) / 2 + panX * (dw - w) / 2, y + (h - dh) / 2 + panY * (dh - h) / 2, dw, dh);
}

/** Lines of text that fit a width, shrinking the font until they fit in maxLines. */
function fitText(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, maxW: number, start: number, maxLines: number, min = 14): { lines: string[]; px: number } {
  for (let px = start; px >= min; px -= 2) {
    g.font = font(px);
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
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
  g.font = font(min);
  return { lines: [text], px: min };
}

// ---- Valentina: thumbnails with the title on ---------------------------------------------------

export const THUMB_SIZES = { wide: { w: 1280, h: 720, label: "YouTube 16:9" }, tall: { w: 1080, h: 1920, label: "Vertical cover 9:16" } } as const;
export type ThumbSize = keyof typeof THUMB_SIZES;
const TITLE_FONT = (px: number) => `900 ${px}px "Space Grotesk", Inter, "Arial Black", system-ui, sans-serif`;
const ACCENTS = ["#FDE047", "#F472B6", "#22D3EE"];

export type RGB = [number, number, number];

/** Where a take's title sits and the colours either side of it, for Valentina's thumbnail test. */
export interface ThumbMeta {
  px: number;
  lines: number;
  words: number;
  /** the title's colour and the average colour behind it */
  fill: RGB;
  behind: RGB;
}

const hexRgb = (h: string): RGB => [Number.parseInt(h.slice(1, 3), 16), Number.parseInt(h.slice(3, 5), 16), Number.parseInt(h.slice(5, 7), 16)];

function averageRgb(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): RGB {
  const W = g.canvas.width, H = g.canvas.height;
  const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
  const ww = Math.max(1, Math.min(W - x0, Math.ceil(w))), hh = Math.max(1, Math.min(H - y0, Math.ceil(h)));
  const d = g.getImageData(x0, y0, ww, hh).data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) {
    r += d[i];
    gg += d[i + 1];
    b += d[i + 2];
    n++;
  }
  return [r / n, gg / n, b / n];
}

/**
 * One take: a picture with a title in one of three layouts (bold block, banner, sticker). Each take
 * uses its own picture when Pablo painted Valentina's three concepts, else the recommended one.
 */
export async function composeThumb(image: GeneratedImage, title: string, take: number, size: ThumbSize): Promise<{ canvas: HTMLCanvasElement; meta: ThumbMeta }> {
  await document.fonts?.ready;
  const { w, h } = THUMB_SIZES[size];
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  cover(g, await loadImage(image.dataUrl), 0, 0, w, h);
  const accent = ACCENTS[take % 3];
  const text = title.toUpperCase();
  const words = title.split(/\s+/).filter(Boolean).length;
  const pad = Math.round(Math.min(w, h) * 0.06);
  g.textBaseline = "top";
  g.lineJoin = "round";
  let meta: ThumbMeta;
  if (take % 3 === 0) {
    // bold block: big words on the left, dark outline, last line in the accent colour
    const shade = g.createLinearGradient(0, 0, w * 0.75, 0);
    shade.addColorStop(0, "rgba(0,0,0,.55)");
    shade.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    const { lines, px } = fitText(g, text, TITLE_FONT, size === "wide" ? w * 0.55 : w - pad * 2, Math.round(h * (size === "wide" ? 0.2 : 0.11)), 3);
    const lh = px * 1.02;
    let y = size === "wide" ? (h - lines.length * lh) / 2 : h * 0.12;
    const bw = Math.max(...lines.map((l) => g.measureText(l).width));
    meta = { px, lines: lines.length, words, fill: [255, 255, 255], behind: averageRgb(g, pad, y, bw, lines.length * lh) };
    lines.forEach((l, i) => {
      g.lineWidth = px * 0.14;
      g.strokeStyle = "#0B0B12";
      g.strokeText(l, pad, y);
      g.fillStyle = i === lines.length - 1 ? accent : "#FFFFFF";
      g.fillText(l, pad, y);
      y += lh;
    });
  } else if (take % 3 === 1) {
    // banner: a solid bar along the bottom
    const { lines, px } = fitText(g, text, TITLE_FONT, w - pad * 2, Math.round(h * (size === "wide" ? 0.13 : 0.07)), 2);
    const lh = px * 1.08;
    const barH = lines.length * lh + pad * 1.1;
    const y0 = size === "wide" ? h - barH : h * 0.72;
    g.fillStyle = accent;
    g.fillRect(0, y0, w, barH);
    meta = { px, lines: lines.length, words, fill: hexRgb("#0B0B12"), behind: averageRgb(g, 0, y0, w, barH) };
    g.fillStyle = "#0B0B12";
    lines.forEach((l, i) => g.fillText(l, pad, y0 + pad * 0.55 + i * lh));
  } else {
    // sticker: a tilted label in the middle
    const { lines, px } = fitText(g, text, TITLE_FONT, w * (size === "wide" ? 0.62 : 0.78), Math.round(h * (size === "wide" ? 0.14 : 0.075)), 3);
    const lh = px * 1.05;
    const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 1.2;
    const bh = lines.length * lh + pad * 0.9;
    meta = { px, lines: lines.length, words, fill: hexRgb("#0B0B12"), behind: [255, 255, 255] };
    g.save();
    g.translate(w / 2, size === "wide" ? h / 2 : h * 0.3);
    g.rotate(-0.06);
    g.shadowColor = "rgba(0,0,0,.45)";
    g.shadowBlur = 30;
    g.shadowOffsetY = 12;
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.roundRect(-bw / 2, -bh / 2, bw, bh, pad * 0.4);
    g.fill();
    g.shadowColor = "transparent";
    g.lineWidth = pad * 0.12;
    g.strokeStyle = accent;
    g.stroke();
    g.fillStyle = "#0B0B12";
    g.textAlign = "center";
    lines.forEach((l, i) => g.fillText(l, 0, -bh / 2 + pad * 0.45 + i * lh));
    g.restore();
  }
  return { canvas: cv, meta };
}

export async function titledThumb(image: GeneratedImage, title: string, take: number, size: ThumbSize): Promise<HTMLCanvasElement> {
  return (await composeThumb(image, title, take, size)).canvas;
}

export async function titledThumbBlob(image: GeneratedImage, title: string, take: number, size: ThumbSize): Promise<Blob> {
  return canvasBlob(await titledThumb(image, title, take, size));
}

/** A 16:9 take as a JPEG under YouTube's 2 MB limit for thumbnails. */
export async function thumbJpeg(cv: HTMLCanvasElement): Promise<Blob> {
  for (const q of [0.92, 0.85, 0.75, 0.6]) {
    const b = await canvasBlob(cv, "image/jpeg", q);
    if (b.size < 2_000_000) return b;
  }
  return canvasBlob(cv, "image/jpeg", 0.5);
}

export interface ThumbCheck {
  /** the title against what's behind it (WCAG ratio, 1 to 21) */
  contrast: number;
  /** the height of the title's capitals on a phone-sized thumbnail (168 px wide), in px */
  smallPx: number;
  words: number;
  /** how much the picture stands out at that size (spread of light and dark, 0 to 100) */
  punch: number;
  score: number;
}

/** Valentina's test of a take, worked out from its pixels: readable at phone size, high contrast, few words, punch. */
export function checkThumb(cv: HTMLCanvasElement, meta: ThumbMeta): ThumbCheck {
  const contrast = contrastRatio(meta.fill, meta.behind);
  const smallPx = meta.px * 0.72 * (168 / cv.width);
  const s = document.createElement("canvas");
  s.width = 168;
  s.height = Math.round((168 * cv.height) / cv.width);
  const g = s.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(cv, 0, 0, s.width, s.height);
  const d = g.getImageData(0, 0, s.width, s.height).data;
  const lum: number[] = [];
  for (let i = 0; i < d.length; i += 4) lum.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
  const mean = lum.reduce((x, y) => x + y, 0) / lum.length;
  const sd = Math.sqrt(lum.reduce((x, y) => x + (y - mean) ** 2, 0) / lum.length);
  const punch = Math.min(100, Math.round((sd / 75) * 100));
  const score = Math.round(Math.min(1, contrast / 7) * 35 + Math.min(1, smallPx / 9) * 30 + (meta.words <= 3 ? 20 : meta.words === 4 ? 14 : 6) + (punch / 100) * 15);
  return { contrast: Math.round(contrast * 10) / 10, smallPx: Math.round(smallPx * 10) / 10, words: meta.words, punch, score };
}

// ---- Hazel and Kwame: voices --------------------------------------------------------------------

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));

let ctx: AudioContext | null = null;
const audioCtx = () => (ctx ??= new AudioContext());

export interface VoiceOver {
  /** the lines read one after another, as one MP3 */
  mp3: Blob;
  /** the lines placed at their script times (for the draft video and the .wav) */
  timed: AudioBuffer;
  /** lines that ran longer than their time in the script */
  overruns: number;
  /** when each line is actually heard on the timed track (for captions that match the voice) */
  lines: { a: number; b: number; text: string }[];
}

/** Read Hazel's script aloud in one voice; each line starts at its time in the script. */
export async function makeVoiceOver(scriptMd: string, voice: VoiceoverVoice): Promise<VoiceOver> {
  const cues = scriptCues(scriptMd);
  if (!cues.length) throw new Error("This script has no timed lines to read.");
  const res = await api.creativeVoice({ visitorId: useStore.getState().visitorId, lines: cues.map((c) => ({ text: c.text, voice })) });
  const bytes = res.clips.map(b64ToBytes);
  const ac = audioCtx();
  const buffers = await Promise.all(bytes.map((b) => ac.decodeAudioData(b.slice().buffer)));
  const rate = 44100;
  // place each line at its start, or right after the line before if that one runs long
  let t = 0;
  let overruns = 0;
  const at = buffers.map((buf, i) => {
    const start = Math.max(cues[i].a, t);
    if (start + buf.duration > cues[i].b + 0.25) overruns++;
    t = start + buf.duration + 0.12;
    return start;
  });
  const total = Math.max(t, cues[cues.length - 1].b) + 0.5;
  const off = new OfflineAudioContext(1, Math.ceil(total * rate), rate);
  buffers.forEach((buf, i) => {
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start(at[i]);
  });
  const timed = await off.startRendering();
  const lines = buffers.map((buf, i) => ({ a: at[i], b: at[i] + buf.duration, text: cues[i].text }));
  return { mp3: new Blob(bytes, { type: "audio/mpeg" }), timed, overruns, lines };
}

/** Kwame's cold open in two voices, the lines one after another (MP3). */
export async function makeColdOpen(audioMd: string): Promise<Blob> {
  const lines = coldOpen(audioMd);
  if (lines.length < 2) throw new Error("Kwame's cold open has no two-voice lines.");
  const speakers = [...new Set(lines.map((l) => l.speaker.toLowerCase()))];
  const VOICES: VoiceoverVoice[] = ["apollo", "thalia", "orion", "luna"];
  const res = await api.creativeVoice({
    visitorId: useStore.getState().visitorId,
    lines: lines.map((l) => ({ text: l.text, voice: VOICES[speakers.indexOf(l.speaker.toLowerCase()) % VOICES.length] })),
  });
  return new Blob(res.clips.map(b64ToBytes), { type: "audio/mpeg" });
}

/** A 16-bit mono WAV of an audio buffer. */
export function wavBlob(buf: AudioBuffer): Blob {
  const data = buf.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const str = (o: number, s: string) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  out.setUint32(4, 36 + data.length * 2, true);
  str(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  str(36, "data");
  out.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
  return new Blob([out], { type: "audio/wav" });
}

// ---- Soren: the frame sheet, cut into panels -----------------------------------------------------

/** Pablo's 3 × 2 sheet cut into six frames (a small inset trims the gutters). */
export async function framePanels(sheet: GeneratedImage): Promise<HTMLCanvasElement[]> {
  const img = await loadImage(sheet.dataUrl);
  const cw = img.width / 3, ch = img.height / 2;
  const ix = cw * 0.065, iy = ch * 0.075;
  const out: HTMLCanvasElement[] = [];
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 3; c++) {
      const cv = document.createElement("canvas");
      cv.width = Math.round(cw - ix * 2);
      cv.height = Math.round(ch - iy * 2);
      cv.getContext("2d")!.drawImage(img, c * cw + ix, r * ch + iy, cv.width, cv.height, 0, 0, cv.width, cv.height);
      out.push(cv);
    }
  return out;
}


// ---- Kwame: a music bed at his tempo, ducked under the voice ------------------------------------

/**
 * An original music bed made here (no samples): soft pads on a four-chord loop, a bass note, a light
 * kick and hats at Kwame's tempo, in a minor key for dark or serious moods. It dips under each line.
 */
export async function musicBed(seconds: number, bpm: number, minor: boolean, duck: { a: number; b: number }[]): Promise<AudioBuffer> {
  const rate = 44100;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const off = new OfflineAudioContext(1, len, rate);
  const bus = off.createGain();
  bus.connect(off.destination);
  // fade in, dip under the voice, fade out
  const gn = bus.gain;
  gn.setValueAtTime(0, 0);
  gn.linearRampToValueAtTime(1, Math.min(1, seconds / 4));
  const spans = [...duck].sort((x, y) => x.a - y.a).reduce<{ a: number; b: number }[]>((acc, d) => {
    const last = acc.at(-1);
    if (last && d.a - last.b < 0.5) last.b = Math.max(last.b, d.b);
    else acc.push({ ...d });
    return acc;
  }, []);
  for (const d of spans) {
    const a = Math.max(1.05, d.a - 0.12);
    if (a >= seconds - 1.6) break;
    gn.setValueAtTime(1, a);
    gn.linearRampToValueAtTime(0.3, a + 0.12);
    gn.setValueAtTime(0.3, Math.min(seconds - 1.6, d.b));
    gn.linearRampToValueAtTime(1, Math.min(seconds - 1.55, d.b + 0.3));
  }
  gn.setValueAtTime(spans.length ? 1 : 1, Math.max(1.1, seconds - 1.5));
  gn.linearRampToValueAtTime(0, seconds);

  const beat = 60 / bpm;
  const root = minor ? 220 : 261.63;
  const prog = minor ? [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]] : [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];
  const hz = (st: number) => root * 2 ** (st / 12);
  const pad = off.createBiquadFilter();
  pad.type = "lowpass";
  pad.frequency.value = 1300;
  pad.connect(bus);
  const bars = Math.ceil(seconds / (beat * 4));
  for (let b = 0; b < bars; b++) {
    const t0 = b * beat * 4, t1 = t0 + beat * 4;
    const chord = prog[b % 4];
    for (const st of chord) {
      const o = off.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(st);
      const e = off.createGain();
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(0.045, t0 + 0.35);
      e.gain.setValueAtTime(0.045, t1 - 0.25);
      e.gain.linearRampToValueAtTime(0, t1 + 0.15);
      o.connect(e).connect(pad);
      o.start(t0);
      o.stop(Math.min(seconds, t1 + 0.2));
    }
    // bass on beats 1 and 3
    for (const k of [0, 2]) {
      const t = t0 + k * beat;
      if (t >= seconds) break;
      const o = off.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(chord[0]) / 2;
      const e = off.createGain();
      e.gain.setValueAtTime(0.0001, t);
      e.gain.linearRampToValueAtTime(0.16, t + 0.02);
      e.gain.exponentialRampToValueAtTime(0.001, t + beat * 1.6);
      o.connect(e).connect(bus);
      o.start(t);
      o.stop(Math.min(seconds, t + beat * 1.7));
    }
  }
  // kick on the beat, hats off the beat
  const noise = off.createBuffer(1, Math.ceil(rate * 0.06), rate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  for (let t = 0; t < seconds - 0.05; t += beat) {
    const o = off.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const e = off.createGain();
    e.gain.setValueAtTime(0.32, t);
    e.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(e).connect(bus);
    o.start(t);
    o.stop(Math.min(seconds, t + 0.3));
    const th = t + beat / 2;
    if (th >= seconds - 0.06) continue;
    const n = off.createBufferSource();
    n.buffer = noise;
    const hp = off.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7000;
    const he = off.createGain();
    he.gain.setValueAtTime(0.05, th);
    he.gain.exponentialRampToValueAtTime(0.001, th + 0.05);
    n.connect(hp).connect(he).connect(bus);
    n.start(th);
  }
  return off.startRendering();
}

/** The voice on top of the music, as one track. */
export async function mixTracks(voice: AudioBuffer | undefined, music: AudioBuffer, musicGain = 0.55): Promise<AudioBuffer> {
  const rate = 44100;
  const seconds = Math.max(voice?.duration ?? 0, music.duration);
  const off = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
  const add = (buf: AudioBuffer, gain: number) => {
    const s = off.createBufferSource();
    s.buffer = buf;
    const g = off.createGain();
    g.gain.value = gain;
    s.connect(g).connect(off.destination);
    s.start(0);
  };
  add(music, musicGain);
  if (voice) add(voice, 1);
  return off.startRendering();
}

/** A stretch of a track (for a Short), with a short fade at each end. */
export function sliceAudio(buf: AudioBuffer, a: number, seconds: number): AudioBuffer {
  const rate = buf.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const out = new AudioBuffer({ length: len, sampleRate: rate, numberOfChannels: 1 });
  const src = buf.getChannelData(0);
  const dst = out.getChannelData(0);
  const start = Math.floor(a * rate);
  const fadeIn = Math.floor(0.04 * rate), fadeOut = Math.floor(0.35 * rate);
  for (let i = 0; i < len; i++) {
    const v = src[start + i] ?? 0;
    const f = Math.min(1, i / fadeIn, (len - i) / fadeOut);
    dst[i] = v * f;
  }
  return out;
}

// ---- Soren: the painted storyboard -----------------------------------------------------------------

/**
 * The words to put on screen from a storyboard or script cell: quoted words if the cell quotes them,
 * without labels like "Caption:" or "Text:", and nothing when the cell describes a picture instead.
 */
export function screenText(cell: string): string {
  let t = cell.replace(/\*\*/g, "").trim();
  const quoted = [...t.matchAll(/["“]([^"”]{2,70})["”]/g)].map((m) => m[1]);
  if (quoted.length) t = quoted.join(" ");
  t = t.replace(/^(?:on.?screen(?: text)?|caption|text|title|super|lower third)\s*[:：]\s*/i, "").trim();
  if (!t || t.length > 70 || /^[-–—(\[]/.test(t) || /^(none|no text|n\/a)$/i.test(t)) return "";
  return t;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width <= maxW || !cur) cur = t;
    else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, "")}…`;
  return lines;
}

/**
 * Soren's storyboard as one printable sheet: a card per shot with its painted frame (Pablo's panels,
 * matched to the shots Soren named), the time, the shot, the camera and transition, the on-screen
 * text and the line heard at that moment.
 */
export async function storyboardSheet(o: { title: string; storyboardMd: string; scriptMd?: string; frames?: GeneratedImage }): Promise<HTMLCanvasElement> {
  await document.fonts?.ready;
  const shots = storyboardShots(o.storyboardMd);
  if (!shots.length) throw new Error("Soren's storyboard has no timed shots.");
  const panels = o.frames ? await framePanels(o.frames) : [];
  const map = panelForShots(o.storyboardMd, shots, panels.length || 6);
  const cues = o.scriptMd ? scriptCues(o.scriptMd) : [];
  const W = 2400, M = 80, GAP = 40, COLS = 3;
  const cw = (W - M * 2 - GAP * (COLS - 1)) / COLS;
  const ih = Math.round((cw * 9) / 16);
  const ch = ih + 300;
  const rows = Math.ceil(shots.length / COLS);
  const H = 230 + rows * (ch + GAP) + 60;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#FBF8F3";
  g.fillRect(0, 0, W, H);
  g.textBaseline = "top";
  g.fillStyle = "#1F1A14";
  g.font = `800 60px "Space Grotesk", Inter, system-ui, sans-serif`;
  g.fillText(wrap(g, o.title, W - M * 2, 1)[0] ?? "", M, 60);
  g.fillStyle = "#7A6F60";
  g.font = `500 30px Inter, system-ui, sans-serif`;
  g.fillText(`Storyboard by Soren${panels.length ? " · frames painted by Pablo" : ""} · ${shots.length} shots · ${clock(shots.at(-1)!.b)} · AgentFloor Creative Studio`, M, 140);
  shots.forEach((s, i) => {
    const x = M + (i % COLS) * (cw + GAP);
    const y = 230 + Math.floor(i / COLS) * (ch + GAP);
    g.save();
    g.shadowColor = "rgba(60,45,20,.12)";
    g.shadowBlur = 24;
    g.shadowOffsetY = 8;
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.roundRect(x, y, cw, ch, 18);
    g.fill();
    g.restore();
    g.save();
    g.beginPath();
    g.roundRect(x, y, cw, ih, [18, 18, 0, 0]);
    g.clip();
    const pic = panels[map[i]];
    if (pic) cover(g, pic, x, y, cw, ih);
    else {
      const [c1, c2] = GRADS[i % GRADS.length];
      const gr = g.createLinearGradient(x, y, x + cw, y + ih);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      g.fillRect(x, y, cw, ih);
    }
    g.restore();
    // shot number badge
    g.fillStyle = "rgba(15,12,8,.78)";
    g.beginPath();
    g.roundRect(x + 18, y + 18, 170, 52, 12);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.font = `700 26px "JetBrains Mono", ui-monospace, monospace`;
    g.fillText(`#${s.n} ${clock(s.a)}`, x + 32, y + 30);
    const tx = x + 26, tw = cw - 52;
    let ty = y + ih + 22;
    g.fillStyle = "#1F1A14";
    g.font = `700 27px Inter, system-ui, sans-serif`;
    for (const l of wrap(g, s.shot.replace(/\*\*/g, ""), tw, 2)) {
      g.fillText(l, tx, ty);
      ty += 36;
    }
    g.fillStyle = "#7A6F60";
    g.font = `500 23px Inter, system-ui, sans-serif`;
    const cam = [s.cameraText && `Camera: ${s.cameraText}`, s.transitionText && `Then: ${s.transitionText}`].filter(Boolean).join(" · ");
    for (const l of wrap(g, cam.replace(/\*\*/g, ""), tw, 2)) {
      g.fillText(l, tx, ty);
      ty += 31;
    }
    const on = screenText(s.onScreen);
    if (on) {
      g.fillStyle = "#7C3AED";
      g.font = `800 24px "Space Grotesk", Inter, system-ui, sans-serif`;
      g.fillText(wrap(g, `ON SCREEN: ${on.toUpperCase()}`, tw, 1)[0] ?? "", tx, ty + 4);
      ty += 38;
    }
    const line = cues.find((c) => c.a < s.b && c.b > s.a);
    if (line) {
      g.fillStyle = "#4B4338";
      g.font = `italic 500 23px Inter, system-ui, sans-serif`;
      for (const l of wrap(g, `“${line.text}”`, tw, Math.max(1, Math.floor((y + ch - 14 - ty) / 30)))) {
        g.fillText(l, tx, ty + 4);
        ty += 30;
      }
    }
  });
  g.fillStyle = "#A39886";
  g.font = `500 22px Inter, system-ui, sans-serif`;
  g.fillText("AI-generated · AgentFloor", M, H - 50);
  return cv;
}

export const sheetPng = (cv: HTMLCanvasElement) => canvasBlob(cv);

// ---- the animatic and the Shorts --------------------------------------------------------------------

export interface AnimaticInput {
  aspect: "9:16" | "16:9" | "1:1";
  scriptMd: string;
  storyboardMd?: string;
  frames?: GeneratedImage;
  thumbnail?: GeneratedImage;
  /** the soundtrack on the script's clock (voice and music) */
  audio?: AudioBuffer;
  /** when each line is heard (the voice-over's timing), else the script's own times */
  captions?: { a: number; b: number; text: string }[];
  title: string;
  /** a Short: only this stretch of the script's clock */
  range?: { a: number; b: number };
  /** big words over the first two seconds (a Short's hook) */
  hook?: string;
  /** words on a closing card (a Short's last second) */
  endCard?: string;
  /** the tag in the corner */
  label: string;
}

export interface VideoOut {
  blob: Blob;
  ext: "mp4" | "webm";
  seconds: number;
}

const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

export const canRecordVideo = () => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && MIMES.some((m) => MediaRecorder.isTypeSupported(m));

const GRADS = [["#FB923C", "#F472B6"], ["#60A5FA", "#A78BFA"], ["#34D399", "#22D3EE"], ["#FDE047", "#FB923C"], ["#F472B6", "#A78BFA"], ["#22D3EE", "#60A5FA"]];
const TRANSITION_S = { cut: 0, fade: 0.45, whip: 0.3, zoom: 0.32, flash: 0.24 } as const;

/** Soren's camera move as zoom and pan over the shot (u from 0 to 1). */
function camera(move: Shot["camera"], u: number): [number, number, number] {
  const e = u * u * (3 - 2 * u);
  switch (move) {
    case "out":
      return [1.17 - 0.13 * e, 0, 0];
    case "left":
      return [1.15, 0.55 - 1.1 * e, 0];
    case "right":
      return [1.15, -0.55 + 1.1 * e, 0];
    case "up":
      return [1.15, 0, 0.55 - 1.1 * e];
    case "down":
      return [1.15, 0, -0.55 + 1.1 * e];
    case "still":
      return [1.04, 0, 0];
    default:
      return [1.04 + 0.13 * e, 0, 0];
  }
}

/**
 * The animatic: one painted frame per storyboard shot with Soren's camera move and transition, the
 * on-screen text at the top, word-by-word captions timed to the voice, and the soundtrack. A Short is
 * the same film over a stretch of the script, with its hook up front and a closing card. Recorded in
 * real time, so it takes as long as the video.
 */
export async function renderAnimatic(input: AnimaticInput, onProgress: (sec: number, total: number, canvas: HTMLCanvasElement) => void, signal?: AbortSignal): Promise<VideoOut> {
  await document.fonts?.ready;
  const [W, H] = input.aspect === "9:16" ? [720, 1280] : input.aspect === "1:1" ? [960, 960] : [1280, 720];
  const cues: Cue[] = scriptCues(input.scriptMd);
  const caps = input.captions?.length ? input.captions : cues;
  let shots: Shot[] = input.storyboardMd ? storyboardShots(input.storyboardMd) : [];
  const fullEnd = Math.max(caps.at(-1)?.b ?? 0, shots.at(-1)?.b ?? 0, input.audio && !input.range ? input.audio.duration - 0.3 : 0);
  const fallback = (a: number, b: number, onScreen: string, i: number): Shot => ({ n: i + 1, a, b, shot: "", onScreen, camera: i % 2 ? "out" : "in", transition: "fade", cameraText: "", transitionText: "" });
  if (!shots.length) shots = cues.length ? cues.map((c, i) => fallback(c.a, c.b, c.onScreen, i)) : [fallback(0, Math.max(5, fullEnd), input.title, 0)];
  const panels = input.frames ? await framePanels(input.frames) : [];
  const map = input.storyboardMd && panels.length ? panelForShots(input.storyboardMd, shots, panels.length) : shots.map((_, i) => Math.min(5, Math.floor((i * 6) / shots.length)));
  const thumb = input.thumbnail ? await loadImage(input.thumbnail.dataUrl) : null;
  const pictureFor = (i: number) => (panels.length ? panels[map[i]] ?? panels[0] : thumb);

  const from = input.range?.a ?? 0;
  const body = input.range ? Math.min(60, input.range.b - input.range.a + 0.35) : Math.min(150, Math.max(5, fullEnd + 0.6));
  const tail = input.endCard ? 1.4 : 0;
  const total = body + tail;
  const audio = input.audio ? (input.range ? sliceAudio(input.audio, from, body) : input.audio) : null;

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const S = Math.min(W, H);

  const drawShot = (i: number, T: number, alpha = 1, dx = 0, scale = 1) => {
    const sh = shots[i];
    const pic = pictureFor(i);
    const u = Math.max(0, Math.min(1, (T - sh.a) / Math.max(0.5, sh.b - sh.a)));
    const [z, px, py] = camera(sh.camera, u);
    g.save();
    g.globalAlpha = alpha;
    g.translate(W / 2 + dx, H / 2);
    g.scale(scale, scale);
    g.translate(-W / 2, -H / 2);
    if (pic) cover(g, pic, 0, 0, W, H, z, px, py);
    else {
      const [c1, c2] = GRADS[i % GRADS.length];
      const gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    g.restore();
  };

  const pictures = (T: number) => {
    let i = shots.findIndex((s) => T >= s.a && T < s.b);
    if (i < 0) i = T < shots[0].a ? 0 : shots.length - 1;
    // a transition straddles the cut between shot j and j + 1
    for (const j of [i - 1, i]) {
      const next = shots[j + 1];
      if (j < 0 || !next) continue;
      const kind = shots[j].transition;
      const D = TRANSITION_S[kind];
      if (!D || Math.abs(T - next.a) >= D / 2) continue;
      const p = (T - (next.a - D / 2)) / D;
      if (kind === "fade") {
        drawShot(j, T);
        drawShot(j + 1, T, p);
      } else if (kind === "whip") {
        const e = p * p * (3 - 2 * p);
        for (const k of [0.06, 0.03, 0]) {
          drawShot(j, T, k ? 0.35 : 1, -(e + k) * W);
          drawShot(j + 1, T, k ? 0.35 : 1, (1 - e + k) * W);
        }
      } else if (kind === "zoom") {
        drawShot(j, T, 1, 0, 1 + p * 0.6);
        drawShot(j + 1, T, p, 0, 1.6 - p * 0.6);
      } else {
        drawShot(p < 0.5 ? j : j + 1, T);
        g.fillStyle = `rgba(255,255,255,${1 - Math.abs(2 * p - 1)})`;
        g.fillRect(0, 0, W, H);
      }
      return i;
    }
    drawShot(i, T);
    return i;
  };

  const bigText = (text: string, y: number, maxLines: number, size: number, fill = "#FFFFFF") => {
    const { lines, px } = fitText(g, text.toUpperCase(), TITLE_FONT, W * 0.86, Math.round(S * size), maxLines);
    g.textAlign = "center";
    g.textBaseline = "top";
    g.lineJoin = "round";
    lines.forEach((l, k) => {
      const ly = y + k * px * 1.06;
      g.lineWidth = px * 0.16;
      g.strokeStyle = "#0B0B12";
      g.strokeText(l, W / 2, ly);
      g.fillStyle = fill;
      g.fillText(l, W / 2, ly);
    });
    return lines.length * px * 1.06;
  };

  const captions = (T: number) => {
    const cue = caps.find((c) => T >= c.a && T < c.b);
    if (!cue) return;
    const words = cue.text.split(/\s+/).filter(Boolean);
    // the word being said, by its share of the line's letters
    const sofar = (T - cue.a) / Math.max(0.3, cue.b - cue.a);
    const total = words.reduce((n, w) => n + w.length + 1, 0);
    let acc = 0, now = words.length - 1;
    for (let k = 0; k < words.length; k++) {
      acc += words[k].length + 1;
      if (acc / total > sofar) {
        now = k;
        break;
      }
    }
    const font = (p: number) => `800 ${p}px Inter, system-ui, sans-serif`;
    const { lines, px } = fitText(g, cue.text, font, W * 0.84, Math.round(S * 0.05), 3);
    g.font = font(px);
    g.textAlign = "left";
    g.textBaseline = "top";
    const lh = px * 1.28;
    const y0 = H * (input.aspect === "9:16" ? 0.7 : 0.78) - (lines.length - 1) * lh * 0.5;
    let wi = 0;
    lines.forEach((l, k) => {
      const tw = g.measureText(l).width;
      let x = W / 2 - tw / 2;
      const y = y0 + k * lh;
      g.fillStyle = "rgba(0,0,0,.66)";
      g.beginPath();
      g.roundRect(x - px * 0.4, y - px * 0.14, tw + px * 0.8, lh, px * 0.25);
      g.fill();
      for (const w of l.split(" ")) {
        g.fillStyle = wi === now ? "#FDE047" : "#FFFFFF";
        g.fillText(w, x, y);
        x += g.measureText(`${w} `).width;
        wi++;
      }
    });
  };

  const tag = (text: string, x: number, align: "left" | "right") => {
    g.font = `800 ${Math.round(S * 0.022)}px Inter, system-ui, sans-serif`;
    const tw = g.measureText(text).width;
    const bx = align === "left" ? x : x - tw - S * 0.03;
    g.fillStyle = "rgba(0,0,0,.5)";
    g.beginPath();
    g.roundRect(bx, S * 0.03, tw + S * 0.03, S * 0.042, S * 0.01);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillText(text, bx + S * 0.015, S * 0.04);
  };

  const draw = (t: number) => {
    g.fillStyle = "#0B0B12";
    g.fillRect(0, 0, W, H);
    const inBody = t < body;
    const T = from + Math.min(t, body - 0.01);
    const i = pictures(T);
    if (!inBody) {
      // closing card over the last frame
      const k = Math.min(1, (t - body) / 0.35);
      g.fillStyle = `rgba(11,11,18,${0.72 * k})`;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = k;
      bigText(input.endCard ?? "", H * 0.42, 3, 0.08, "#FDE047");
      g.globalAlpha = 1;
    } else if (input.hook && t < 2.2) {
      const k = Math.min(1, t / 0.2, (2.2 - t) / 0.25);
      g.globalAlpha = k;
      g.fillStyle = "rgba(11,11,18,.35)";
      g.fillRect(0, 0, W, H);
      bigText(input.hook, H * 0.36, 3, 0.1, "#FDE047");
      g.globalAlpha = 1;
      captions(T);
    } else {
      const sh = shots[i];
      const cue = cues.find((c) => T >= c.a && T < c.b);
      const onScreen = screenText(input.storyboardMd ? sh.onScreen : cue?.onScreen ?? "");
      if (onScreen) bigText(onScreen, H * (input.aspect === "9:16" ? 0.12 : 0.08), 3, 0.075);
      captions(T);
    }
    tag(input.label, S * 0.03, "left");
    tag("AI-generated", W - S * 0.03, "right");
  };

  draw(0);
  const stream = cv.captureStream(30);
  const ac = audioCtx();
  await ac.resume();
  let src: AudioBufferSourceNode | null = null;
  if (audio) {
    const dest = ac.createMediaStreamDestination();
    src = ac.createBufferSource();
    src.buffer = audio;
    src.connect(dest);
    for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  }
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.start(1000);
  src?.start();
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
      src?.stop();
    } catch {
      /* already stopped */
    }
    rec.stop();
    stream.getTracks().forEach((tr) => tr.stop());
  });
  await done;
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: mime.startsWith("video/mp4") ? "mp4" : "webm", seconds: Math.round(total) };
}
