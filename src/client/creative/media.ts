// Creative Studio's media, made in the browser from the kit: thumbnails with their title words
// (Valentina), the voice-over (Hazel) and the two-voice cold open (Kwame) from Deepgram voices,
// Pablo's frame sheet cut into panels (Soren), and a draft video cut from all of it.
import { coldOpen, scriptCues, storyboardShots, type Cue, type VoiceoverVoice } from "../../shared/creative";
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

/** One take: Pablo's picture with a title in one of three layouts (bold block, banner, sticker). */
export async function titledThumb(image: GeneratedImage, title: string, take: number, size: ThumbSize): Promise<HTMLCanvasElement> {
  await document.fonts?.ready;
  const { w, h } = THUMB_SIZES[size];
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  cover(g, await loadImage(image.dataUrl), 0, 0, w, h);
  const accent = ACCENTS[take % 3];
  const text = title.toUpperCase();
  const pad = Math.round(Math.min(w, h) * 0.06);
  g.textBaseline = "top";
  g.lineJoin = "round";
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
    g.fillStyle = "#0B0B12";
    lines.forEach((l, i) => g.fillText(l, pad, y0 + pad * 0.55 + i * lh));
  } else {
    // sticker: a tilted label in the middle
    const { lines, px } = fitText(g, text, TITLE_FONT, w * (size === "wide" ? 0.62 : 0.78), Math.round(h * (size === "wide" ? 0.14 : 0.075)), 3);
    const lh = px * 1.05;
    const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 1.2;
    const bh = lines.length * lh + pad * 0.9;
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
  return cv;
}

export async function titledThumbBlob(image: GeneratedImage, title: string, take: number, size: ThumbSize): Promise<Blob> {
  return canvasBlob(await titledThumb(image, title, take, size));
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
  return { mp3: new Blob(bytes, { type: "audio/mpeg" }), timed, overruns };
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
  const ix = cw * 0.04, iy = ch * 0.05;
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

// ---- the draft video -------------------------------------------------------------------------------

export interface DraftInput {
  aspect: "9:16" | "16:9" | "1:1";
  scriptMd: string;
  storyboardMd?: string;
  frames?: GeneratedImage;
  thumbnail?: GeneratedImage;
  voice?: AudioBuffer;
  title: string;
}

export interface DraftOut {
  blob: Blob;
  ext: "mp4" | "webm";
  seconds: number;
}

const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

export const canRecordVideo = () => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && MIMES.some((m) => MediaRecorder.isTypeSupported(m));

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

const GRADS = [["#FB923C", "#F472B6"], ["#60A5FA", "#A78BFA"], ["#34D399", "#22D3EE"], ["#FDE047", "#FB923C"], ["#F472B6", "#A78BFA"], ["#22D3EE", "#60A5FA"]];

/**
 * Cut the draft: one picture per storyboard shot (Pablo's frames, else the thumbnail, else colour),
 * a slow push-in on each, the script's on-screen text at the top, the voice-over's words as captions,
 * and the voice-over itself. Records in real time, so it takes as long as the video.
 */
export async function renderDraft(input: DraftInput, onProgress: (sec: number, total: number, canvas: HTMLCanvasElement) => void, signal?: AbortSignal): Promise<DraftOut> {
  await document.fonts?.ready;
  const [W, H] = input.aspect === "9:16" ? [720, 1280] : input.aspect === "1:1" ? [960, 960] : [1280, 720];
  const cues: Cue[] = scriptCues(input.scriptMd);
  let shots = input.storyboardMd ? storyboardShots(input.storyboardMd) : [];
  const end = Math.max(cues.at(-1)?.b ?? 0, shots.at(-1)?.b ?? 0, input.voice ? input.voice.duration - 0.3 : 0);
  const total = Math.min(150, Math.max(5, end + 0.6));
  if (!shots.length) shots = cues.length ? cues.map((c) => ({ a: c.a, b: c.b, shot: "", onScreen: c.onScreen })) : [{ a: 0, b: total, shot: "", onScreen: input.title }];
  const panels = input.frames ? await framePanels(input.frames) : [];
  const thumb = input.thumbnail ? await loadImage(input.thumbnail.dataUrl) : null;
  const pictureFor = (i: number) => (panels.length ? panels[Math.min(panels.length - 1, Math.floor((i * panels.length) / shots.length))] : thumb);

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const S = Math.min(W, H);

  const drawShot = (i: number, t: number, alpha: number) => {
    const sh = shots[i];
    const pic = pictureFor(i);
    const u = Math.max(0, Math.min(1, (t - sh.a) / Math.max(0.5, sh.b - sh.a)));
    g.globalAlpha = alpha;
    if (pic) cover(g, pic, 0, 0, W, H, 1.02 + u * 0.08, i % 2 ? -0.3 + u * 0.6 : 0.3 - u * 0.6, 0);
    else {
      const [c1, c2] = GRADS[i % GRADS.length];
      const gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    g.globalAlpha = 1;
  };

  const draw = (t: number) => {
    g.fillStyle = "#0B0B12";
    g.fillRect(0, 0, W, H);
    let i = shots.findIndex((s) => t >= s.a && t < s.b);
    if (i < 0) i = t < shots[0].a ? 0 : shots.length - 1;
    drawShot(i, t, 1);
    // a short cross-fade into the next shot
    const next = shots[i + 1];
    if (next && next.a - t < 0.3) drawShot(i + 1, t, 1 - (next.a - t) / 0.3);
    // on-screen text, top
    const sh = shots[i];
    const cue = cues.find((c) => t >= c.a && t < c.b);
    const onScreen = screenText(input.storyboardMd ? sh.onScreen : cue?.onScreen ?? "");
    if (onScreen) {
      const { lines, px } = fitText(g, onScreen.toUpperCase(), TITLE_FONT, W * 0.86, Math.round(S * 0.075), 3);
      g.textAlign = "center";
      g.textBaseline = "top";
      g.lineJoin = "round";
      lines.forEach((l, k) => {
        const y = H * (input.aspect === "9:16" ? 0.12 : 0.08) + k * px * 1.06;
        g.lineWidth = px * 0.16;
        g.strokeStyle = "#0B0B12";
        g.strokeText(l, W / 2, y);
        g.fillStyle = "#FFFFFF";
        g.fillText(l, W / 2, y);
      });
    }
    // captions, bottom
    if (cue) {
      const { lines, px } = fitText(g, cue.text, (p) => `700 ${p}px Inter, system-ui, sans-serif`, W * 0.84, Math.round(S * 0.048), 2);
      g.textAlign = "center";
      g.textBaseline = "top";
      const lh = px * 1.25;
      const y0 = H * (input.aspect === "9:16" ? 0.74 : 0.8);
      lines.forEach((l, k) => {
        const tw = g.measureText(l).width;
        g.fillStyle = "rgba(0,0,0,.72)";
        g.beginPath();
        g.roundRect(W / 2 - tw / 2 - px * 0.4, y0 + k * lh - px * 0.12, tw + px * 0.8, lh, px * 0.25);
        g.fill();
        g.fillStyle = "#FDE047";
        g.fillText(l, W / 2, y0 + k * lh);
      });
    }
    // the draft label
    g.textAlign = "left";
    g.textBaseline = "top";
    g.font = `800 ${Math.round(S * 0.022)}px Inter, system-ui, sans-serif`;
    g.fillStyle = "rgba(0,0,0,.5)";
    g.beginPath();
    g.roundRect(S * 0.03, S * 0.03, g.measureText("DRAFT").width + S * 0.03, S * 0.042, S * 0.01);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.fillText("DRAFT", S * 0.045, S * 0.04);
  };

  draw(0);
  const stream = cv.captureStream(30);
  const ac = audioCtx();
  await ac.resume();
  let src: AudioBufferSourceNode | null = null;
  if (input.voice) {
    const dest = ac.createMediaStreamDestination();
    src = ac.createBufferSource();
    src.buffer = input.voice;
    src.connect(dest);
    for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  }
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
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
