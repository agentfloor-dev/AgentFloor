// Events Desk (floor 5): a meetup, workshop, launch party or team day, planned and then run. Sloane and Remy write
// the plan (the date, the agenda, a run of show minute by minute, the checklist up to the day); Juno, Nico and Esme
// write what goes out (the event page, the invite and the reminder, the budget and who to book, the thank-you and
// the feedback questions). The event page goes up at /ev/<id> with a real RSVP form; the organizer checks people in
// at the door, prints name badges, and reads the feedback afterwards. This file holds the limits, the request
// shapes, the parsers, the budget worked out in code, the calendar file and the CSVs, shared by browser and worker.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const EVENTS_LIMITS = {
  steps: 4,
  ttlSeconds: 3 * 3600,
  taskChars: 1500,
  /** RSVPs on one event, and per network an hour */
  rsvps: 500,
  rsvpsPerHour: 10,
  feedback: 500,
  feedbackPerHour: 10,
  /** an event page stays up this long after the event's day (or after it's made, when it has no date) */
  keepDaysAfter: 30,
  keepDaysNoDate: 120,
  nameChars: 80,
  noteChars: 200,
  textChars: 600,
  agenda: 16,
  run: 30,
  checklist: 16,
  budget: 20,
  questions: 6,
} as const;

export interface AgendaItem {
  time: string;
  title: string;
  who: string;
}
export interface RunItem {
  time: string;
  what: string;
  who: string;
  note: string;
}
export interface CheckItem {
  when: string;
  what: string;
  who: string;
}
export interface EventPlan {
  name: string;
  tagline: string;
  goal: string;
  audience: string;
  format: string;
  /** YYYY-MM-DD, or "" when the visitor didn't say */
  date: string;
  /** HH:MM (24h), or "" */
  start: string;
  end: string;
  where: string;
  capacity: number | null;
  agenda: AgendaItem[];
  run: RunItem[];
  checklist: CheckItem[];
}
export interface BudgetItem {
  item: string;
  qty: number;
  each: number;
  note: string;
}
export interface FeedbackQ {
  q: string;
  kind: "rating" | "text";
}
export interface EventComms {
  page: { headline: string; about: string; details: string[]; faq: { q: string; a: string }[] };
  invite: { subject: string; body: string };
  reminder: { subject: string; body: string };
  thanks: { subject: string; body: string };
  currency: string;
  budget: BudgetItem[];
  suppliers: { what: string; ask: string[] }[];
  feedback: FeedbackQ[];
}

/** What a result keeps (in the visitor's browser); the event's key lives with the saved events, never here. */
export interface EventKit {
  plan: EventPlan;
  comms: EventComms | null;
  /** level 2 keeps the page as it went up, for the live screen, the series and the recap */
  published?: { id: string; url: string; page?: EventPage };
  /** a guest list from Data Desk (the best customers), kept in this browser: never sent to the team or the page */
  invitees?: { from: string; guests: { email: string; orders: number; last: string }[]; at: number };
}

export interface SavedEvent {
  id: string;
  key: string;
  name: string;
}

// ---- requests ------------------------------------------------------------------------------------

export const eventsStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(EVENTS_LIMITS.taskChars) });
export interface EventsStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}
export const eventsStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(EVENTS_LIMITS.taskChars),
  /** today, in the visitor's own calendar (YYYY-MM-DD), so "next Friday" lands on the right day */
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  brief: z.string().max(12_000).default(""),
  context: z.string().max(6000).optional(),
});

const day = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);
const hm = z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]);
const text = (n: number) => z.string().trim().max(n);

/** What goes on the public page (the organizer checks and edits it first). */
export const eventPageSchema = z.object({
  name: z.string().trim().min(2).max(EVENTS_LIMITS.nameChars),
  tagline: text(160).default(""),
  host: text(EVENTS_LIMITS.nameChars).default(""),
  date: day,
  start: hm,
  end: hm,
  where: text(200).default(""),
  capacity: z.number().int().min(1).max(EVENTS_LIMITS.rsvps).nullable().default(null),
  about: text(1500).default(""),
  details: z.array(text(200)).max(8).default([]),
  agenda: z.array(z.object({ time: text(12), title: text(120), who: text(60) })).max(EVENTS_LIMITS.agenda).default([]),
  faq: z.array(z.object({ q: text(160), a: text(400) })).max(6).default([]),
  feedback: z.array(z.object({ q: text(160), kind: z.enum(["rating", "text"]) })).max(EVENTS_LIMITS.questions).default([]),
  /** the venue's time zone (IANA, from the organizer's browser), so the live screen knows what's on now */
  tz: text(64).default(""),
  /** shown on the live screen only */
  wifi: text(80).default(""),
});
export type EventPage = z.infer<typeof eventPageSchema>;

const evId = z.string().regex(/^[a-z0-9]{10}$/);
const evKey = z.string().regex(/^[A-Za-z0-9]{24}$/);
/** Publishing the next event in a series: the key of an event already in it (or the one it starts from). */
export const eventPublishSchema = z.object({ visitorId: visitorIdSchema, event: eventPageSchema, series: z.object({ fromId: evId, fromKey: evKey }).optional() });
/** Changes from the organizer (the key proves it's theirs). */
export const eventUpdateSchema = z.object({ id: z.string().regex(/^[a-z0-9]{10}$/), key: z.string().regex(/^[A-Za-z0-9]{24}$/), event: eventPageSchema });
export const eventOwnerSchema = z.object({ id: z.string().regex(/^[a-z0-9]{10}$/), key: z.string().regex(/^[A-Za-z0-9]{24}$/) });
export const eventCheckinSchema = eventOwnerSchema.extend({ rsvp: z.number().int().min(1), in: z.boolean() });

export interface Rsvp {
  id: number;
  name: string;
  email: string;
  note: string;
  /** "going", or "waitlist" once the event is full */
  status: "going" | "waitlist";
  at: number;
  /** when they were checked in at the door (0: not yet) */
  checkedIn: number;
}
export interface FeedbackRow {
  at: number;
  answers: (number | string)[];
}
export interface EventOwnerRes {
  rsvps: Rsvp[];
  feedback: FeedbackRow[];
  questions: FeedbackQ[];
  views: number;
  /** level 2: the room's questions, the venue's time zone and the series the event is in */
  qna?: import("./eventslive").Question[];
  tz?: string;
  seriesId?: string | null;
}

// ---- the plan -------------------------------------------------------------------------------------

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const json = (text: string): Record<string, unknown> | null => {
  const m = text.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
};
const list = <T,>(v: unknown, max: number, f: (x: Record<string, unknown>) => T | null): T[] => (Array.isArray(v) ? v : []).map((x) => (x && typeof x === "object" ? f(x as Record<string, unknown>) : null)).filter((x): x is T => !!x).slice(0, max);
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const isHm = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const hmOf = (v: unknown) => {
  const s = clean(v, 8);
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const out = `${m[1].padStart(2, "0")}:${m[2]}`;
  return isHm(out) ? out : "";
};

/** Sloane and Remy's plan, checked and cut to the limits (null when there's nothing usable in it). */
export function parsePlan(text: string, task = ""): EventPlan | null {
  const j = json(text);
  if (!j) return null;
  const date = clean(j.date, 10);
  const cap = Math.floor(Number(j.capacity));
  const plan: EventPlan = {
    name: clean(j.name, EVENTS_LIMITS.nameChars) || clean(task, 60) || "Our event",
    tagline: clean(j.tagline, 160),
    goal: clean(j.goal, 300),
    audience: clean(j.audience, 200),
    format: clean(j.format, 120),
    date: isDay(date) ? date : "",
    start: hmOf(j.start),
    end: hmOf(j.end),
    where: clean(j.where, 200),
    capacity: Number.isFinite(cap) && cap > 0 ? Math.min(cap, EVENTS_LIMITS.rsvps) : null,
    agenda: list(j.agenda, EVENTS_LIMITS.agenda, (x) => (clean(x.title, 120) ? { time: clean(x.time, 12), title: clean(x.title, 120), who: clean(x.who, 60) } : null)),
    run: list(j.run, EVENTS_LIMITS.run, (x) => (clean(x.what, 160) ? { time: clean(x.time, 12), what: clean(x.what, 160), who: clean(x.who, 60), note: clean(x.note, 200) } : null)),
    checklist: list(j.checklist, EVENTS_LIMITS.checklist, (x) => (clean(x.what, 160) ? { when: clean(x.when, 40), what: clean(x.what, 160), who: clean(x.who, 60) } : null)),
  };
  return plan.agenda.length || plan.run.length ? plan : null;
}

/** Juno, Nico and Esme's part, checked and cut to the limits. */
export function parseComms(text: string): EventComms | null {
  const j = json(text);
  if (!j) return null;
  const mail = (v: unknown) => {
    const o = (v ?? {}) as Record<string, unknown>;
    return { subject: clean(o.subject, 140), body: typeof o.body === "string" ? o.body.trim().slice(0, 2000) : "" };
  };
  const page = (j.page ?? {}) as Record<string, unknown>;
  const cur = clean(j.currency, 3).toUpperCase();
  return {
    page: {
      headline: clean(page.headline, 160),
      about: typeof page.about === "string" ? page.about.trim().slice(0, 1500) : "",
      details: (Array.isArray(page.details) ? page.details : []).map((d) => clean(d, 200)).filter(Boolean).slice(0, 8),
      faq: list(page.faq, 6, (x) => (clean(x.q, 160) && clean(x.a, 400) ? { q: clean(x.q, 160), a: clean(x.a, 400) } : null)),
    },
    invite: mail(j.invite),
    reminder: mail(j.reminder),
    thanks: mail(j.thanks),
    currency: /^[A-Z]{3}$/.test(cur) ? cur : "USD",
    budget: list(j.budget, EVENTS_LIMITS.budget, (x) => {
      const qty = Number(x.qty), each = Number(x.each);
      return clean(x.item, 100) && Number.isFinite(qty) && Number.isFinite(each) && qty >= 0 && each >= 0 ? { item: clean(x.item, 100), qty: Math.round(qty * 100) / 100, each: Math.round(each * 100) / 100, note: clean(x.note, 160) } : null;
    }),
    suppliers: list(j.suppliers, 8, (x) => (clean(x.what, 80) ? { what: clean(x.what, 80), ask: (Array.isArray(x.ask) ? x.ask : []).map((a) => clean(a, 160)).filter(Boolean).slice(0, 5) } : null)),
    feedback: list(j.feedback, EVENTS_LIMITS.questions, (x) => (clean(x.q, 160) ? { q: clean(x.q, 160), kind: x.kind === "text" ? "text" : "rating" } : null)),
  };
}

/** The budget, worked out in code: each line, the total and the cost per guest. */
export function budgetTotals(items: BudgetItem[], guests: number | null): { rows: (BudgetItem & { line: number })[]; total: number; perGuest: number | null } {
  const rows = items.map((b) => ({ ...b, line: Math.round(b.qty * b.each * 100) / 100 }));
  const total = Math.round(rows.reduce((t, r) => t + r.line, 0) * 100) / 100;
  return { rows, total, perGuest: guests && guests > 0 ? Math.round((total / guests) * 100) / 100 : null };
}

export const money = (n: number, cur = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: cur, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${cur} ${n.toFixed(2)}`;
  }
};

/** "Fri 19 Dec 2026 · 18:00–21:00" (the date and times as the organizer wrote them, at the venue). */
export function whenText(e: { date: string; start: string; end: string }): string {
  if (!e.date) return "Date to be confirmed";
  // built by hand, so the browser and the worker write it the same way
  const d = new Date(`${e.date}T12:00:00Z`);
  const ds = `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return `${ds}${e.start ? ` · ${e.start}${e.end ? `–${e.end}` : ""}` : ""}`;
}

/** Whole days from `today` (YYYY-MM-DD) to the event's day: 0 on the day, negative after it. */
export function daysTo(date: string, today: string): number | null {
  if (!isDay(date) || !isDay(today)) return null;
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** The event as a calendar file: at its times when it has them (in the venue's local time), else all day. */
export function eventIcs(e: { id: string; name: string; date: string; start: string; end: string; where: string; url: string; about?: string }, stamp = new Date()): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const fold = (l: string) => {
    const out: string[] = [];
    for (let i = 0; i < l.length; i += i ? 73 : 74) out.push((i ? " " : "") + l.slice(i, i + (i ? 73 : 74)));
    return out.join("\r\n");
  };
  const ymd = e.date.replace(/-/g, "");
  const ts = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AgentFloor//Events Desk//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT", `UID:${e.id.replace(/[^\w-]/g, "")}@agentfloor.works`, `DTSTAMP:${ts}`];
  if (e.start) {
    // no end time (or one before the start): two hours, kept on the same day
    const h = Number(e.start.slice(0, 2));
    const endHm = e.end && e.end > e.start ? e.end : `${String(Math.min(23, h + 2)).padStart(2, "0")}:${e.start.slice(3)}`;
    lines.push(`DTSTART:${ymd}T${e.start.replace(":", "")}00`, `DTEND:${ymd}T${endHm.replace(":", "")}00`);
  } else {
    const next = new Date(Date.parse(`${e.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
    lines.push(`DTSTART;VALUE=DATE:${ymd}`, `DTEND;VALUE=DATE:${next}`);
  }
  lines.push(`SUMMARY:${esc(e.name)}`, ...(e.where ? [`LOCATION:${esc(e.where)}`] : []), `URL:${e.url}`, `DESCRIPTION:${esc(`${e.about ? `${e.about.slice(0, 300)}\n\n` : ""}${e.url}`)}`, "END:VEVENT", "END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  // a leading =, +, - or @ would run as a formula in a spreadsheet
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const csv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

/** The guest list for a spreadsheet or an email tool. */
export const rsvpCsv = (rows: Rsvp[]) => csv([["name", "email", "status", "note", "rsvp_at", "checked_in_at"], ...rows.map((r) => [r.name, r.email, r.status, r.note, new Date(r.at * 1000).toISOString(), r.checkedIn ? new Date(r.checkedIn * 1000).toISOString() : ""])]);

/** The plan as Markdown (for the result and the kit). */
export function eventMarkdown(kit: EventKit): string {
  const p = kit.plan, c = kit.comms;
  const parts: string[] = [`# ${p.name}`, `*Planned by Events Desk on floor 5: Sloane (the plan), Remy (the run of show), Juno (the page and the invites), Ivy (guests and check-in), Nico (the budget) and Esme (the follow-up).*`];
  if (kit.published) parts.push(`**Event page with RSVPs:** ${kit.published.url}  \n**Live screen for the venue:** ${kit.published.url}/live  \n**Questions from the room:** ${kit.published.url}/ask`);
  parts.push(`**When:** ${whenText(p)}${p.where ? `  \n**Where:** ${p.where}` : ""}${p.capacity ? `  \n**Places:** ${p.capacity}` : ""}`);
  if (p.goal) parts.push(`**What a guest should leave with:** ${p.goal}`);
  if (p.agenda.length) parts.push(`## Agenda\n\n| Time | What | Who |\n|---|---|---|\n${p.agenda.map((a) => `| ${a.time} | ${a.title} | ${a.who} |`).join("\n")}`);
  if (p.run.length) parts.push(`## Run of show\n\n| Time | What | Who | Note |\n|---|---|---|---|\n${p.run.map((r) => `| ${r.time} | ${r.what} | ${r.who} | ${r.note} |`).join("\n")}`);
  if (p.checklist.length) parts.push(`## Up to the day\n\n${p.checklist.map((x) => `- [ ] **${x.when}:** ${x.what}${x.who ? ` (${x.who})` : ""}`).join("\n")}`);
  if (c) {
    if (c.budget.length) {
      const b = budgetTotals(c.budget, p.capacity);
      parts.push(`## Budget\n\n| Item | Qty | Each | Line |\n|---|---|---|---|\n${b.rows.map((r) => `| ${r.item} | ${r.qty} | ${money(r.each, c.currency)} | ${money(r.line, c.currency)} |`).join("\n")}\n\n**Total:** ${money(b.total, c.currency)}${b.perGuest != null ? ` · **per guest:** ${money(b.perGuest, c.currency)}` : ""} *(worked out in code from the lines above)*`);
    }
    if (c.suppliers.length) parts.push(`## Who to book\n\n${c.suppliers.map((s) => `- **${s.what}:** ${s.ask.join("; ")}`).join("\n")}`);
    if (c.invite.body) parts.push(`## The invite\n\n**Subject:** ${c.invite.subject}\n\n${c.invite.body}`);
    if (c.reminder.body) parts.push(`## The reminder (the day before)\n\n**Subject:** ${c.reminder.subject}\n\n${c.reminder.body}`);
    if (c.thanks.body) parts.push(`## The thank-you (the day after)\n\n**Subject:** ${c.thanks.subject}\n\n${c.thanks.body}`);
  }
  return parts.join("\n\n") + "\n";
}
