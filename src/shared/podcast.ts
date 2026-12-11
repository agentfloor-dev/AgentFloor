// Podcast Studio (floor 5): one topic becomes a whole episode. Quinn plans it and Jude writes it for two hosts,
// Nina and Max read it in two voices, Wren puts it together between the studio's own intro and outro music (with
// chapters worked out from how long each line really is), Bea paints the cover, and the episode goes up on the
// visitor's show with a page and a real RSS feed. This file holds the limits, the request shapes, the plan
// parser, the MP3 frame reader and the feed builder, shared by the browser, the worker and the tests.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const PODCAST_LIMITS = {
  /** one session: the script, up to 7 voice batches, the episode, and a spare */
  steps: 12,
  ttlSeconds: 3 * 3600,
  taskChars: 1500,
  /** the script: lines, characters a line and in all (about 15 characters a second: 7,200 is about 8 minutes) */
  lines: 64,
  lineChars: 420,
  totalChars: 7200,
  /** lines read per voice request */
  batch: 10,
  segments: 8,
  clips: 3,
  /** a clip is at most this many seconds (a social post) */
  clipSeconds: 32,
  showTitle: 80,
  about: 600,
  author: 80,
  epTitle: 120,
  description: 1200,
  notes: 6000,
  /** the cover as painted (a JPEG or PNG data URL) */
  coverChars: 2_600_000,
  episodesPerShow: 52,
  /** episodes stay up this long after they're published */
  keepDays: 365,
  /** audio is stored in pieces this big */
  chunk: 900_000,
} as const;

export type Host = "nina" | "max";
export const HOSTS: readonly Host[] = ["nina", "max"];

export const PODCAST_CATEGORIES = ["Business", "Technology", "Education", "Society & Culture", "Arts", "Health & Fitness", "Comedy", "News", "Science", "Leisure", "Sports", "Kids & Family"] as const;
export type PodcastCategory = (typeof PODCAST_CATEGORIES)[number];

export interface PodcastLine {
  who: Host;
  text: string;
}

export interface PodcastPlan {
  show: { title: string; about: string; category: PodcastCategory };
  episode: { title: string; idea: string; description: string };
  /** where each part of the episode starts (an index into lines) */
  segments: { title: string; from: number }[];
  lines: PodcastLine[];
  /** the show notes, in Markdown */
  notes: string;
  /** three stretches of the conversation for social posts (line indexes, inclusive) */
  clips: { title: string; from: number; to: number }[];
  /** Bea's prompt for the cover */
  cover: { prompt: string };
}

/** A chapter: where it starts (seconds into the episode) and its title. */
export interface Chapter {
  t: number;
  title: string;
}

/** What the visitor's browser keeps of a show they made (the key lets them add episodes and edit or delete it). */
export interface SavedShow {
  id: string;
  key: string;
  title: string;
}

// ---- requests ----------------------------------------------------------------------------------

export const podcastStartSchema = z.object({
  visitorId: visitorIdSchema,
  task: z.string().trim().min(3).max(PODCAST_LIMITS.taskChars),
});
export interface PodcastStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

const showRef = z.object({
  title: z.string().trim().min(1).max(PODCAST_LIMITS.showTitle),
  about: z.string().trim().max(PODCAST_LIMITS.about).default(""),
  /** earlier episode titles, so the new one doesn't repeat them */
  past: z.array(z.string().trim().max(PODCAST_LIMITS.epTitle)).max(12).default([]),
});

export const podcastWriteSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(PODCAST_LIMITS.taskChars),
  /** an existing show this episode joins */
  show: showRef.optional(),
  context: z.string().max(6000).optional(),
});

export const podcastLineSchema = z.object({ who: z.enum(["nina", "max"]), text: z.string().trim().min(1).max(PODCAST_LIMITS.lineChars) });

export const podcastVoiceSchema = z.object({
  token: z.string().min(10).max(300),
  /** the index of the first line in this batch */
  from: z.number().int().min(0).max(PODCAST_LIMITS.lines - 1),
  lines: z.array(podcastLineSchema).min(1).max(PODCAST_LIMITS.batch),
});
export interface PodcastVoiceRes {
  /** each line's MP3, base64 */
  clips: string[];
  /** each line's length in seconds */
  secs: number[];
}

const email = z.union([z.literal(""), z.string().trim().max(120).email()]);

export const podcastPublishSchema = z.object({
  token: z.string().min(10).max(300),
  visitorId: visitorIdSchema,
  /** how many lines were recorded (0 to count-1, all of them in this session) */
  count: z.number().int().min(2).max(PODCAST_LIMITS.lines),
  show: z.object({
    /** an existing show (with its key), or none for a new one */
    id: z.string().regex(/^[a-z0-9]{10}$/).optional(),
    key: z.string().regex(/^[A-Za-z0-9]{24}$/).optional(),
    title: z.string().trim().min(1).max(PODCAST_LIMITS.showTitle),
    about: z.string().trim().max(PODCAST_LIMITS.about).default(""),
    category: z.enum(PODCAST_CATEGORIES).default("Business"),
    author: z.string().trim().max(PODCAST_LIMITS.author).default(""),
    email: email.default(""),
  }),
  episode: z.object({
    title: z.string().trim().min(1).max(PODCAST_LIMITS.epTitle),
    description: z.string().trim().max(PODCAST_LIMITS.description).default(""),
    notes: z.string().trim().max(PODCAST_LIMITS.notes).default(""),
  }),
  segments: z.array(z.object({ title: z.string().trim().min(1).max(80), from: z.number().int().min(0).max(PODCAST_LIMITS.lines - 1) })).max(PODCAST_LIMITS.segments).default([]),
  /** Bea's cover as painted by the office, with the signature the image route gave it */
  cover: z.object({ dataUrl: z.string().max(PODCAST_LIMITS.coverChars), sig: z.string().regex(/^[a-f0-9]{64}$/) }).optional(),
});
export interface PodcastPublishRes {
  showId: string;
  /** only for a new show: keep it to add episodes, edit or delete */
  key?: string;
  n: number;
  /** the episode page, the MP3, the show page and the feed */
  page: string;
  audio: string;
  show: string;
  feed: string;
  seconds: number;
  bytes: number;
  chapters: Chapter[];
  /** when each line starts, in seconds (for the clips) */
  starts: number[];
  cover: boolean;
}

export const podcastEditSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{10}$/),
  key: z.string().regex(/^[A-Za-z0-9]{24}$/),
  title: z.string().trim().min(1).max(PODCAST_LIMITS.showTitle).optional(),
  about: z.string().trim().max(PODCAST_LIMITS.about).optional(),
  author: z.string().trim().max(PODCAST_LIMITS.author).optional(),
  email: email.optional(),
  category: z.enum(PODCAST_CATEGORIES).optional(),
});

export const podcastDeleteSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{10}$/),
  key: z.string().regex(/^[A-Za-z0-9]{24}$/),
  /** one episode; none deletes the whole show */
  n: z.number().int().min(1).max(999).optional(),
});

// ---- the plan ------------------------------------------------------------------------------------

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** About how many seconds a line takes to say (Aura voices read about 15 characters a second). */
export const sayTime = (text: string) => 0.4 + text.length / 15;

/** Quinn and Jude's JSON, checked and cut to the limits (null when there's no usable script in it). */
export function parsePlan(text: string, task = ""): PodcastPlan | null {
  const m = text.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const raw = Array.isArray(j.lines) ? j.lines : [];
  const lines: PodcastLine[] = [];
  let chars = 0;
  for (const l of raw) {
    const who = (l as { who?: unknown })?.who;
    const t = clean((l as { text?: unknown })?.text, PODCAST_LIMITS.lineChars);
    if ((who !== "nina" && who !== "max") || !t) continue;
    if (lines.length >= PODCAST_LIMITS.lines || chars + t.length > PODCAST_LIMITS.totalChars) break;
    lines.push({ who, text: t });
    chars += t.length;
  }
  if (lines.length < 4) return null;
  const show = (j.show ?? {}) as Record<string, unknown>;
  const ep = (j.episode ?? {}) as Record<string, unknown>;
  const cat = PODCAST_CATEGORIES.find((c) => c.toLowerCase() === String(show.category ?? "").toLowerCase()) ?? "Business";
  // parts: sorted, inside the script, the first one at the start
  const segs = (Array.isArray(j.segments) ? j.segments : [])
    .map((s) => ({ title: clean((s as { title?: unknown }).title, 80), from: Math.floor(Number((s as { from?: unknown }).from)) }))
    .filter((s) => s.title && Number.isFinite(s.from) && s.from >= 0 && s.from < lines.length)
    .sort((a, b) => a.from - b.from)
    .filter((s, i, a) => i === 0 || s.from > a[i - 1].from)
    .slice(0, PODCAST_LIMITS.segments);
  if (!segs.length || segs[0].from !== 0) segs.unshift({ title: "Intro", from: 0 });
  // clips: inside the script, and short enough for a social post
  const clips = (Array.isArray(j.clips) ? j.clips : [])
    .map((c) => {
      const from = Math.max(0, Math.floor(Number((c as { from?: unknown }).from)));
      let to = Math.min(lines.length - 1, Math.floor(Number((c as { to?: unknown }).to)));
      if (!Number.isFinite(from) || !Number.isFinite(to) || from >= lines.length) return null;
      if (to < from) to = from;
      while (to > from && lines.slice(from, to + 1).reduce((n, l) => n + sayTime(l.text), 0) > PODCAST_LIMITS.clipSeconds) to--;
      return { title: clean((c as { title?: unknown }).title, 80) || "A moment from the episode", from, to };
    })
    .filter((c): c is { title: string; from: number; to: number } => !!c)
    .slice(0, PODCAST_LIMITS.clips);
  const title = clean(ep.title, PODCAST_LIMITS.epTitle) || clean(task, 70) || "Episode 1";
  return {
    show: { title: clean(show.title, PODCAST_LIMITS.showTitle) || title, about: clean(show.about, PODCAST_LIMITS.about), category: cat },
    episode: { title, idea: clean(ep.idea, 300), description: clean(ep.description, PODCAST_LIMITS.description) },
    segments: segs,
    lines,
    notes: typeof j.notes === "string" ? j.notes.trim().slice(0, PODCAST_LIMITS.notes) : "",
    clips,
    cover: { prompt: clean((j.cover as { prompt?: unknown } | undefined)?.prompt, 1200) },
  };
}

/** The script as Markdown (for the result and the kit). */
export function scriptMarkdown(p: PodcastPlan): string {
  const starts = new Map(p.segments.map((s) => [s.from, s.title]));
  const out: string[] = [];
  p.lines.forEach((l, i) => {
    const seg = starts.get(i);
    if (seg) out.push(`\n### ${seg}\n`);
    out.push(`**${l.who === "nina" ? "Nina" : "Max"}:** ${l.text}`);
  });
  return out.join("\n").trim();
}

// ---- the audio -------------------------------------------------------------------------------------

const BITRATES: Record<number, number[]> = {
  // MPEG-1 Layer III
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  // MPEG-2 and 2.5 Layer III
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** How long an MP3 is, from its frame headers (Layer III, any MPEG version, CBR or VBR); 0 when it isn't one. */
export function mp3Seconds(b: Uint8Array): number {
  let i = 0;
  // an ID3v2 tag in front
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  let secs = 0, frames = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) {
      i++;
      continue;
    }
    const ver = (b[i + 1] >> 3) & 3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
    const layer = (b[i + 1] >> 1) & 3; // 1 = Layer III
    const br = BITRATES[ver === 3 ? 1 : 2][(b[i + 2] >> 4) & 15];
    const sr = RATES[ver]?.[(b[i + 2] >> 2) & 3];
    if (ver === 1 || layer !== 1 || !br || !sr) {
      i++;
      continue;
    }
    const pad = (b[i + 2] >> 1) & 1;
    const samples = ver === 3 ? 1152 : 576;
    const len = Math.floor(((samples / 8) * br * 1000) / sr) + pad;
    if (len < 4) break;
    secs += samples / sr;
    frames++;
    i += len;
  }
  return frames ? secs : 0;
}

/** Where each line starts and where each part starts, given the intro, the gap between lines and each line's length. */
export function timeline(introSecs: number, gapSecs: number, lineSecs: number[], segments: { title: string; from: number }[]): { starts: number[]; chapters: Chapter[]; end: number } {
  const starts: number[] = [];
  let t = introSecs;
  lineSecs.forEach((s, i) => {
    if (i > 0) t += gapSecs;
    starts.push(Math.round(t * 1000) / 1000);
    t += s;
  });
  const chapters: Chapter[] = [];
  for (const s of segments) {
    if (s.from >= starts.length) continue;
    const at = s.from === 0 ? 0 : Math.max(0, starts[s.from] - 0.2);
    if (chapters.length && at <= chapters[chapters.length - 1].t) continue;
    chapters.push({ t: Math.round(at * 10) / 10, title: s.title });
  }
  return { starts, chapters, end: t };
}

/** 754 → "12:34", 3754 → "1:02:34". */
export function clock(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

// ---- the feed --------------------------------------------------------------------------------------

export const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const htmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Show notes Markdown → plain, safe HTML (paragraphs, lists, bold, and http(s) links only). */
export function notesHtml(md: string): string {
  const inline = (t: string) =>
    htmlEscape(t)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)"]+)\)/g, '<a href="$2">$1</a>');
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (/^[-*]\s+/.test(line)) {
      list.push(line.replace(/^[-*]\s+/, ""));
      continue;
    }
    flush();
    if (!line) continue;
    const h = line.match(/^#{1,6}\s+(.*)$/);
    out.push(h ? `<p><b>${inline(h[1])}</b></p>` : `<p>${inline(line)}</p>`);
  }
  flush();
  return out.join("");
}

export interface FeedShow {
  id: string;
  title: string;
  about: string;
  author: string;
  email: string;
  category: string;
  hasCover: boolean;
  updatedAt: number;
}
export interface FeedEpisode {
  n: number;
  title: string;
  description: string;
  notes: string;
  seconds: number;
  bytes: number;
  createdAt: number;
}

/** The show's RSS feed (with the iTunes and Podcasting 2.0 tags Apple Podcasts and Spotify read). */
export function rssXml(origin: string, show: FeedShow, episodes: FeedEpisode[]): string {
  const base = `${origin}/pod/${show.id}`;
  const author = show.author || show.title;
  const about = show.about || `${show.title}, made at AgentFloor's Podcast Studio.`;
  const items = [...episodes]
    .sort((a, b) => b.n - a.n)
    .map((e) => {
      const desc = e.description || e.title;
      return `    <item>
      <title>${xmlEscape(e.title)}</title>
      <description>${xmlEscape(desc)}</description>
      <content:encoded><![CDATA[${(notesHtml(e.notes || desc) + `<p>Made with AgentFloor's Podcast Studio: <a href="${origin}">${origin.replace(/^https?:\/\//, "")}</a></p>`).replace(/]]>/g, "]]&gt;")}]]></content:encoded>
      <link>${base}/${e.n}</link>
      <guid isPermaLink="false">agentfloor-${show.id}-${e.n}</guid>
      <pubDate>${new Date(e.createdAt * 1000).toUTCString()}</pubDate>
      <enclosure url="${base}/${e.n}.mp3" length="${e.bytes}" type="audio/mpeg"/>
      <itunes:duration>${Math.round(e.seconds)}</itunes:duration>
      <itunes:episode>${e.n}</itunes:episode>
      <itunes:episodeType>full</itunes:episodeType>
      <itunes:explicit>false</itunes:explicit>
      <podcast:chapters url="${base}/${e.n}/chapters.json" type="application/json+chapters"/>
      <podcast:transcript url="${base}/${e.n}/transcript.txt" type="text/plain"/>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${xmlEscape(show.title)}</title>
    <link>${base}</link>
    <atom:link href="${base}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${xmlEscape(about)}</description>
    <language>en</language>
    <lastBuildDate>${new Date(show.updatedAt * 1000).toUTCString()}</lastBuildDate>
    <generator>AgentFloor Podcast Studio</generator>
    <itunes:author>${xmlEscape(author)}</itunes:author>
    <itunes:summary>${xmlEscape(about)}</itunes:summary>
    <itunes:type>episodic</itunes:type>
    <itunes:explicit>false</itunes:explicit>
    <itunes:category text="${xmlEscape(show.category)}"/>
${show.hasCover ? `    <itunes:image href="${base}/cover.jpg"/>\n    <image><url>${base}/cover.jpg</url><title>${xmlEscape(show.title)}</title><link>${base}</link></image>\n` : ""}${show.email ? `    <itunes:owner><itunes:name>${xmlEscape(author)}</itunes:name><itunes:email>${xmlEscape(show.email)}</itunes:email></itunes:owner>\n` : ""}${items}
  </channel>
</rss>
`;
}

/** Podcasting 2.0 chapters JSON for one episode. */
export const chaptersJson = (chapters: Chapter[]) => JSON.stringify({ version: "1.2.0", chapters: chapters.map((c) => ({ startTime: c.t, title: c.title })) });

/** What a podcast result keeps (in the visitor's browser). */
export interface PodcastKit {
  plan: PodcastPlan;
  /** the show this episode is on (its key lives with the saved shows, never here) */
  show: { id?: string; title: string; about: string; category: PodcastCategory; isNew: boolean };
  /** each recorded line's length in seconds */
  secs: number[];
  /** once it's up */
  published?: Omit<PodcastPublishRes, "key">;
  /** Bea's painted cover before it's up (cleared once the show has it) */
  cover?: { dataUrl: string; sig?: string };
  /** why there's no painted cover, if there isn't one */
  coverNote?: string;
}

/** A cover for a show that has none yet (or a new one): one the office painted, with its signature. */
export const podcastCoverSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{10}$/),
  key: z.string().regex(/^[A-Za-z0-9]{24}$/),
  cover: z.object({ dataUrl: z.string().max(PODCAST_LIMITS.coverChars), sig: z.string().regex(/^[a-f0-9]{64}$/) }),
});

/** The result's Markdown: where to listen, the chapters, the show notes and the script. */
export function podcastMarkdown(kit: PodcastKit): string {
  const p = kit.plan, pub = kit.published;
  const listen = pub
    ? `**Listen:** [the episode page](${pub.page}) · [the MP3](${pub.audio}) · [the show](${pub.show})\n\n**RSS feed** (for Apple Podcasts, Spotify or any podcast app): ${pub.feed}\n\n**Length:** ${clock(pub.seconds)}`
    : "*Not published yet.*";
  const chapters = pub?.chapters.length ? `## Chapters\n\n${pub.chapters.map((c) => `- ${clock(c.t)} ${c.title}`).join("\n")}\n\n` : "";
  return `# ${p.episode.title}

*From “${p.show.title}”. Made by Podcast Studio on floor 5: Quinn (the plan), Jude (the script), Nina and Max (the voices), Wren (the audio) and Bea (the cover). Nina and Max are AI voices; check the facts before you share it.*

${listen}

${p.episode.idea ? `**The one idea:** ${p.episode.idea}\n\n` : ""}${chapters}## Show notes

${p.episode.description}

${p.notes}

## Script

${scriptMarkdown(p)}
`;
}
