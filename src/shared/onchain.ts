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
