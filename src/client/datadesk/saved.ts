// The dashboards this visitor published, with their keys (kept only in this browser; the server stores a hash).
import { create } from "zustand";

export interface SavedDash {
  id: string;
  key: string;
  title: string;
}
const KEY = "agentfloor.dash.mine";
const load = (): SavedDash[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && /^[a-z0-9]{10}$/.test(x.id) && /^[A-Za-z0-9]{24}$/.test(x.key) && typeof x.title === "string").slice(0, 30) : [];
  } catch {
    return [];
  }
};
export const useSavedDash = create<{ list: SavedDash[] }>(() => ({ list: load() }));
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(useSavedDash.getState().list));
  } catch {
    /* storage full */
  }
};
export const savedDash = {
  save(d: SavedDash) {
    useSavedDash.setState({ list: [d, ...useSavedDash.getState().list.filter((x) => x.id !== d.id)].slice(0, 30) });
    persist();
  },
  remove(id: string) {
    useSavedDash.setState({ list: useSavedDash.getState().list.filter((x) => x.id !== id) });
    persist();
  },
};
