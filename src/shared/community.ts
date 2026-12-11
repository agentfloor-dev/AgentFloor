// The community side of the office: the jobs board (anyone posts work, everyone votes, the team does the
// most-voted jobs every day, in public) and the weekly leaderboard (opt-in, nicknames only, scored from
// the same counters as the daily limits).
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { TEAM } from "./team";

// ---- jobs board ---------------------------------------------------------------------------------

export const JOB_LIMITS = {
  title: 100,
  details: 1200,
  /** jobs shown per list */
  page: 40,
  reportsToHide: 3,
  /** an open job leaves the board after this many days without being picked */
  openDays: 21,
  /** finished jobs stay on the board this long */
  doneDays: 90,
  /** how many jobs the team does each day, and the votes a job needs before it can be picked */
  perDay: 3,
  minVotes: 2,
  /** the team starts on the day's jobs from this hour (UTC) */
  startHourUtc: 14,
  /** votes counted from one network on one job */
  votesPerNetwork: 3,
} as const;

export const jobPostSchema = z.object({
  visitorId: visitorIdSchema,
  title: z.string().trim().min(8).max(JOB_LIMITS.title),
  details: z.string().trim().max(JOB_LIMITS.details).default(""),
});
export const jobVoteSchema = z.object({ visitorId: visitorIdSchema });

export type JobStatus = "open" | "working" | "done" | "failed";

export interface Job {
  id: string;
  title: string;
  details: string;
  /** the poster's leaderboard nickname, or null ("a visitor") */
  by: string | null;
  votes: number;
  status: JobStatus;
  createdAt: number;
  doneAt: number | null;
  /** the people who worked on it (names), once it's done */
  team: string[];
  /** for the visitor asking: did they vote, is it theirs */
  voted?: boolean;
  mine?: boolean;
}
export interface JobWithResult extends Job {
  result: string | null;
}
export interface JobsRes {
  open: Job[];
  done: Job[];
  /** today's picks so far, and when the team starts (UTC ms) */
  today: { picked: number; perDay: number; startsAt: number };
}

/** No links in jobs (they're for the team to do, not a place for URLs). */
export const hasLink = (s: string) => /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|ru|cn|app|link|ly|gg|fun|me|co)\b)/i.test(s);

/** When the team starts on a day's jobs (UTC ms). */
export function jobsStartAt(now = Date.now()): number {
  const d = new Date(now);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), JOB_LIMITS.startHourUtc);
  return now < start ? start : start + 86400_000;
}

/** Which open job the team takes next: most votes first, then the oldest; it needs enough votes. */
export function pickNext<T extends { votes: number; createdAt: number; status: JobStatus }>(jobs: T[]): T | null {
  const ok = jobs.filter((j) => j.status === "open" && j.votes >= JOB_LIMITS.minVotes);
  ok.sort((a, b) => b.votes - a.votes || a.createdAt - b.createdAt);
  return ok[0] ?? null;
}

// ---- leaderboard --------------------------------------------------------------------------------

/** Points for each thing done in the office (each is already capped by the daily limits). */
export const POINTS: { kind: string; label: string; points: number }[] = [
  { kind: "task", label: "A team task", points: 10 },
  { kind: "site", label: "A website", points: 10 },
  { kind: "app", label: "An app from App Studio", points: 15 },
  { kind: "launch", label: "A launch kit", points: 15 },
  { kind: "commerce", label: "A store kit", points: 15 },
  { kind: "creative", label: "A video kit", points: 15 },
  { kind: "onchain", label: "A chain kit", points: 15 },
  { kind: "agent", label: "An agent from Agent Studio", points: 15 },
  { kind: "game", label: "A game from Game Studio", points: 15 },
  { kind: "support", label: "A support kit", points: 15 },
  { kind: "finance", label: "A finance kit", points: 15 },
  { kind: "people", label: "A people kit", points: 15 },
  { kind: "legal", label: "A legal kit", points: 15 },
  { kind: "podcast", label: "A podcast episode", points: 15 },
  { kind: "events", label: "An event kit", points: 15 },
  { kind: "datadesk", label: "A data kit", points: 15 },
  { kind: "meeting", label: "A meeting with minutes", points: 8 },
  { kind: "image", label: "An image from Pablo", points: 3 },
  { kind: "recipe", label: "A recipe shared", points: 5 },
  { kind: "job", label: "A job posted", points: 5 },
  { kind: "vote", label: "A vote on a job", points: 1 },
  { kind: "pingpong", label: "A ping pong win in the break room (5 a day count)", points: 3 },
  { kind: "chat", label: "A chat message", points: 1 },
];
/** When the team does a job you posted. */
export const PICKED_POINTS = 25;
const POINTS_BY_KIND = Object.fromEntries(POINTS.map((p) => [p.kind, p.points]));

export function scoreOf(counts: Record<string, number>, picked = 0): number {
  let s = picked * PICKED_POINTS;
  for (const [kind, n] of Object.entries(counts)) s += (POINTS_BY_KIND[kind] ?? 0) * Math.max(0, n);
  return s;
}

/** The leaderboard week: Monday 00:00 UTC to the next Monday. `back` = weeks before this one. */
export function weekRange(now = Date.now(), back = 0): { from: string; to: string; fromMs: number; toMs: number } {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const fromMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day - back * 7);
  const toMs = fromMs + 7 * 86400_000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(fromMs), to: iso(toMs), fromMs, toMs };
}

export const NICK = { min: 3, max: 20 } as const;
const RESERVED = new Set(["agentfloor", "admin", "administrator", "dev", "developer", "official", "support", "mod", "moderator", "owner", "team", "staff", "system", "anonymous", "visitor", ...TEAM.map((e) => e.name.toLowerCase())]);

/** A nickname is letters, digits, spaces, dots, dashes and underscores; never a link, a team member's name or an official-sounding one. */
export function nickProblem(raw: string): string | null {
  const n = raw.trim().replace(/\s+/g, " ");
  if (n.length < NICK.min || n.length > NICK.max) return `Pick a nickname of ${NICK.min} to ${NICK.max} characters.`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(n)) return "Use letters, numbers, spaces, dots, dashes or underscores.";
  if (hasLink(n) || /0x[0-9a-f]{6,}/i.test(n)) return "Nicknames can't be links or addresses.";
  const flat = n.toLowerCase().replace(/[ ._-]/g, "");
  if (RESERVED.has(flat) || RESERVED.has(n.toLowerCase()) || /agentfloor|official|admin/.test(flat)) return "That nickname is taken by the office. Pick another one.";
  return null;
}
export const cleanNick = (raw: string) => raw.trim().replace(/\s+/g, " ");

export const nickSchema = z.object({ visitorId: visitorIdSchema, nick: z.string().max(60) });

export interface BoardRow {
  rank: number;
  nick: string;
  points: number;
  holder: boolean;
  /** won the Office Contest (the badge shows for a while after) */
  winner?: boolean;
  /** a live streak of seven days or more */
  streak?: number;
  /** in last week's top three (1-3): this week's prize */
  prize?: number;
}
export interface LeaderboardRes {
  week: { from: string; to: string };
  rows: BoardRow[];
  lastWeek: BoardRow[];
  /** the visitor asking, when they've joined */
  me: { nick: string; points: number; rank: number | null } | null;
  players: number;
}

/** Rank rows by points (ties share a rank), best first. */
export function rankRows<T extends { points: number }>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => b.points - a.points);
  let rank = 0, prev = -1;
  return sorted.map((r, i) => {
    if (r.points !== prev) rank = i + 1;
    prev = r.points;
    return { ...r, rank };
  });
}
