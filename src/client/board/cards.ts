// Task board cards: pure helpers (no storage) so they can be unit-tested.
import type { EmployeeId } from "../../shared/team";

export type Column = "todo" | "doing" | "done";
export const COLUMNS: { id: Column; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "In progress" },
  { id: "done", label: "Done" },
];

export type CardSource = "team" | "meeting" | "doc" | "manual";
export const NOTE_COLORS = ["#FFE58A", "#BFE3FF", "#C8F2D0", "#FFD1DC", "#E3D7FF"] as const;

export interface Card {
  id: string;
  title: string;
  col: Column;
  source: CardSource;
  who?: EmployeeId;
  /** Result this card's work ended up in (results only live in the open tab). */
  resultId?: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export const MAX_CARDS = 100;

/** Keep the board at MAX_CARDS: drop the oldest Done cards first, then the oldest of the rest. */
export function prune(cards: Card[], max = MAX_CARDS): Card[] {
  if (cards.length <= max) return cards;
  const extra = cards.length - max;
  const byAge = (a: Card, b: Card) => a.updatedAt - b.updatedAt;
  const done = cards.filter((c) => c.col === "done").sort(byAge);
  const drop = new Set(done.slice(0, extra).map((c) => c.id));
  if (drop.size < extra) {
    const rest = cards.filter((c) => !drop.has(c.id)).sort(byAge);
    for (const c of rest.slice(0, extra - drop.size)) drop.add(c.id);
  }
  return cards.filter((c) => !drop.has(c.id));
}

/** A short card title from a longer instruction: first sentence, trimmed to `max` characters. */
export function shortTitle(text: string, max = 70): string {
  const first = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/)[0] ?? "";
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
}

export function normalizeCards(raw: unknown): Card[] {
  if (!Array.isArray(raw)) return [];
  const cols: Column[] = ["todo", "doing", "done"];
  return raw
    .filter((c): c is Card => !!c && typeof c === "object" && typeof c.id === "string" && typeof c.title === "string" && cols.includes(c.col))
    .map((c) => ({ ...c, title: c.title.slice(0, 120) }))
    .slice(0, MAX_CARDS);
}
