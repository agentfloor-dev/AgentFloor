// Ping pong in the break room: you against one of the team, first to 7. A win counts on the weekly leaderboard
// (a few a day). The game runs in the browser; the server only takes results that could be real.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const PINGPONG = {
  target: 7,
  winsPerDay: 5,
  points: 3,
  /** a point takes at least this long to play (ms) */
  minPointMs: 1500,
} as const;

/** Who you can play, easiest first: how fast their paddle follows the ball and how far ahead they read it. */
export const OPPONENTS: { id: EmployeeId; level: string; speed: number; read: number; line: string }[] = [
  { id: "kwame", level: "Easy", speed: 0.55, read: 0.35, line: "Floor FM's DJ. Plays with one hand, the other on the volume." },
  { id: "leo", level: "Medium", speed: 0.78, read: 0.6, line: "Writes all day, plays all lunch break." },
  { id: "hana", level: "Hard", speed: 1, read: 0.85, line: "Researched every serve ever recorded." },
];

export const pingPongResultSchema = z.object({
  visitorId: visitorIdSchema,
  opponent: z.enum(["kwame", "leo", "hana"]),
  you: z.number().int().min(0).max(PINGPONG.target),
  them: z.number().int().min(0).max(PINGPONG.target),
  /** paddle hits in the whole game (yours and theirs) */
  hits: z.number().int().min(0).max(5000),
  ms: z.number().int().min(0).max(3_600_000),
});

/** Could this result be a real win? First to 7, the loser below 7, enough time and hits for that many points. */
export function plausibleWin(r: { you: number; them: number; hits: number; ms: number }): boolean {
  const points = r.you + r.them;
  return r.you === PINGPONG.target && r.them < PINGPONG.target && r.ms >= points * PINGPONG.minPointMs && r.hits >= r.you;
}

export interface PingPongRes {
  ok: true;
  /** did it count on the leaderboard (false after today's wins are used up, or without a nickname) */
  counted: boolean;
  winsToday: number;
}
