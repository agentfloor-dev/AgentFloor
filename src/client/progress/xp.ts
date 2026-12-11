// Office level-up rules: XP events, daily cap, streaks, levels 1–10, unlocks and badges.
// Pure functions only (no DOM, no storage) so they can be unit-tested.
import type { EmployeeId } from "../../shared/team";

export type XpEvent = "task" | "minutes" | "doc" | "data" | "image" | "translation" | "site" | "app" | "launch" | "commerce" | "creative" | "onchain" | "agent" | "game" | "support" | "finance" | "people" | "legal" | "podcast" | "events" | "challenge" | "employee" | "visit";

export const XP: Record<XpEvent, number> = {
  task: 40,
  minutes: 40,
  doc: 30,
  data: 30,
  image: 25,
  translation: 25,
  site: 40,
  app: 60,
  launch: 50,
  commerce: 50,
  onchain: 50,
  agent: 50,
  game: 50,
  support: 50,
  finance: 50,
  people: 50,
  legal: 50,
  podcast: 50,
  events: 50,
  creative: 50,
  challenge: 30,
  employee: 15,
  visit: 10,
};

/** XP that can be earned per local day, so the office can't be farmed in one sitting. */
export const DAILY_XP_CAP = 250;

/** Total XP needed to reach each level (index 0 = level 1). */
export const LEVEL_XP = [0, 60, 150, 270, 420, 600, 820, 1080, 1380, 1720];
export const MAX_LEVEL = LEVEL_XP.length;

export interface Unlock {
  level: number;
  name: string;
  emoji: string;
  where: string;
}

export const UNLOCKS: Unlock[] = [
  { level: 2, name: "Lounge plants & rug", emoji: "🪴", where: "Lounge" },
  { level: 3, name: "Big espresso machine", emoji: "☕", where: "Coffee bar" },
  { level: 4, name: "Warm floor lamps", emoji: "💡", where: "Open space" },
  { level: 5, name: "Wall art (frame one of Pablo's images)", emoji: "🖼️", where: "Lounge wall" },
  { level: 6, name: "Ping-pong table", emoji: "🏓", where: "Open space" },
  { level: 7, name: "Team photo board & window planters", emoji: "📸", where: "Meeting room & windows" },
  { level: 8, name: "Trophy shelf", emoji: "🏆", where: "Jason's office" },
  { level: 9, name: "Fish tank", emoji: "🐠", where: "Jason's office" },
  { level: 10, name: "Neon AgentFloor sign", emoji: "✨", where: "Reception" },
];

export interface Progress {
  v: 1;
  xp: number;
  /** Local day (YYYY-MM-DD) that dayXp belongs to. */
  day: string;
  dayXp: number;
  streak: number;
  bestStreak: number;
  lastVisit: string | null;
  counts: { tasks: number; minutes: number; docs: number; data: number; images: number; translations: number; sites: number; apps: number };
  languages: string[];
  employees: EmployeeId[];
  /** Badge id → when it was earned (ms). */
  badges: Record<string, number>;
}

export function emptyProgress(): Progress {
  return {
    v: 1,
    xp: 0,
    day: "",
    dayXp: 0,
    streak: 0,
    bestStreak: 0,
    lastVisit: null,
    counts: { tasks: 0, minutes: 0, docs: 0, data: 0, images: 0, translations: 0, sites: 0, apps: 0 },
    languages: [],
    employees: [],
    badges: {},
  };
}

/** Accept whatever is in storage, falling back to defaults for anything missing or malformed. */
export function normalizeProgress(raw: unknown): Progress {
  const base = emptyProgress();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Progress>;
  const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : d);
  return {
    v: 1,
    xp: n(r.xp),
    day: typeof r.day === "string" ? r.day : "",
    dayXp: n(r.dayXp),
    streak: n(r.streak),
    bestStreak: n(r.bestStreak),
    lastVisit: typeof r.lastVisit === "string" ? r.lastVisit : null,
    counts: {
      tasks: n(r.counts?.tasks),
      minutes: n(r.counts?.minutes),
      docs: n(r.counts?.docs),
      data: n(r.counts?.data),
      images: n(r.counts?.images),
      translations: n(r.counts?.translations),
      sites: n(r.counts?.sites),
      apps: n(r.counts?.apps),
    },
    languages: Array.isArray(r.languages) ? r.languages.filter((x): x is string => typeof x === "string").slice(0, 50) : [],
    employees: Array.isArray(r.employees) ? (r.employees.filter((x) => typeof x === "string") as EmployeeId[]) : [],
    badges: r.badges && typeof r.badges === "object" ? (Object.fromEntries(Object.entries(r.badges).filter(([, v]) => typeof v === "number")) as Record<string, number>) : {},
  };
}

export function levelFor(xp: number): number {
  let lvl = 1;
  for (let i = 0; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) lvl = i + 1;
  return lvl;
}

/** Progress inside the current level: [xp into level, xp the level spans] (span 0 at max level). */
export function levelProgress(xp: number): { level: number; into: number; span: number } {
  const level = levelFor(xp);
  if (level >= MAX_LEVEL) return { level, into: xp - LEVEL_XP[MAX_LEVEL - 1], span: 0 };
  return { level, into: xp - LEVEL_XP[level - 1], span: LEVEL_XP[level] - LEVEL_XP[level - 1] };
}

export interface BadgeDef {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  /** [done, needed] */
  progress: (p: Progress, teamSize: number) => [number, number];
}

export const BADGES: BadgeDef[] = [
  { id: "first-task", name: "First task", emoji: "🎯", desc: "Finish your first job with the team.", progress: (p) => [Math.min(1, p.counts.tasks + p.counts.docs + p.counts.data + p.counts.sites + p.counts.apps), 1] },
  { id: "meeting-master", name: "Meeting master", emoji: "📝", desc: "Get 5 sets of meeting minutes written.", progress: (p) => [Math.min(5, p.counts.minutes), 5] },
  { id: "polyglot", name: "Polyglot", emoji: "🌍", desc: "Translate into 3 different languages.", progress: (p) => [Math.min(3, p.languages.length), 3] },
  { id: "data-wizard", name: "Data wizard", emoji: "📊", desc: "Run 3 spreadsheet analyses or workbooks with Sofia.", progress: (p) => [Math.min(3, p.counts.data), 3] },
  { id: "web-builder", name: "Web builder", emoji: "🌐", desc: "Get your first website built by Ravi.", progress: (p) => [Math.min(1, p.counts.sites), 1] },
  { id: "app-maker", name: "App maker", emoji: "🧩", desc: "Get your first app built by App Studio.", progress: (p) => [Math.min(1, p.counts.apps), 1] },
  { id: "art-director", name: "Art director", emoji: "🎨", desc: "Get 3 images painted by Pablo.", progress: (p) => [Math.min(3, p.counts.images), 3] },
  { id: "full-team", name: "Full team", emoji: "🤝", desc: "Work with every employee at least once.", progress: (p, n) => [Math.min(n, p.employees.length), n] },
  { id: "streak-7", name: "7-day streak", emoji: "🔥", desc: "Visit the office 7 days in a row.", progress: (p) => [Math.min(7, Math.max(p.streak, p.bestStreak)), 7] },
];

export interface AwardOpts {
  employees?: EmployeeId[];
  languages?: string[];
}

export interface AwardResult {
  p: Progress;
  gained: number;
  /** New level when this event crossed a level boundary. */
  levelUp: number | null;
  newBadges: BadgeDef[];
}

function dayBefore(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return localDay(d);
}

export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Apply one event. Counters and badges always update; XP is capped per day. A "visit" also
 * updates the streak (once per day). First use of each employee earns "employee" XP.
 */
export function applyEvent(prev: Progress, ev: XpEvent, opts: AwardOpts, today: string, teamSize: number, now = Date.now()): AwardResult {
  const p: Progress = { ...prev, counts: { ...prev.counts }, languages: [...prev.languages], employees: [...prev.employees], badges: { ...prev.badges } };
  if (p.day !== today) {
    p.day = today;
    p.dayXp = 0;
  }
  let raw = 0;

  if (ev === "visit") {
    if (p.lastVisit === today) return { p: prev, gained: 0, levelUp: null, newBadges: [] };
    p.streak = p.lastVisit === dayBefore(today) ? p.streak + 1 : 1;
    p.bestStreak = Math.max(p.bestStreak, p.streak);
    p.lastVisit = today;
    raw += XP.visit + Math.min(p.streak - 1, 5) * 2;
  } else if (ev !== "employee") {
    raw += XP[ev];
    if (ev === "task") p.counts.tasks++;
    if (ev === "minutes") p.counts.minutes++;
    if (ev === "doc") p.counts.docs++;
    if (ev === "data") p.counts.data++;
    if (ev === "image") p.counts.images++;
    if (ev === "translation") p.counts.translations++;
    if (ev === "site") p.counts.sites++;
    if (ev === "app") p.counts.apps++;
  }
  for (const id of opts.employees ?? []) {
    if (p.employees.includes(id)) continue;
    p.employees.push(id);
    raw += XP.employee;
  }
  for (const lang of opts.languages ?? []) {
    const l = lang.trim().toLowerCase();
    if (l && !p.languages.includes(l)) p.languages.push(l);
  }

  const gained = Math.max(0, Math.min(raw, DAILY_XP_CAP - p.dayXp));
  const before = levelFor(p.xp);
  p.xp += gained;
  p.dayXp += gained;
  const after = levelFor(p.xp);

  const newBadges: BadgeDef[] = [];
  for (const b of BADGES) {
    if (p.badges[b.id]) continue;
    const [done, need] = b.progress(p, teamSize);
    if (done >= need) {
      p.badges[b.id] = now;
      newBadges.push(b);
    }
  }
  return { p, gained, levelUp: after > before ? after : null, newBadges };
}
