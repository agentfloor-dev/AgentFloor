// The event pages this visitor published, with their keys (kept only in this browser; the server stores a hash).
import { create } from "zustand";
import type { SavedEvent } from "../../shared/events";

const KEY = "agentfloor.events.mine";
const load = (): SavedEvent[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && /^[a-z0-9]{10}$/.test(x.id) && /^[A-Za-z0-9]{24}$/.test(x.key) && typeof x.name === "string").slice(0, 30) : [];
  } catch {
    return [];
  }
};
export const useSavedEvents = create<{ list: SavedEvent[] }>(() => ({ list: load() }));
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(useSavedEvents.getState().list));
  } catch {
    /* storage full */
  }
};
export const savedEvents = {
  save(e: SavedEvent) {
    useSavedEvents.setState({ list: [e, ...useSavedEvents.getState().list.filter((x) => x.id !== e.id)].slice(0, 30) });
    persist();
  },
  remove(id: string) {
    useSavedEvents.setState({ list: useSavedEvents.getState().list.filter((x) => x.id !== id) });
    persist();
  },
  keyOf: (id: string) => useSavedEvents.getState().list.find((x) => x.id === id)?.key,
};
