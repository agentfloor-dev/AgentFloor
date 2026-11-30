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

/**
 * A caption file from the script's timed table: the "Time" column ("0:00–0:03" or a start time) and the
 * spoken words (a "Voice-over", "Dialogue", "Line", "Narration" or "Caption" column). Null if the
 * script has no timed table.
 */
export function scriptToSrt(md: string): string | null {
  for (const t of tables(md)) {
    const cols = t.columns.map((c) => c.toLowerCase());
    const ti = cols.findIndex((c) => /^(time|timing|timecode|when)\b/.test(c));
    const wi = cols.findIndex((c) => /(voice|dialog|line|narrat|spoken|caption|says|script)/.test(c));
    if (ti < 0 || wi < 0) continue;
    const cues: { a: number; b: number | null; text: string }[] = [];
    for (const r of t.rows) {
      const raw = r[ti] ?? "";
      const [aS, bS] = raw.split(/\s*[–—-]\s*|\s+to\s+/i);
      const a = toSeconds(aS ?? "");
      const b = bS ? toSeconds(bS) : null;
      const text = (r[wi] ?? "").replace(/^["“”']+|["“”']+$/g, "").replace(/\s+/g, " ").trim();
      if (a == null || !text || /^[-–—]+$/.test(text) || /^\(?(none|silence|music only|—)\)?$/i.test(text)) continue;
      cues.push({ a, b, text });
    }
    if (!cues.length) continue;
    return cues
      .map((c, i) => {
        const end = c.b != null && c.b > c.a ? c.b : cues[i + 1] && cues[i + 1].a > c.a ? cues[i + 1].a : c.a + Math.max(2, Math.min(6, c.text.split(" ").length / 2.6));
        return `${i + 1}\n${stamp(c.a)} --> ${stamp(end)}\n${c.text}\n`;
      })
      .join("\n");
  }
  return null;
}

/** The line Valentina writes for Pablo ("Image brief: …"), or null. */
export function imageBrief(md: string): string | null {
  const m = /^\s*(?:\*\*)?image brief(?:\*\*)?\s*[:：]\s*(.+)$/im.exec(md);
  const b = m?.[1]?.replace(/\*\*/g, "").trim();
  return b && b.length > 15 ? b.slice(0, 1200) : null;
}
