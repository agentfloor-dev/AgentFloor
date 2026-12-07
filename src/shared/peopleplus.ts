// People Desk level 2: from writing the job post to the new hire's first week. A job page people really apply
// on (agentfloor.works/j/<id>, applications kept for the owner, read and stripped of names in the owner's
// browser before Julian screens them), panel scorecards (one private link per interviewer, each scores on
// their own, code puts them together and flags where they disagree), the offer signed online (Legal Desk's
// signing pages), a welcome page for the new hire (week one as a checklist they tick, Ask HR from the
// handbook), and the hiring pack ZIP.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { Onboarding } from "./people";

export const HIRE = {
  jobDays: 60,
  maxApps: 60,
  /** a CV file, at most (PDF, Word or text) */
  fileBytes: 500_000,
  appsPerNetDay: 8,
  appsGlobalDay: 300,
  questions: 3,
  answerChars: 600,
  panelDays: 60,
  maxInterviewers: 5,
  noteChars: 300,
  /** a criterion where the scores are this far apart is talked over before deciding */
  spreadFlag: 2,
  welcomeDays: 120,
  asksPerDay: 15,
  handbookChars: 24_000,
  reportsToHide: 3,
} as const;

export const hireIdSchema = z.string().regex(/^[0-9a-f]{16}$/);
export const hireKeySchema = z.string().regex(/^[0-9a-f]{24}$/);
export const hireOwnerSchema = z.object({ token: z.string().min(20).max(80) });
export const jobCloseSchema = hireOwnerSchema.extend({ closed: z.boolean().default(true) });

const line = (max: number, min = 0) => z.string().trim().min(min).max(max);
const lines = (n: number, max: number) => z.array(line(max)).max(n).default([]);

// ---- 1 the job page ---------------------------------------------------------------------------------------

export const jobSchema = z.object({
  title: line(80, 2),
  location: line(80).default(""),
  type: line(60).default(""),
  summary: line(400).default(""),
  about: line(900).default(""),
  doing: lines(8, 300),
  mustHave: lines(8, 300),
  niceToHave: lines(6, 300),
  offer: lines(8, 300),
  pay: line(120).default(""),
});
export const jobPublishSchema = z.object({
  visitorId: visitorIdSchema,
  business: line(80, 2),
  job: jobSchema,
  /** up to three short questions every applicant answers */
  questions: z.array(line(200, 3)).max(HIRE.questions).default([]),
});
export type JobPage = z.infer<typeof jobPublishSchema>["job"] & { business: string; questions: string[] };

export const applySchema = z.object({
  name: line(80, 2),
  email: z.string().trim().max(120).email("Check your email address."),
  link: z.string().trim().max(200).default(""),
  answers: z.array(z.string().trim().max(HIRE.answerChars)).max(HIRE.questions).default([]),
  consent: z.literal(true),
  file: z.object({ name: line(120, 1), data: z.string().max(Math.ceil((HIRE.fileBytes * 4) / 3) + 8) }),
  /** a field people don't see: bots fill it */
  website: z.string().max(200).default(""),
});
export const withdrawSchema = z.object({ key: hireKeySchema });

export type CvKind = "pdf" | "docx" | "txt";
/** What a file really is, from its first bytes (never its name). */
export function cvKind(bytes: Uint8Array): CvKind | null {
  if (bytes.length < 8) return null;
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf"; // %PDF
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return "docx"; // a zip (Word)
  // plain text: no NUL bytes, and it decodes as UTF-8
  if (bytes.subarray(0, 4000).includes(0)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, Math.min(bytes.length, 20_000)));
    return "txt";
  } catch {
    return null;
  }
}
export const cvExt = (k: CvKind) => (k === "docx" ? "docx" : k);

export interface AppMeta {
  n: number;
  name: string;
  email: string;
  link: string;
  answers: string[];
  file: string;
  kind: CvKind;
  size: number;
  at: number;
}
export interface JobTrack {
  online: boolean;
  closed: boolean;
  hidden: boolean;
  expiresAt: number;
  count: number;
  apps: AppMeta[];
}
export interface JobRec {
  id: string;
  token: string;
  url: string;
  publishedAt: number;
  title: string;
  /** applications already added to the CVs tab (by number) */
  imported: number[];
  track?: JobTrack;
}

// ---- 2 panel scorecards -------------------------------------------------------------------------------------

export const panelCriterionSchema = z.object({ criterion: line(80, 2), weight: z.number().int().min(1).max(3), poor: line(200).default(""), good: line(200).default(""), great: line(200).default("") });
export const panelDocSchema = z.object({
  business: line(80, 2),
  role: line(80, 2),
  /** "Candidate B": never the person's name */
  candidate: line(40, 1),
  stage: line(60).default(""),
  criteria: z.array(panelCriterionSchema).min(1).max(8),
  interviewers: z.array(z.object({ name: line(60, 1) })).min(1).max(HIRE.maxInterviewers),
});
export type PanelDoc = z.infer<typeof panelDocSchema>;
export const panelCreateSchema = z.object({ visitorId: visitorIdSchema, doc: panelDocSchema });
export const scoreSubmitSchema = z.object({
  key: hireKeySchema,
  scores: z.array(z.number().int().min(1).max(5)).min(1).max(8),
  notes: z.array(z.string().trim().max(HIRE.noteChars)).max(8).default([]),
  verdict: z.enum(["yes", "no", "unsure"]),
});
export interface PanelSubmission {
  idx: number;
  name: string;
  submittedAt: number | null;
  scores: number[] | null;
  notes: string[];
  verdict: "yes" | "no" | "unsure" | null;
}
export interface PanelRec {
  id: string;
  token: string;
  candidate: string;
  stage: string;
  createdAt: number;
  links: { name: string; url: string }[];
  /** the last status fetched (for the hiring pack) */
  doc?: PanelDoc;
  subs?: PanelSubmission[];
}

export interface CriterionSummary {
  criterion: string;
  weight: number;
  scores: number[];
  mean: number | null;
  min: number | null;
  max: number | null;
  spread: number;
  /** far apart: talk it over before deciding */
  flag: boolean;
}
export interface PanelSummary {
  rows: CriterionSummary[];
  submitted: number;
  of: number;
  /** out of 100, from the average on each criterion and its weight (like the CV score) */
  total: number | null;
  verdicts: { yes: number; no: number; unsure: number };
  flags: number;
}
const round1 = (n: number) => Math.round(n * 10) / 10;
/** The panel put together, in code: the average, lowest and highest score on each criterion, a flag where
 *  they're HIRE.spreadFlag or more apart, the weighted score out of 100 and how the hire/no-hire calls split. */
export function panelSummary(doc: Pick<PanelDoc, "criteria" | "interviewers">, subs: PanelSubmission[]): PanelSummary {
  const done = subs.filter((s) => s.submittedAt && s.scores?.length === doc.criteria.length);
  const rows = doc.criteria.map((c, i) => {
    const scores = done.map((s) => s.scores![i]);
    const min = scores.length ? Math.min(...scores) : null;
    const max = scores.length ? Math.max(...scores) : null;
    const spread = min == null || max == null ? 0 : max - min;
    return { criterion: c.criterion, weight: c.weight, scores, mean: scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : null, min, max, spread, flag: scores.length >= 2 && spread >= HIRE.spreadFlag };
  });
  let got = 0, max = 0;
  for (const r of rows) {
    if (r.mean == null) continue;
    got += (r.mean - 1) * r.weight;
    max += 4 * r.weight;
  }
  const verdicts = { yes: 0, no: 0, unsure: 0 };
  for (const s of done) if (s.verdict) verdicts[s.verdict]++;
  return { rows, submitted: done.length, of: doc.interviewers.length, total: done.length && max ? Math.round((got / max) * 100) : null, verdicts, flags: rows.filter((r) => r.flag).length };
}

// ---- 4 the welcome page -------------------------------------------------------------------------------------

export const welcomeDocSchema = z.object({
  business: line(80, 2),
  role: line(80, 2),
  /** the new hire's first name, as they like to be called */
  name: line(60, 1),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  manager: line(60).default(""),
  buddy: line(60).default(""),
  note: line(600).default(""),
  before: lines(10, 300),
  week: z.array(z.object({ day: z.number().int().min(1).max(5), title: line(80).default(""), items: lines(8, 300) })).max(5).default([]),
  plan: z.array(z.object({ phase: line(30, 1), goals: lines(6, 300) })).max(3).default([]),
  handbook: z.string().max(HIRE.handbookChars).default(""),
});
export type WelcomeDoc = z.infer<typeof welcomeDocSchema>;
export const welcomeCreateSchema = z.object({ visitorId: visitorIdSchema, doc: welcomeDocSchema });
export const welcomeCheckSchema = z.object({ key: hireKeySchema, item: z.string().regex(/^d[1-5]-\d{1,2}$/), done: z.boolean() });
export const welcomeAskSchema = z.object({ key: hireKeySchema, question: line(300, 3) });
export const welcomeSeenSchema = z.object({ key: hireKeySchema });

export interface WelcomeItem {
  id: string;
  group: string;
  text: string;
}
/** Every item on the new hire's checklist (week one, day by day), with an id the page and the owner agree on.
 *  "Before day one" is what the business gets ready, so the page shows it without boxes to tick. */
export function welcomeItems(d: Pick<WelcomeDoc, "week">): WelcomeItem[] {
  return d.week.flatMap((w) => w.items.map((t, i) => ({ id: `d${w.day}-${i}`, group: `Day ${w.day}${w.title ? `: ${w.title}` : ""}`, text: t })));
}
export function welcomeProgress(d: Pick<WelcomeDoc, "week">, checks: string[]): { done: number; of: number; pct: number } {
  const ids = new Set(welcomeItems(d).map((x) => x.id));
  const done = [...new Set(checks)].filter((c) => ids.has(c)).length;
  return { done, of: ids.size, pct: ids.size ? Math.round((done / ids.size) * 100) : 0 };
}
export interface WelcomeTrack {
  online: boolean;
  openedAt: number | null;
  checks: string[];
  expiresAt: number;
}
export interface WelcomeRec {
  id: string;
  token: string;
  url: string;
  name: string;
  createdAt: number;
  doc?: WelcomeDoc;
  track?: WelcomeTrack;
}

/** The welcome page from the kit: Rowan's plan, Talia's handbook and what the owner fills in. */
export function welcomeFromKit(o: Onboarding | null, handbook: string, f: { business: string; role: string; name: string; start: string; manager: string; buddy: string; note: string }): WelcomeDoc {
  return {
    ...f,
    before: (o?.before ?? []).slice(0, 10),
    week: (o?.week ?? []).slice(0, 5).map((w) => ({ day: w.day, title: w.title, items: w.items.slice(0, 8) })),
    plan: (o?.plan ?? []).slice(0, 3).map((p) => ({ phase: p.phase, goals: p.goals.slice(0, 6) })),
    handbook: handbook.slice(0, HIRE.handbookChars),
  };
}
