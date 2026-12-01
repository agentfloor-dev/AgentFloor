// Accounts: sign in with a wallet (one free signature) or an email link, so results, projects and
// published pages follow you to any device; and scheduled work the team does while you're away.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { isEmployeeId, type EmployeeId } from "./team";

export const ACCOUNT_LIMITS = {
  /** one synced item (a result, a project, a page) */
  maxItem: 300_000,
  /** everything one account keeps */
  maxTotal: 8_000_000,
  /** results kept per account (older ones are dropped) */
  maxResults: 60,
  /** chat-page conversations kept per account */
  maxChats: 50,
  sessionDays: 60,
  emailLinkMinutes: 20,
  /** a link that lets a wallet app's browser link its wallet to the account */
  walletLinkMinutes: 15,
  maxSchedules: 5,
} as const;

export const ITEM_KINDS = ["result", "project", "page", "chat"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export interface Account {
  id: string;
  email: string | null;
  address: string | null;
  createdAt: number;
}

export interface SyncItem {
  kind: ItemKind;
  id: string;
  updatedAt: number;
  deleted?: boolean;
  /** JSON of the item (absent when deleted) */
  data?: string;
}

const itemId = z.string().min(1).max(80).regex(/^[A-Za-z0-9_.:-]+$/);
export const walletNonceSchema = z.object({
  visitorId: visitorIdSchema,
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  chainId: z.number().int().min(1).max(2 ** 53),
  /** sign in, or link this wallet to the account that's signed in (the message says which) */
  purpose: z.enum(["signin", "link"]).default("signin"),
});
export const walletSignInSchema = z.object({ visitorId: visitorIdSchema, message: z.string().min(20).max(1000), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) });
export const emailSignInSchema = z.object({ visitorId: visitorIdSchema, email: z.string().trim().toLowerCase().email().max(200) });
export const emailVerifySchema = z.object({ token: z.string().regex(/^[0-9a-f]{48}$/), visitorId: visitorIdSchema });
/** A wallet signs the link message in a wallet app's browser, with the one-time code from the account. */
export const walletLinkCodeSchema = walletSignInSchema.extend({ code: z.string().regex(/^[0-9a-f]{48}$/) });
export const linkCodeSchema = z.object({ code: z.string().regex(/^[0-9a-f]{48}$/) });
export const emailAddVerifySchema = z.object({ token: z.string().regex(/^[0-9a-f]{48}$/) });
export const syncPushSchema = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(ITEM_KINDS),
        id: itemId,
        updatedAt: z.number().int().positive(),
        deleted: z.boolean().optional(),
        data: z.string().max(ACCOUNT_LIMITS.maxItem).optional(),
      }),
    )
    .max(40),
});

// ---- scheduled work ---------------------------------------------------------------------------------

/** "watch": Viktor checks up to three addresses on the chain and writes what changed (no LLM). */
export const SCHEDULE_KINDS = ["task", "weekly", "meeting", "brief", "watch"] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];
export const CADENCES = ["daily", "weekdays", "weekly"] as const;
export type Cadence = (typeof CADENCES)[number];

/** Who can work on a schedule: people whose work fits one well-written report. */
export const SCHEDULE_PEOPLE: EmployeeId[] = ["hana", "leo", "chloe", "freya", "lukas", "diego", "viktor", "marcus", "owen", "lucia", "jason"];

/** A meeting the team held while you were away, to watch in the meeting room. */
export interface MeetingReplay {
  people: EmployeeId[];
  lines: { id: EmployeeId; text: string }[];
}

export interface Schedule {
  id: string;
  kind: ScheduleKind;
  title: string;
  prompt: string;
  who: EmployeeId;
  cadence: Cadence;
  /** 0 Sunday … 6 Saturday (weekly) */
  day: number;
  /** hour of the day, UTC */
  hour: number;
  /** search the web first (news, prices, what's new) */
  web: boolean;
  active: boolean;
  nextRun: number;
  lastRun: number | null;
  lastError: string | null;
}

export const scheduleSaveSchema = z.object({
  id: itemId.optional(),
  kind: z.enum(SCHEDULE_KINDS).default("task"),
  title: z.string().trim().min(2).max(80),
  prompt: z.string().trim().max(1500).default(""),
  who: z.string().refine(isEmployeeId).refine((v) => (SCHEDULE_PEOPLE as string[]).includes(v)) as unknown as z.ZodType<EmployeeId>,
  cadence: z.enum(CADENCES),
  day: z.number().int().min(0).max(6).default(1),
  hour: z.number().int().min(0).max(23),
  web: z.boolean().default(false),
  active: z.boolean().default(true),
});

/** The next run time (seconds) after `from`, for a cadence at `hour` UTC. */
export function nextRunAfter(from: number, cadence: Cadence, hour: number, day: number): number {
  const d = new Date(from * 1000);
  d.setUTCMinutes(0, 0, 0);
  d.setUTCHours(hour);
  for (let i = 0; i < 9; i++) {
    const t = d.getTime() / 1000;
    const wd = d.getUTCDay();
    const ok = cadence === "daily" || (cadence === "weekdays" && wd >= 1 && wd <= 5) || (cadence === "weekly" && wd === day);
    if (ok && t > from) return t;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return from + 86400;
}

/** What else runs in the next `seconds` after `from`: active schedules (not `skipId`), soonest first. */
export function dueWithin(
  list: Pick<Schedule, "id" | "title" | "who" | "cadence" | "hour" | "day" | "active">[],
  from: number,
  seconds: number,
  skipId?: string,
): { title: string; who: EmployeeId; at: number }[] {
  return list
    .filter((s) => s.active && s.id !== skipId)
    .map((s) => ({ title: s.title, who: s.who, at: nextRunAfter(from - 1, s.cadence, s.hour, s.day) }))
    .filter((s) => s.at < from + seconds)
    .sort((a, b) => a.at - b.at);
}
