// Podcast Studio in the browser: Bea's three clips (vertical videos of a stretch of the episode, the cover, a
// waveform and the words as they're said, recorded in real time) and the podcast kit ZIP.
// Level 2: the guest's answer turned into an MP3 in the voices' own format (22.05 kHz mono, 32 kb/s, levelled
// to sit with the hosts), the whole episode as a 16:9 video podcast, and the whole show as one ZIP.
import { clock, embedCode, scriptMarkdown, speakerName, youtubeDescription, PODCAST_LIMITS, type Chapter, type PodcastKit, type SeasonItem, type Speaker } from "../../shared/podcast";

export interface ClipLine {
  who: Speaker;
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
export async function renderClip(o: { cover: HTMLImageElement | null; show: string; title: string; lines: ClipLine[]; audio: AudioBuffer; guest?: string }, onProgress?: (sec: number, total: number) => void, signal?: AbortSignal): Promise<ClipOut> {
  await document.fonts?.ready;
  const W = 1080, H = 1920;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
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
      g.fillStyle = WHO_COLOR[cur.who];
      g.font = "800 36px 'SF Mono', Menlo, monospace";
      g.fillText(speakerName(cur.who, o.guest).toUpperCase(), W / 2, 1400);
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
  return record(cv, o.audio, draw, 4_000_000, onProgress, signal);
}

const WHO_COLOR: Record<Speaker, string> = { nina: "#C4B5FD", max: "#93C5FD", guest: "#FCD34D" };

/** Plays the audio into a recording of the canvas, drawing each frame, in real time. */
async function record(cv: HTMLCanvasElement, audio: AudioBuffer, draw: (t: number) => void, bits: number, onProgress?: (sec: number, total: number) => void, signal?: AbortSignal): Promise<ClipOut> {
  const total = audio.duration;
  const stream = cv.captureStream(30);
  const ac = audioCtx();
  await ac.resume();
  const dest = ac.createMediaStreamDestination();
  const src = ac.createBufferSource();
  src.buffer = audio;
  src.connect(dest);
  for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bits });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.start(1000);
  // the audio's own clock drives the pictures and the end, so the words stay with the voice and nothing is cut
  const startAt = ac.currentTime + 0.15;
  let ended = false;
  src.onended = () => (ended = true);
  src.start(startAt);
  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) return reject(new DOMException("Stopped", "AbortError"));
        const t = Math.max(0, ac.currentTime - startAt);
        draw(Math.min(t, total));
        onProgress?.(Math.min(t, total), total);
        if (ended || t >= total + 0.5) return resolve();
        window.setTimeout(tick, 1000 / 30);
      };
      tick();
    });
    // a moment more, so the recorder has the last of the sound
    await new Promise((r) => window.setTimeout(r, 400));
  } finally {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    if (rec.state !== "inactive") rec.stop();
    if (signal?.aborted) stream.getTracks().forEach((tr) => tr.stop());
  }
  await done;
  stream.getTracks().forEach((tr) => tr.stop());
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
export async function podcastZip(kit: PodcastKit, files: { mp3?: Blob; cover?: Blob; clips?: { name: string; blob: Blob }[]; video?: { blob: Blob; ext: string } }): Promise<Blob> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const p = kit.plan, pub = kit.published;
  const name = slug(p.episode.title);
  const bin = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  if (files.mp3) zip.file(`${name}.mp3`, await bin(files.mp3));
  if (files.cover) zip.file(`cover.${files.cover.type === "image/png" ? "png" : "jpg"}`, await bin(files.cover));
  for (const c of files.clips ?? []) zip.file(`clips/${c.name}`, await bin(c.blob));
  zip.file("script.md", `# ${p.episode.title}\n\n*${p.show.title}. Nina and Max are AI voices at AgentFloor's Podcast Studio.${p.guest ? ` ${p.guest.name} is the guest, in their own voice.` : ""}*\n\n${scriptMarkdown(p)}\n`);
  if (files.video) zip.file(`video/${name}.${files.video.ext}`, await bin(files.video.blob));
  zip.file("youtube-description.txt", youtubeDescription(kit) + "\n");
  if (pub) zip.file("player-for-your-site.html", `<!-- Paste this where the player should go on your website -->\n${embedCode(pub.show, pub.n)}\n\n<!-- Or the whole show (the latest episode, with the ones before it) -->\n${embedCode(pub.show)}\n`);
  if (p.season?.length) zip.file("season.md", seasonMarkdown(p.show.title, p.season, 1));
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

/** A season plan as Markdown, with the episodes made so far ticked. */
export function seasonMarkdown(show: string, season: SeasonItem[], made: number): string {
  return `# ${show}: season 1\n\n${season.map((x, i) => `${i + 1}. ${i < made ? "[made] " : ""}**${x.title}**${x.idea ? `: ${x.idea}` : ""}`).join("\n")}\n`;
}

// ---- the guest's answer ----------------------------------------------------------------------------

/**
 * A recording (from the mic or a file) → an MP3 in the voices' own format: one channel at 22.05 kHz, 32 kb/s,
 * the silence at each end trimmed and the level brought to where the hosts sit, so it joins the episode cleanly.
 */
export async function toStudioMp3(blob: Blob): Promise<{ base64: string; seconds: number; bytes: number }> {
  const decoded = await audioCtx().decodeAudioData(await blob.arrayBuffer());
  const RATE = 22050;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const mono = (await off.startRendering()).getChannelData(0);
  // trim the silence at each end (keep a little air)
  const loud = 0.02;
  let a = 0, b = mono.length - 1;
  while (a < b && Math.abs(mono[a]) < loud) a++;
  while (b > a && Math.abs(mono[b]) < loud) b--;
  a = Math.max(0, a - Math.floor(RATE * 0.15));
  b = Math.min(mono.length - 1, b + Math.floor(RATE * 0.3));
  const pcm = mono.slice(a, b + 1).subarray(0, RATE * PODCAST_LIMITS.guestSeconds);
  if (pcm.length < RATE) throw new Error("too short");
  // level: speech RMS to about -20 dBFS, never clipping
  let sum = 0, peak = 0, n = 0;
  for (let i = 0; i < pcm.length; i++) {
    const v = Math.abs(pcm[i]);
    if (v > peak) peak = v;
    if (v > loud) {
      sum += v * v;
      n++;
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  const gain = Math.min(rms > 0 ? 0.1 / rms : 1, peak > 0 ? 0.95 / peak : 1, 8);
  const ints = new Int16Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) ints[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i] * gain * 32767)));
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const enc = new Mp3Encoder(1, RATE, 32);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < ints.length; i += 1152 * 20) parts.push(enc.encodeBuffer(ints.subarray(i, i + 1152 * 20)));
  parts.push(enc.flush());
  const out = new Uint8Array(parts.reduce((k, p) => k + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  let bin = "";
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return { base64: btoa(bin), seconds: pcm.length / RATE, bytes: out.length };
}

// ---- the video podcast -------------------------------------------------------------------------------

/**
 * The whole episode as a 16:9 video (1920 × 1080) for YouTube: the cover, the show and the episode, the chapter
 * it's in, who's speaking and what they're saying, a live waveform and a progress bar with the chapters on it.
 * Recorded in real time, so it takes as long as the episode.
 */
export async function renderEpisodeVideo(kit: PodcastKit, episode: AudioBuffer, cover: HTMLImageElement | null, onProgress?: (sec: number, total: number) => void, signal?: AbortSignal): Promise<ClipOut> {
  await document.fonts?.ready;
  const pub = kit.published!;
  const p = kit.plan;
  const W = 1920, H = 1080;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const total = episode.duration;
  const data = episode.getChannelData(0), per = Math.floor(episode.sampleRate / 30);
  const env: number[] = [];
  for (let i = 0; i < data.length; i += per) {
    let s = 0;
    for (let j = i; j < Math.min(data.length, i + per); j++) s += data[j] * data[j];
    env.push(Math.min(1, Math.sqrt(s / per) * 5));
  }
  const lines = p.lines.map((l, i) => ({ who: l.who, text: l.text, a: pub.starts[i] ?? 0, b: (pub.starts[i] ?? 0) + (kit.secs[i] ?? 3) }));
  const draw = (t: number) => {
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#1C1210");
    bg.addColorStop(1, "#7C2D12");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // the cover on the left, breathing with the voice
    const k = env[Math.min(env.length - 1, Math.floor(t * 30))] ?? 0;
    const S = 620 + k * 14, x = 140 - k * 7, y = 190 - k * 7;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = 60;
    g.beginPath();
    g.roundRect(x, y, S, S, 32);
    g.fillStyle = "#3F2A22";
    g.fill();
    g.restore();
    g.save();
    g.beginPath();
    g.roundRect(x, y, S, S, 32);
    g.clip();
    if (cover) g.drawImage(cover, x, y, S, S);
    else {
      g.fillStyle = "#FB923C";
      g.textAlign = "center";
      g.font = "800 64px 'Space Grotesk', Inter, sans-serif";
      wrap(g, p.show.title, S - 100).slice(0, 4).forEach((l, i, a) => g.fillText(l, x + S / 2, y + S / 2 - (a.length - 1) * 36 + i * 72));
    }
    g.restore();
    // the right side: the show, the episode, the chapter, who's speaking and the words
    const X = 880, MAXW = 900;
    g.textAlign = "left";
    g.fillStyle = "#FDBA74";
    g.font = "800 28px 'SF Mono', Menlo, monospace";
    g.fillText(`${p.show.title.toUpperCase().slice(0, 40)} · EPISODE ${pub.n}`, X, 200);
    g.fillStyle = "#FFF7ED";
    g.font = "700 56px 'Space Grotesk', Inter, sans-serif";
    const tl = wrap(g, p.episode.title, MAXW).slice(0, 2);
    tl.forEach((l, i) => g.fillText(l, X, 272 + i * 64));
    const ch = [...pub.chapters].reverse().find((c) => t >= c.t);
    let yy = 272 + tl.length * 64 + 20;
    if (ch) {
      g.fillStyle = "rgba(255,247,237,0.12)";
      g.font = "700 26px Inter, sans-serif";
      const w = g.measureText(ch.title).width + 40;
      g.beginPath();
      g.roundRect(X, yy - 6, w, 48, 24);
      g.fill();
      g.fillStyle = "#FED7AA";
      g.fillText(ch.title, X + 20, yy + 27);
    }
    yy += 110;
    const cur = lines.find((l) => t >= l.a && t < l.b) ?? lines.findLast((l) => t >= l.a);
    if (cur) {
      g.fillStyle = WHO_COLOR[cur.who];
      g.font = "800 30px 'SF Mono', Menlo, monospace";
      g.fillText(speakerName(cur.who, p.guest?.name).toUpperCase() + (cur.who === "guest" ? " · GUEST" : ""), X, yy);
      let size = 44;
      let ws: string[] = [];
      for (; size >= 30; size -= 2) {
        g.font = `600 ${size}px Inter, sans-serif`;
        ws = wrap(g, cur.text, MAXW);
        if (ws.length <= 6) break;
      }
      g.fillStyle = "#FFFFFF";
      ws.slice(0, 7).forEach((l, i) => g.fillText(l, X, yy + 60 + i * (size + 12)));
    }
    // the waveform along the bottom, and the progress with the chapters on it
    const n = 96, bw = (W - 280) / n;
    for (let i = 0; i < n; i++) {
      const f = Math.floor(t * 30) - (n - 1 - i);
      const v = f >= 0 ? env[f] ?? 0 : 0;
      const h = 4 + v * 70;
      g.fillStyle = i === n - 1 ? "#FFF7ED" : "rgba(251,146,60,0.85)";
      g.fillRect(140 + i * bw + bw * 0.2, 930 - h / 2, bw * 0.6, h);
    }
    g.fillStyle = "rgba(255,247,237,0.18)";
    g.fillRect(140, 990, W - 280, 6);
    g.fillStyle = "#FB923C";
    g.fillRect(140, 990, (W - 280) * Math.min(1, t / total), 6);
    for (const c of pub.chapters) {
      if (c.t <= 0) continue;
      g.fillStyle = "#FFF7ED";
      g.fillRect(140 + (W - 280) * (c.t / total) - 1, 984, 3, 18);
    }
    g.fillStyle = "rgba(255,247,237,0.75)";
    g.font = "600 24px Inter, sans-serif";
    g.textAlign = "left";
    g.fillText(`${clock(t)} / ${clock(total)}`, 140, 1046);
    g.textAlign = "right";
    g.fillText(p.guest ? `Nina and Max are AI voices · ${p.guest.name} is the guest · agentfloor.works` : "Nina and Max are AI voices · Podcast Studio · agentfloor.works", W - 140, 1046);
  };
  draw(0);
  return record(cv, episode, draw, 2_000_000, onProgress, signal);
}

// ---- the whole show -----------------------------------------------------------------------------------

/** Every episode of a show in one ZIP: the MP3s, transcripts and chapters, the cover, the season and the player code. */
export async function showZip(o: { show: { id: string; title: string; about: string; url: string; feed: string; season: SeasonItem[] }; episodes: { n: number; title: string; description: string; seconds: number }[]; cover?: Blob }, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const eps = o.episodes.slice(0, 20);
  const bin = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  if (o.cover) zip.file(`cover.${o.cover.type === "image/png" ? "png" : "jpg"}`, await bin(o.cover));
  let done = 0;
  for (const e of eps) {
    const dir = `episodes/${String(e.n).padStart(2, "0")}-${slug(e.title)}`;
    const [mp3, tr, ch] = await Promise.all([
      fetch(`${o.show.url}/${e.n}.mp3`).then((r) => (r.ok ? r.blob() : null)).catch(() => null),
      fetch(`${o.show.url}/${e.n}/transcript.txt`).then((r) => (r.ok ? r.text() : null)).catch(() => null),
      fetch(`${o.show.url}/${e.n}/chapters.json`).then((r) => (r.ok ? r.text() : null)).catch(() => null),
    ]);
    if (mp3) zip.file(`${dir}/${slug(e.title)}.mp3`, await bin(mp3));
    if (tr) zip.file(`${dir}/transcript.txt`, tr);
    if (ch) zip.file(`${dir}/chapters.json`, ch);
    zip.file(`${dir}/description.txt`, `${e.title}\n\n${e.description}\n`);
    onProgress?.(++done, eps.length);
  }
  if (o.show.season.length) zip.file("season.md", seasonMarkdown(o.show.title, o.show.season, o.episodes.length));
  zip.file("player-for-your-site.html", `<!-- Paste this where the player should go on your website -->\n${embedCode(o.show.url)}\n`);
  zip.file(
    "README.txt",
    `${o.show.title}: the whole show, made at AgentFloor's Podcast Studio. The hosts, Nina and Max, are AI voices.

${o.show.about}

The show:  ${o.show.url}
RSS feed:  ${o.show.feed}
Episodes:  ${o.episodes.length}${o.episodes.length > eps.length ? ` (the latest ${eps.length} are in this ZIP)` : ""}
Length:    ${clock(o.episodes.reduce((k, e) => k + e.seconds, 0))} in all

Each episode has its MP3, its transcript, its chapters and its description. Episodes stay up for a year after they're published.
`,
  );
  return zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob;
}
