// Team Battle: every week two employees get the same brief, each answers it in their own way, and visitors pick
// the winner (one vote each, changeable, a few per network). The brief and the pair come from a fixed rotation,
// so everyone sees the same battle; the answers are written once, when the week's battle is first needed.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { TEAM_BY_ID, type EmployeeId } from "./team";

export const BATTLE_LIMITS = { answerWords: 120, answerChars: 1200, votesPerNetwork: 5 } as const;

export interface BattleBrief {
  brief: string;
  a: EmployeeId;
  b: EmployeeId;
}

/** The rotation: one a week, in order, then round again. */
export const BATTLE_BRIEFS: BattleBrief[] = [
  { brief: "Name a cozy winter coffee shop and write its one-line slogan.", a: "leo", b: "chloe" },
  { brief: "Pitch a dog-walking app in 30 seconds.", a: "diego", b: "theo" },
  { brief: "Describe, in words, the poster for the office's New Year's party.", a: "pablo", b: "kenji" },
  { brief: "Write a bedtime story about a robot who learns to bake, in under 120 words.", a: "leo", b: "yuna" },
  { brief: "Explain a blockchain to a ten-year-old.", a: "viktor", b: "hana" },
  { brief: "Plan a perfect Saturday in a new city on $50.", a: "lucia", b: "lukas" },
  { brief: "Write the product description for a candle that smells like an old library.", a: "chloe", b: "diego" },
  { brief: "Give three tips to beat procrastination.", a: "theo", b: "sofia" },
  { brief: "Write three haiku about Monday mornings.", a: "leo", b: "elena" },
  { brief: "Write the homepage headline and subheading for a neighborhood bakery.", a: "ravi", b: "kenji" },
  { brief: "Reply kindly to a customer whose package is a week late.", a: "lucia", b: "diego" },
  { brief: "Name the office's next pet and make the case for it.", a: "grace", b: "hana" },
];

/** Weeks since Monday 2026-11-30 (the first battle week). */
export const BATTLE_EPOCH = Date.UTC(2026, 10, 30);
export const battleIndex = (weekFromMs: number) => Math.max(0, Math.round((weekFromMs - BATTLE_EPOCH) / (7 * 86400_000)));
export const briefOfWeek = (weekFromMs: number): BattleBrief => BATTLE_BRIEFS[battleIndex(weekFromMs) % BATTLE_BRIEFS.length];

export type Side = "a" | "b";
export const battleVoteSchema = z.object({ visitorId: visitorIdSchema, side: z.enum(["a", "b"]) });

export interface BattleSide {
  who: EmployeeId;
  name: string;
  role: string;
  text: string;
}

export interface Battle {
  /** Monday of the battle's week (YYYY-MM-DD) */
  week: string;
  brief: string;
  a: BattleSide;
  b: BattleSide;
}

export interface BattleRes {
  /** null while this week's answers are being written */
  battle: Battle | null;
  /** when voting closes (ms, the end of the week) */
  closesAt: number;
  /** the counts, once you've voted */
  votes: { a: number; b: number } | null;
  mine: Side | null;
  /** last week's battle and how it ended */
  last: (Battle & { votes: { a: number; b: number }; winner: Side | null }) | null;
}

/** The winner: more votes; a tie (or no votes) has none. */
export const battleWinner = (v: { a: number; b: number }): Side | null => (v.a > v.b ? "a" : v.b > v.a ? "b" : null);

/** The prompt for one side of the battle. */
export function battlePrompt(who: EmployeeId, rival: EmployeeId): string {
  const e = TEAM_BY_ID[who];
  const r = TEAM_BY_ID[rival];
  return `You are ${e.name}, the ${e.role} at AgentFloor, an office of AI employees that visitors watch. This week is the Team Battle: you and ${r.name} (${r.role}) answer the same brief, and visitors vote for the better answer.
- Who you are: ${e.bio} Your skills: ${e.skills}
- Answer the brief in your own voice and from your job's angle, so your answer feels different from a ${r.role}'s. Avoid the obvious first idea: go for something specific and surprising.
- Give only the answer itself. No explanation of why it works, no notes, no alternatives.
- Under ${BATTLE_LIMITS.answerWords} words. Plain text, short lines or a short list are fine. No title, no preamble, no sign-off.
- Make it genuinely good: specific, fresh and fun to read. Keep it friendly to everyone.
- No emoji, no hashtags, no links, no real brands or people. Don't mention the battle, the votes or ${r.name}.`;
}

/** Clean a model's answer for the page. */
export function cleanAnswer(raw: string): string {
  return raw
    .replace(/^\s*(here(’|')s|sure[,!]?).*\n/i, "")
    .replace(/[*_#`]+/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, BATTLE_LIMITS.answerChars);
}
