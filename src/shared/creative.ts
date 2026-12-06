// Creative Studio (floor 2): five people turn one idea into a video kit, one section each. The script
// becomes a caption file (.srt) and the storyboard a spreadsheet; Valentina's thumbnail brief goes to Pablo.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const CREATIVE_LIMITS = { steps: 10, ttlSeconds: 3 * 3600, maxBrief: 45_000, maxSection: 14_000 } as const;

export const CREATIVE_ROLES = ["concept", "script", "storyboard", "thumbnail", "audio", "shorts"] as const;
export type CreativeRole = (typeof CREATIVE_ROLES)[number];

/** Who writes each section, in order, and its heading in the kit. */
export const CREATIVE_SECTIONS: { role: CreativeRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "concept", who: "dante", title: "Concept and hook", status: ["Finding the hook…", "Picking the format…", "Shaping the story…"] },
  { role: "script", who: "hazel", title: "Script", status: ["Writing the script…", "Timing every line…", "Cutting it down…"] },
  { role: "storyboard", who: "soren", title: "Storyboard", status: ["Sketching the storyboard…", "Planning the shots…", "Choosing transitions…"] },
  { role: "thumbnail", who: "valentina", title: "Thumbnail and cover", status: ["Sketching thumbnails…", "Picking the title words…", "Writing Pablo's brief…"] },
  { role: "audio", who: "kwame", title: "Podcast and audio", status: ["Setting the levels…", "Picking the music…", "Writing the cold open…"] },
  { role: "shorts", who: "hazel", title: "Three Shorts", status: ["Picking three Shorts…", "Finding lines that stand alone…", "Writing the hooks…"] },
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

/** A caption file (.srt) from timed lines. */
export function cuesToSrt(cues: { a: number; b: number; text: string }[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(Math.max(0, c.a))} --> ${stamp(Math.max(0, c.b))}\n${c.text}\n`).join("\n");
}

/** A caption file (.srt) from the script's timed table, or null if it has none. */
export function scriptToSrt(md: string): string | null {
  const cues = scriptCues(md);
  return cues.length ? cuesToSrt(cues) : null;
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

export type CameraMove = "in" | "out" | "left" | "right" | "up" | "down" | "still";
export type Transition = "cut" | "fade" | "whip" | "zoom" | "flash";

export interface Shot {
  /** the shot's number in Soren's table */
  n: number;
  a: number;
  b: number;
  shot: string;
  onScreen: string;
  camera: CameraMove;
  /** how this shot hands over to the next */
  transition: Transition;
  /** Soren's words for the camera and the transition */
  cameraText: string;
  transitionText: string;
}

/** Soren's "Camera and motion" cell as a move the animatic can make. */
export function cameraMove(cell: string): CameraMove {
  const t = cell.toLowerCase();
  if (/static|locked|tripod|hold\b|still\b|no movement/.test(t)) return "still";
  if (/pull(?:s|ing)? (?:back|out)|zoom(?:s|ing)? out|dolly out|reveal|widen/.test(t)) return "out";
  if (/pan(?:s|ning)? left|slide(?:s)? left|track(?:s|ing)? left|move(?:s)? left/.test(t)) return "left";
  if (/pan(?:s|ning)? right|slide(?:s)? right|track(?:s|ing)? right|move(?:s)? right|truck/.test(t)) return "right";
  if (/tilt(?:s|ing)? up|crane up|pedestal up|rise|rising/.test(t)) return "up";
  if (/tilt(?:s|ing)? down|crane down|pedestal down|descend/.test(t)) return "down";
  if (/push|zoom|dolly|close|creep/.test(t)) return "in";
  if (/pan|track|follow/.test(t)) return "right";
  return "in";
}

/** Soren's "Transition" cell as a transition the animatic can make. */
export function transitionOf(cell: string): Transition {
  const t = cell.toLowerCase();
  if (/whip|swipe|slide|wipe|swish/.test(t)) return "whip";
  if (/dissolve|fade|cross|blend/.test(t)) return "fade";
  if (/zoom|punch|push/.test(t)) return "zoom";
  if (/flash|dip|glitch|strobe/.test(t)) return "flash";
  return "cut";
}

/** The shots of Soren's storyboard, timed, with the camera move and the transition out of each. */
export function storyboardShots(md: string): Shot[] {
  for (const t of tables(md)) {
    const cols = t.columns.map((c) => c.toLowerCase());
    const ti = cols.findIndex((c) => /^(time|timing|timecode)\b/.test(c));
    const si = cols.findIndex((c) => /^shot\b/.test(c));
    const oi = cols.findIndex((c) => /on.?screen/.test(c));
    const ni = cols.findIndex((c) => /^(#|no\.?|shot #|number)$/.test(c));
    const ci = cols.findIndex((c) => /camera|motion|movement/.test(c));
    const xi = cols.findIndex((c) => /transition/.test(c));
    if (ti < 0 || si < 0) continue;
    const raw = t.rows
      .map((r, k) => {
        const [aS, bS] = (r[ti] ?? "").split(/\s*[–—-]\s*|\s+to\s+/i);
        const n = ni >= 0 ? Number.parseInt((r[ni] ?? "").replace(/\D/g, ""), 10) : Number.NaN;
        return {
          n: Number.isFinite(n) && n > 0 ? n : k + 1,
          a: toSeconds(aS ?? ""),
          b: bS ? toSeconds(bS) : null,
          shot: r[si] ?? "",
          onScreen: oi >= 0 ? (r[oi] ?? "").replace(/^["“”']+|["“”']+$/g, "").trim() : "",
          camera: cameraMove(ci >= 0 ? (r[ci] ?? "") : ""),
          transition: transitionOf(xi >= 0 ? (r[xi] ?? "") : ""),
          cameraText: ci >= 0 ? (r[ci] ?? "").trim() : "",
          transitionText: xi >= 0 ? (r[xi] ?? "").trim() : "",
        };
      })
      .filter((x): x is Omit<Shot, "b"> & { b: number | null } => x.a != null);
    if (!raw.length) continue;
    return raw.map((x, i) => ({ ...x, b: x.b != null && x.b > x.a ? x.b : raw[i + 1] && raw[i + 1].a > x.a ? raw[i + 1].a : x.a + 3 }));
  }
  return [];
}

/**
 * Which of Pablo's six panels each shot shows. Soren's "Panels: 1, 2, 4, 5, 7, 8" line names the shot
 * each panel paints; a shot without its own panel shows the panel of the shot before it (or after, at
 * the start). Without the line, the panels are spread evenly over the shots.
 */
export function panelForShots(md: string, shots: Pick<Shot, "n">[], panels = 6): number[] {
  if (!shots.length) return [];
  const m = /^\s*(?:\*\*)?panels?(?:\*\*)?\s*[:：]\s*(.+)$/im.exec(md);
  const nums = m ? [...m[1].matchAll(/\d+/g)].map((x) => Number(x[0])).slice(0, panels) : [];
  const own = new Map<number, number>();
  nums.forEach((n, p) => {
    if (!own.has(n) && shots.some((s) => s.n === n)) own.set(n, p);
  });
  if (own.size < Math.min(3, shots.length)) return shots.map((_, i) => Math.min(panels - 1, Math.floor((i * panels) / shots.length)));
  const out: number[] = [];
  let last = -1;
  for (const s of shots) {
    if (own.has(s.n)) last = own.get(s.n)!;
    out.push(last);
  }
  const first = out.find((x) => x >= 0) ?? 0;
  return out.map((x) => (x < 0 ? first : x));
}

/** Valentina's picture briefs: the recommended one ("Image brief:"), then "Image brief 2:" and "Image brief 3:". */
export function imageBriefs(md: string): string[] {
  const out: string[] = [];
  const first = imageBrief(md);
  if (first) out.push(first);
  for (const n of [2, 3]) {
    const m = new RegExp(`^\\s*(?:\\*\\*)?image brief ${n}(?:\\*\\*)?\\s*[:：]\\s*(.+)$`, "im").exec(md);
    const b = m?.[1]?.replace(/\*\*/g, "").trim();
    if (b && b.length > 15) out.push(b.slice(0, 1200));
  }
  return out;
}

/** Kwame's music direction as a tempo and a mood (minor for dark, tense or serious; major otherwise). */
export function musicOf(audioMd: string | undefined): { bpm: number; minor: boolean } {
  const md = audioMd ?? "";
  const n = Number(/(\d{2,3})\s*(?:[-–]\s*\d{2,3}\s*)?bpm/i.exec(md)?.[1] ?? 96);
  const music = /music[^\n]*\n?[^\n]*/i.exec(md)?.[0] ?? md.slice(0, 600);
  return { bpm: Math.max(70, Math.min(150, Number.isFinite(n) ? n : 96)), minor: /\b(dark|tense|moody|sad|melanchol|suspense|serious|dramatic|myster|ominous|eerie|minor)/i.test(music) };
}

/** One of Hazel's Shorts: a stretch of her script's lines, word for word. */
export interface Short {
  /** start and end on the script's clock, in seconds */
  a: number;
  b: number;
  /** the script lines it uses (indexes into scriptCues) */
  first: number;
  last: number;
  hook: string;
  caption: string;
}

/**
 * Hazel's three Shorts from her table (| # | From | To | Hook on screen | Caption |), each snapped to
 * whole script lines. A Short whose times match no line is dropped, and so is a repeat.
 */
export function parseShorts(md: string, cues: Cue[]): Short[] {
  if (!cues.length) return [];
  for (const t of tables(md)) {
    const cols = t.columns.map((c) => c.toLowerCase());
    const fi = cols.findIndex((c) => /^(from|start|in)\b/.test(c));
    const ei = cols.findIndex((c) => /^(to|end|out)\b/.test(c));
    const ti = cols.findIndex((c) => /^(time|range|timing)\b/.test(c));
    const hi = cols.findIndex((c) => /hook|on.?screen|title/.test(c));
    const pi = cols.findIndex((c) => /caption|post/.test(c));
    if (hi < 0 || (ti < 0 && (fi < 0 || ei < 0))) continue;
    const out: Short[] = [];
    for (const r of t.rows) {
      let a: number | null, b: number | null;
      if (fi >= 0 && ei >= 0) [a, b] = [toSeconds(r[fi] ?? ""), toSeconds(r[ei] ?? "")];
      else {
        const [x, y] = (r[ti] ?? "").split(/\s*[–—-]\s*|\s+to\s+/i);
        [a, b] = [toSeconds(x ?? ""), y ? toSeconds(y) : null];
      }
      if (a == null || b == null || b <= a) continue;
      // the lines inside the range (a little slack), else the lines it overlaps most
      let idx = cues.map((c, i) => (c.a >= a! - 0.6 && c.b <= b! + 0.6 ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) idx = cues.map((c, i) => (Math.min(c.b, b!) - Math.max(c.a, a!) > (c.b - c.a) / 2 ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) continue;
      const first = idx[0], last = idx[idx.length - 1];
      if (out.some((s) => s.first === first && s.last === last)) continue;
      const clean = (x: string) => x.replace(/\*\*/g, "").replace(/^["“”'\s]+|["“”'\s]+$/g, "").trim();
      out.push({ a: cues[first].a, b: cues[last].b, first, last, hook: clean(r[hi] ?? "").slice(0, 60), caption: pi >= 0 ? clean(r[pi] ?? "").slice(0, 200) : "" });
      if (out.length === 3) break;
    }
    if (out.length) return out;
  }
  return [];
}

/**
 * Three Shorts picked by code when Hazel's section has none (kits made before she cut Shorts): the
 * opening, the middle and the ending, each about 15 seconds (or half the script if it's short).
 */
export function fallbackShorts(cues: Cue[]): Short[] {
  if (!cues.length) return [];
  const total = cues[cues.length - 1].b - cues[0].a;
  const want = Math.min(15, Math.max(4, total / 2));
  const grow = (start: number, dir: 1 | -1): [number, number] => {
    let i = start, j = start;
    while (cues[j].b - cues[i].a < want) {
      if (dir === 1 && j + 1 < cues.length) j++;
      else if (dir === -1 && i > 0) i--;
      else break;
    }
    return [i, j];
  };
  const picks = [grow(0, 1), grow(Math.floor(cues.length / 3), 1), grow(cues.length - 1, -1)];
  const out: Short[] = [];
  for (const [first, last] of picks) {
    if (out.some((x) => x.first === first && x.last === last)) continue;
    const words = cues[first].text.split(/\s+/).slice(0, 4).join(" ").replace(/[,.;:!?]+$/, "");
    out.push({ a: cues[first].a, b: cues[last].b, first, last, hook: words, caption: "" });
  }
  return out;
}

/** WCAG contrast ratio of two colours (r, g, b from 0 to 255): 1 to 21. */
export function contrastRatio(x: [number, number, number], y: [number, number, number]): number {
  const lum = ([r, g, b]: [number, number, number]) => {
    const f = (v: number) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const [l1, l2] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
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
