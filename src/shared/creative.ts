// Creative Studio (floor 2): five people turn one idea into a video kit, one section each. The script
// becomes a caption file (.srt) and the storyboard a spreadsheet; Valentina's thumbnail brief goes to Pablo.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const CREATIVE_LIMITS = { steps: 9, ttlSeconds: 3 * 3600, maxBrief: 45_000, maxSection: 14_000 } as const;

export const CREATIVE_ROLES = ["concept", "script", "storyboard", "thumbnail", "audio"] as const;
export type CreativeRole = (typeof CREATIVE_ROLES)[number];

/** Who writes each section, in order, and its heading in the kit. */
export const CREATIVE_SECTIONS: { role: CreativeRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "concept", who: "dante", title: "Concept and hook", status: ["Finding the hook…", "Picking the format…", "Shaping the story…"] },
  { role: "script", who: "hazel", title: "Script", status: ["Writing the script…", "Timing every line…", "Cutting it down…"] },
  { role: "storyboard", who: "soren", title: "Storyboard", status: ["Sketching the storyboard…", "Planning the shots…", "Choosing transitions…"] },
  { role: "thumbnail", who: "valentina", title: "Thumbnail and cover", status: ["Sketching thumbnails…", "Picking the title words…", "Writing Pablo's brief…"] },
  { role: "audio", who: "kwame", title: "Podcast and audio", status: ["Setting the levels…", "Picking the music…", "Writing the cold open…"] },
];

export const creativeStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000) });
export const creativeStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  /** the sections written so far */
  brief: z.string().max(CREATIVE_LIMITS.maxBrief).default(""),
});

export interface CreativeStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---------------------------------------------------------------------------------------------
// Turning sections into files

/** Every Markdown table in a section, as rows. */
export function tables(md: string): { columns: string[]; rows: string[][] }[] {
  const lines = md.split("\n");
  const out: { columns: string[]; rows: string[][] }[] = [];
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/\*\*/g, "").replace(/<br\s*\/?>/gi, " "));
  for (let i = 0; i < lines.length - 1; i++) {
    if (!/^\s*\|.*\|\s*$/.test(lines[i]) || !/^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) continue;
    const columns = cells(lines[i]);
    const rows: string[][] = [];
    let j = i + 2;
    for (; j < lines.length && /^\s*\|.*\|\s*$/.test(lines[j]); j++) rows.push(cells(lines[j]));
    if (rows.length) out.push({ columns, rows });
    i = j;
  }
  return out;
}

/** "0:03", "00:00:03", "3s", "0:03.5" → seconds (or null). */
export function toSeconds(s: string): number | null {
  const t = s.trim().replace(/s(ec)?$/i, "");
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(t);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

const stamp = (sec: number) => {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
};

export interface Cue {
  /** start and end, in seconds */
  a: number;
  b: number;
  /** the spoken words */
  text: string;
  /** what the script shows on screen at that moment (may be empty) */
  onScreen: string;
}

/** "(music only)", "(SFX: a match strikes)", "—": stage directions, not words to say */
const SILENT = /^\(?(none|silence|music only|—)\)?$|^\(.*\)$|^\[.*\]$/is;

/**
 * The timed lines of a script: its table's "Time" column ("0:00–0:03" or a start time), the spoken
 * words (a "Voice-over", "Dialogue", "Line", "Narration" or "Caption" column) and "On screen" if there
 * is one. Lines without words (music only) are left out. Empty if the script has no timed table.
 */
export function scriptCues(md: string): Cue[] {
  for (const t of tables(md)) {
    const cols = t.columns.map((c) => c.toLowerCase());
    const ti = cols.findIndex((c) => /^(time|timing|timecode|when)\b/.test(c));
    const wi = cols.findIndex((c) => /(voice|dialog|line|narrat|spoken|caption|says|script)/.test(c));
    const oi = cols.findIndex((c) => /(on.?screen|visual|text on|shows?)/.test(c));
    if (ti < 0 || wi < 0) continue;
    const raw: { a: number; b: number | null; text: string; onScreen: string }[] = [];
    for (const r of t.rows) {
      const [aS, bS] = (r[ti] ?? "").split(/\s*[–—-]\s*|\s+to\s+/i);
      const a = toSeconds(aS ?? "");
      const b = bS ? toSeconds(bS) : null;
      const text = (r[wi] ?? "").replace(/^["“”']+|["“”']+$/g, "").replace(/\s+/g, " ").trim();
      if (a == null || !text || /^[-–—]+$/.test(text) || SILENT.test(text)) continue;
      raw.push({ a, b, text, onScreen: oi >= 0 ? (r[oi] ?? "").replace(/^["“”']+|["“”']+$/g, "").trim() : "" });
    }
    if (!raw.length) continue;
    return raw.map((c, i) => ({
      ...c,
      b: c.b != null && c.b > c.a ? c.b : raw[i + 1] && raw[i + 1].a > c.a ? raw[i + 1].a : c.a + Math.max(2, Math.min(6, c.text.split(" ").length / 2.6)),
    }));
  }
  return [];
}

/** A caption file (.srt) from the script's timed table, or null if it has none. */
export function scriptToSrt(md: string): string | null {
  const cues = scriptCues(md);
  if (!cues.length) return null;
  return cues.map((c, i) => `${i + 1}\n${stamp(c.a)} --> ${stamp(c.b)}\n${c.text}\n`).join("\n");
}

/** The line Valentina writes for Pablo ("Image brief: …"), or null. */
export function imageBrief(md: string): string | null {
  const m = /^\s*(?:\*\*)?image brief(?:\*\*)?\s*[:：]\s*(.+)$/im.exec(md);
  const b = m?.[1]?.replace(/\*\*/g, "").trim();
  return b && b.length > 15 ? b.slice(0, 1200) : null;
}

// ---------------------------------------------------------------------------------------------
// The studio's media: what each section hands to the browser

/** Dante's hook test: each hook with its scores, and the winner. */
export interface HookTest {
  columns: string[];
  hooks: { hook: string; scores: number[]; total: number }[];
  winner: number;
}

/** The hook test table in Dante's concept (a table with a "Hook" column and number scores). */
export function hookTest(md: string): HookTest | null {
  for (const t of tables(md)) {
    const hi = t.columns.findIndex((c) => /hook/i.test(c));
    if (hi < 0 || t.rows.length < 2) continue;
    const scoreCols = t.columns.map((c, i) => ({ c, i })).filter(({ c, i }) => i !== hi && !/total|score$/i.test(c) && t.rows.every((r) => /^\d(?:\.\d)?(?:\s*\/\s*5)?$/.test((r[i] ?? "").trim())));
    if (!scoreCols.length) continue;
    const hooks = t.rows.map((r) => {
      const scores = scoreCols.map(({ i }) => Number.parseFloat(r[i]));
      return { hook: (r[hi] ?? "").replace(/^["“”']+|["“”']+$/g, "").trim(), scores, total: scores.reduce((a, b) => a + b, 0) };
    });
    const max = Math.max(...hooks.map((h) => h.total));
    const top = hooks.map((h, i) => (h.total === max ? i : -1)).filter((i) => i >= 0);
    // on a tie, Dante's "Winner:" line decides
    const named = /winner(?:\*\*)?\s*[:：]\s*(.+)$/im.exec(md)?.[1]?.toLowerCase() ?? "";
    const pick = top.find((i) => {
      const words = hooks[i].hook.toLowerCase().replace(/^\d+[.)]\s*/, "").split(/\W+/).filter((w) => w.length > 3);
      return words.length > 0 && words.filter((w) => named.includes(w)).length >= Math.ceil(words.length / 2);
    });
    return { columns: scoreCols.map(({ c }) => c), hooks, winner: pick ?? top[0] };
  }
  return null;
}

/** Valentina's title words for her three concepts ("Title text: A | B | C"), recommended first. */
export function thumbTitles(md: string): string[] {
  const m = /^\s*(?:\*\*)?title text(?:s)?(?:\*\*)?\s*[:：]\s*(.+)$/im.exec(md);
  if (!m) return [];
  return m[1]
    .replace(/\*\*/g, "")
    .split("|")
    .map((x) => x.replace(/^["“”'\s]+|["“”'\s]+$/g, "").trim())
    .filter((x) => x.length > 0 && x.length <= 40)
    .slice(0, 3);
}

/** Soren's brief for Pablo's frame sheet ("Frames brief: …"), or null. */
export function framesBrief(md: string): string | null {
  const m = /^\s*(?:\*\*)?frames brief(?:\*\*)?\s*[:：]\s*(.+)$/im.exec(md);
  const b = m?.[1]?.replace(/\*\*/g, "").trim();
  return b && b.length > 15 ? b.slice(0, 1200) : null;
}

/** The shots of Soren's storyboard, timed. */
export function storyboardShots(md: string): { a: number; b: number; shot: string; onScreen: string }[] {
  for (const t of tables(md)) {
    const cols = t.columns.map((c) => c.toLowerCase());
    const ti = cols.findIndex((c) => /^(time|timing|timecode)\b/.test(c));
    const si = cols.findIndex((c) => /^shot\b/.test(c));
    const oi = cols.findIndex((c) => /on.?screen/.test(c));
    if (ti < 0 || si < 0) continue;
    const raw = t.rows
      .map((r) => {
        const [aS, bS] = (r[ti] ?? "").split(/\s*[–—-]\s*|\s+to\s+/i);
        return { a: toSeconds(aS ?? ""), b: bS ? toSeconds(bS) : null, shot: r[si] ?? "", onScreen: oi >= 0 ? (r[oi] ?? "").replace(/^["“”']+|["“”']+$/g, "").trim() : "" };
      })
      .filter((x): x is { a: number; b: number | null; shot: string; onScreen: string } => x.a != null);
    if (!raw.length) continue;
    return raw.map((x, i) => ({ ...x, b: x.b != null && x.b > x.a ? x.b : raw[i + 1] && raw[i + 1].a > x.a ? raw[i + 1].a : x.a + 3 }));
  }
  return [];
}

/** Kwame's two-voice cold open: a table with a speaker column and a line column. */
export function coldOpen(md: string): { speaker: string; text: string }[] {
  for (const t of tables(md)) {
    const cols = t.columns.map((c) => c.toLowerCase());
    const vi = cols.findIndex((c) => /^(voice|speaker|who|host)\b/.test(c));
    const li = cols.findIndex((c) => /^(line|says|words|dialog)/.test(c));
    if (vi < 0 || li < 0) continue;
    const lines = t.rows
      .map((r) => ({ speaker: (r[vi] ?? "").trim(), text: (r[li] ?? "").replace(/^["“”']+|["“”']+$/g, "").replace(/\s+/g, " ").trim() }))
      .filter((l) => l.speaker && l.text && !SILENT.test(l.text) && !/^\(.*\)$/.test(l.text));
    if (lines.length >= 2 && new Set(lines.map((l) => l.speaker.toLowerCase())).size >= 2) return lines.slice(0, 16);
  }
  return [];
}

/** The video's shape from Dante's concept: vertical for Reels, TikTok and Shorts, else 16:9. */
export function aspectOf(conceptMd: string): "9:16" | "16:9" | "1:1" {
  if (/\b9\s*[:x×]\s*16\b|vertical|reels?\b|tiktok|shorts\b|stories\b/i.test(conceptMd)) return "9:16";
  if (/\b1\s*[:x×]\s*1\b|square/i.test(conceptMd)) return "1:1";
  return "16:9";
}

/** Voices for voice-overs (Deepgram Aura-2, English). */
export const VOICEOVER_VOICES = [
  { id: "thalia", label: "Thalia: clear and bright" },
  { id: "apollo", label: "Apollo: easy and warm" },
  { id: "luna", label: "Luna: friendly and young" },
  { id: "orion", label: "Orion: calm and steady" },
  { id: "iris", label: "Iris: soft and natural" },
  { id: "odysseus", label: "Odysseus: deep and smooth" },
] as const;
export type VoiceoverVoice = (typeof VOICEOVER_VOICES)[number]["id"];
const VOICE_IDS = VOICEOVER_VOICES.map((v) => v.id) as [VoiceoverVoice, ...VoiceoverVoice[]];

export const VOICEOVER_LIMITS = { lines: 30, lineChars: 400, totalChars: 2400 } as const;

export const creativeVoiceSchema = z
  .object({
    visitorId: visitorIdSchema,
    lines: z
      .array(z.object({ text: z.string().trim().min(1).max(VOICEOVER_LIMITS.lineChars), voice: z.enum(VOICE_IDS) }))
      .min(1)
      .max(VOICEOVER_LIMITS.lines),
  })
  .refine((b) => b.lines.reduce((n, l) => n + l.text.length, 0) <= VOICEOVER_LIMITS.totalChars, { message: "The script is too long to read in one go." });

export interface CreativeVoiceRes {
  /** one MP3 per line, base64, in order */
  clips: string[];
}

/** Changing one section of a kit (a team task: the token comes from /api/task/start). */
export const creativeRedoSchema = z.object({
  token: z.string().min(10).max(300),
  role: z.enum(CREATIVE_ROLES),
  task: z.string().trim().min(3).max(4000),
  /** the other sections, for consistency */
  brief: z.string().max(CREATIVE_LIMITS.maxBrief).default(""),
  /** the section as it is now */
  current: z.string().min(1).max(CREATIVE_LIMITS.maxSection),
  change: z.string().trim().min(2).max(800),
});

/** A cut for another length or platform. */
export const CREATIVE_CUTS = [
  { id: "15", label: "15 seconds", change: "Cut the video to exactly 15 seconds for Reels, TikTok and Shorts (vertical 9:16): keep the hook and the call to action, drop or merge the rest." },
  { id: "30", label: "30 seconds", change: "Make the video exactly 30 seconds for Reels, TikTok and Shorts (vertical 9:16): keep the hook and the call to action." },
  { id: "60", label: "60 seconds", change: "Make the video exactly 60 seconds for YouTube Shorts and Reels (vertical 9:16): keep the hook, give the middle more room, keep the call to action." },
  { id: "yt", label: "YouTube (16:9, 60–90 s)", change: "Make a horizontal 16:9 YouTube version of 60 to 90 seconds: keep the hook, give each beat more room, end on the call to action." },
] as const;
