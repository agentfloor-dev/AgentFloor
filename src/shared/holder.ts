// $AGFL holder perks: tiers, what each unlocks, and the request shapes. Utility inside the office only.
import { z } from "zod";
import { visitorIdSchema } from "./api";

/** 0: not verified (or below the minimum) · 1: Holder · 2: Supporter */
export type HolderTier = 0 | 1 | 2;
export const TIER_NAME: Record<HolderTier, string> = { 0: "Visitor", 1: "Holder", 2: "Supporter" };
/** Daily limit multiplier for tasks, images, websites and apps. */
export const TIER_FACTOR: Record<HolderTier, number> = { 0: 1, 1: 2, 2: 3 };
/** Hours a verification counts before it has to be re-checked against the chain. */
export const HOLDER_RECHECK_HOURS = 6;
/** The balance must also have been there this long ago (no borrowing tokens for a minute). */
export const HOLDER_HOLD_HOURS = 24;
/** Without a fresh check, perks last this long after the last one. */
export const HOLDER_VALID_HOURS = HOLDER_RECHECK_HOURS + 24;
/** What the tier multiplier applies to. */
export const BOOSTED_KINDS = ["task", "image", "imgcheck", "site", "app", "launch", "commerce", "creative", "voiceover", "agent", "game", "support", "finance", "people", "legal", "podcast", "events", "datadesk"] as const;

/**
 * Partner tokens: holding at least `minBps` basis points of a partner's total supply (checked the same
 * way as $AGFL: the lower of now and the hold window ago) gives that partner's badge and `tier`.
 * Perks don't stack: a wallet gets whichever tier is higher.
 */
export interface HolderPartner {
  id: string;
  name: string;
  symbol: string;
  /** contract on Robinhood Chain */
  address: string;
  /** 10 = 0.1% of total supply */
  minBps: number;
  tier: HolderTier;
  url: string;
}
export const PARTNERS: HolderPartner[] = [
  { id: "paparazzi", name: "Paparazzi", symbol: "PAPA", address: "0x8adb88f79c991d572d82144ae6ca8516df2420fc", minBps: 10, tier: 1, url: "https://paparazzi.fun" },
];
export const partnerById = (id: string | null | undefined) => PARTNERS.find((p) => p.id === id) ?? null;
/** The whole tokens a partner tier needs, from the total supply in base units. */
export function partnerMinimum(totalSupply: bigint, minBps: number, decimals: number): bigint {
  return (totalSupply * BigInt(minBps)) / 10000n / 10n ** BigInt(decimals);
}

/** Hold streak: days a wallet has kept a holder tier without a break, and the badges along the way. */
export const STREAK_DAYS = [30, 90, 180] as const;
export type StreakLevel = 0 | 1 | 2 | 3;
export const streakLevel = (days: number | null | undefined): StreakLevel => (!days || days < 30 ? 0 : days < 90 ? 1 : days < 180 ? 2 : 3);
export const STREAK_NAME: Record<StreakLevel, string> = { 0: "", 1: "30-day holder", 2: "90-day holder", 3: "180-day holder" };
/** Name tag colours for each streak level (level 0 keeps the holder gold). */
export const STREAK_TAG: Record<StreakLevel, { bg: string; fg: string }> = {
  0: { bg: "#F5C451", fg: "#3B2A00" },
  1: { bg: "#E8A23B", fg: "#2A1700" },
  2: { bg: "#B45309", fg: "#FFFFFF" },
  3: { bg: "#7C2D12", fg: "#FDE68A" },
};
/** 90+ days: a seat on the Holder Lounge sofas. */
export const LOUNGE_SEAT_LEVEL: StreakLevel = 2;

/** Burn for more: $AGFL sent to the burn address from your verified wallet buys extra tasks for that day. */
export const BURN_DEFAULTS = { packAgfl: 25_000, packTasks: 5, maxPacks: 4, maxAgeHours: 48 } as const;
export const holderBurnSchema = z.object({ visitorId: visitorIdSchema, tx: z.string().trim().regex(/^0x[0-9a-fA-F]{64}$/) });
export interface BurnClaimRes {
  packs: number;
  tasks: number;
  burned: string;
  day: string;
}

export const holderNonceSchema = z.object({ visitorId: visitorIdSchema });
export const holderVerifySchema = z.object({
  visitorId: visitorIdSchema,
  message: z.string().min(20).max(1000),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
});
export const holderVoteSchema = z.object({ visitorId: visitorIdSchema, pollId: z.number().int().positive(), option: z.number().int().min(0).max(9) });

export interface HolderStatus {
  tier: HolderTier;
  address: string | null;
  /** whole tokens, as text: what counts (held for the whole hold window) and what's there now */
  balance: string | null;
  balanceNow: string | null;
  /** how long tokens must be held before they count */
  holdHours: number;
  /** the minimum balances for each tier, whole tokens */
  mins: { holder: number; supporter: number };
  checkedAt: number | null;
  /** signed proof of the tier for other parts of the office (presence) */
  pass: string | null;
  live: boolean;
  /** the partner whose token gives this wallet its tier or badge (null when none) */
  partner?: { id: string; name: string; symbol: string; url: string } | null;
  /** days this wallet has kept a holder tier without a break (counted from its first verification) */
  streakDays?: number | null;
  streakLevel?: StreakLevel;
  /** burn for more: the pack size and what it gives */
  burn?: { packAgfl: number; packTasks: number; maxPacks: number };
}

export interface Poll {
  id: number;
  question: string;
  options: string[];
  counts: number[];
  closesAt: number | null;
  closed: boolean;
  /** your wallet's choice, when verified */
  mine: number | null;
}
