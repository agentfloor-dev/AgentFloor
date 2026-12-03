// The Office Weekly (a recap every Monday at 00:00 UTC), the Employee of the Week vote and the vote for a
// second office pet. Pure rules and types; the server keeps the votes and makes each issue.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { TEAM, TEAM_BY_ID, type EmployeeId } from "./team";

// ---- Employee of the Week ----------------------------------------------------------------------

/** Votes counted from one network for one week. */
export const EOTW_PER_NETWORK = 5;
export const eotwVoteSchema = z.object({ visitorId: visitorIdSchema, employee: z.string().min(2).max(20) });
export const isEmployee = (id: string): id is EmployeeId => id in TEAM_BY_ID;

export interface EotwStanding {
  id: EmployeeId;
  name: string;
  role: string;
  votes: number;
}
export interface EotwRes {
  week: { from: string; to: string };
  /** the top of this week's vote so far */
  top: EotwStanding[];
  total: number;
  /** the visitor's vote this week */
  mine: EmployeeId | null;
  /** last week's winner (on the lobby screen and with a trophy on their desk this week) */
  winner: (EotwStanding & { week: string }) | null;
}

// ---- the second office pet ---------------------------------------------------------------------

export type PetKind = "dog" | "bird" | "rabbit";
export const PET_KINDS: { id: PetKind; label: string }[] = [
  { id: "dog", label: "A dog" },
  { id: "bird", label: "A bird" },
  { id: "rabbit", label: "A rabbit" },
];
export const PET_NAMES: Record<PetKind, string[]> = {
  dog: ["Waffles", "Pepper", "Scout", "Rusty", "Noodle"],
  bird: ["Kiwi", "Sunny", "Pip", "Mango", "Skye"],
  rabbit: ["Clover", "Pudding", "Hops", "Juniper", "Marble"],
};

/** The pet vote, by UTC day of December: the kind until the 9th, the name from the 10th to the 14th, it moves in on the 15th. */
export const PET_DATES = { kindUntil: 9, nameFrom: 10, nameUntil: 14, arrives: 15 } as const;
export const PET_PER_NETWORK = 5;
export const petVoteSchema = z.object({ visitorId: visitorIdSchema, poll: z.enum(["kind", "name"]), choice: z.string().min(2).max(20) });

export type PetPhase = "kind" | "name" | "arrived";
/** The pet vote runs in December 2026 (the first one); after it the pet just lives in the office. */
export const PET_YEAR = 2026;
/** Which part of the pet vote is open on `now`. */
export function petPhase(now = Date.now()): PetPhase {
  const day = (dd: number) => Date.UTC(PET_YEAR, 11, dd);
  if (now < day(PET_DATES.kindUntil + 1)) return "kind";
  if (now < day(PET_DATES.arrives)) return "name";
  return "arrived";
}

export interface PetPoll {
  options: { id: string; label: string; votes: number }[];
  mine: string | null;
  total: number;
  winner: string | null;
}
export interface PetRes {
  phase: PetPhase;
  kind: PetPoll;
  /** the name vote (for the winning kind), once it opens */
  name: PetPoll | null;
  /** the pet, once it has moved in */
  pet: { kind: PetKind; name: string } | null;
  dates: { kindUntil: string; nameFrom: string; nameUntil: string; arrives: string };
}

/** The winner of a poll: most votes, ties go to the option listed first. */
export function pollWinner(options: { id: string; votes: number }[]): string | null {
  let best: { id: string; votes: number } | null = null;
  for (const o of options) if (!best || o.votes > best.votes) best = o;
  return best && best.votes > 0 ? best.id : (options[0]?.id ?? null);
}

// ---- the Office Weekly -------------------------------------------------------------------------

export interface WeeklyIssue {
  /** Monday the week started (YYYY-MM-DD) */
  week: string;
  /** the Monday after */
  to: string;
  number: number;
  /** a short intro from Jason */
  intro: string;
  jobs: { id: string; title: string; team: string[]; votes: number; slug: string }[];
  topJob: { id: string; title: string; votes: number; slug: string } | null;
  board: { rank: number; nick: string; points: number }[];
  eotw: { id: string; name: string; role: string; votes: number } | null;
  /** how many of each office event happened */
  events: { id: string; title: string; count: number }[];
  /** the moment picked from the week's events */
  moment: { id: string; title: string; at: number } | null;
  /** the Office Contest winner, in the week they were named */
  contest?: { title: string; nick: string; kind: string; votes: number; entryId: string } | null;
  totals: { tasks: number; sites: number; kits: number; images: number; meetings: number; chats: number; visitors: number };
  madeAt: number;
}
export interface WeeklyRes {
  latest: WeeklyIssue | null;
  archive: { week: string; number: number }[];
  /** the week so far (no intro), for the "this week" preview */
  live: Omit<WeeklyIssue, "number" | "intro" | "madeAt">;
  /** the next issue (UTC ms) */
  nextAt: number;
}

/** Employees in the vote (everyone on the team). */
export const VOTABLE = TEAM.map((e) => e.id);

/** A readable URL for a finished job's case-study page. */
export function workSlug(title: string, id: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return base ? `${base}-${id}` : id;
}
/** The job id at the end of a case-study slug. */
export const slugId = (slug: string) => /([a-z0-9]{12})$/i.exec(slug)?.[1] ?? null;
