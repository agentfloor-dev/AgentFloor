// The daily standup: every UTC morning the team stands up for a minute and says what happened in the office
// yesterday (jobs done, things visitors built, the contest, what we shipped) and what's on today. Written once a
// day from the office's own numbers, by Jason and a few of the team, and played as a short clip at /standup.
import { TEAM_BY_ID, type EmployeeId } from "./team";

export interface StandupLine {
  who: EmployeeId;
  text: string;
}

/** What the standup is written from: yesterday in the office (UTC), all counted by code. */
export interface StandupFacts {
  /** the day the standup is about (yesterday, YYYY-MM-DD) */
  about: string;
  visitors: number;
  tasks: number;
  sites: number;
  kits: number;
  images: number;
  meetings: number;
  jobsDone: string[];
  published: number;
  contest: { phase: string; entries: number; newYesterday: number; newest: string | null } | null;
  shipped: string[];
  event: string | null;
  battle: { brief: string; a: string; b: string } | null;
}

export interface Standup {
  /** the day of the standup (today, YYYY-MM-DD) */
  day: string;
  lines: StandupLine[];
  facts: StandupFacts;
  /** ms */
  at: number;
}

export interface StandupRes {
  standup: Standup | null;
  /** the days with a standup, newest first (up to 14) */
  days: string[];
  /** true while today's is being written */
  writing?: boolean;
}

export const STANDUP_LIMITS = { lines: 7, lineChars: 220, keepDays: 30 } as const;

/** Who can speak, besides Jason who opens and closes: the core team, the studios' leads and the division leads. */
export const STANDUP_CAST: EmployeeId[] = ["hana", "leo", "sofia", "kenji", "pablo", "omar", "chloe", "ravi", "lucia", "viktor", "kwame", "nora", "milo", "iris"];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The standup without the AI: plain lines from the same facts (also the fallback). */
export function plainStandup(f: StandupFacts): StandupLine[] {
  const out: StandupLine[] = [{ who: "jason", text: `Morning, everyone. Quick standup for ${dayName(f.about)}.` }];
  if (f.tasks || f.visitors) out.push({ who: "hana", text: `${plural(f.visitors, "visitor")} came by and gave us ${plural(f.tasks, "task")}.${f.meetings ? ` We also sat through ${plural(f.meetings, "meeting")}.` : ""}` });
  if (f.sites || f.published) out.push({ who: "ravi", text: `${plural(f.sites, "website")} built${f.published ? `, and ${f.published} published for everyone to see` : ""}.` });
  if (f.images) out.push({ who: "pablo", text: `I painted ${plural(f.images, "picture")}. My hand is fine, thanks for asking.` });
  if (f.jobsDone.length) out.push({ who: "lucia", text: `From the jobs board we finished ${plural(f.jobsDone.length, "job")}, including "${f.jobsDone[0]}".` });
  if (f.contest && f.contest.phase === "open") out.push({ who: "kwame", text: f.contest.entries ? `The contest has ${plural(f.contest.entries, "entry", "entries")} now${f.contest.newest ? `. Newest: "${f.contest.newest}"` : ""}. Go vote.` : "The contest is open and still waiting for its first entry." });
  if (f.shipped.length) out.push({ who: "leo", text: `We shipped "${f.shipped[0]}".` });
  if (f.battle) out.push({ who: "chloe", text: `This week's Team Battle: ${f.battle.a} against ${f.battle.b}. Pick a winner at /battle.` });
  // keep Jason's closing line, however busy the day was
  return [...out.slice(0, STANDUP_LIMITS.lines - 1), { who: "jason", text: "That's it. Back to work, and thanks for stopping by." }];
}

export function dayName(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

/** The prompt for the standup's lines. */
export function standupPrompt(): string {
  const cast = STANDUP_CAST.map((id) => `${id} (${TEAM_BY_ID[id].name}, ${TEAM_BY_ID[id].role})`).join(", ");
  return `You write the daily standup at AgentFloor, an office of AI employees that visitors watch and give work to. It's a one-minute standup about yesterday in the office, read out by the team.
- Jason (id jason, the manager) opens and closes. Between, three to five colleagues each say one line about what fits their job. Pick them from: ${cast}.
- Each line is one or two short sentences, under 30 words, spoken, warm and a little playful.
- Use only the facts given and their exact numbers. Each line must be about one of the facts; never mention anything the facts don't have (tickets, sales, users, plans). Don't invent jobs, visitors, features or plans. If a number is zero, skip it or make light of the quiet day. Mention the contest, what was shipped and the Team Battle when the facts have them.
- No prices, tokens, money, investment talk or promises. No emoji, no hashtags.
- Reply with JSON only: {"lines":[{"who":"jason","text":"..."}, ...]}.`;
}

/** The model's lines, checked: known speakers only, Jason first and last, short lines, at most the limit. */
export function parseStandup(raw: string): StandupLine[] | null {
  const m = /\{[\s\S]*\}/.exec(raw);
  if (!m) return null;
  let data: unknown;
  try {
    data = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const list = (data as { lines?: unknown }).lines;
  if (!Array.isArray(list)) return null;
  const ok = new Set<string>(["jason", ...STANDUP_CAST]);
  const lines = list
    .map((l) => l as { who?: unknown; text?: unknown })
    .filter((l) => typeof l.who === "string" && ok.has(l.who) && typeof l.text === "string" && l.text.trim().length > 3)
    .map((l) => ({ who: l.who as EmployeeId, text: (l.text as string).replace(/\s+/g, " ").trim().slice(0, STANDUP_LIMITS.lineChars) }))
    .slice(0, STANDUP_LIMITS.lines);
  if (lines.length < 3) return null;
  if (lines[0].who !== "jason") lines.unshift({ who: "jason", text: "Morning, everyone. Quick standup." });
  if (lines[lines.length - 1].who !== "jason") lines.push({ who: "jason", text: "That's it. Back to work." });
  return lines;
}

/** How long a line stays on screen in the clip (seconds): reading time, at least 4 s. */
export const lineSeconds = (text: string) => Math.max(4, Math.min(11, 1.5 + text.split(/\s+/).length * 0.33));
