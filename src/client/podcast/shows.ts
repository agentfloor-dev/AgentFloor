// The podcast shows this visitor made, with their keys (kept only in this browser; the server stores a hash),
// and which one the next episode joins ("" = a new show).
import { create } from "zustand";
import type { SavedShow } from "../../shared/podcast";

const KEY = "agentfloor.podcast.shows";
const PICK = "agentfloor.podcast.pick";

const load = (): SavedShow[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && /^[a-z0-9]{10}$/.test(x.id) && /^[A-Za-z0-9]{24}$/.test(x.key) && typeof x.title === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
};

export const useShows = create<{ shows: SavedShow[]; pick: string }>(() => {
  const shows = load();
  let pick = "";
  try {
    pick = localStorage.getItem(PICK) ?? "";
  } catch {
    /* no storage */
  }
  return { shows, pick: shows.some((s) => s.id === pick) ? pick : "" };
});

const persist = () => {
  const { shows, pick } = useShows.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify(shows));
    localStorage.setItem(PICK, pick);
  } catch {
    /* storage full */
  }
};

export const showsUi = {
  save(s: SavedShow) {
    const shows = [s, ...useShows.getState().shows.filter((x) => x.id !== s.id)].slice(0, 20);
    useShows.setState({ shows });
    persist();
  },
  rename(id: string, title: string) {
    useShows.setState({ shows: useShows.getState().shows.map((x) => (x.id === id ? { ...x, title } : x)) });
    persist();
  },
  remove(id: string) {
    const { shows, pick } = useShows.getState();
    useShows.setState({ shows: shows.filter((x) => x.id !== id), pick: pick === id ? "" : pick });
    persist();
  },
  /** "" starts a new show */
  pick(id: string) {
    useShows.setState({ pick: id });
    persist();
  },
  keyOf: (id: string) => useShows.getState().shows.find((x) => x.id === id)?.key,
};
