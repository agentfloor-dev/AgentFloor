// Two things on the front page, shared by browser and worker:
// - Today's task: one leader and one sample task a UTC day, done once by their desk and shown to everyone.
// - Ask any leader: a visitor asks a leader a question and gets a short answer. Answers that help others (judged
//   when written, and never ones with personal details) stay on that leader's world, ranked by "helpful" votes.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { LEADERS } from "./leaders";
import type { EmployeeId } from "./team";

/** Sample tasks for the day, three per leader: things one desk can answer well in one page. */
export const TODAY_TASKS: Record<string, [string, string, string]> = {
  jason: ["Write a one-page plan for opening a small bookshop café", "Plan a weekly team meeting that never runs over 20 minutes", "Turn a loose idea for a podcast into a plan for its first month"],
  ada: ["Plan the screens and main flow for a plant-watering reminder app", "Plan a simple app where a running club logs its weekly miles", "Write the store listing for a calm, ad-free sleep timer app"],
  marcus: ["Plan launch week for a small hot-sauce brand", "Write a Product Hunt kit for a tiny focus timer", "A two-week waitlist plan for a language-learning app"],
  owen: ["Write the first product page for a hand-poured candle", "A 30-day sales plan for a small online tea shop", "Write three welcome emails for a sock subscription"],
  dante: ["Write a six-shot storyboard for a 15-second coffee ad", "Three hooks for a short video about a neighbourhood bakery", "A one-week content plan for a new bike repair shop"],
  viktor: ["Explain gas fees to someone sending their first transaction", "A safety checklist before signing anything in a wallet", "A plain-words guide to reading a block explorer page"],
  nora: ["Design an agent that answers questions about a small gym's class times", "Write the instructions for an agent that drafts polite payment reminders", "Plan an agent that sorts customer emails into five folders"],
  milo: ["Design a one-button game about a snowball rolling downhill", "Plan the levels of a tiny puzzle game about turning mirrors", "Pitch a cosy fishing game you can finish in ten minutes"],
  iris: ["Help articles for the five most common questions at a yoga studio", "Calm reply templates for a late delivery", "A support plan for a two-person app team"],
  evelyn: ["A simple monthly budget for a freelance designer", "Explain cash flow, with a small café as the example", "Work out what to charge for a weekend photography workshop"],
  audrey: ["Write a job post for a part-time barista", "A first-week plan for a new remote support hire", "Five fair interview questions for a junior developer"],
  simone: ["A plain-words privacy note for a small newsletter", "A simple agreement for a freelance logo design job", "What to check in a small shop lease before signing"],
  quinn: ["Plan the first five episodes of a podcast for new gardeners", "Write a two-minute cold open for a podcast about running a corner shop", "Ten episode titles and hooks for a show about learning to cook"],
};

const DAY_MS = 86_400_000;
/** Today's leader and task: a new leader each UTC day, a new task each time their turn comes round. */
export function todayPick(day: string): { leader: EmployeeId; task: string } {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
  const L = LEADERS[((n % LEADERS.length) + LEADERS.length) % LEADERS.length];
  const tasks = TODAY_TASKS[L.id] ?? L.tries;
  return { leader: L.id, task: tasks[Math.floor(n / LEADERS.length) % tasks.length] };
}

export interface TodayRes {
  day: string;
  leader: EmployeeId;
  task: string;
  title?: string;
  markdown?: string;
  /** someone's visit is writing it right now: look again in a minute */
  writing?: boolean;
}

export const isLeaderId = (id: string) => LEADERS.some((l) => l.id === id);
const leaderIdSchema = z.string().refine(isLeaderId, "Unknown leader");

export const ASK_LIMITS = { question: 280, answerWords: 90, shown: 6, reportsToHide: 2 } as const;

export const askSchema = z.object({
  visitorId: visitorIdSchema,
  leader: leaderIdSchema,
  question: z.string().trim().min(5).max(ASK_LIMITS.question),
});
export type AskReq = z.infer<typeof askSchema>;
export interface AskRes {
  answer: string;
  /** set when the answer may be shown on the leader's world */
  id?: string;
  public: boolean;
  mode: string;
}
export interface AskItem {
  id: string;
  question: string;
  answer: string;
  helpful: number;
  at: number;
}
export interface AskListRes {
  asks: AskItem[];
}
export const askIdSchema = z.string().regex(/^[0-9a-f]{20}$/);
export const askVoteSchema = z.object({ kind: z.enum(["helpful", "report"]) });

/** A question that should never be shown publicly, whatever the model thinks: links, emails, handles, long numbers. */
export function looksPersonal(text: string): boolean {
  return /https?:\/\/|www\.|\S+@\S+\.\S+|(^|\s)@\w{2,}|\d[\d\s().-]{6,}\d/i.test(text);
}

// ---- the lobby: leaders talking to the one next to them ----------------------------------------------

/** One short exchange between two leaders who stand next to each other in the lobby (a, then b, then a). */
export interface BanterTalk {
  a: EmployeeId;
  b: EmployeeId;
  lines: { who: EmployeeId; text: string }[];
}
export interface BanterRes {
  day: string;
  talks: BanterTalk[];
}
export const BANTER_LIMITS = { lineChars: 90, linesPerTalk: 3 } as const;

/** Read the model's banter: only pairs of neighbours, only their own lines, short. */
export function parseBanter(text: string): BanterTalk[] {
  const m = /\[[\s\S]*\]/.exec(text);
  if (!m) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const ids = LEADERS.map((l) => l.id as string);
  const out: BanterTalk[] = [];
  for (const t of raw as { a?: unknown; b?: unknown; lines?: unknown }[]) {
    const a = String(t?.a ?? ""), b = String(t?.b ?? "");
    const ia = ids.indexOf(a), ib = ids.indexOf(b);
    if (ia < 0 || ib < 0 || ((ia + 1) % ids.length !== ib && (ib + 1) % ids.length !== ia)) continue;
    const lines = (Array.isArray(t.lines) ? t.lines : [])
      .map((l: { who?: unknown; text?: unknown }) => ({ who: String(l?.who ?? ""), text: String(l?.text ?? "").replace(/\s+/g, " ").trim() }))
      .filter((l: { who: string; text: string }) => (l.who === a || l.who === b) && l.text.length > 1 && l.text.length <= BANTER_LIMITS.lineChars && !looksPersonal(l.text))
      .slice(0, BANTER_LIMITS.linesPerTalk) as { who: EmployeeId; text: string }[];
    if (lines.length >= 2) out.push({ a: a as EmployeeId, b: b as EmployeeId, lines });
  }
  return out;
}

// ---- a leader on someone else's site ------------------------------------------------------------------

/** The Ask box other sites embed: no human check inside a frame, so tight daily caps instead. */
export const EMBED_LIMITS = { perIp: 5, perLeader: 300, global: 1200 } as const;
export const embedAskSchema = z.object({ question: z.string().trim().min(5).max(ASK_LIMITS.question) });
