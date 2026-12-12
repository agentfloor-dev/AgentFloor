// Office Wrapped: your year in the office, played back card by card, and the whole office's year on /wrapped.
// Everything personal is counted in the browser from what it already keeps (the progress counts, the cost
// meter's tasks per employee, the pages you published) plus your streaks from the server. Only the numbers
// you choose to share leave it, for a share card, and the server checks and caps them.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { TEAM, TEAM_BY_ID, type EmployeeId, type RoomId } from "./team";

export const WRAPPED = {
  year: 2026,
  /** the day the office opened */
  opened: "2026-11-26",
  /** the most employees on the cards */
  top: 3,
} as const;

/** Wrapped is offered through the holiday season (December 1 to January 6). */
export function wrappedOpen(now = Date.now()): boolean {
  const d = new Date(now);
  return d.getUTCMonth() === 11 || (d.getUTCMonth() === 0 && d.getUTCDate() <= 6);
}

/** Which desk a room is, and on which floor. */
export const DESK_OF: Record<RoomId, { name: string; floor: 1 | 2 | 3 | 4 | 5 }> = {
  open: { name: "the core team", floor: 1 },
  boss: { name: "the core team", floor: 1 },
  glass: { name: "the core team", floor: 1 },
  meeting: { name: "the core team", floor: 1 },
  reception: { name: "the core team", floor: 1 },
  studio: { name: "App Studio", floor: 1 },
  launch: { name: "Launch Studio", floor: 2 },
  commerce: { name: "Commerce Desk", floor: 2 },
  creative: { name: "Creative Studio", floor: 2 },
  onchain: { name: "Onchain Desk", floor: 2 },
  agent: { name: "Agent Studio", floor: 3 },
  game: { name: "Game Studio", floor: 3 },
  support: { name: "Support Desk", floor: 3 },
  finance: { name: "Finance Desk", floor: 4 },
  people: { name: "People Desk", floor: 4 },
  legal: { name: "Legal Desk", floor: 4 },
  podcast: { name: "Podcast Studio", floor: 5 },
  events: { name: "Events Desk", floor: 5 },
  data: { name: "Data Desk", floor: 5 },
};

export const PERSONALITIES = {
  builder: { name: "The Builder", line: "You make things that ship." },
  storyteller: { name: "The Storyteller", line: "You turn ideas into pictures and stories." },
  analyst: { name: "The Analyst", line: "You want the numbers before the opinion." },
  dealmaker: { name: "The Dealmaker", line: "You sell it, sign it and launch it." },
  organizer: { name: "The Organizer", line: "You keep the meetings, the people and the books in order." },
  explorer: { name: "The Explorer", line: "You've only just started looking around. Plenty more to find." },
} as const;
export type Personality = keyof typeof PERSONALITIES;
export const PERSONALITY_IDS = Object.keys(PERSONALITIES) as [Personality, ...Personality[]];

/** Which way each desk leans. */
const DESK_LEAN: Partial<Record<RoomId, Personality>> = {
  studio: "builder",
  agent: "builder",
  game: "builder",
  creative: "storyteller",
  onchain: "analyst",
  finance: "analyst",
  commerce: "dealmaker",
  launch: "dealmaker",
  legal: "dealmaker",
  people: "organizer",
  support: "organizer",
};

export interface WrappedCounts {
  tasks: number;
  minutes: number;
  docs: number;
  data: number;
  images: number;
  translations: number;
  sites: number;
  apps: number;
}

export interface WrappedInput {
  counts: WrappedCounts;
  /** team tasks per employee, from the cost meter */
  perEmployee: Partial<Record<EmployeeId, number>>;
  /** everyone you've worked with */
  met: EmployeeId[];
  teamSize: number;
  level: number;
  xp: number;
  badges: number;
  /** games you published */
  games: number;
  /** the earliest time this browser shows you here (ms), if any */
  since: number | null;
  streakBest: number;
  weeksBest: number;
  invites: number;
  nick: string | null;
}

export interface WrappedStats {
  year: number;
  since: string | null;
  counts: WrappedCounts;
  /** everything that came out of a task: documents, data, images, sites, apps, minutes, translations */
  made: number;
  games: number;
  top: { id: EmployeeId; tasks: number }[];
  desk: { name: string; floor: number; tasks: number } | null;
  floors: number;
  met: number;
  teamSize: number;
  level: number;
  xp: number;
  badges: number;
  streakBest: number;
  weeksBest: number;
  invites: number;
  nick: string | null;
  personality: Personality;
  /** nothing to play back yet */
  empty: boolean;
}

const n0 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Count it all up, in the browser. */
export function computeWrapped(i: WrappedInput, year: number = WRAPPED.year): WrappedStats {
  const c: WrappedCounts = { tasks: n0(i.counts.tasks), minutes: n0(i.counts.minutes), docs: n0(i.counts.docs), data: n0(i.counts.data), images: n0(i.counts.images), translations: n0(i.counts.translations), sites: n0(i.counts.sites), apps: n0(i.counts.apps) };
  const valid = (id: string): id is EmployeeId => !!TEAM_BY_ID[id as EmployeeId] && !TEAM_BY_ID[id as EmployeeId].custom;
  const per = Object.entries(i.perEmployee)
    .filter(([id, t]) => valid(id) && n0(t) > 0)
    .map(([id, t]) => ({ id: id as EmployeeId, tasks: n0(t) }))
    .sort((a, b) => b.tasks - a.tasks || TEAM_BY_ID[a.id].name.localeCompare(TEAM_BY_ID[b.id].name));
  // desks and floors: from the tasks per employee, and anyone you've worked with
  const byDesk = new Map<string, { name: string; floor: number; tasks: number }>();
  const lean: Record<Personality, number> = { builder: 0, storyteller: 0, analyst: 0, dealmaker: 0, organizer: 0, explorer: 0 };
  for (const p of per) {
    const room = TEAM_BY_ID[p.id].room;
    const d = DESK_OF[room];
    const cur = byDesk.get(d.name) ?? { ...d, tasks: 0 };
    cur.tasks += p.tasks;
    byDesk.set(d.name, cur);
    const l = DESK_LEAN[room];
    if (l) lean[l] += p.tasks;
  }
  const met = [...new Set(i.met.filter(valid))];
  const floors = new Set([...met.map((id) => DESK_OF[TEAM_BY_ID[id].room].floor), ...[...byDesk.values()].map((d) => d.floor)]);
  // the core team counts toward what it was used for
  // (most tasks end in a document, so documents count least)
  lean.builder += 3 * (c.sites + c.apps + n0(i.games));
  lean.storyteller += 3 * c.images;
  lean.analyst += 3 * c.data + c.docs + c.translations;
  lean.organizer += 2 * c.minutes;
  const desk = [...byDesk.values()].sort((a, b) => b.tasks - a.tasks || a.floor - b.floor)[0] ?? null;
  const made = c.docs + c.data + c.images + c.translations + c.sites + c.apps + c.minutes;
  const work = c.tasks + made + per.reduce((s, p) => s + p.tasks, 0);
  const best = (Object.entries(lean) as [Personality, number][]).filter(([k]) => k !== "explorer").sort((a, b) => b[1] - a[1])[0];
  const personality: Personality = work < 3 || !best || best[1] <= 0 ? "explorer" : best[0];
  return {
    year,
    since: i.since && i.since > 0 ? new Date(i.since).toISOString().slice(0, 10) : null,
    counts: c,
    made,
    games: n0(i.games),
    top: per.slice(0, WRAPPED.top),
    desk,
    floors: floors.size,
    met: Math.min(met.length, i.teamSize),
    teamSize: i.teamSize,
    level: Math.max(1, n0(i.level)),
    xp: n0(i.xp),
    badges: n0(i.badges),
    streakBest: n0(i.streakBest),
    weeksBest: n0(i.weeksBest),
    invites: n0(i.invites),
    nick: i.nick,
    personality,
    empty: work === 0 && met.length === 0,
  };
}

/** What Jason says over each card. */
export function jasonLine(card: WrappedCardId, s: WrappedStats): string {
  const first = s.top[0] ? TEAM_BY_ID[s.top[0].id].name : null;
  switch (card) {
    case "hello":
      return s.since ? `You first came in on ${fmtDay(s.since)}. Let's look back at your year with us.` : "Let's look back at your year with us.";
    case "work":
      return s.counts.tasks ? `${s.counts.tasks} ${s.counts.tasks === 1 ? "task" : "tasks"}. The team remembers every one.` : "Here's what came out of the office for you.";
    case "favorite":
      return first ? `You and ${first} got a lot done together.` : "You haven't picked a favorite yet. Everyone's hoping it's them.";
    case "desk":
      return s.desk ? `${capital(s.desk.name)} on floor ${s.desk.floor} was your corner of the office.` : "Every floor has a desk waiting for you.";
    case "team":
      return s.met >= s.teamSize ? "You've worked with the whole team. Every single one of us." : `${s.met} of us so far. The rest would love to meet you.`;
    case "streak":
      return s.streakBest >= 7 ? `${s.streakBest} days in a row. You practically work here.` : s.streakBest > 1 ? `${s.streakBest} days in a row. Not bad at all.` : "Come by a few days in a row and this one grows.";
    case "level":
      return `Level ${s.level}, ${s.badges} ${s.badges === 1 ? "badge" : "badges"}.`;
    case "you":
      return `We picked this from what you did with us: ${PERSONALITIES[s.personality].name}.`;
    case "share":
      return "Thanks for a great year in the office. See you in 2027.";
  }
}

export const WRAPPED_CARDS = ["hello", "work", "favorite", "desk", "team", "streak", "level", "you", "share"] as const;
export type WrappedCardId = (typeof WRAPPED_CARDS)[number];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const fmtDay = (d: string) => `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- the share card -----------------------------------------------------------------------------------------

export const WRAPPED_LIMITS = {
  /** caps on what a share card can claim */
  count: 100_000,
  level: 99,
  /** the link preview picture, made in the browser */
  ogMaxChars: 400_000,
} as const;

const employeeIds = TEAM.filter((e) => !e.custom).map((e) => e.id) as [EmployeeId, ...EmployeeId[]];
const cnt = z.number().int().min(0).max(WRAPPED_LIMITS.count);
/** What a Wrapped share card holds (the streak and the nickname come from the server, not from here). */
export const wrappedShareSchema = z.object({
  tasks: cnt,
  made: cnt,
  sites: cnt,
  apps: cnt,
  games: cnt,
  images: cnt,
  top: z.array(z.object({ id: z.enum(employeeIds), tasks: cnt })).max(WRAPPED.top),
  met: z.number().int().min(0).max(TEAM.length),
  teamSize: z.number().int().min(1).max(TEAM.length),
  level: z.number().int().min(1).max(WRAPPED_LIMITS.level),
  personality: z.enum(PERSONALITY_IDS),
});
export type WrappedShare = z.infer<typeof wrappedShareSchema>;
export const cardWrappedSchema = z.object({
  visitorId: visitorIdSchema,
  stats: wrappedShareSchema,
  og: z.string().max(WRAPPED_LIMITS.ogMaxChars).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
});

/** What the card's page shows: the shared numbers and the server's own streak and nickname. */
export interface WrappedCardData extends WrappedShare {
  year: number;
  streakBest: number;
  weeksBest: number;
}

export const toShare = (s: WrappedStats): WrappedShare => ({
  tasks: Math.min(s.counts.tasks, WRAPPED_LIMITS.count),
  made: Math.min(s.made, WRAPPED_LIMITS.count),
  sites: Math.min(s.counts.sites, WRAPPED_LIMITS.count),
  apps: Math.min(s.counts.apps, WRAPPED_LIMITS.count),
  games: Math.min(s.games, WRAPPED_LIMITS.count),
  images: Math.min(s.counts.images, WRAPPED_LIMITS.count),
  top: s.top.map((t) => ({ id: t.id, tasks: Math.min(t.tasks, WRAPPED_LIMITS.count) })),
  met: Math.min(s.met, TEAM.length),
  teamSize: Math.min(Math.max(1, s.teamSize), TEAM.length),
  level: Math.min(Math.max(1, s.level), WRAPPED_LIMITS.level),
  personality: s.personality,
});

export const WRAPPED_SHARE_TEXT = (year: number) => `My ${year} at AgentFloor, played back by the AI team:`;

// ---- the office's year ----------------------------------------------------------------------------------------

export interface OfficeMoment {
  day: string;
  version: string;
  title: string;
  /** a new floor or desk, or a desk levelling up */
  kind: "open" | "floor" | "desk" | "level" | "community";
}

/** The office's 2026, from the releases (the ones that changed what the office is). */
export const OFFICE_MOMENTS: OfficeMoment[] = [
  { day: "2026-11-26", version: "", title: "The office opens: an isometric office of AI employees", kind: "open" },
  { day: "2026-11-30", version: "v1.0.0", title: "AgentFloor 1.0 and Commerce Desk", kind: "desk" },
  { day: "2026-11-30", version: "v1.1.0", title: "Creative Studio", kind: "desk" },
  { day: "2026-11-30", version: "v1.4.0", title: "Onchain Desk", kind: "desk" },
  { day: "2026-12-01", version: "v1.8.0", title: "The core team levels up", kind: "level" },
  { day: "2026-12-01", version: "v1.12.0", title: "Launch Studio ships the launch", kind: "desk" },
  { day: "2026-12-02", version: "v1.18.0", title: "Floor 3 and Agent Studio", kind: "floor" },
  { day: "2026-12-02", version: "v1.19.0", title: "Game Studio", kind: "desk" },
  { day: "2026-12-02", version: "v1.21.0", title: "Support Desk", kind: "desk" },
  { day: "2026-12-02", version: "v1.22.0", title: "The jobs board, the leaderboard and office events", kind: "community" },
  { day: "2026-12-03", version: "v1.23.0", title: "The holidays, Floor FM and the Office Weekly", kind: "community" },
  { day: "2026-12-03", version: "v1.24.0", title: "The Holiday Build Contest", kind: "community" },
  { day: "2026-12-04", version: "v1.28.0", title: "The daily standup, Team Battle and ping pong", kind: "community" },
  { day: "2026-12-05", version: "v1.33.0", title: "Floor 4 and Finance Desk", kind: "floor" },
  { day: "2026-12-05", version: "v1.34.0", title: "People Desk", kind: "desk" },
  { day: "2026-12-06", version: "v1.35.0", title: "Legal Desk", kind: "desk" },
  { day: "2026-12-07", version: "v1.41.0", title: "Every desk on floor 4 at level 2", kind: "level" },
  { day: "2026-12-08", version: "v1.43.0", title: "Desks pass work to each other", kind: "community" },
  { day: "2026-12-08", version: "v1.44.0", title: "Office Wrapped: your year, played back by the team", kind: "community" },
  { day: "2026-12-08", version: "v1.46.0", title: "Start a business: one sentence, the whole office", kind: "community" },
];

/** Every release this year (kept in step with the changelog). */
export const RELEASES_2026 = 70;

export interface OfficeYearRes {
  year: number;
  opened: string;
  floors: number;
  employees: number;
  desks: number;
  releases: number;
  /** what's online right now, counted from the office's own tables */
  now: { pages: number; sites: number; apps: number; games: number; agents: number; helpDesks: number; recipes: number; jobs: number; contest: number; nicknames: number; cards: number; santa: number; issues: number };
  moments: OfficeMoment[];
}

/** How many desks the office has (each floor's own teams, the core team counted once). */
export const DESK_COUNT = new Set(Object.values(DESK_OF).map((d) => d.name)).size;
