// The public ledger: what the office did each day, counted from the same counters that enforce the
// daily limits (visitors and agents only; the owner's own use isn't counted), and how much of each
// day's AI budget went. No names, no task text, nothing about any one visitor.

/** What the ledger counts, in the order it shows them. `kind` is the usage counter it reads. */
export const LEDGER_ITEMS = [
  { key: "tasks", kind: "task", label: "Team tasks" },
  { key: "chats", kind: "chat", label: "Chat messages" },
  { key: "images", kind: "image", label: "Images" },
  { key: "sites", kind: "site", label: "Websites" },
  { key: "apps", kind: "app", label: "Apps" },
  { key: "meetings", kind: "meeting", label: "Meetings" },
  { key: "launch", kind: "launch", label: "Launch kits" },
  { key: "commerce", kind: "commerce", label: "Commerce kits" },
  { key: "creative", kind: "creative", label: "Creative kits" },
  { key: "onchain", kind: "onchain", label: "Chain kits" },
  { key: "agent", kind: "agent", label: "Agent kits" },
  { key: "games", kind: "game", label: "Games" },
  { key: "support", kind: "support", label: "Support kits" },
  { key: "finance", kind: "finance", label: "Finance kits" },
  { key: "people", kind: "people", label: "People kits" },
  { key: "legal", kind: "legal", label: "Legal kits" },
  { key: "podcast", kind: "podcast", label: "Podcast episodes" },
  { key: "events", kind: "events", label: "Event kits" },
  { key: "datadesk", kind: "datadesk", label: "Data kits" },
  { key: "published", kind: "publish", label: "Pages published" },
  { key: "voice", kind: "voice", label: "Voice messages" },
  { key: "readalouds", kind: "tts", label: "Read-alouds" },
] as const;

export type LedgerKey = (typeof LEDGER_ITEMS)[number]["key"] | "widget" | "scheduled";

export interface LedgerDay {
  /** YYYY-MM-DD, UTC */
  day: string;
  counts: Record<LedgerKey, number>;
  /** browsers that used the office that day */
  visitors: number;
  /** share of that day's AI budget spent, 0 to 100 */
  budgetUsed: number;
}

export interface Ledger {
  updatedAt: number;
  /** oldest first; the last one is today */
  days: LedgerDay[];
  /** "normal": the main models; "fallback": today's budget is used up and the free models answer */
  mode: "normal" | "fallback" | "demo";
}

export const LEDGER_DAYS = 7;

/** The last `n` UTC days, oldest first. */
export function lastDays(n = LEDGER_DAYS, now = Date.now()): string[] {
  return Array.from({ length: n }, (_, i) => new Date(now - (n - 1 - i) * 86400_000).toISOString().slice(0, 10));
}

export const totalOf = (d: LedgerDay) => Object.values(d.counts).reduce((a, b) => a + b, 0);
