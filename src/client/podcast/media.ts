// Podcast Studio in the browser: Bea's three clips (vertical videos of a stretch of the episode, the cover, a
// waveform and the words as they're said, recorded in real time) and the podcast kit ZIP.
import { clock, scriptMarkdown, type Chapter, type Host, type PodcastKit } from "../../shared/podcast";

export interface ClipLine {
  who: Host;
  text: string;
  /** seconds from the start of the clip */
  a: number;
  b: number;
}

export interface ClipOut {
  blob: Blob;
  ext: "mp4" | "webm";
  seconds: number;
}

const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
export const canRecordClips = () => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && MIMES.some((m) => MediaRecorder.isTypeSupported(m));

let ctx: AudioContext | null = null;
const audioCtx = () => (ctx ??= new AudioContext());

/** The episode's MP3, decoded. */
export async function loadEpisode(url: string): Promise<AudioBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`audio ${r.status}`);
  return audioCtx().decodeAudioData(await r.arrayBuffer());
}

/** A stretch of the episode, with a short fade at each end. */
export function slice(buf: AudioBuffer, a: number, seconds: number): AudioBuffer {
  const rate = buf.sampleRate;
  const from = Math.max(0, Math.floor(a * rate));
  const len = Math.max(1, Math.min(buf.length - from, Math.floor(seconds * rate)));
  const out = audioCtx().createBuffer(1, len, rate);
  const src = buf.getChannelData(0).subarray(from, from + len);
  const dst = out.getChannelData(0);
  dst.set(src);
  const fade = Math.min(len / 2, Math.floor(rate * 0.25));
  for (let i = 0; i < fade; i++) {
    dst[i] *= i / fade;
    dst[len - 1 - i] *= i / fade;
  }
  return out;
}

const wrap = (g: CanvasRenderingContext2D, text: string, max: number) => {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > max && cur) {
      out.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
};

/** One clip, 1080 × 1920: the show and the clip's title, the cover, a live waveform and the words on screen. */
export async function renderClip(o: { cover: HTMLImageElement | null; show: string; title: string; lines: ClipLine[]; audio: AudioBuffer }, onProgress?: (sec: number, total: number) => void, signal?: AbortSignal): Promise<ClipOut> {
  await document.fonts?.ready;
  const W = 1080, H = 1920;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const total = o.audio.duration;
  // the level of the voice, 30 times a second
  const data = o.audio.getChannelData(0), per = Math.floor(o.audio.sampleRate / 30);
  const env: number[] = [];
  for (let i = 0; i < data.length; i += per) {
    let s = 0;
    for (let j = i; j < Math.min(data.length, i + per); j++) s += data[j] * data[j];
    env.push(Math.min(1, Math.sqrt(s / per) * 5));
  }
  const draw = (t: number) => {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1C1210");
    bg.addColorStop(1, "#7C2D12");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = "#FDBA74";
    g.font = "800 34px 'SF Mono', Menlo, monospace";
    g.fillText(o.show.toUpperCase().slice(0, 34), W / 2, 150);
    g.fillStyle = "#FFF7ED";
    g.font = "700 64px 'Space Grotesk', Inter, sans-serif";
    wrap(g, o.title, 900).slice(0, 2).forEach((l, i) => g.fillText(l, W / 2, 240 + i * 74));
    // the cover, breathing a little with the voice
    const k = env[Math.min(env.length - 1, Math.floor(t * 30))] ?? 0;
    const S = 700 + k * 16, x = (W - S) / 2, y = 420 - k * 8;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = 50;
    g.beginPath();
    g.roundRect(x, y, S, S, 36);
    g.fillStyle = "#3F2A22";
    g.fill();
    g.restore();
    g.save();
    g.beginPath();
    g.roundRect(x, y, S, S, 36);
    g.clip();
    if (o.cover) g.drawImage(o.cover, x, y, S, S);
    else {
      g.fillStyle = "#FB923C";
      g.font = "800 72px 'Space Grotesk', Inter, sans-serif";
      wrap(g, o.show, S - 120).slice(0, 4).forEach((l, i, a) => g.fillText(l, W / 2, y + S / 2 - (a.length - 1) * 40 + i * 80));
    }
    g.restore();
    // the waveform under it: the last two seconds of the voice
    const n = 48, bw = 900 / n;
    for (let i = 0; i < n; i++) {
      const f = Math.floor(t * 30) - (n - 1 - i) * 1;
      const v = f >= 0 ? env[f] ?? 0 : 0;
      const h = 8 + v * 120;
      g.fillStyle = i === n - 1 ? "#FFF7ED" : "#FB923C";
      g.fillRect(90 + i * bw + bw * 0.2, 1240 - h / 2, bw * 0.6, h);
    }
    // the words: who's speaking, and what they're saying
    const cur = o.lines.find((l) => t >= l.a && t < l.b) ?? o.lines.findLast((l) => t >= l.a) ?? o.lines[0];
    if (cur) {
      g.fillStyle = cur.who === "nina" ? "#C4B5FD" : "#93C5FD";
      g.font = "800 36px 'SF Mono', Menlo, monospace";
      g.fillText(cur.who === "nina" ? "NINA" : "MAX", W / 2, 1400);
      let size = 56;
      let lines: string[] = [];
      for (; size >= 38; size -= 4) {
        g.font = `600 ${size}px Inter, sans-serif`;
        lines = wrap(g, cur.text, 940);
        if (lines.length <= 5) break;
      }
      g.fillStyle = "#FFFFFF";
      lines.slice(0, 6).forEach((l, i) => g.fillText(l, W / 2, 1480 + i * (size + 14)));
    }
    g.fillStyle = "rgba(255,247,237,0.75)";
    g.font = "600 30px Inter, sans-serif";
    g.fillText("AI voices · Podcast Studio · agentfloor.works", W / 2, H - 70);
  };

  draw(0);
  const stream = cv.captureStream(30);
  const ac = audioCtx();
  await ac.resume();
  const dest = ac.createMediaStreamDestination();
  const src = ac.createBufferSource();
  src.buffer = o.audio;
  src.connect(dest);
  for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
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
      onProgress?.(Math.min(t, total), total);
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

/** The lines of one clip, timed from the start of the clip. */
export function clipLines(kit: PodcastKit, clip: { from: number; to: number }): { lines: ClipLine[]; a: number; seconds: number } | null {
  const starts = kit.published?.starts;
  if (!starts?.length) return null;
  const a = starts[clip.from];
  const lines = kit.plan.lines.slice(clip.from, clip.to + 1).map((l, i) => {
    const s = starts[clip.from + i] - a;
    return { who: l.who, text: l.text, a: s, b: s + (kit.secs[clip.from + i] ?? 3) };
  });
  const seconds = (lines.at(-1)?.b ?? 0) + 0.6;
  return { lines, a: Math.max(0, a - 0.15), seconds };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "episode";

/** The podcast kit: the MP3, the cover, the script, the show notes, the chapters, the clips made so far and how to submit the show. */
export async function podcastZip(kit: PodcastKit, files: { mp3?: Blob; cover?: Blob; clips?: { name: string; blob: Blob }[] }): Promise<Blob> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const p = kit.plan, pub = kit.published;
  const name = slug(p.episode.title);
  const bin = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  if (files.mp3) zip.file(`${name}.mp3`, await bin(files.mp3));
  if (files.cover) zip.file(`cover.${files.cover.type === "image/png" ? "png" : "jpg"}`, await bin(files.cover));
  for (const c of files.clips ?? []) zip.file(`clips/${c.name}`, await bin(c.blob));
  zip.file("script.md", `# ${p.episode.title}\n\n*${p.show.title}. Nina and Max are AI voices at AgentFloor's Podcast Studio.*\n\n${scriptMarkdown(p)}\n`);
  zip.file("show-notes.md", `# ${p.episode.title}\n\n${p.episode.description}\n\n${p.notes}\n`);
  const chapters: Chapter[] = pub?.chapters ?? [];
  zip.file("chapters.txt", chapters.map((c) => `${clock(c.t)} ${c.title}`).join("\n") + "\n");
  zip.file(
    "README.txt",
    `${p.show.title}: "${p.episode.title}", made by Podcast Studio at AgentFloor (Quinn, Jude, Nina, Max, Wren and Bea). The hosts are AI voices; check facts before you share it.

${pub ? `Listen:      ${pub.page}
The MP3:     ${pub.audio}
The show:    ${pub.show}
RSS feed:    ${pub.feed}
Length:      ${clock(pub.seconds)}` : "Not published yet."}

Put the show on Apple Podcasts and Spotify
1. On the episode in AgentFloor, add your name and an email to the show (they go in the public feed: Apple and Spotify email a code there to check the show is yours).
2. Apple: podcastsconnect.apple.com → New show → "Add a show with an RSS feed" → paste the feed link.
3. Spotify: creators.spotify.com → "Find an existing show" → paste the feed link → enter the code they email you.
4. New episodes on the same show appear in both by themselves.

Episodes stay up for a year after they're published. Delete an episode or the whole show from the kit at any time.
`,
  );
  return zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob;
}
