// Rosa's first-day quests in the browser: which are done (read from what the browser already keeps: the progress
// counts, the floors seen, the handoffs, Wrapped), a little XP and a word from Rosa for each, and the card's state.
import { create } from "zustand";
import { QUESTS, doneCount, questsDone, type QuestId } from "../../shared/quests";
import { wrappedOpen } from "../../shared/wrapped";
import { useHandoffs } from "../handoffs";
import { award, useProgress } from "../progress/progress";
import { services } from "../services";
import { actions, useStore } from "../store";
import { useWrapped, wrappedUi } from "../wrapped/wrapped";

const FLOORS_KEY = "agentfloor.floorsSeen";
const DONE_KEY = "agentfloor.quests";
const HIDE_KEY = "agentfloor.questsHidden";

const loadFloors = (): number[] => {
  try {
    const v = JSON.parse(localStorage.getItem(FLOORS_KEY) || "[1]");
    return Array.isArray(v) ? v.filter((x) => [1, 2, 3, 4, 5].includes(x)) : [1];
  } catch {
    return [1];
  }
};
const loadDone = (): QuestId[] => {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

interface QuestState {
  floors: number[];
  /** quests already rewarded (so the word and the XP come once) */
  rewarded: QuestId[];
  hidden: boolean;
}
export const useQuests = create<QuestState>(() => ({ floors: loadFloors(), rewarded: loadDone(), hidden: localStorage.getItem(HIDE_KEY) === "1" }));

/** Which quests are done right now. */
export function currentQuests(): Record<QuestId, boolean> {
  const p = useProgress.getState().p;
  return questsDone({
    images: p.counts.images,
    sites: p.counts.sites,
    floorsSeen: useQuests.getState().floors,
    handoffs: useHandoffs.getState().list.length,
    wrappedSeen: localStorage.getItem("agentfloor.wrappedSeen") === "1",
    wrappedOpen: wrappedOpen(),
  });
}

/** Reward the newly done ones: XP, and Rosa says so. */
export function checkQuests() {
  const d = currentQuests();
  const { rewarded } = useQuests.getState();
  const fresh = QUESTS.filter((q) => d[q.id] && !rewarded.includes(q.id));
  if (!fresh.length) return;
  const next = [...rewarded, ...fresh.map((q) => q.id)];
  useQuests.setState({ rewarded: next });
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(next));
  } catch {
    /* storage full */
  }
  for (const _ of fresh) award("challenge");
  const all = doneCount(d) === QUESTS.length;
  const q = fresh[fresh.length - 1];
  services.scene?.say("rosa", all ? "All five done. Welcome to the office!" : `Nice: “${q.title}” is done.`, 3);
  actions.toast(all ? "First day done: all five quests. Welcome to the office!" : `Quest done: ${q.title}. ${doneCount(d)} of ${QUESTS.length}.`);
}

export const questsUi = {
  hide() {
    useQuests.setState({ hidden: true });
    localStorage.setItem(HIDE_KEY, "1");
  },
  /** point the way to a quest */
  start(id: QuestId) {
    const scene = services.scene;
    switch (id) {
      case "picture":
        useStore.setState({ outputKind: "image", draft: "A cozy winter café window at night, warm lights and snow, flat illustration" });
        document.getElementById("task")?.focus();
        return;
      case "website":
        useStore.setState({ outputKind: "site", draft: "A one-page website for my small business: what we do, prices, opening hours and how to get in touch" });
        document.getElementById("task")?.focus();
        return;
      case "floor4":
        scene?.setFloor(4);
        return;
      case "handoff":
        actions.toast("Under a kit's result, look for “Send to …”: a signed offer at People Desk, pre-orders at Commerce Desk, a contract at Legal Desk or an inbox at Support Desk.");
        return;
      case "wrapped":
        void wrappedUi.open();
        return;
    }
  },
};

/** Keep track of the floors seen, and check the quests when anything they read changes. */
export function bindQuests(scene: { onFloor: (fn: (f: 1 | 2 | 3 | 4 | 5) => void) => void }) {
  // what was already done before the quests existed counts, quietly (no word, no XP)
  const d = currentQuests();
  const already = QUESTS.filter((q) => d[q.id]).map((q) => q.id);
  const merged = [...new Set([...useQuests.getState().rewarded, ...already])];
  useQuests.setState({ rewarded: merged });
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(merged));
  } catch {
    /* storage full */
  }
  scene.onFloor((f) => {
    const s = useQuests.getState();
    if (!s.floors.includes(f)) {
      const floors = [...s.floors, f];
      useQuests.setState({ floors });
      try {
        localStorage.setItem(FLOORS_KEY, JSON.stringify(floors));
      } catch {
        /* storage full */
      }
      checkQuests();
    }
  });
  useProgress.subscribe(() => checkQuests());
  useHandoffs.subscribe(() => checkQuests());
  useWrapped.subscribe(() => checkQuests());
}
