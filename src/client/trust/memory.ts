// Memory per employee: short notes each employee keeps about you, in this browser. You can add your own
// ("Diego, remember we never offer discounts"), your feedback on a result is noted for everyone who worked
// on it, and each finished task leaves a one-line note. The notes ride along with that employee's work
// and chats, as reference, and you can see, edit and forget them on their profile.
import { create } from "zustand";
import type { EmployeeId } from "../../shared/team";

export interface MemoryNote {
  id: string;
  text: string;
  at: number;
  source: "you" | "feedback" | "task";
}

const KEY = "agentfloor.memory";
const MAX_PER = 14;
const MAX_TASK_NOTES = 4;
export const MEMORY_TEXT = 200;

function load(): Partial<Record<EmployeeId, MemoryNote[]>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

export const useMemory = create<{ notes: Partial<Record<EmployeeId, MemoryNote[]>> }>(() => ({ notes: load() }));

function save(notes: Partial<Record<EmployeeId, MemoryNote[]>>) {
  useMemory.setState({ notes });
  try {
    localStorage.setItem(KEY, JSON.stringify(notes));
  } catch {
    /* storage full */
  }
}

const clean = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, MEMORY_TEXT);

export const memory = {
  of: (id: EmployeeId) => useMemory.getState().notes[id] ?? [],
  add(id: EmployeeId, text: string, source: MemoryNote["source"]) {
    const t = clean(text);
    if (t.length < 3) return;
    const all = { ...useMemory.getState().notes };
    let list = (all[id] ?? []).filter((n) => n.text.toLowerCase() !== t.toLowerCase());
    list = [{ id: crypto.randomUUID(), text: t, at: Date.now(), source }, ...list];
    // task notes are the first to go; yours and your feedback stay longer
    const tasks = list.filter((n) => n.source === "task");
    if (tasks.length > MAX_TASK_NOTES) {
      const drop = new Set(tasks.slice(MAX_TASK_NOTES).map((n) => n.id));
      list = list.filter((n) => !drop.has(n.id));
    }
    all[id] = list.slice(0, MAX_PER);
    save(all);
  },
  edit(id: EmployeeId, noteId: string, text: string) {
    const t = clean(text);
    const all = { ...useMemory.getState().notes };
    all[id] = (all[id] ?? []).map((n) => (n.id === noteId ? { ...n, text: t, source: "you" as const } : n)).filter((n) => n.text.length >= 3);
    save(all);
  },
  forget(id: EmployeeId, noteId?: string) {
    const all = { ...useMemory.getState().notes };
    if (noteId) all[id] = (all[id] ?? []).filter((n) => n.id !== noteId);
    else delete all[id];
    save(all);
  },
  /** what goes with this employee's work (newest first, within the size the worker takes) */
  block(id: EmployeeId): string | undefined {
    const list = memory.of(id);
    if (!list.length) return undefined;
    const label = { you: "You told me", feedback: "Your feedback", task: "Earlier work" } as const;
    let out = "";
    for (const n of list) {
      const line = `- ${label[n.source]}: ${n.text}\n`;
      if (out.length + line.length > 1900) break;
      out += line;
    }
    return out.trim();
  },
};

/** "remember …" in a chat: the employee keeps it. Returns the note when there was one. */
export function rememberFrom(message: string): string | null {
  const m = /^\s*(?:please\s+)?remember(?:\s+that)?[:,]?\s+(.{3,})$/i.exec(message);
  return m ? clean(m[1]) : null;
}
