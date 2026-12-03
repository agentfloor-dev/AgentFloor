// A 15-second trailer of a game, made in the browser: the game runs in its locked sandbox with a bot at the
// controls (levels 1 and 2) and sends its frames and sound cues out; here they're framed with a title card
// and an end card, Ezra's tune and the sound effects are mixed in, and it's all recorded as a video
// (MP4 where the browser can, WebM otherwise). Nothing is uploaded.
import { gameHtml, type GameKit, type GameSfx } from "../../shared/gamestudio";

export const TRAILER_SECONDS = 15;
const W = 1280, H = 720, FPS = 30;
const TITLE_END = 2.2, PLAY_END = 12.8;

function pickMime(): { mime: string; ext: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const [mime, ext] of [
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm", "webm"],
  ] as const)
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

export const canRecordTrailer = () => !!pickMime() && typeof HTMLCanvasElement.prototype.captureStream === "function";

function spriteCanvas(kit: Pick<GameKit, "art">, name: string, scale: number) {
  const rows = kit.art.sprites[name];
  if (!rows) return null;
  const c = document.createElement("canvas");
  c.width = rows[0].length * scale;
  c.height = rows.length * scale;
  const g = c.getContext("2d")!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const col = kit.art.palette[ch];
      if (ch === "." || !col) return;
      g.fillStyle = col;
      g.fillRect(x * scale, y * scale, scale, scale);
    }),
  );
  return c;
}

function noteHz(n: string) {
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  if (!m) return 0;
  const i = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[m[1]] + (m[2] ? 1 : 0);
  return 440 * Math.pow(2, (i + (Number(m[3]) + 1) * 12 - 69) / 12);
}

function sfxTo(ac: AudioContext, out: AudioNode, s: GameSfx) {
  const t = ac.currentTime, d = s.ms / 1000, g = ac.createGain();
  g.gain.setValueAtTime(s.vol * 0.4, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  g.connect(out);
  if (s.wave === "noise") {
    const b = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * d)), ac.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const n = ac.createBufferSource();
    n.buffer = b;
    n.connect(g);
    n.start(t);
    return;
  }
  const o = ac.createOscillator();
  o.type = s.wave;
  o.frequency.setValueAtTime(s.from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(40, s.to), t + d);
  o.connect(g);
  o.start(t);
  o.stop(t + d + 0.02);
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const words = text.split(/\s+/);
  let line = "", n = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) {
      g.fillText(line, x, y + n * lineH);
      line = w;
      if (++n >= maxLines) return;
    } else line = t;
  }
  if (line) g.fillText(line, x, y + n * lineH);
}

/**
 * Records the trailer. `onFrame` gets the canvas being recorded (to show it while it records) and the
 * progress from 0 to 1.
 */
export async function recordTrailer(
  kit: Pick<GameKit, "design" | "levels" | "art" | "sound" | "code">,
  o: { url?: string; onProgress?: (p: number, canvas: HTMLCanvasElement) => void } = {},
): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const type = pickMime();
  if (!type) throw new Error("This browser can't record video.");
  const d = kit.design;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const hero = spriteCanvas(kit, "player", 26);
  const cast = Object.keys(kit.art.sprites).filter((n) => n !== "player").slice(0, 3).map((n) => spriteCanvas(kit, n, 10));

  // the game, in its sandbox, played by the bot
  const nonce = `t${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.title = "Recording the trailer";
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;height:400px;border:0;opacity:0;pointer-events:none";
  let last: ImageBitmap | null = null;
  let firstFrame: () => void = () => {};
  const ready = new Promise<void>((r) => (firstFrame = r));

  // the sound: Ezra's tune and the game's effects, into the recording (and quietly out loud)
  const ac = new AudioContext();
  await ac.resume().catch(() => {});
  const mix = ac.createGain();
  const dest = ac.createMediaStreamDestination();
  mix.connect(dest);
  const monitor = ac.createGain();
  monitor.gain.value = 0.5;
  mix.connect(monitor);
  monitor.connect(ac.destination);
  let playing = false;
  const onMsg = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow) return;
    const m = e.data as { trailer?: string; frame?: ImageBitmap; sfx?: string } | null;
    if (!m || m.trailer !== nonce) return;
    if (m.frame) {
      last?.close();
      last = m.frame;
      firstFrame();
    }
    if (m.sfx && playing && kit.sound.sfx[m.sfx]) sfxTo(ac, mix, kit.sound.sfx[m.sfx]);
  };
  addEventListener("message", onMsg);
  frame.srcdoc = gameHtml(kit, { trailer: nonce });
  document.body.appendChild(frame);

  const cleanup = () => {
    removeEventListener("message", onMsg);
    frame.remove();
    last?.close();
    void ac.close().catch(() => {});
  };

  try {
    await Promise.race([ready, new Promise<void>((_, no) => window.setTimeout(() => no(new Error("The game didn't start.")), 8000))]);
  } catch (err) {
    cleanup();
    throw err;
  }

  const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

  // the tune, looped for the whole trailer
  const M = kit.sound.music, beat = 60 / M.tempo / 2, t0 = ac.currentTime + 0.05;
  for (let i = 0; i * beat < TRAILER_SECONDS; i++) {
    const hz = noteHz(M.notes[i % M.notes.length]);
    if (!hz) continue;
    const t = t0 + i * beat, osc = ac.createOscillator(), gg = ac.createGain();
    osc.type = M.wave;
    osc.frequency.value = hz;
    gg.gain.setValueAtTime(0.07, t);
    gg.gain.exponentialRampToValueAtTime(0.001, t + beat * 0.9);
    osc.connect(gg);
    gg.connect(mix);
    osc.start(t);
    osc.stop(t + beat);
  }

  const card = (sub: string, small: string) => {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#2A2150");
    sky.addColorStop(1, "#5B4A9A");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = i % 3 ? "rgba(255,255,255,0.35)" : "#FDE68A";
      g.fillRect((i * 197) % W, (i * 89) % 420, 4, 4);
    }
    g.fillStyle = "#7CCFA9";
    g.fillRect(0, H - 130, W, 130);
    g.fillStyle = "#A7F3D0";
    g.fillRect(0, H - 130, W, 14);
    if (hero) g.drawImage(hero, W - hero.width - 130, H - 130 - hero.height);
    cast.forEach((s, i) => s && g.drawImage(s, 90 + i * 150, H - 130 - s.height));
    g.textAlign = "left";
    g.fillStyle = "#A7F3D0";
    g.font = "700 24px ui-monospace, Menlo, monospace";
    g.fillText(small, 90, 96);
    g.fillStyle = "#FFFFFF";
    let size = 100;
    g.font = `800 ${size}px 'Space Grotesk', Inter, sans-serif`;
    while (g.measureText(d.title).width > 760 && size > 48) g.font = `800 ${(size -= 4)}px 'Space Grotesk', Inter, sans-serif`;
    g.fillText(d.title, 90, 200);
    g.fillStyle = "#E9E3FA";
    g.font = "500 32px Inter, sans-serif";
    wrap(g, sub, 90, 262, 720, 44, 3);
  };

  const started = performance.now();
  const draw = () => {
    const t = (performance.now() - started) / 1000;
    if (t < TITLE_END) card(d.pitch, "GAME STUDIO · AGENTFLOOR");
    else if (t < PLAY_END) {
      playing = true;
      g.imageSmoothingEnabled = false;
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, H);
      if (last) g.drawImage(last, 0, 0, W, H);
      // a small title tag in the bottom corner (games keep their score and lives at the top)
      g.font = "700 22px 'Space Grotesk', Inter, sans-serif";
      const tw = g.measureText(d.title).width;
      g.fillStyle = "rgba(20,16,40,0.72)";
      g.beginPath();
      g.roundRect(W - tw - 64, H - 70, tw + 40, 44, 22);
      g.fill();
      g.fillStyle = "#FDE68A";
      g.textAlign = "left";
      g.fillText(d.title, W - tw - 44, H - 40);
    } else {
      playing = false;
      card(o.url ? `Play it free: ${o.url.replace(/^https?:\/\//, "")}` : "Made in the office at agentfloor.works", "PLAY IT NOW");
    }
    o.onProgress?.(Math.min(1, t / TRAILER_SECONDS), canvas);
  };
  draw();
  rec.start(500);
  const tick = window.setInterval(draw, 1000 / FPS);
  await new Promise((r) => window.setTimeout(r, TRAILER_SECONDS * 1000));
  window.clearInterval(tick);
  rec.stop();
  await stopped;
  cleanup();
  return { blob: new Blob(chunks, { type: type.mime.split(";")[0] }), ext: type.ext };
}
