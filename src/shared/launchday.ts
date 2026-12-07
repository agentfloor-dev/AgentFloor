// Launch Studio level 2: from a launch kit to the launch itself. Pure, testable parts: the Product Hunt and
// Show HN kit with each site's limits and rules checked by code, Sienna's messaging pillars for the trailer
// and gallery, the launch-day board (an hour-by-hour plan built by code, in real time zones), the
// one-week report's numbers against Jonas's targets, and the waitlist's request shapes.
import { z } from "zod";
import { preorderConfigSchema, type PreorderConfig } from "./storefront";
import { tablesIn, type LaunchMetric } from "./launch";

// ---- Product Hunt and Show HN -------------------------------------------------------------------------

/** Product Hunt's own limits (name, tagline, description, topics) and gallery size; Show HN's title limit. */
export const PH_LIMITS = { name: 40, tagline: 60, description: 260, topics: 3, firstComment: 1200, gallery: { w: 1270, h: 760 }, thumbnail: 240 } as const;
export const HN_LIMITS = { title: 80, text: 2000 } as const;
export const COMMUNITY_LIMITS = { maxBrief: 20_000 } as const;

const str = (max: number) => z.preprocess((v) => (typeof v === "string" ? v : v == null ? "" : String(v)), z.string().transform((s) => s.trim().slice(0, max)));

/** Camille's draft, read leniently: long fields stay long so the checker can show them. */
export const communitySchema = z.object({
  ph: z.object({
    name: str(120),
    tagline: str(200),
    description: str(800),
    topics: z.preprocess((v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;]/) : []), z.array(z.unknown()).transform((a) => a.map((x) => String(x ?? "").trim()).filter(Boolean).slice(0, 6))),
    firstComment: str(3000),
  }),
  hn: z.object({ title: str(200), text: str(4000) }),
});
export type CommunityKit = z.infer<typeof communitySchema>;

export const communityReqSchema = z.object({
  token: z.string().min(10).max(300),
  product: z.string().max(200).default(""),
  /** the kit: Marcus's plan, Sienna's brand, Camille's release */
  brief: z.string().min(20).max(COMMUNITY_LIMITS.maxBrief),
  /** can people try it today (a link that works without signing up)? decides whether Show HN fits */
  tryable: z.boolean().default(false),
  url: z.string().max(300).default(""),
});

export interface FieldCheck {
  len: number;
  max: number;
  ok: boolean;
  notes: string[];
}

export const charCount = (s: string) => [...s].length;
const EMOJI = /\p{Extended_Pictographic}/u;
const HYPE = /\b(best|ultimate|revolutionary|game[- ]?changing|game[- ]?changer|world'?s first|#1|number one|amazing|incredible|insane|mind[- ]?blowing|groundbreaking|disruptive|10x)\b/i;
const VOTES = /\b(up-?votes?|upvoting|vote for (?:us|me|it)|please vote|support us with (?:a|your) vote)\b/i;

function field(text: string, max: number, extra: (t: string) => string[] = () => []): FieldCheck {
  const len = charCount(text);
  const notes: string[] = [];
  if (!text) notes.push("Empty.");
  if (len > max) notes.push(`${len - max} over the limit`);
  notes.push(...(text ? extra(text) : []));
  return { len, max, ok: !!text && len <= max && notes.length === 0, notes };
}

const shouty = (t: string) => (t.split(/\s+/).filter((w) => /^[A-Z]{4,}[!?.,]*$/.test(w)).length ? ["Words in capitals read as shouting."] : []);

/** Product Hunt: its limits, plus what gets a launch flagged or ignored (emoji, hype, asking for votes). */
export function checkPH(ph: CommunityKit["ph"]) {
  const name = field(ph.name, PH_LIMITS.name, (t) => [...(EMOJI.test(t) ? ["No emoji in the name."] : [])]);
  const tagline = field(ph.tagline, PH_LIMITS.tagline, (t) => [
    ...(EMOJI.test(t) ? ["No emoji: Product Hunt shows the tagline as plain text."] : []),
    ...(ph.name && t.toLowerCase().includes(ph.name.toLowerCase()) ? ["Repeats the name: the name already shows above it."] : []),
    ...(HYPE.test(t) ? [`“${HYPE.exec(t)![0]}” is hype: say what it does.`] : []),
    ...shouty(t),
  ]);
  const description = field(ph.description, PH_LIMITS.description, (t) => [...(HYPE.test(t) ? [`“${HYPE.exec(t)![0]}” is hype: say what it does.`] : []), ...shouty(t)]);
  const tl = ph.topics.filter((t) => t.trim()).length;
  const topics = { len: tl, max: PH_LIMITS.topics, ok: tl >= 1 && tl <= PH_LIMITS.topics, notes: tl > PH_LIMITS.topics ? [`Product Hunt takes ${PH_LIMITS.topics} topics: ${tl - PH_LIMITS.topics} too many.`] : tl ? [] : ["Pick at least one topic."] };
  const firstComment = field(ph.firstComment, PH_LIMITS.firstComment, (t) => [...(VOTES.test(t) ? ["Asking for votes breaks Product Hunt's rules: ask for feedback instead."] : [])]);
  const all = [name, tagline, description, topics, firstComment];
  return { name, tagline, description, topics, firstComment, problems: all.filter((f) => !f.ok).length };
}

/**
 * Show HN: the title rules from Hacker News's guidelines (starts "Show HN:", 80 characters, no emphasis,
 * no hype) and whether it's a Show HN at all: it has to be something people can try now, not a sign-up page.
 */
export function checkHN(hn: CommunityKit["hn"], o: { tryable: boolean; url: string }) {
  const title = field(hn.title, HN_LIMITS.title, (t) => [
    ...(/^Show HN: \S/.test(t) ? [] : ["Starts with “Show HN: ” (a capital S, H, N and a colon)."]),
    ...(EMOJI.test(t) ? ["No emoji in a Hacker News title."] : []),
    ...(/!/.test(t) ? ["No exclamation marks: Hacker News asks titles not to use them for emphasis."] : []),
    ...(HYPE.test(t) ? [`“${HYPE.exec(t)![0]}” is hype: Hacker News rewrites or flags titles like that.`] : []),
    ...shouty(t),
  ]);
  const text = field(hn.text, HN_LIMITS.text, (t) => [...(VOTES.test(t) ? ["Asking for upvotes breaks Hacker News's rules."] : []), ...(HYPE.test(t) ? [`“${HYPE.exec(t)![0]}” reads as marketing: write it like a maker talking to other makers.`] : [])]);
  const fit: string[] = [];
  if (!o.tryable) fit.push("Show HN is for things people can try. A waitlist or sign-up page can't be one: post it on the day people can use it.");
  if (o.tryable && !/^https?:\/\/\S+\.\S+/.test(o.url.trim())) fit.push("Add the link people can try it at.");
  return { title, text, fit, ok: title.ok && text.ok && fit.length === 0, problems: [title, text].filter((f) => !f.ok).length + fit.length };
}

/** The Product Hunt kit as one text file to keep next to the gallery. */
export function communityText(k: CommunityKit, o: { tryable: boolean; url: string }): string {
  return [
    "PRODUCT HUNT",
    `Name (${charCount(k.ph.name)}/${PH_LIMITS.name}): ${k.ph.name}`,
    `Tagline (${charCount(k.ph.tagline)}/${PH_LIMITS.tagline}): ${k.ph.tagline}`,
    `Description (${charCount(k.ph.description)}/${PH_LIMITS.description}):`,
    k.ph.description,
    `Topics: ${k.ph.topics.map((t) => t.trim()).filter(Boolean).slice(0, PH_LIMITS.topics).join(", ")}`,
    "",
    "Maker's first comment:",
    k.ph.firstComment,
    "",
    `Gallery: ${PH_LIMITS.gallery.w} x ${PH_LIMITS.gallery.h} images in gallery/, thumbnail ${PH_LIMITS.thumbnail} x ${PH_LIMITS.thumbnail}.`,
    "",
    "SHOW HN",
    `Title (${charCount(k.hn.title)}/${HN_LIMITS.title}): ${k.hn.title}`,
    `Link: ${o.url || "[the link people can try it at]"}`,
    "Text:",
    k.hn.text,
    ...(o.tryable ? [] : ["", "Note: Show HN is for things people can try. Post this on the day people can use it."]),
  ].join("\n");
}

// ---- Sienna's messaging pillars (for the trailer and the gallery) ------------------------------------------

const plain = (s: string) => s.replace(/\[([^\]]+)\]\((https?:[^)]*)\)/g, "$1").replace(/\*\*|__|`|^#+\s*/g, "").replace(/\s+/g, " ").trim();

/** Up to three pillars: the list (or level-3 headings) under the "pillars" part of Sienna's section. */
export function pillarsOf(md: string): { title: string; line: string }[] {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => /pillars?/i.test(l) && /^(#{2,4}\s|\*\*|[A-Z])/.test(l.trim()));
  if (start < 0) return [];
  const out: { title: string; line: string }[] = [];
  for (let i = start + 1; i < lines.length && out.length < 3; i++) {
    const l = lines[i].trim();
    if (/^#{1,3}\s/.test(l) && !/^###\s/.test(l)) break;
    if (/^\*\*(tagline|colou?rs?|fonts?|voice)\b/i.test(l)) break;
    const m = /^(?:[-*]|\d+[.)]|###)\s+(.+)$/.exec(l);
    if (!m) continue;
    // a nested bullet ("   - Proof point: …") belongs to the pillar above it
    const sub = /^\s{2,}/.test(lines[i]) || /^\*{0,2}proof(?: point)?s?\b/i.test(m[1]);
    if (sub) {
      const last = out[out.length - 1];
      if (last && !last.line) {
        const t = plain(m[1]).replace(/\[[^\]]*\]/g, "").replace(/^proof(?: point)?s?:\s*/i, "").replace(/\s+/g, " ").trim();
        last.line = (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 140);
      }
      continue;
    }
    // "**Title.** Proof point: …" (the bold part is the title) or "Title: line"
    const bold = /^\*\*(.+?)\*\*\s*(.*)$/.exec(m[1]);
    let head: string, more: string;
    if (bold) {
      head = plain(bold[1]);
      more = plain(bold[2]);
    } else {
      const [h, ...rest] = plain(m[1]).split(/\s*[:—–]\s+|\s+-\s+/);
      head = h;
      more = rest.join(": ");
    }
    const proof = more
      .replace(/\[[^\]]*\]/g, "")
      .replace(/^[:—–-]\s*/, "")
      .replace(/^proof(?: point)?s?:\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (head.length >= 2) out.push({ title: head.replace(/[.:]+$/, "").slice(0, 60), line: (proof.charAt(0).toUpperCase() + proof.slice(1)).slice(0, 140) });
  }
  return out;
}

// ---- the launch-day board ------------------------------------------------------------------------------

/** Milliseconds offset of a time zone from UTC at an instant (positive east of UTC). */
export function zoneOffset(ms: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second")) - Math.floor(ms / 1000) * 1000;
}

/** The instant a wall-clock time happens in a time zone ("2026-12-15", "00:01", "America/Los_Angeles"). */
export function zonedTime(date: string, hhmm: string, tz: string): number {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - zoneOffset(guess, tz);
  t = guess - zoneOffset(t, tz);
  return t;
}

export interface DayItem {
  id: string;
  /** epoch ms */
  at: number;
  what: string;
  who: string;
  detail: string;
}
export interface DayInput {
  date: string;
  /** the local launch time ("09:00"), in tz */
  time: string;
  tz: string;
  ph: boolean;
  hn: boolean;
  waitlist: boolean;
  /** Freya's launch-day posts (day 1) */
  posts: { platform: string; hook: string }[];
  /** Marcus's launch-day lines from the plan's timeline */
  planned: { what: string; who: string }[];
  email: string;
  press: boolean;
  trailer: boolean;
}

/**
 * Marcus's hour-by-hour launch day, built by code: Product Hunt's day starts at 00:01 Pacific time, a
 * Show HN goes up on a US weekday morning, and the rest hangs off your own launch time.
 */
export function launchDayPlan(o: DayInput): DayItem[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !/^\d{2}:\d{2}$/.test(o.time)) return [];
  const local = zonedTime(o.date, o.time, o.tz);
  const H = 3_600_000;
  const items: DayItem[] = [];
  const add = (id: string, at: number, what: string, who: string, detail = "") => items.push({ id, at, what, who, detail });
  add("check", local - 1.5 * H, "Final check: the page, the form, every link", "Marcus", o.waitlist ? "Sign up on your own waitlist once, to see it work." : "Open the page on a phone too.");
  if (o.ph) {
    const ph = zonedTime(o.date, "00:01", "America/Los_Angeles");
    add("ph", ph, "Product Hunt goes live", "Marcus", "Product Hunt's day starts at 00:01 Pacific time.");
    add("ph-comment", ph + 10 * 60_000, "Post the maker's first comment", "Camille", "From the Product Hunt kit.");
  }
  if (o.hn) add("hn", zonedTime(o.date, "08:00", "America/New_York"), "Post the Show HN", "Hugo", "A US weekday morning. Stay to answer questions.");
  if (o.trailer) add("trailer", local - 0.5 * H, "Trailer on every channel", "Freya", "The 9:16 cut for stories and reels, 16:9 for the rest.");
  if (o.waitlist || o.email) add("email", local, o.email ? `Send “${o.email}”` : "Email the waitlist", "Oscar", o.waitlist ? "Import waitlist.csv into your email tool first." : "");
  o.posts.slice(0, 3).forEach((p, i) => add(`post-${i}`, local + [0.25, 3, 7][i] * H, `${p.platform || "Post"}: ${p.hook}`.slice(0, 120), "Freya"));
  if (o.press) add("press", local + 1 * H, "Pitch emails go out", "Camille", "The press release and pitch from the kit.");
  o.planned.slice(0, 3).forEach((p, i) => add(`plan-${i}`, local + (2 + i * 2) * H, p.what.slice(0, 120), p.who || "Marcus"));
  add("replies-1", local + 2.5 * H, "Reply to every comment", "Marcus", "Product Hunt, Hacker News and the posts.");
  add("replies-2", local + 6 * H, "Second round of replies", "Marcus");
  add("numbers", local + 9 * H, "Numbers check", "Jonas", "Visits, sign-ups, comments: write them down for the one-week report.");
  add("thanks", local + 11 * H, "Thank-you post", "Freya", "Say thanks and share one thing you learned today.");
  return items.sort((a, b) => a.at - b.at);
}

/** Timed calendar events with a 10-minute reminder each (.ics). */
export function dayIcs(items: DayItem[], product: string, stamp = new Date()): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const ts = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const fold = (l: string) => {
    const out: string[] = [];
    for (let i = 0; i < l.length; i += i ? 73 : 74) out.push((i ? " " : "") + l.slice(i, i + (i ? 73 : 74)));
    return out.join("\r\n");
  };
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AgentFloor//Launch Studio//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of items) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:launch-${e.id}-${e.at}@agentfloor.works`,
      `DTSTAMP:${ts(stamp)}`,
      `DTSTART:${ts(new Date(e.at))}`,
      `DTEND:${ts(new Date(e.at + 20 * 60_000))}`,
      `SUMMARY:${esc(`${product}: ${e.what}`)}`,
      ...(e.detail || e.who ? [`DESCRIPTION:${esc([e.who && `Who: ${e.who}`, e.detail].filter(Boolean).join(". "))}`] : []),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(e.what)}`,
      "TRIGGER:-PT10M",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

// ---- the one-week report: the numbers against Jonas's targets ----------------------------------------------

/** "1,200", "41%", "$3.4k", "2.5k" → a number (null when there's none). */
export function readNumber(s: string): number | null {
  const m = /(-?\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/.exec(s.replace(/\s(?=\d{3}\b)/g, ""));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return m[2] ? n * (/k/i.test(m[2]) ? 1_000 : 1_000_000) : n;
}

/** The numbers a visitor pastes: "Metric: value" lines, or the first two columns of a table. */
export function parseNumbers(text: string): { metric: string; value: number; raw: string }[] {
  const out: { metric: string; value: number; raw: string }[] = [];
  for (const t of tablesIn(text)) {
    for (const r of t.rows) {
      const v = r.slice(1).map(readNumber).find((x) => x !== null);
      if (r[0] && v != null) out.push({ metric: r[0], value: v, raw: r.slice(1).find((c) => readNumber(c) !== null) ?? "" });
    }
  }
  if (out.length) return out.slice(0, 30);
  for (const l of text.split("\n")) {
    const m = /^\s*(?:[-*]\s*)?([^:=|]{2,60}?)\s*[:=]\s*(.+)$/.exec(l);
    const v = m ? readNumber(m[2]) : null;
    if (m && v !== null && !/^from /i.test(m[1])) out.push({ metric: m[1].trim(), value: v, raw: m[2].trim() });
  }
  return out.slice(0, 30);
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["the", "and", "per", "for", "from", "day", "rate"].includes(w)));
/** What a metric measures: a rate (%), money, or a count. A count is never paced against a rate's target. */
export function metricKind(name: string, value = ""): "rate" | "money" | "count" {
  if (/%|\brate\b|ratio|conversion|\bctr\b|percent/i.test(`${name} ${value}`)) return "rate";
  if (/\bcost\b|\bcp[acm]\b|spend|revenue|\bmrr\b|\barr\b|[$€£]/i.test(`${name} ${value}`)) return "money";
  return "count";
}

/** The target that best matches a pasted metric (shared words, at least one, and the same kind of number). */
export function matchTarget(metric: string, targets: LaunchMetric[], raw = ""): LaunchMetric | null {
  const a = words(metric);
  const kind = metricKind(metric, raw);
  let best: LaunchMetric | null = null, score = 0;
  for (const t of targets) {
    if (metricKind(t.metric, t.target) !== kind) continue;
    const b = words(t.metric);
    const s = [...a].filter((w) => b.has(w) || [...b].some((x) => x.startsWith(w.slice(0, 5)) && w.length >= 5)).length;
    if (s > score) (best = t), (score = s);
  }
  return score > 0 ? best : null;
}

export interface WeekRow {
  metric: string;
  value: number;
  raw: string;
  target: number | null;
  targetRaw: string;
  /** share of the day-30 target reached */
  share: number | null;
  /** where a straight line to the day-30 target would be by now */
  expected: number | null;
  status: "ahead" | "on track" | "behind" | "no target";
}

/** Each number against its day-30 target, paced for how many days the launch has run (code, not the model). */
export function weekRows(numbers: { metric: string; value: number; raw: string }[], targets: LaunchMetric[], days = 7): WeekRow[] {
  const d = Math.max(1, Math.min(30, days));
  return numbers.map((n) => {
    const t = matchTarget(n.metric, targets, n.raw);
    const target = t ? readNumber(t.target) : null;
    if (!t || target === null || target <= 0) return { metric: n.metric, value: n.value, raw: n.raw, target: null, targetRaw: t?.target ?? "", share: null, expected: null, status: "no target" };
    // a rate (%) is a level to hold, not a total that grows over the month
    const isRate = /%/.test(t.target) || /%/.test(n.raw);
    const expected = isRate ? target : (target * d) / 30;
    const pace = n.value / expected;
    return { metric: n.metric, value: n.value, raw: n.raw, target, targetRaw: t.target, share: n.value / target, expected, status: pace >= 1.05 ? "ahead" : pace >= 0.85 ? "on track" : "behind" };
  });
}

/** The table Jonas reads (worked out by code), as Markdown. */
export function weekTable(rows: WeekRow[], days: number): string {
  const f = (n: number | null) => (n === null ? "" : Math.abs(n) >= 100 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
  return [
    `Worked out by code after ${days} day${days === 1 ? "" : "s"} (a straight line to each day-30 target; rates are held, not summed):`,
    "",
    "| Metric | This week | Day-30 target | Where it should be by now | Status |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.metric} | ${r.raw || f(r.value)} | ${r.targetRaw || "no target"} | ${r.expected === null ? "" : f(r.expected)} | ${r.status} |`),
  ].join("\n");
}

// ---- the waitlist --------------------------------------------------------------------------------------------

export const WAITLIST = { perHour: 8, perPage: 5000, keepDays: 180 } as const;
const emailField = z.string().trim().max(254).email();
export const waitlistJoinSchema = z.object({ email: emailField, consent: z.literal(true) });
export const waitlistLeaveSchema = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/) });
export const waitlistSetSchema = z.object({
  token: z.string().min(10).max(200),
  on: z.boolean(),
  name: z.string().trim().max(60).default(""),
  /** Commerce Desk level 2: the form takes pre-orders (product, variant, quantity) instead of sign-ups */
  preorder: preorderConfigSchema.optional(),
});
export const waitlistOwnerSchema = z.object({ token: z.string().min(10).max(200) });
export const waitlistRemoveSchema = z.object({ token: z.string().min(10).max(200), email: emailField });
export interface WaitlistRow { email: string; at: number; name?: string | null; item?: string | null; variant?: string | null; qty?: number | null }
export interface WaitlistRes { on: boolean; name: string; count: number; rows: WaitlistRow[]; mode?: "waitlist" | "preorder"; preorder?: PreorderConfig | null }

/** The list as a CSV your email tool imports (Mailchimp, Brevo and others read Email and a date). */
export function waitlistCsv(rows: WaitlistRow[]): string {
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return ["Email,Joined (UTC),Consent", ...rows.map((r) => `${q(r.email)},${new Date(r.at * 1000).toISOString().slice(0, 16).replace("T", " ")},Asked to be emailed when it launches`)].join("\n") + "\n";
}
