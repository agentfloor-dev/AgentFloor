// The Office Contest. The first one is the Holiday Build Contest: from December 7 to 18 anyone enters
// something they built in the office (a published website, app or game, or a poster Pablo painted for
// them) under their leaderboard nickname, everyone votes (one vote each, changeable), and Jason names the
// winner live at the year-end party on December 19. The top three win $5 in $AGFL each (claimed from the browser
// that entered, to a wallet they give), and the winner gets the spotlight (the lobby screen, the Office
// Weekly, a badge and points on the leaderboard).
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { pageSlugSchema, pageTokenSchema } from "./pages";

export interface Contest {
  id: string;
  title: string;
  /** what to build, in one line */
  theme: string;
  /** entries and votes open (UTC ms) */
  opensAt: number;
  /** entries and votes close (UTC ms) */
  closesAt: number;
  /** the winner is named (UTC ms) */
  revealAt: number;
}

export const CONTEST: Contest = {
  id: "holiday-2026",
  title: "The Holiday Build Contest",
  theme: "Build anything in the office for the holidays: a website, a game, an app or a poster.",
  opensAt: Date.UTC(2026, 11, 7),
  closesAt: Date.UTC(2026, 11, 19),
  // the year-end party
  revealAt: Date.UTC(2026, 11, 19, 18),
};

export const CONTEST_LIMITS = {
  entriesPerVisitor: 3,
  /** votes from one network (so one person can't vote from many browsers) */
  votesPerNetwork: 5,
  reportsToHide: 3,
  /** a poster's data URL, as stored */
  posterMaxChars: 1_900_000,
  winnerPoints: 100,
  /** $5 in $AGFL each for the top three (sent on Robinhood Chain) */
  prizeUsd: 5,
  prizePlaces: 3,
  /** days after the reveal to give a wallet for the prize */
  claimDays: 30,
  /** how long the winner's badge shows on the leaderboard after the reveal */
  badgeDays: 45,
} as const;

export type ContestPhase = "soon" | "open" | "judging" | "revealed";

export function contestPhase(now = Date.now(), c: Contest = CONTEST): ContestPhase {
  if (now < c.opensAt) return "soon";
  if (now < c.closesAt) return "open";
  if (now < c.revealAt) return "judging";
  return "revealed";
}

export const ENTRY_KINDS = ["site", "app", "game", "poster"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const ENTRY_LABEL: Record<EntryKind, string> = { site: "Website", app: "App", game: "Game", poster: "Poster" };

export const contestEnterPageSchema = z.object({ visitorId: visitorIdSchema, slug: pageSlugSchema, token: pageTokenSchema });
export const contestEnterPosterSchema = z.object({
  visitorId: visitorIdSchema,
  title: z.string().trim().min(1).max(80),
  image: z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).max(CONTEST_LIMITS.posterMaxChars),
  sig: z.string().regex(/^[0-9a-f]{64}$/),
});
export const contestEntrySchema = z.object({ visitorId: visitorIdSchema, entryId: z.string().regex(/^[0-9a-f]{12}$/) });
export const contestClaimSchema = z.object({ visitorId: visitorIdSchema, entryId: z.string().regex(/^[0-9a-f]{12}$/), wallet: z.string().trim().regex(/^0x[0-9a-fA-F]{40}$/) });

/** A prize the top three can claim, and (for the owner) the claims to pay. */
export interface ContestClaim {
  place: number;
  entryId: string;
  title: string;
  nick: string;
  wallet: string | null;
}

export interface ContestEntry {
  id: string;
  kind: EntryKind;
  title: string;
  /** the entrant's leaderboard nickname */
  nick: string;
  /** a published page (website, app or game) */
  url: string | null;
  /** a poster's picture */
  image: string | null;
  createdAt: number;
  /** only after the reveal */
  votes?: number;
  mine?: boolean;
}

export interface ContestRes {
  contest: Contest;
  phase: ContestPhase;
  entries: ContestEntry[];
  totalVotes: number;
  /** the top three, after the reveal */
  winners: ContestEntry[];
  /** your vote (an entry id), your nickname and how many entries you have */
  me: { vote: string | null; nick: string | null; entries: number; prizes?: ContestClaim[] };
  /** the newest entry (for the lobby screen and Floor FM) */
  latest?: { id: string; title: string; nick: string; kind: EntryKind } | null;
}

/** An entry's own page, with a picture for link previews: agentfloor.works/c/<id>. */
export const entryPath = (id: string) => `/c/${id}`;

/** The post text for sharing an entry. */
export function entryShareText(e: { title: string; kind?: EntryKind }, mine: boolean): string {
  const what = e.kind ? ENTRY_LABEL[e.kind].toLowerCase() : "build";
  return mine
    ? `I entered my ${what} "${e.title}" in the Holiday Build Contest at AgentFloor. Votes are open until December 18.`
    : `Vote for "${e.title}", a ${what} in the Holiday Build Contest at AgentFloor.`;
}

/** Ideas to start from: each opens the office with the brief filled in. */
export const CONTEST_IDEAS: { kind: EntryKind; title: string; brief: string }[] = [
  { kind: "game", title: "Snowball dodge", brief: "Make a one-minute browser game: dodge falling snowballs, collect presents, a score and a high score, cozy winter colors." },
  { kind: "site", title: "A holiday menu for a café", brief: "Make a one-page website for a small café's holiday menu: hot drinks, winter pastries, opening hours over the holidays and a warm, festive look." },
  { kind: "poster", title: "A poster for the office party", brief: "Ask Pablo for a poster: a cozy office holiday party at night, string lights, a big tree, people dancing, flat illustration style." },
  { kind: "app", title: "Gift budget tracker", brief: "Make a small app to plan holiday gifts: a list of people, a gift idea and a price for each, a total against my budget, and a checkbox when it's bought." },
  { kind: "site", title: "A New Year's countdown page", brief: "Make a one-page website with a live countdown to New Year's Eve at midnight, fireworks in the background and a place to write a wish for next year." },
  { kind: "game", title: "Wrap the presents", brief: "Make a quick browser game where presents come down a conveyor belt and you wrap each one in the right paper before it reaches the end. Levels get faster." },
  { kind: "app", title: "Secret Santa picker", brief: "Make a small app for a Secret Santa draw: add names, set a budget, draw so nobody gets themselves, and show each person their match one at a time." },
  { kind: "poster", title: "A winter city at night", brief: "Ask Pablo for a poster: a snowy city street at night with glowing shop windows, a tram and people with shopping bags, warm colors." },
];

/** The office link that starts an idea (the brief goes in the task box). */
export const ideaHref = (brief: string) => `/?task=${encodeURIComponent(brief)}`;

/** The most votes wins; a tie goes to the earlier entry. Entries with no votes don't place. */
export function rankEntries<T extends { votes: number; createdAt: number }>(entries: T[]): T[] {
  return entries.filter((e) => e.votes > 0).sort((a, b) => b.votes - a.votes || a.createdAt - b.createdAt);
}

/** A stable order that changes every day, so the first entries don't always sit on top. */
export function dailyOrder<T extends { id: string }>(entries: T[], day: string): T[] {
  const h = (s: string) => {
    let x = 2166136261;
    for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
    // a final mix, so a one-letter change (the next day) reshuffles everything
    x ^= x >>> 16;
    x = Math.imul(x, 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    return x >>> 0;
  };
  return [...entries].sort((a, b) => h(day + a.id) - h(day + b.id));
}

/** Whole days left to enter (the last day counts as 1; 0 once entries have closed). */
export function contestDaysLeft(now = Date.now(), c: Contest = CONTEST): number {
  if (now >= c.closesAt) return 0;
  return Math.max(1, Math.ceil((c.closesAt - now) / 86_400_000));
}
export const daysLeftLabel = (n: number) => (n <= 1 ? "last day" : `${n} days left`);

/** One idea a day (the same for everyone that day), for the contest card under the task box. */
export function ideaOfDay(day: string): (typeof CONTEST_IDEAS)[number] {
  let x = 0;
  for (let i = 0; i < day.length; i++) x = (x * 31 + day.charCodeAt(i)) >>> 0;
  return CONTEST_IDEAS[x % CONTEST_IDEAS.length];
}

/** Built by the team from the briefs above, for the contest page: examples, not entries (they can't be voted on). */
export const TEAM_EXAMPLES: { kind: EntryKind; title: string; by: string; img: string; idea: string }[] = [
  { kind: "site", title: "Hearth & Bean: the holiday menu", by: "Ravi, with Kenji and Leo", img: "/contest/site.jpg", idea: "A holiday menu for a café" },
  { kind: "game", title: "Mitten Dash", by: "Game Studio", img: "/contest/game.jpg", idea: "Snowball dodge" },
  { kind: "poster", title: "The office party", by: "Pablo", img: "/contest/poster.jpg", idea: "A poster for the office party" },
  { kind: "app", title: "Holiday Gift Planner", by: "App Studio", img: "/contest/app.jpg", idea: "Gift budget tracker" },
];
