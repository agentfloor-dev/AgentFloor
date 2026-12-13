// Events Desk level 2: running the room on the night. Every RSVP gets a ticket with a QR code that the door scans;
// the venue's screen shows what's on now and next (worked out in the event's own time zone), the Wi-Fi and the
// question the room voted up; guests ask and vote from their phones; events can be a monthly series with the
// regulars who keep coming; and the recap is worked out in code from the real guest list, check-ins, feedback
// and questions. This file holds what browser and worker share: the QR as SVG, ticket codes, the clock at the
// venue, now/next, the next date in a monthly series, the recap and the regulars.
import qrcode from "qrcode-generator";
import { z } from "zod";
import type { AgendaItem, EventOwnerRes, FeedbackQ, Rsvp } from "./events";

export const LIVE_LIMITS = {
  /** questions on one event, and from one network an hour */
  questions: 300,
  questionsPerHour: 6,
  questionChars: 200,
  /** how often the live screen reloads itself, in seconds */
  screenRefresh: 20,
  wifiChars: 80,
  /** events in one series that the regulars are worked out over */
  seriesEvents: 24,
  topQuestions: 5,
} as const;

// ---- the QR code ----------------------------------------------------------------------------------------

/** A QR code as an inline SVG (one path, so it stays small); medium error correction, a quiet zone of 4. */
export function qrSvg(text: string, px = 220, fg = "#13203F", bg = "#FFFFFF"): string {
  const q = qrcode(0, "M");
  q.addData(text, "Byte");
  q.make();
  const n = q.getModuleCount(), m = 4, size = n + m * 2;
  let d = "";
  for (let r = 0; r < n; r++) {
    let run = 0;
    for (let c = 0; c <= n; c++) {
      const dark = c < n && q.isDark(r, c);
      if (dark) run++;
      if ((!dark || c === n) && run) {
        d += `M${c - run + m} ${r + m}h${run}v1h-${run}z`;
        run = 0;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${size}" height="${size}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
}

/** The modules of a QR code (true = dark), for drawing it on a canvas. */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, "M");
  q.addData(text, "Byte");
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

// ---- tickets --------------------------------------------------------------------------------------------

/** No 0/O, 1/I/L: easy to read out and type at the door. */
export const TICKET_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TICKET_LEN = 8;
export const ticketRe = new RegExp(`^[${TICKET_ALPHABET}]{${TICKET_LEN}}$`);

/** "K7P4QX2M" → "K7P4-QX2M" */
export const ticketShow = (t: string) => `${t.slice(0, 4)}-${t.slice(4)}`;

/** The ticket in what the door scanned or typed: a ticket link, or the code with or without its dash. */
export function ticketFrom(scanned: string): string | null {
  const s = (scanned || "").trim();
  const m = /[?&]t=([A-Za-z0-9-]+)/.exec(s);
  const raw = (m ? m[1] : s).toUpperCase().replace(/[\s-]/g, "");
  return ticketRe.test(raw) ? raw : null;
}

export const eventScanSchema = z.object({ id: z.string().regex(/^[a-z0-9]{10}$/), key: z.string().regex(/^[A-Za-z0-9]{24}$/), ticket: z.string().min(4).max(400) });
export type ScanResult =
  | { result: "in"; name: string; note: string; inside: number; going: number }
  | { result: "again"; name: string; at: number; inside: number; going: number }
  | { result: "waitlist"; name: string; inside: number; going: number }
  | { result: "unknown"; inside: number; going: number };

// ---- the clock at the venue -------------------------------------------------------------------------------

/** A real IANA time zone ("America/Chicago"), or "". */
export function cleanTz(tz: unknown): string {
  if (typeof tz !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz) || tz.length > 64) return "";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "";
  }
}

/** The date (YYYY-MM-DD) and the time (HH:MM) right now in a time zone (UTC when there's none). */
export function venueNow(tz: string, ms = Date.now()): { date: string; hm: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: cleanTz(tz) || "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hm: `${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}` };
}

const mins = (hm: string) => {
  const m = /^(\d{1,2})[:.](\d{2})/.exec((hm || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export interface NowNext {
  /** before: not the day yet; early: the day, before the first item; on: during; after: it's over */
  state: "nodate" | "before" | "early" | "on" | "after";
  now: AgendaItem | null;
  next: AgendaItem | null;
  /** minutes until the next item starts (or until the first, when early) */
  inMin: number | null;
  /** whole days until the event's day, when before */
  days: number | null;
  /** the agenda items that have a time, in order, with the one that's on marked */
  items: (AgendaItem & { on: boolean; past: boolean })[];
}

/** What's on now and next, from the agenda's times and the clock at the venue. */
export function nowNext(e: { date: string; start: string; end: string; agenda: AgendaItem[] }, at: { date: string; hm: string }): NowNext {
  const timed = e.agenda.map((a) => ({ a, m: mins(a.time) })).filter((x): x is { a: AgendaItem; m: number } => x.m != null).sort((x, y) => x.m - y.m);
  const t = mins(at.hm) ?? 0;
  const endM = mins(e.end) ?? (timed.length ? Math.min(24 * 60 - 1, timed[timed.length - 1].m + 60) : null);
  const items = (onIdx: number, pastTo: number) => timed.map((x, i) => ({ ...x.a, on: i === onIdx, past: i < pastTo }));
  if (!e.date) return { state: "nodate", now: null, next: timed[0]?.a ?? null, inMin: null, days: null, items: items(-1, 0) };
  const days = Math.round((Date.parse(`${e.date}T00:00:00Z`) - Date.parse(`${at.date}T00:00:00Z`)) / 86_400_000);
  if (days > 0) return { state: "before", now: null, next: timed[0]?.a ?? null, inMin: null, days, items: items(-1, 0) };
  if (days < 0 || (endM != null && t >= endM)) return { state: "after", now: null, next: null, inMin: null, days, items: items(-1, timed.length) };
  let i = -1;
  for (let k = 0; k < timed.length; k++) if (timed[k].m <= t) i = k;
  if (i < 0) {
    const first = timed[0];
    const startM = mins(e.start);
    const to = first ? first.m : startM;
    return { state: "early", now: null, next: first?.a ?? null, inMin: to != null ? to - t : null, days: 0, items: items(-1, 0) };
  }
  const nx = timed[i + 1];
  return { state: "on", now: timed[i].a, next: nx?.a ?? null, inMin: nx ? nx.m - t : endM != null ? endM - t : null, days: 0, items: items(i, i) };
}

/** "in 12 min", "in 1 h 5 min" */
export const inText = (m: number | null) => (m == null ? "" : m <= 0 ? "now" : m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

// ---- a monthly series -----------------------------------------------------------------------------------

/** The same weekday in the same week of the next month ("the 2nd Thursday"); the last one when that week is past
 *  the month's end (a 5th Friday becomes the last Friday). */
export function nextMonthly(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  const wd = d.getUTCDay(), nth = Math.ceil(d.getUTCDate() / 7);
  const y = d.getUTCFullYear() + (d.getUTCMonth() === 11 ? 1 : 0), mo = (d.getUTCMonth() + 1) % 12;
  const first = new Date(Date.UTC(y, mo, 1)).getUTCDay();
  let day = 1 + ((wd - first + 7) % 7) + (nth - 1) * 7;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  while (day > last) day -= 7;
  return `${y}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
/** "the 2nd Thursday of the month" */
export function monthlyRule(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const d = new Date(`${date}T12:00:00Z`);
  const nth = Math.ceil(d.getUTCDate() / 7);
  const wd = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()];
  return `the ${["1st", "2nd", "3rd", "4th", "last"][Math.min(4, nth - 1)]} ${wd} of the month`;
}

export interface SeriesEvent {
  id: string;
  name: string;
  date: string;
  going: number;
  checkedIn: number;
}
export interface SeriesGuest {
  name: string;
  email: string;
  /** ids of the events they said yes to, and of the ones they came to */
  rsvped: string[];
  came: string[];
}
export interface SeriesOwnerRes {
  series: { id: string; name: string; url: string } | null;
  events: SeriesEvent[];
  guests: SeriesGuest[];
}

/** Regulars: people who came (checked in) to two or more events in the series, most first; then people who said
 *  yes more than once. Worked out in code from the guest lists. */
export function regulars(guests: SeriesGuest[]): { came: SeriesGuest[]; rsvpedOften: SeriesGuest[] } {
  const came = guests.filter((g) => g.came.length >= 2).sort((a, b) => b.came.length - a.came.length || a.name.localeCompare(b.name));
  const rsvpedOften = guests.filter((g) => g.came.length < 2 && g.rsvped.length >= 2).sort((a, b) => b.rsvped.length - a.rsvped.length || a.name.localeCompare(b.name));
  return { came, rsvpedOften };
}

// ---- live Q&A -----------------------------------------------------------------------------------------------

export type QuestionState = "open" | "pinned" | "answered" | "hidden";
export interface Question {
  id: number;
  text: string;
  votes: number;
  state: QuestionState;
  at: number;
}
export const eventQuestionSchema = z.object({ id: z.string().regex(/^[a-z0-9]{10}$/), key: z.string().regex(/^[A-Za-z0-9]{24}$/), q: z.number().int().min(1), state: z.enum(["open", "pinned", "answered", "hidden"]) });

/** The questions the room sees: pinned first, then by votes, then oldest; hidden ones never. */
export function roomOrder(qs: Question[]): Question[] {
  const rank = (s: QuestionState) => (s === "pinned" ? 0 : s === "open" ? 1 : 2);
  return qs.filter((q) => q.state !== "hidden").sort((a, b) => rank(a.state) - rank(b.state) || b.votes - a.votes || a.at - b.at);
}
/** What the screen shows: the pinned question, else the most voted open one. */
export const onScreen = (qs: Question[]): Question | null => roomOrder(qs).find((q) => q.state === "pinned" || q.state === "open") ?? null;

// ---- the recap ----------------------------------------------------------------------------------------------

export interface Recap {
  going: number;
  waitlist: number;
  checkedIn: number;
  /** checked in ÷ going, as a whole percent (null with no one going) */
  showRate: number | null;
  noShows: number;
  views: number;
  /** RSVPs per day (YYYY-MM-DD, UTC), oldest first */
  byDay: { day: string; n: number }[];
  /** check-ins per quarter hour at the door ("18:45"), in the venue's time */
  arrivals: { at: string; n: number }[];
  responses: number;
  /** feedback answers ÷ people checked in (or going, when no one was checked in), whole percent */
  responseRate: number | null;
  ratings: { q: string; n: number; avg: number | null; dist: number[] }[];
  texts: { q: string; answers: string[] }[];
  questionsAsked: number;
  votes: number;
  top: Question[];
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

/** The recap, worked out in code from the real guest list, check-ins, feedback and questions. */
export function eventRecap(o: Pick<EventOwnerRes, "rsvps" | "feedback" | "questions" | "views"> & { qna?: Question[] }, tz = ""): Recap {
  const going = o.rsvps.filter((r) => r.status === "going");
  const inside = going.filter((r) => r.checkedIn);
  const days = new Map<string, number>();
  for (const r of o.rsvps) {
    const d = new Date(r.at * 1000).toISOString().slice(0, 10);
    days.set(d, (days.get(d) ?? 0) + 1);
  }
  const arr = new Map<string, number>();
  for (const r of inside) {
    const { hm } = venueNow(tz, r.checkedIn * 1000);
    const [h, m] = hm.split(":").map(Number);
    const slot = `${String(h).padStart(2, "0")}:${String(Math.floor(m / 15) * 15).padStart(2, "0")}`;
    arr.set(slot, (arr.get(slot) ?? 0) + 1);
  }
  const qs: FeedbackQ[] = o.questions;
  const ratings = qs.flatMap((q, i) => {
    if (q.kind !== "rating") return [];
    const nums = o.feedback.map((f) => Number(f.answers[i])).filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
    const dist = [1, 2, 3, 4, 5].map((k) => nums.filter((n) => n === k).length);
    return [{ q: q.q, n: nums.length, avg: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null, dist }];
  });
  const texts = qs.flatMap((q, i) => (q.kind === "text" ? [{ q: q.q, answers: o.feedback.map((f) => String(f.answers[i] ?? "").trim()).filter(Boolean) }] : []));
  const qna = (o.qna ?? []).filter((q) => q.state !== "hidden");
  const base = inside.length || going.length;
  return {
    going: going.length,
    waitlist: o.rsvps.filter((r) => r.status === "waitlist").length,
    checkedIn: inside.length,
    showRate: pct(inside.length, going.length),
    noShows: inside.length ? going.length - inside.length : 0,
    views: o.views,
    byDay: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, n]) => ({ day, n })),
    arrivals: [...arr].sort(([a], [b]) => a.localeCompare(b)).map(([at, n]) => ({ at, n })),
    responses: o.feedback.length,
    responseRate: pct(o.feedback.length, base),
    ratings,
    texts,
    questionsAsked: qna.length,
    votes: qna.reduce((t, q) => t + q.votes, 0),
    top: [...qna].sort((a, b) => b.votes - a.votes || a.at - b.at).slice(0, LIVE_LIMITS.topQuestions),
  };
}

/** The recap as Markdown: every number from eventRecap, then what guests wrote and asked, as they wrote it. */
export function recapMarkdown(name: string, when: string, r: Recap): string {
  const parts = [`# ${name}: the recap`, `*${when}. Worked out in code from the event's real guest list, check-ins, feedback and questions.*`];
  parts.push(
    `## Who came\n\n| Guests | Number |\n|---|---|\n| Said yes | ${r.going} |\n| On the waitlist | ${r.waitlist} |\n| Checked in at the door | ${r.checkedIn} |\n| Came, of those who said yes | ${r.showRate != null ? `${r.showRate}%` : "–"} |\n| Page views | ${r.views} |`,
  );
  if (r.ratings.length || r.responses) parts.push(`## What they thought (${r.responses} answers${r.responseRate != null ? `, ${r.responseRate}% of guests` : ""})\n\n${r.ratings.map((x) => `- **${/[?:.!]$/.test(x.q) ? x.q : `${x.q}:`}** ${x.avg != null ? `${x.avg} / 5` : "no answers"} (${x.n} answers; ${x.dist.map((n, i) => `${i + 1}★ ${n}`).join(", ")})`).join("\n")}`);
  for (const t of r.texts) if (t.answers.length) parts.push(`### ${t.q}\n\n${t.answers.slice(0, 30).map((a) => `- ${a}`).join("\n")}`);
  if (r.questionsAsked) parts.push(`## What the room asked (${r.questionsAsked} ${r.questionsAsked === 1 ? "question" : "questions"}, ${r.votes} ${r.votes === 1 ? "vote" : "votes"})\n\n${r.top.map((q) => `- ${q.text} (${q.votes} ${q.votes === 1 ? "vote" : "votes"})`).join("\n")}`);
  return parts.join("\n\n") + "\n";
}

/** The recap without anyone's name or email, one row per guest, for Data Desk. */
export function attendanceCsvRows(rsvps: Rsvp[], tz = ""): (string | number)[][] {
  return [["guest", "status", "rsvp_day", "checked_in", "arrived_at"], ...rsvps.map((r, i) => [`Guest ${i + 1}`, r.status, new Date(r.at * 1000).toISOString().slice(0, 10), r.checkedIn ? "yes" : "no", r.checkedIn ? venueNow(tz, r.checkedIn * 1000).hm : ""])];
}
