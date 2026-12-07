// People Desk (floor 4): six people do the hiring and people side of a small business. Julian writes the job
// post, Mira the interview kit and its scorecard, Talia the offer letter and the team handbook, Rowan the
// onboarding plan, Ansel the review forms and growth plan, Audrey the hire in one page.
//
// CV screening happens in two halves. The visitor's CVs are read here, in the browser, and the parts that say
// who someone is (name, email, phone, links, address, date of birth, photo) are taken out before any text
// leaves it: the team scores "Candidate A" against the scorecard, and the browser works out the weighted
// totals and keeps which file is which. "Ask HR" answers from the handbook the desk just wrote.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const PEOPLE_LIMITS = { steps: 14, ttlSeconds: 3 * 3600, maxBrief: 30_000, maxSection: 14_000, cvs: 12, cvChars: 5000, cvBatch: 4, criteria: 8 } as const;

export const PEOPLE_ROLES = ["job", "interview", "offer", "onboarding", "handbook", "reviews", "lead"] as const;
export type PeopleRole = (typeof PEOPLE_ROLES)[number];

export const PEOPLE_SECTIONS: { role: PeopleRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "job", who: "julian", title: "Job post", status: ["Working out what the role is for…", "Cutting the buzzwords…", "Picking where to post it…"] },
  { role: "interview", who: "mira", title: "Interview kit", status: ["Planning the stages…", "Writing what a good answer sounds like…", "Building the scorecard…"] },
  { role: "offer", who: "talia", title: "Offer letter", status: ["Drafting the offer…", "Keeping it plain…", "Marking what a lawyer should check…"] },
  { role: "onboarding", who: "rowan", title: "Onboarding", status: ["Planning before day one…", "Laying out week one…", "Setting 30/60/90 goals…"] },
  { role: "handbook", who: "talia", title: "Team handbook", status: ["Writing how we work…", "Time off and remote work…", "Reading it as a new hire…"] },
  { role: "reviews", who: "ansel", title: "Reviews and growth", status: ["Writing the self-review…", "Building the review form…", "Drafting the growth plan…"] },
  { role: "lead", who: "audrey", title: "The hire in one page", status: ["Reading everyone's work…", "Setting the timeline…", "Writing what to do this week…"] },
];

export const peopleStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(16_000).optional() });
export const peopleStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(16_000).optional(),
  brief: z.string().max(PEOPLE_LIMITS.maxBrief).default(""),
});
export const peopleScreenSchema = z.object({
  token: z.string().min(10).max(300),
  /** the role, from the job post (no candidate data) */
  role: z.string().trim().min(3).max(6000),
  criteria: z.array(z.object({ name: z.string().trim().min(2).max(80), weight: z.number().int().min(1).max(3) })).min(1).max(PEOPLE_LIMITS.criteria),
  /** CVs with names, contacts, links and dates of birth taken out in the browser */
  candidates: z.array(z.object({ id: z.string().regex(/^[A-Z]{1,2}$/), text: z.string().min(40).max(PEOPLE_LIMITS.cvChars) })).min(1).max(PEOPLE_LIMITS.cvBatch),
});
export const peopleAskSchema = z.object({
  visitorId: visitorIdSchema,
  question: z.string().trim().min(3).max(300),
  handbook: z.string().min(20).max(24_000),
});
export interface PeopleStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---- what the team writes ----------------------------------------------------------------------------------

export interface JobPost {
  title: string;
  location: string;
  type: string;
  summary: string;
  about: string;
  doing: string[];
  mustHave: string[];
  niceToHave: string[];
  offer: string[];
  pay: string;
  apply: string;
  channels: { name: string; why: string }[];
}
export interface ScoreCriterion {
  criterion: string;
  weight: number; // 1–3
  poor: string;
  good: string;
  great: string;
}
export interface InterviewKit {
  stages: { name: string; minutes: number; who: string; questions: { q: string; lookFor: string }[] }[];
  scorecard: ScoreCriterion[];
}
export interface OfferLetter {
  subject: string;
  body: string;
  lawyerNotes: string[];
}
export interface Onboarding {
  before: string[];
  week: { day: number; title: string; items: string[] }[];
  plan: { phase: string; goals: string[] }[];
  buddy: string;
}
export interface Reviews {
  scale: string[];
  selfReview: string[];
  managerForm: { area: string; question: string }[];
  oneOnOne: string[];
  growth: string[];
}
export interface Candidate {
  /** "A", "B", …: all the team ever sees of who this is */
  id: string;
  /** the file it came from (kept in the browser) */
  file: string;
  /** the CV as the team saw it */
  text: string;
  /** how many bits of personal detail were taken out */
  removed: number;
  /** the application on the job page it came from (only the owner sees which) */
  app?: number;
  scores?: Record<string, number>;
  total?: number;
  summary?: string;
  strengths?: string[];
  gaps?: string[];
  ask?: string[];
}
export interface PeopleKit {
  business: string;
  role: string;
  job: JobPost | null;
  interview: InterviewKit | null;
  offer: OfferLetter | null;
  onboarding: Onboarding | null;
  handbook: string;
  reviews: Reviews | null;
  sections: { role: PeopleRole; who: EmployeeId; title: string; markdown: string }[];
  candidates: Candidate[];
  // level 2 (shared/peopleplus.ts)
  jobPage?: import("./peopleplus").JobRec;
  panels?: import("./peopleplus").PanelRec[];
  /** what the owner filled into the offer letter's blanks */
  offerVals?: Record<string, string>;
  offerSigns?: import("./legalplus").SignRec[];
  welcome?: import("./peopleplus").WelcomeRec[];
}

/** The first JSON object in a reply (in a code fence or not). */
export function jsonOf(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  for (const s of [fenced, text]) {
    if (!s) continue;
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      const v = JSON.parse(s.slice(a, b + 1));
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* the next one */
    }
  }
  return null;
}
const str = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const line = (v: unknown, max = 400) => str(v, max).replace(/\s+/g, " ");
const list = (v: unknown, n = 12, max = 300) => (Array.isArray(v) ? v.map((x) => line(x, max)).filter(Boolean).slice(0, n) : []);
const objs = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, n) : []);
const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export function parseJob(text: string): JobPost | null {
  const j = jsonOf(text);
  if (!j || !line(j.title)) return null;
  return {
    title: line(j.title, 80),
    location: line(j.location, 80),
    type: line(j.type, 60),
    summary: line(j.summary, 400),
    about: str(j.about, 900),
    doing: list(j.doing, 8),
    mustHave: list(j.mustHave, 8),
    niceToHave: list(j.niceToHave, 6),
    offer: list(j.offer, 8),
    pay: line(j.pay, 120) || "[pay range]",
    apply: line(j.apply, 300),
    channels: objs(j.channels, 6).map((c) => ({ name: line(c.name, 60), why: line(c.why, 200) })).filter((c) => c.name),
  };
}

export function parseInterview(text: string): InterviewKit | null {
  const j = jsonOf(text);
  if (!j) return null;
  const stages = objs(j.stages, 5).map((s) => ({
    name: line(s.name, 60),
    minutes: clampInt(s.minutes, 10, 180, 45),
    who: line(s.who, 80),
    questions: objs(s.questions, 8).map((q) => ({ q: line(q.q, 300), lookFor: line(q.lookFor, 300) })).filter((q) => q.q),
  })).filter((s) => s.name && s.questions.length);
  const scorecard = objs(j.scorecard, PEOPLE_LIMITS.criteria).map((c) => ({
    criterion: line(c.criterion, 80),
    weight: clampInt(c.weight, 1, 3, 2),
    poor: line(c.poor, 200),
    good: line(c.good, 200),
    great: line(c.great, 200),
  })).filter((c) => c.criterion.length >= 2);
  if (!stages.length && !scorecard.length) return null;
  return { stages, scorecard };
}

export function parseOffer(text: string): OfferLetter | null {
  const j = jsonOf(text);
  if (!j || !str(j.body)) return null;
  return { subject: line(j.subject, 160), body: str(j.body, 6000), lawyerNotes: list(j.lawyerNotes, 8) };
}

export function parseOnboarding(text: string): Onboarding | null {
  const j = jsonOf(text);
  if (!j) return null;
  const week = objs(j.week, 5).map((d, i) => ({ day: clampInt(d.day, 1, 5, i + 1), title: line(d.title, 80), items: list(d.items, 8) })).filter((d) => d.items.length);
  const plan = objs(j.plan, 3).map((p) => ({ phase: line(p.phase, 30), goals: list(p.goals, 6) })).filter((p) => p.phase && p.goals.length);
  if (!week.length && !plan.length) return null;
  return { before: list(j.before, 10), week, plan, buddy: line(j.buddy, 400) };
}

export function parseReviews(text: string): Reviews | null {
  const j = jsonOf(text);
  if (!j) return null;
  const r = {
    scale: list(j.scale, 5, 80),
    selfReview: list(j.selfReview, 10),
    managerForm: objs(j.managerForm, 10).map((m) => ({ area: line(m.area, 60), question: line(m.question, 300) })).filter((m) => m.area && m.question),
    oneOnOne: list(j.oneOnOne, 10),
    growth: list(j.growth, 10),
  };
  if (!r.selfReview.length && !r.managerForm.length) return null;
  if (r.scale.length !== 5) r.scale = ["Not yet", "Getting there", "Solid", "Strong", "Outstanding"];
  return r;
}

// ---- Markdown -------------------------------------------------------------------------------------------------

const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");

export function jobMarkdown(j: JobPost): string {
  const meta = [j.location, j.type, j.pay].filter(Boolean).join(" · ");
  return [
    `### ${j.title}`,
    meta ? `*${meta}*` : "",
    j.summary,
    j.about ? `**About us**\n\n${j.about}` : "",
    j.doing.length ? `**What you'll do**\n\n${bullets(j.doing)}` : "",
    j.mustHave.length ? `**What you need**\n\n${bullets(j.mustHave)}` : "",
    j.niceToHave.length ? `**Nice to have**\n\n${bullets(j.niceToHave)}` : "",
    j.offer.length ? `**What we offer**\n\n${bullets(j.offer)}` : "",
    j.apply ? `**How to apply**\n\n${j.apply}` : "",
    j.channels.length ? `**Where to post it**\n\n${j.channels.map((c) => `- **${c.name}**: ${c.why}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

export function interviewMarkdown(k: InterviewKit): string {
  const stages = k.stages.map((s, i) => `### ${i + 1}. ${s.name} (${s.minutes} min${s.who ? `, ${s.who}` : ""})\n\n${s.questions.map((q, n) => `${n + 1}. **${q.q}**\n   *Listen for:* ${q.lookFor}`).join("\n")}`);
  const card = k.scorecard.length
    ? `### Scorecard\n\nScore each from 1 to 5, on its own, right after the interview.\n\n| Criterion | Weight | 1–2 | 3 | 5 |\n|---|---|---|---|---|\n${k.scorecard.map((c) => `| ${c.criterion} | ×${c.weight} | ${c.poor} | ${c.good} | ${c.great} |`).join("\n")}`
    : "";
  return [...stages, card].filter(Boolean).join("\n\n");
}

export function offerMarkdown(o: OfferLetter): string {
  return [o.subject ? `**Subject:** ${o.subject}` : "", o.body, o.lawyerNotes.length ? `**Before you send it, have a lawyer check:**\n\n${bullets(o.lawyerNotes)}` : ""].filter(Boolean).join("\n\n");
}

export function onboardingMarkdown(o: Onboarding): string {
  return [
    o.before.length ? `### Before day one\n\n${bullets(o.before)}` : "",
    o.week.length ? `### Week one\n\n${o.week.map((d) => `**Day ${d.day}${d.title ? `: ${d.title}` : ""}**\n\n${bullets(d.items)}`).join("\n\n")}` : "",
    o.plan.length ? `### 30 / 60 / 90 days\n\n${o.plan.map((p) => `**${p.phase}**\n\n${bullets(p.goals)}`).join("\n\n")}` : "",
    o.buddy ? `### The buddy\n\n${o.buddy}` : "",
  ].filter(Boolean).join("\n\n");
}

export function reviewsMarkdown(r: Reviews): string {
  return [
    `**Rating scale:** ${r.scale.map((s, i) => `${i + 1} ${s}`).join(" · ")}`,
    r.selfReview.length ? `### Self-review\n\n${r.selfReview.map((q, i) => `${i + 1}. ${q}`).join("\n")}` : "",
    r.managerForm.length ? `### Manager review\n\n| Area | Question | Rating (1–5) |\n|---|---|---|\n${r.managerForm.map((m) => `| ${m.area} | ${m.question} | |`).join("\n")}` : "",
    r.oneOnOne.length ? `### One-on-one agenda\n\n${bullets(r.oneOnOne)}` : "",
    r.growth.length ? `### Growth plan\n\n${bullets(r.growth)}` : "",
  ].filter(Boolean).join("\n\n");
}

// ---- the job page ------------------------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A one-file job page to put on the visitor's own site. */
export function jobPageHtml(j: JobPost, business: string): string {
  const ul = (xs: string[]) => (xs.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  const sec = (h: string, body: string) => (body ? `<section><h2>${esc(h)}</h2>${body}</section>` : "");
  const meta = [j.location, j.type, j.pay].filter(Boolean).map(esc).join(" · ");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(j.title)} at ${esc(business)}</title>
<style>
body{margin:0;font:17px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:#1f2937;background:#faf7f5}
main{max-width:720px;margin:0 auto;padding:56px 24px 80px}
.tag{display:inline-block;font:700 12px/1 ui-monospace,Menlo,monospace;letter-spacing:.12em;color:#9f1239;background:#ffe4e6;border-radius:999px;padding:7px 12px}
h1{font-size:40px;line-height:1.1;margin:16px 0 8px;letter-spacing:-.02em}
.meta{color:#64748b;font-weight:600;margin:0 0 24px}
.lead{font-size:20px;color:#334155}
h2{font-size:20px;margin:36px 0 8px}
ul{padding-left:22px}li{margin:4px 0}
.apply{margin-top:40px;background:#fff;border:1px solid #f1d5d9;border-radius:16px;padding:20px 24px}
footer{margin-top:48px;color:#94a3b8;font-size:13px}
</style></head><body><main>
<span class="tag">WE'RE HIRING</span>
<h1>${esc(j.title)}</h1>
<p class="meta">${esc(business)}${meta ? ` · ${meta}` : ""}</p>
<p class="lead">${esc(j.summary)}</p>
${sec("About us", j.about ? `<p>${esc(j.about)}</p>` : "")}
${sec("What you'll do", ul(j.doing))}
${sec("What you need", ul(j.mustHave))}
${sec("Nice to have", ul(j.niceToHave))}
${sec("What we offer", ul(j.offer))}
${j.apply ? `<div class="apply"><h2 style="margin-top:0">How to apply</h2><p>${esc(j.apply)}</p></div>` : ""}
<footer>We welcome applications from everyone and judge every application on the work.</footer>
</main></body></html>`;
}

// ---- CVs: personal details out, in the browser -------------------------------------------------------------

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
// links, and bare domains like "okafor.studio" (a personal site says who someone is)
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b(?:linkedin|github|behance|dribbble|twitter|x|instagram|facebook)\.com\/\S*|\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|io|co|me|dev|design|studio|art|app|site|online|xyz|page|work|works|portfolio)(?:\/[^\s,;)]*)?(?![\w.-])/gi;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const DOB = /\b(?:date of birth|d\.?o\.?b\.?|born( on)?|birthday)\b[^\n]*/gi;
const PERSONAL_LINE = /^\s*(?:address|home address|nationality|citizenship|marital status|gender|sex|age|religion|photo|passport|national id|ssn|social security)\b.*$/gim;
const AGE = /\b(?:age[d]?\s*:?\s*\d{2}|\d{2}\s*(?:years old|y\/o))\b/gi;
const NAME_LINE = /^(?:name\s*:\s*)?([A-ZÀ-Ý][\p{L}'’-]+(?:\s+[A-ZÀ-Ý][\p{L}'’.-]+){1,3})\s*$/u;

/** Take out what says who someone is: the name at the top (and wherever it comes back), emails, phone numbers,
 *  links, date of birth and age, and lines like an address or nationality. What's left is the work. */
export function redactCv(raw: string): { text: string; removed: number } {
  let removed = 0;
  const hit = (tag: string) => () => {
    removed++;
    return tag;
  };
  let t = raw.replace(/\r/g, "").replace(/--- Page \d+[^\n]*---\n?/g, "");
  // the name: the first short line of capitalized words (or "Name: …")
  const lines = t.split("\n");
  const first = lines.findIndex((l) => l.trim().length > 0);
  const names: string[] = [];
  for (const i of [first, first + 1]) {
    if (i < 0 || i >= lines.length) continue;
    const m = NAME_LINE.exec(lines[i].trim());
    if (m && !/\b(resume|curriculum|vitae|cv|profile|summary|experience)\b/i.test(m[1])) {
      names.push(...m[1].split(/\s+/).filter((w) => w.replace(/[^\p{L}]/gu, "").length >= 3));
      lines[i] = "[name]";
      removed++;
      break;
    }
  }
  t = lines.join("\n");
  const named = /^\s*name\s*:.*$/gim;
  t = t.replace(named, hit("[name]"));
  for (const n of [...new Set(names)]) t = t.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), hit("[name]"));
  t = t.replace(EMAIL, hit("[email]")).replace(URL_RE, hit("[link]")).replace(DOB, hit("[date of birth]")).replace(AGE, hit("[age]")).replace(PERSONAL_LINE, hit("[personal detail]"));
  // phone numbers: digit runs of 8+ that aren't a year range (2019–2023) or a date
  t = t.replace(PHONE, (m) => {
    const digits = m.replace(/\D/g, "");
    if (digits.length < 8 || /^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(m.trim()) || /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(m.trim())) return m;
    removed++;
    return "[phone]";
  });
  t = t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return { text: t.slice(0, PEOPLE_LIMITS.cvChars), removed };
}

/** "A" … "Z", then "AA" … */
export const candidateId = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));

export interface ScreenResult {
  id: string;
  scores: Record<string, number>;
  summary: string;
  strengths: string[];
  gaps: string[];
  ask: string[];
}
export function parseScreen(text: string, criteria: string[]): ScreenResult[] {
  const j = jsonOf(text);
  return objs(j?.candidates, PEOPLE_LIMITS.cvBatch * 2)
    .map((c) => {
      const raw = c.scores && typeof c.scores === "object" ? (c.scores as Record<string, unknown>) : {};
      const scores: Record<string, number> = {};
      for (const k of criteria) {
        const key = Object.keys(raw).find((x) => x.trim().toLowerCase() === k.toLowerCase());
        if (key != null) scores[k] = clampInt(raw[key], 1, 5, 3);
      }
      return { id: line(c.id, 3).toUpperCase(), scores, summary: line(c.summary, 300), strengths: list(c.strengths, 4, 200), gaps: list(c.gaps, 4, 200), ask: list(c.ask, 3, 240) };
    })
    .filter((c) => /^[A-Z]{1,2}$/.test(c.id) && Object.keys(c.scores).length);
}

/** The weighted score out of 100, worked out in code: each criterion 1–5 times its weight. Missing criteria count as 1. */
export function weightedScore(scores: Record<string, number>, card: { criterion: string; weight: number }[]): number {
  if (!card.length) return 0;
  let got = 0, max = 0;
  for (const c of card) {
    const s = scores[c.criterion] ?? 1;
    got += (s - 1) * c.weight;
    max += 4 * c.weight;
  }
  return max ? Math.round((got / max) * 100) : 0;
}

export function rankCandidates(cs: Candidate[]): Candidate[] {
  return [...cs].sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.id.localeCompare(b.id));
}

/** The scorecard used to screen when Mira's didn't come through. */
export function fallbackScorecard(job: JobPost | null): ScoreCriterion[] {
  const must = job?.mustHave.slice(0, 5) ?? [];
  const base = must.length ? must : ["Relevant experience", "Skills for the role", "Quality of past work", "Communication"];
  return base.map((m, i) => ({ criterion: m.slice(0, 80), weight: i < 2 ? 3 : 2, poor: "Little sign of it", good: "Clear sign of it", great: "Strong, repeated sign of it" }));
}

// ---- week one in a calendar -----------------------------------------------------------------------------------

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** Week one's days from a start date, skipping weekends. */
export function weekDates(start: string, days: number): string[] {
  const out: string[] = [];
  let t = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(t)) return out;
  while (out.length < days) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(isoDay(d));
    t += 86_400_000;
  }
  return out;
}
export function weekEvents(o: Onboarding, start: string, role: string): { date: string; title: string; description: string; uid: string }[] {
  const dates = weekDates(start, Math.max(1, ...o.week.map((d) => d.day)));
  const ev = o.week.map((d) => ({ date: dates[d.day - 1], title: `Day ${d.day}${d.title ? `: ${d.title}` : ""} (${role})`, description: d.items.map((x) => `- ${x}`).join("\n"), uid: `onboarding-${start}-d${d.day}` }));
  // the 30/60/90 check-ins
  const t0 = Date.parse(`${start}T00:00:00Z`);
  for (const [i, n] of [30, 60, 90].entries()) {
    const p = o.plan[i];
    if (!p || !Number.isFinite(t0)) continue;
    ev.push({ date: isoDay(new Date(t0 + n * 86_400_000)), title: `${n}-day check-in (${role})`, description: p.goals.map((x) => `- ${x}`).join("\n"), uid: `onboarding-${start}-c${n}` });
  }
  return ev.filter((e) => !!e.date);
}

/** "[candidate name]"-style placeholders filled in from the offer form; the rest stay for the visitor. */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(/\[([^\]\n]{2,40})\]/g, (m, k: string) => {
    const v = values[k.trim().toLowerCase()];
    return v && v.trim() ? v.trim() : m;
  });
}
export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\[([^\]\n]{2,40})\]/g)].map((m) => m[1].trim().toLowerCase()))].slice(0, 16);
}
