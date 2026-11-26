// The office task board: cards follow real work (team subtasks, meeting action items, document
// jobs) and the visitor's own sticky notes. Stored in this browser's localStorage.
import { create } from "zustand";
import type { EmployeeId } from "../../shared/team";
import { normalizeCards, prune, shortTitle, type Card, type CardSource, type Column } from "./cards";

const KEY = "agentfloor.board";

function load(): Card[] {
  try {
    // cards left "in progress" by a closed tab can't finish any more
    return normalizeCards(JSON.parse(localStorage.getItem(KEY) ?? "[]")).map((c) =>
      c.col === "doing" && c.source !== "manual" ? { ...c, col: "todo" as Column } : c,
    );
  } catch {
    return [];
  }
}

export const useBoard = create<{ cards: Card[]; open: boolean }>(() => ({ cards: load(), open: false }));

function save(cards: Card[]) {
  const next = prune(cards);
  useBoard.setState({ cards: next });
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full: keep in memory */
  }
}

export const board = {
  add(title: string, source: CardSource, opts: { who?: EmployeeId; col?: Column; color?: string } = {}): string {
    const now = Date.now();
    const card: Card = { id: crypto.randomUUID(), title: shortTitle(title, source === "manual" ? 100 : 70), col: opts.col ?? "todo", source, who: opts.who, color: opts.color, createdAt: now, updatedAt: now };
    save([...useBoard.getState().cards, card]);
    return card.id;
  },
  move(id: string, col: Column) {
    save(useBoard.getState().cards.map((c) => (c.id === id && c.col !== col ? { ...c, col, updatedAt: Date.now() } : c)));
  },
  update(id: string, patch: Partial<Pick<Card, "title" | "who" | "resultId" | "col">>) {
    save(useBoard.getState().cards.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c)));
  },
  linkResult(ids: string[], resultId: string) {
    const set = new Set(ids);
    save(useBoard.getState().cards.map((c) => (set.has(c.id) ? { ...c, resultId, col: "done" as Column, updatedAt: Date.now() } : c)));
  },
  remove(id: string) {
    save(useBoard.getState().cards.filter((c) => c.id !== id));
  },
  clearDone() {
    save(useBoard.getState().cards.filter((c) => c.col !== "done"));
  },
};
