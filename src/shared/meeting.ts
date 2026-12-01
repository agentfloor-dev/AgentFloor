// Meetings: transcripts, minutes templates and minutes — shared by browser and worker.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { HolderTier } from "./holder";

export const MEETING_LIMITS = {
  /** for everyone; verified $AGFL holders get longer (meetingMaxSeconds) */
  maxSeconds: 15 * 60,
  /** per maxSeconds of recording; longer meetings get proportionally more (meetingUploadBytes) */
  maxUploadBytes: 25 * 1024 * 1024,
  /** the largest upload any meeting may send (Workers take up to 100 MB per request) */
  maxUploadBytesCap: 75 * 1024 * 1024,
  transcriptChars: 120_000,
  minutesChars: 30_000,
  sections: 20,
} as const;

export interface Segment {
  speaker: number;
  start: number;
  end: number;
  text: string;
}

export interface Transcript {
  segments: Segment[];
  language: string | null;
  duration: number;
  provider: "deepgram" | "openrouter" | "demo";
}

export type SectionFormat = "paragraph" | "list" | "table" | "string";

export const templateSectionSchema = z.object({
  title: z.string().trim().min(1).max(80),
  instruction: z.string().max(400).default(""),
  format: z.enum(["paragraph", "list", "table", "string"]).default("paragraph"),
  columns: z.array(z.string().max(40)).max(8).optional(),
});

export const templateSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(200).default(""),
  sections: z.array(templateSectionSchema).min(1).max(MEETING_LIMITS.sections),
});

export type TemplateSection = z.infer<typeof templateSectionSchema>;
export interface MinutesTemplate extends z.infer<typeof templateSchema> {
  builtIn?: boolean;
  /** A Word file is stored for this template (browser IndexedDB). */
  docx?: "tagged" | "styled";
}

const ACTION_COLUMNS = ["Owner", "Task", "Due", "Quote", "Time"];

export const BUILT_IN_TEMPLATES: MinutesTemplate[] = [
  {
    id: "standard",
    name: "Standard",
    description: "Summary, decisions and action items for everyday meetings.",
    builtIn: true,
    sections: [
      { title: "Summary", instruction: "A short executive summary of the meeting in one paragraph.", format: "paragraph" },
      { title: "Key Decisions", instruction: "Every decision that was actually agreed.", format: "list" },
      { title: "Action Items", instruction: "Every task with owner, due date, a short verbatim quote and the time it was said.", format: "table", columns: ACTION_COLUMNS },
      { title: "Discussion Highlights", instruction: "Main topics, arguments and insights.", format: "list" },
      { title: "Open Questions", instruction: "Things left undecided or to discuss next time.", format: "list" },
    ],
  },
  {
    id: "formal",
    name: "Formal / Official",
    description: "Official minutes with agenda, discussion, decisions and signatures.",
    builtIn: true,
    sections: [
      { title: "Meeting Details", instruction: "Meeting title, date, place (if mentioned) and who chaired it.", format: "list" },
      { title: "Attendees", instruction: "Everyone who took part.", format: "list" },
      { title: "Agenda", instruction: "Agenda items, from the provided agenda or as discussed.", format: "list" },
      { title: "Discussion", instruction: "A neutral, formal account of the discussion per agenda item.", format: "paragraph" },
      { title: "Resolutions / Decisions", instruction: "Formal decisions, numbered.", format: "list" },
      { title: "Follow-up Actions", instruction: "Every task with responsible person and deadline.", format: "table", columns: ACTION_COLUMNS },
      { title: "Approval", instruction: "Leave signature lines: 'Chair: ____________' and 'Minute taker: ____________'.", format: "string" },
    ],
  },
  {
    id: "standup",
    name: "Daily Standup",
    description: "Per person: yesterday, today, blockers.",
    builtIn: true,
    sections: [
      { title: "Updates per Person", instruction: "A table with each person's yesterday, today and blockers.", format: "table", columns: ["Person", "Yesterday", "Today", "Blockers"] },
      { title: "Blockers to Resolve", instruction: "Blockers that need help, and who will help.", format: "list" },
      { title: "Action Items", instruction: "Follow-up tasks.", format: "table", columns: ACTION_COLUMNS },
    ],
  },
  {
    id: "client",
    name: "Client Meeting",
    description: "Client needs, agreements and next steps.",
    builtIn: true,
    sections: [
      { title: "Client & Context", instruction: "Who the client is and the purpose of the meeting.", format: "paragraph" },
      { title: "Client Needs", instruction: "Requirements, goals and pain points the client mentioned.", format: "list" },
      { title: "Agreements", instruction: "What was agreed (scope, price, timeline) — only if stated.", format: "list" },
      { title: "Concerns & Risks", instruction: "Objections, concerns or risks raised.", format: "list" },
      { title: "Next Steps", instruction: "Every follow-up with owner and date.", format: "table", columns: ACTION_COLUMNS },
    ],
  },
  {
    id: "retro",
    name: "Retrospective",
    description: "What went well, what didn't, what to improve.",
    builtIn: true,
    sections: [
      { title: "What Went Well", instruction: "Positive points raised.", format: "list" },
      { title: "What Didn't Go Well", instruction: "Problems and frustrations raised.", format: "list" },
      { title: "Improvements", instruction: "Concrete improvements agreed for next time.", format: "list" },
      { title: "Action Items", instruction: "Every task with owner and due date.", format: "table", columns: ACTION_COLUMNS },
    ],
  },
  {
    id: "brainstorm",
    name: "Brainstorming",
    description: "All ideas, the chosen ones and follow-ups.",
    builtIn: true,
    sections: [
      { title: "Goal", instruction: "What the brainstorm was trying to solve.", format: "paragraph" },
      { title: "Ideas Raised", instruction: "Every idea mentioned, with who raised it.", format: "list" },
      { title: "Selected Ideas", instruction: "Ideas the group chose to pursue and why.", format: "list" },
      { title: "Follow-ups", instruction: "Tasks to move the selected ideas forward.", format: "table", columns: ACTION_COLUMNS },
    ],
  },
];

// ---------------------------------------------------------------------------------------------
// Minutes (what Grace produces)

export const actionItemSchema = z.object({
  owner: z.string().max(120).catch(""),
  task: z.string().max(600).catch(""),
  due: z.string().max(80).catch("Not set"),
  quote: z.string().max(400).catch(""),
  time: z.string().max(12).catch(""),
  aiCanHelp: z.boolean().catch(false),
  aiTask: z.string().max(800).catch(""),
});

export const minutesSchema = z.object({
  title: z.string().max(200).catch("Meeting minutes"),
  language: z.string().max(40).catch(""),
  summary: z.string().max(4000).catch(""),
  decisions: z.array(z.string().max(600)).max(50).catch([]),
  actionItems: z.array(actionItemSchema).max(60).catch([]),
  openQuestions: z.array(z.string().max(600)).max(50).catch([]),
  sections: z
    .array(z.object({ title: z.string().max(120), content: z.string().max(12000) }))
    .max(MEETING_LIMITS.sections)
    .catch([]),
});

export type ActionItem = z.infer<typeof actionItemSchema>;
export type Minutes = z.infer<typeof minutesSchema>;

export interface MeetingInfo {
  title: string;
  date: string;
  attendees: string;
  agenda: string;
}

export const meetingInfoSchema = z.object({
  title: z.string().max(200).default(""),
  date: z.string().max(40).default(""),
  attendees: z.string().max(1000).default(""),
  agenda: z.string().max(3000).default(""),
});

// ---------------------------------------------------------------------------------------------
// API

export const meetingStartSchema = z.object({ visitorId: visitorIdSchema });

export const suggestNamesSchema = z.object({
  token: z.string().min(10).max(300),
  transcript: z.string().min(1).max(MEETING_LIMITS.transcriptChars),
  attendees: z.string().max(1000).default(""),
});

export const minutesReqSchema = z.object({
  token: z.string().min(10).max(300),
  transcript: z.string().min(1).max(MEETING_LIMITS.transcriptChars),
  info: meetingInfoSchema,
  template: templateSchema,
  language: z.string().max(40).default(""),
});

export const followUpEmailSchema = z.object({
  token: z.string().min(10).max(300),
  minutes: z.string().min(1).max(MEETING_LIMITS.minutesChars),
  info: meetingInfoSchema,
});

export interface MeetingStartRes {
  token: string;
  /** the longest recording this meeting may have, decided by the server */
  maxMinutes: number;
}

export interface TranscribeRes {
  transcript: Transcript;
}

export interface MinutesRes {
  minutes: Minutes;
  reviewed: boolean;
  mode: "normal" | "fallback" | "demo";
}

// ---------------------------------------------------------------------------------------------
// Helpers

/** Longest meeting per holder tier, in minutes: everyone 15, Holder 30, Supporter 45. */
export const MEETING_MINUTES: Record<HolderTier, number> = { 0: 15, 1: 30, 2: 45 };

/** Longest recording (seconds) for a holder tier. Anything unknown counts as no tier. */
export function meetingMaxSeconds(tier: number): number {
  const t: HolderTier = tier === 2 ? 2 : tier === 1 ? 1 : 0;
  return MEETING_MINUTES[t] * 60;
}

/** Upload size allowed for a recording of up to `maxSeconds`: 25 MB per 15 minutes, at most 75 MB. */
export function meetingUploadBytes(maxSeconds: number): number {
  const s = Math.max(MEETING_LIMITS.maxSeconds, Number.isFinite(maxSeconds) ? maxSeconds : 0);
  return Math.min(MEETING_LIMITS.maxUploadBytesCap, Math.round((MEETING_LIMITS.maxUploadBytes * s) / MEETING_LIMITS.maxSeconds));
}

/** The client's limit from the quota info (server-decided), kept within the known tiers. */
export function meetingSecondsFrom(minutes: number | undefined): number {
  const m = Number.isFinite(minutes) ? (minutes as number) : MEETING_MINUTES[0];
  return Math.min(MEETING_MINUTES[2], Math.max(MEETING_MINUTES[0], Math.round(m))) * 60;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
}

export function speakerName(names: Record<number, string>, speaker: number): string {
  return names[speaker]?.trim() || `Speaker ${speaker + 1}`;
}

/** "[mm:ss] Name: text" lines — the transcript format the models read. */
export function transcriptText(t: Transcript, names: Record<number, string>): string {
  return t.segments.map((s) => `[${clock(s.start)}] ${speakerName(names, s.speaker)}: ${s.text}`).join("\n");
}

/** Merge consecutive segments from the same speaker separated by short gaps. */
export function mergeSegments(segments: Segment[], maxGap = 2): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    const text = s.text.trim();
    if (!text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.speaker === s.speaker && s.start - prev.end <= maxGap) {
      prev.end = s.end;
      prev.text = `${prev.text} ${text}`;
    } else out.push({ ...s, text });
  }
  return out;
}

/** Group word-level output (with speaker per word) into segments. */
export function wordsToSegments(words: { word: string; start: number; end: number; speaker?: number | null }[]): Segment[] {
  const segs: Segment[] = [];
  for (const w of words) {
    const speaker = typeof w.speaker === "number" ? w.speaker : 0;
    const prev = segs[segs.length - 1];
    if (prev && prev.speaker === speaker && w.start - prev.end < 1.5) {
      prev.text += ` ${w.word}`;
      prev.end = w.end;
    } else segs.push({ speaker, start: w.start, end: w.end, text: w.word });
  }
  return segs;
}

/** Parse a pasted outline ("# Heading", "Heading:", "1. Heading", "- Heading") into sections. */
export function parseTextTemplate(text: string): TemplateSection[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sections: TemplateSection[] = [];
  const headingRe = /^(?:#{1,6}\s+|\d+[.)]\s+|[-*•]\s+)?(.+?)\s*:?\s*$/;
  for (const line of lines) {
    const isHeading =
      /^#{1,6}\s+/.test(line) ||
      /^\d+[.)]\s+\S/.test(line) ||
      (/^[-*•]\s+\S/.test(line) && line.length <= 60) ||
      (/:\s*$/.test(line) && line.length <= 60) ||
      (line.length <= 40 && !/[.!?]$/.test(line) && sections.length === 0);
    const prev = sections[sections.length - 1];
    if (isHeading || !prev) {
      const m = line.match(headingRe);
      const title = (m?.[1] ?? line).replace(/[*_`]/g, "").slice(0, 80);
      const lower = title.toLowerCase();
      const format: SectionFormat = /action|task|tugas|tindak|follow|next step/.test(lower)
        ? "table"
        : /decision|keputusan|point|poin|list|daftar|attendee|peserta|agenda/.test(lower)
          ? "list"
          : "paragraph";
      sections.push({ title, instruction: "", format, columns: format === "table" ? ACTION_COLUMNS : undefined });
    } else {
      prev.instruction = `${prev.instruction} ${line}`.trim().slice(0, 400);
    }
  }
  return sections.slice(0, MEETING_LIMITS.sections);
}
