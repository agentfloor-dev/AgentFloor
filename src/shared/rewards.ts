// Reasons to come back: a share card for every result, points when people open what you shared, prizes
// for the week's top three, and a daily streak. Shared by browser and worker.
//
// Share cards: every website, app, game, poster and kit gets its own page at agentfloor.works/r/<id>,
// with a picture for link previews on X and Telegram. Points for shares: when someone else opens your
// card, you earn points on the leaderboard (one network counts once a day, and only a few a day count, so
// it can't be farmed). Weekly prizes: last week's top three get double limits for this week, a badge and
// decor only they can place. Streak: use the office seven days in a row for a bonus and a streak badge.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { pageSlugSchema, pageTokenSchema } from "./pages";

export const REWARDS = {
  /** points each time someone opens a card you shared */
  viewPoints: 5,
  /** networks a day that count, for all your cards together */
  viewsPerDay: 10,
  /** cards a visitor can make each day */
  cardsPerDay: 5,
  /** a card stays online this long (a kit's card ends with its share link) */
  cardDays: 90,
  /** a poster's data URL, as stored */
  posterMaxChars: 1_900_000,
  /** the link preview picture, made in the browser */
  ogMaxChars: 400_000,
  /** reports from different networks that hide a card */
  reportsToHide: 3,
  /** the streak that earns the bonus (and every multiple of it after) */
  streakDays: 7,
  streakPoints: 50,
  /** extra team tasks on the day the streak bonus lands */
  streakTasks: 1,
  /** last week's top three get this factor on the boosted limits, for the whole week */
  prizePlaces: 3,
  prizeFactor: 2,
  /** how long views are kept (only counts, as codes made from the network) */
  viewDays: 14,
  /** the weekly streak: a week counts when you use the office on this many days of it (Monday to Sunday, UTC) */
  weekDays: 3,
  /** points when a week counts, times the weeks in a row (up to weekMaxTimes) */
  weekPoints: 20,
  weekMaxTimes: 5,
  /** invites: points when someone you invited gives the team their first task */
  refPoints: 25,
  /** invites that earn points each day */
  refPerDay: 5,
  /** invites one network can accept a day */
  refPerNetDay: 3,
  /** extra team tasks for the person invited, on the day they arrive */
  refWelcomeTasks: 1,
} as const;

export const CARD_KINDS = ["site", "app", "game", "poster", "kit", "wrapped"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export const CARD_LABEL: Record<CardKind, string> = { site: "website", app: "app", game: "game", poster: "poster", kit: "kit", wrapped: "year in the office" };

const ogSchema = z.string().max(REWARDS.ogMaxChars).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/);
export const cardPageSchema = z.object({ visitorId: visitorIdSchema, slug: pageSlugSchema, token: pageTokenSchema, og: ogSchema });
export const cardPosterSchema = z.object({
  visitorId: visitorIdSchema,
  title: z.string().trim().min(1).max(80),
  image: z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).max(REWARDS.posterMaxChars),
  sig: z.string().regex(/^[0-9a-f]{64}$/),
  og: ogSchema,
});
export const cardKitSchema = z.object({
  visitorId: visitorIdSchema,
  shareId: z.string().regex(/^[0-9a-f]{32}$/),
  token: z.string().regex(/^[0-9a-f]{32}$/),
  /** what kind of kit, in a few words ("launch kit", "team result") */
  what: z.string().trim().min(2).max(40),
  og: ogSchema,
});
export const cardIdSchema = z.string().regex(/^[0-9a-f]{12}$/);
export const cardDeleteSchema = z.object({ visitorId: visitorIdSchema, id: cardIdSchema });

export interface CardRes {
  id: string;
  url: string;
}
export interface MyCard {
  id: string;
  kind: CardKind;
  title: string;
  url: string;
  views: number;
  createdAt: number;
  expiresAt: number;
}

export interface RewardsMe {
  /** the streak: days in a row, whether today already counts, the best so far */
  streak: { days: number; today: boolean; best: number; next: number };
  /** the weekly streak: days used this week, weeks in a row that counted, and what this week pays when it counts */
  week: { days: number; need: number; weeks: number; counted: boolean; best: number; points: number };
  /** your invite link's code, and how it's doing */
  invite: { code: string; joined: number; counted: number; today: number };
  /** this week's prize, when you were in last week's top three */
  prize: { rank: number; until: string } | null;
  /** ever in a week's top three: the prize decor is yours to place */
  decor: boolean;
  /** card opens that counted today */
  views: { today: number; cap: number };
  cards: MyCard[];
  nick: string | null;
}

/** "a website", "an app" */
export const withArticle = (w: string) => `${/^[aeiou]/i.test(w) ? "an" : "a"} ${w}`;

/** A card's own page. */
export const cardPath = (id: string) => `/r/${id}`;

/** The post text for sharing a card. */
export function cardShareText(kind: CardKind, title: string, what?: string): string {
  const thing = kind === "kit" ? what || "kit" : CARD_LABEL[kind];
  return `I made this ${thing} with the AI team at AgentFloor: "${title}"`;
}
export const xIntent = (text: string, url: string) => `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
export const tgIntent = (text: string, url: string) => `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;

/** Leaderboard points from card opens: each day's opens count up to the cap. */
export function viewPoints(perDay: number[]): number {
  return perDay.reduce((s, n) => s + Math.min(Math.max(0, n), REWARDS.viewsPerDay) * REWARDS.viewPoints, 0);
}

const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const prevDay = (d: string) => new Date(dayMs(d) - 86400_000).toISOString().slice(0, 10);

export interface StreakRow {
  lastDay: string;
  days: number;
  best: number;
}
/** Today's use of the office, given the streak so far: one more day, a fresh start, or nothing new. `bonus` when it lands on 7, 14, 21… */
export function streakStep(prev: StreakRow | null, today: string): { row: StreakRow; changed: boolean; bonus: boolean } {
  if (prev && prev.lastDay === today) return { row: prev, changed: false, bonus: false };
  const days = prev && prev.lastDay === prevDay(today) ? prev.days + 1 : 1;
  const row = { lastDay: today, days, best: Math.max(prev?.best ?? 0, days) };
  return { row, changed: true, bonus: days % REWARDS.streakDays === 0 };
}
/** The streak as it stands today: still alive when the last day was today or yesterday. */
export function liveStreak(row: StreakRow | null, today: string): number {
  if (!row) return 0;
  return row.lastDay === today || row.lastDay === prevDay(today) ? row.days : 0;
}
/** Days to go to the next bonus. */
export const toNextBonus = (days: number) => REWARDS.streakDays - (days % REWARDS.streakDays);

/** What a prize place is called. */
export const PRIZE_LABEL = ["", "1st", "2nd", "3rd"] as const;

// ---- the weekly streak ------------------------------------------------------------------------------------

export interface WeekRow {
  lastWeek: string;
  weeks: number;
  best: number;
}
/** What a week pays when it counts, with this many weeks in a row (this one included). */
export const weekBonus = (weeks: number) => REWARDS.weekPoints * Math.min(Math.max(1, weeks), REWARDS.weekMaxTimes);
/** A week has just counted: one more week in a row, or a fresh start. `week` and `prevWeek` are Mondays. */
export function weekStep(prev: WeekRow | null, week: string, prevWeek: string): { row: WeekRow; changed: boolean; points: number } {
  if (prev && prev.lastWeek === week) return { row: prev, changed: false, points: 0 };
  const weeks = prev && prev.lastWeek === prevWeek ? prev.weeks + 1 : 1;
  const row = { lastWeek: week, weeks, best: Math.max(prev?.best ?? 0, weeks) };
  return { row, changed: true, points: weekBonus(weeks) };
}
/** The weekly streak as it stands: alive while the last week that counted is this one or the one before. */
export function liveWeeks(row: WeekRow | null, week: string, prevWeek: string): number {
  if (!row) return 0;
  return row.lastWeek === week || row.lastWeek === prevWeek ? row.weeks : 0;
}

// ---- invites ----------------------------------------------------------------------------------------------

export const refCodeSchema = z.string().regex(/^[a-z0-9]{8}$/);
export const refClaimSchema = z.object({ visitorId: visitorIdSchema, code: refCodeSchema });
export interface RefClaimRes {
  ok: boolean;
  /** extra team tasks today, when the invite was accepted */
  welcome: number;
}
/** The invite link for a code. */
export const inviteUrl = (origin: string, code: string) => `${origin}/?ref=${code}`;
export const INVITE_TEXT = "I've been using an office of AI employees. Give them a task and watch them work, it's free to try:";
