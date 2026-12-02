// Onchain Desk (floor 2): six people read the chain for the visitor and write a chain kit, one section
// each. The chain data is read once, by code, when the job starts (on every chain the desk reads),
// and every section is written from that data. Read-only: nothing is signed or sent.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const ONCHAIN_LIMITS = { steps: 10, ttlSeconds: 3 * 3600, maxBrief: 50_000, maxSection: 14_000, maxFacts: 18_000 } as const;

export const ONCHAIN_ROLES = ["overview", "contract", "holders", "tokenomics", "safety", "faq"] as const;
export type OnchainRole = (typeof ONCHAIN_ROLES)[number];

/** Who writes each section, in order, and its heading in the kit. */
export const ONCHAIN_SECTIONS: { role: OnchainRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "overview", who: "viktor", title: "What the chain says", status: ["Reading the chain…", "Checking every chain…", "Writing the verdict…"] },
  { role: "contract", who: "nadia", title: "Contract review", status: ["Reading the contract…", "Checking the owner's powers…", "Looking for traps…"] },
  { role: "holders", who: "ines", title: "Holders and liquidity", status: ["Mapping the holders…", "Labelling the big wallets…", "Checking the pools…"] },
  { role: "tokenomics", who: "felipe", title: "Tokenomics", status: ["Building the supply table…", "Checking the allocation…", "Writing the formulas…"] },
  { role: "safety", who: "tobias", title: "Safety checklist", status: ["Checking the approvals…", "Looking for scam signs…", "Writing the checklist…"] },
  { role: "faq", who: "mei", title: "Plain summary and FAQ", status: ["Writing it in plain words…", "Answering the questions…", "Polishing the glossary…"] },
];

export const onchainStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(10_000).optional() });
export const onchainStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  /** the chain data read when the job started */
  facts: z.string().max(ONCHAIN_LIMITS.maxFacts).optional(),
  /** the sections written so far */
  brief: z.string().max(ONCHAIN_LIMITS.maxBrief).default(""),
});

export interface OnchainStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
  /** the chain data block for the prompts ("" when nothing onchain was pasted) */
  facts: string;
  /** how many addresses or transactions were read, and on which chains */
  items: number;
  chains: string[];
}

/** The chains the desk reads (kept here so the UI and docs say the same thing as the worker). */
export const ONCHAIN_CHAINS = ["Ethereum", "Base", "Arbitrum", "Optimism", "Polygon", "BNB Chain", "Avalanche", "Gnosis", "Robinhood Chain", "Solana"] as const;

/** Does a request look like it's for Onchain Desk (an address, a hash, or chain words)? */
export function looksOnchain(text: string): boolean {
  return /\b0x[a-fA-F0-9]{40}\b|\b0x[a-fA-F0-9]{64}\b/.test(text) || /\b(token|tokenomics|smart contract|wallet|airdrop|rug ?pull|honeypot|approvals?|on-?chain|blockchain|vesting|liquidity pool|erc-?8004|agent id)\b/i.test(text) || /\bagent\s+#\d/i.test(text);
}

// ---------------------------------------------------------------------------------------------
// Desk tools without the LLM: the burn tracker, comparing two tokens, and the watchlist schedule.

const ADDR = /^0x[a-fA-F0-9]{40}$/;

/** Where burned tokens go: the "dead" address and the zero address. */
export const BURN_ADDRESSES = ["0x000000000000000000000000000000000000dEaD", "0x0000000000000000000000000000000000000000"] as const;

/** Tokens sent to the burn addresses, and (when the whole window could be read) burns per UTC day. */
export interface BurnReport {
  chain: string;
  chainKey: string;
  token: string;
  symbol: string | null;
  decimals: number;
  /** in whole tokens */
  totalSupply: number;
  /** what the burn addresses hold now, in whole tokens */
  burned: number;
  /** burned as a percent of the total supply (2 decimals) */
  burnedPct: number;
  byAddress: { address: string; amount: number }[];
  /** null when the history couldn't be read in full (never a partial history) */
  byDay: { day: string; amount: number; transfers: number }[] | null;
  /** the first day of the history window (YYYY-MM-DD) */
  historyFrom: string | null;
  readAt: string;
  explorer: string;
}

export const onchainCompareSchema = z.object({ visitorId: visitorIdSchema, a: z.string().trim().regex(ADDR), b: z.string().trim().regex(ADDR) });

/** One side of a token comparison: facts read from the chain and automated checks, nothing written by a model. */
export interface CompareSide {
  address: string;
  chain: string | null;
  name: string | null;
  symbol: string | null;
  totalSupply: string | null;
  owner: string | null;
  ownershipRenounced: boolean | null;
  upgradeable: boolean | null;
  powers: string[];
  riskFlags: string[] | null;
  buyTax: number | null;
  sellTax: number | null;
  holders: number | null;
  /** the top 10 holders together, percent of supply */
  top10Share: number | null;
  liquidityUsd: number | null;
  liquidityLocked: boolean | null;
  sourceVerified: boolean | null;
  explorer: string | null;
  /** set when the address isn't a token on any chain the desk reads */
  error?: string;
}

export interface CompareRes {
  a: CompareSide;
  b: CompareSide;
  readAt: string;
}

/** A compact snapshot of a watched address, kept between runs of a watchlist schedule. */
export interface WatchSnap {
  address: string;
  chain: string | null;
  kind: "token" | "wallet" | "contract" | "empty";
  /** a token's symbol and name, for news about it (not compared between runs) */
  symbol?: string | null;
  name?: string | null;
  owner?: string | null;
  renounced?: boolean | null;
  supply?: string;
  holders?: number | null;
  top10?: number | null;
  liquidityUsd?: number | null;
  flags?: string[];
  approvals?: { spender: string; token: string; unlimited: boolean }[];
  native?: string;
  /** ms */
  takenAt: number;
}

export const WATCH_MAX = 3;

/** The EVM addresses in a watchlist prompt (any separators), distinct and lowercased, in order. */
export function watchAddresses(text: string): string[] {
  return [...new Set((text.match(/\b0x[a-fA-F0-9]{40}\b/g) ?? []).map((a) => a.toLowerCase()))];
}

export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (s: string | undefined) => (s === undefined ? NaN : Number(s.replace(/,/g, "")));
const usd = (n: number) => `$${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const count = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Burns grouped by UTC day (oldest first): `t` is a unix time in seconds, `amount` in whole tokens. */
export function burnDays(entries: { t: number; amount: number }[]): { day: string; amount: number; transfers: number }[] {
  const by = new Map<string, { amount: number; transfers: number }>();
  for (const e of entries) {
    const day = new Date(e.t * 1000).toISOString().slice(0, 10);
    const d = by.get(day) ?? { amount: 0, transfers: 0 };
    d.amount += e.amount;
    d.transfers++;
    by.set(day, d);
  }
  return [...by].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([day, d]) => ({ day, amount: round2(d.amount), transfers: d.transfers }));
}

/** A block's time (seconds) estimated on the line through two known blocks. */
export function interpolateTime(block: number, a: { n: number; t: number }, b: { n: number; t: number }): number {
  if (b.n === a.n) return a.t;
  return Math.round(a.t + ((block - a.n) * (b.t - a.t)) / (b.n - a.n));
}

const approvalKey = (x: { spender: string; token: string }) => `${x.spender.toLowerCase()}|${x.token.toLowerCase()}`;

/** What changed between two snapshots of a watched address, as plain-English lines ([] when nothing did). */
export function watchDiff(prev: WatchSnap | null, next: WatchSnap): string[] {
  if (!prev) return ["First check: this snapshot is the baseline, so changes show up from the next check."];
  if (prev.kind !== next.kind) return [`It now reads as ${next.kind === "empty" ? "empty" : `a ${next.kind}`} (last time it was ${prev.kind === "empty" ? "empty" : `a ${prev.kind}`}).`];
  if (prev.chain !== next.chain) return [`Read on ${next.chain ?? "no chain"} this time (last time on ${prev.chain ?? "no chain"}), so these figures are a new baseline.`];
  const out: string[] = [];
  if (next.kind === "token") {
    const po = prev.owner?.toLowerCase() ?? null, no = next.owner?.toLowerCase() ?? null;
    if (po !== no && prev.owner !== undefined && next.owner !== undefined) {
      if (next.renounced && !prev.renounced) out.push(`Ownership was renounced (the owner was ${po ? shortAddress(po) : "unknown"}).`);
      else if (!no) out.push(`The contract no longer reports an owner (it was ${po ? shortAddress(po) : "unknown"}).`);
      else out.push(`Owner changed from ${po ? shortAddress(po) : "none"} to ${shortAddress(no)}.`);
    }
    const ps = num(prev.supply), ns = num(next.supply);
    if (Number.isFinite(ps) && Number.isFinite(ns) && ps !== ns) {
      out.push(ns > ps ? `Supply went up from ${prev.supply} to ${next.supply}: new tokens were minted.` : `Supply went down from ${prev.supply} to ${next.supply}: tokens were burned.`);
    }
    if (prev.holders != null && next.holders != null && prev.holders !== next.holders) {
      const d = next.holders - prev.holders;
      out.push(`Holders ${d > 0 ? "up" : "down"} by ${count(Math.abs(d))} (${count(prev.holders)} to ${count(next.holders)}).`);
    }
    if (prev.top10 != null && next.top10 != null && Math.abs(next.top10 - prev.top10) >= 2) {
      out.push(`The top 10 holders' share moved from ${round2(prev.top10)}% to ${round2(next.top10)}%.`);
    }
    const pl = prev.liquidityUsd ?? null, nl = next.liquidityUsd ?? null;
    if (pl !== null && pl > 0 && nl === 0) out.push(`Liquidity removed: it was ${usd(pl)}, now $0.`);
    else if (pl !== null && pl > 0 && nl === null && next.liquidityUsd !== undefined) out.push(`No liquidity pool found this time (it was ${usd(pl)}): the liquidity may have been removed.`);
    else if ((pl === null || pl === 0) && nl !== null && nl > 0) out.push(`Liquidity added: ${usd(nl)}.`);
    else if (pl !== null && pl > 0 && nl !== null && Math.abs(nl - pl) / pl >= 0.2) out.push(`Liquidity went ${nl > pl ? "up" : "down"} by ${Math.round((Math.abs(nl - pl) / pl) * 100)}% (${usd(pl)} to ${usd(nl)}).`);
    if (prev.flags && next.flags) {
      for (const f of next.flags) if (!prev.flags.includes(f)) out.push(`New risk flag: ${f}.`);
      for (const f of prev.flags) if (!next.flags.includes(f)) out.push(`Risk flag no longer reported: ${f}.`);
    }
  }
  if (next.kind === "wallet") {
    if (prev.approvals && next.approvals) {
      const before = new Map(prev.approvals.map((x) => [approvalKey(x), x]));
      const now = new Map(next.approvals.map((x) => [approvalKey(x), x]));
      for (const [k, x] of now) {
        const was = before.get(k);
        if (!was) out.push(`New ${x.unlimited ? "unlimited " : ""}approval: ${x.token} for spender ${shortAddress(x.spender)}.`);
        else if (x.unlimited && !was.unlimited) out.push(`The approval of ${x.token} for spender ${shortAddress(x.spender)} is now unlimited.`);
      }
      for (const [k, x] of before) if (!now.has(k)) out.push(`Approval gone (revoked or used up): ${x.token} for spender ${shortAddress(x.spender)}.`);
    }
    if (prev.native !== undefined && next.native !== undefined && prev.native !== next.native) out.push(`Native balance changed from ${prev.native} to ${next.native}.`);
  }
  return out;
}

/** The "Now" facts of a snapshot, as rows for a small table. */
export function watchFacts(s: WatchSnap): [string, string][] {
  const rows: [string, string][] = [["Kind", s.kind]];
  if (s.kind === "token") {
    if (s.supply !== undefined) rows.push(["Total supply", s.supply]);
    if (s.owner !== undefined) rows.push(["Owner", s.renounced ? "renounced" : s.owner ? shortAddress(s.owner) : "none reported"]);
    if (s.holders != null) rows.push(["Holders", count(s.holders)]);
    if (s.top10 != null) rows.push(["Top 10 share", `${round2(s.top10)}%`]);
    if (s.liquidityUsd !== undefined) rows.push(["Liquidity", s.liquidityUsd === null ? "no pool found" : usd(s.liquidityUsd)]);
    if (s.flags) rows.push(["Risk flags", s.flags.length ? s.flags.join("; ") : "none reported"]);
  }
  if (s.kind === "wallet") {
    if (s.native !== undefined) rows.push(["Native balance", s.native]);
    if (s.approvals) rows.push(["Open approvals", `${s.approvals.length} (${s.approvals.filter((a) => a.unlimited).length} unlimited)`]);
  }
  return rows;
}

/** One address's section of a watchlist result. */
export function watchSection(s: WatchSnap, changes: string[]): string {
  const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\s+/g, " ");
  const facts = watchFacts(s).map(([k, v]) => `| ${k} | ${cell(v)} |`).join("\n");
  return `## ${shortAddress(s.address)} on ${s.chain ?? "no chain found"}\n\n**What changed**\n\n${changes.length ? changes.map((l) => `- ${l}`).join("\n") : "Nothing changed since the last check."}\n\n**Now**\n\n| Fact | Value |\n| --- | --- |\n${facts}`;
}
