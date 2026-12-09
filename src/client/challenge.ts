// The daily challenge: one small task a day, the same for everyone (it follows the date), with a streak
// of days in a row. Kept in this browser; finishing it gives a little extra XP.
import { create } from "zustand";
import { award } from "./progress/progress";
import { localDay } from "./progress/xp";
import { actions, useStore } from "./store";
import { challengeFor, streakOf } from "./challenges";
export { challengeFor, CHALLENGES, streakOf, type Challenge } from "./challenges";

const KEY = "agentfloor.challenge";

function load(): { done: string[]; pending: string | null } {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "{}") as { done?: unknown; pending?: unknown };
    return { done: Array.isArray(j.done) ? j.done.filter((x): x is string => typeof x === "string").slice(-120) : [], pending: typeof j.pending === "string" ? j.pending : null };
  } catch {
    return { done: [], pending: null };
  }
}

export const useChallenge = create<{ done: string[]; pending: string | null }>(() => load());
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(useChallenge.getState()));
  } catch {
    /* storage blocked */
  }
};

export const challengeUi = {
  /** Put today's challenge in the task box. */
  start() {
    const today = localDay();
    const c = challengeFor(today);
    useStore.setState({ draft: c.task, outputKind: c.output ?? "auto" });
    useChallenge.setState({ pending: today });
    save();
    document.getElementById("task")?.focus();
  },
};

// The next result after you start it completes the challenge (if it's still the same day).
let seen = useStore.getState().results[0]?.id ?? null;
useStore.subscribe((s) => {
  const top = s.results[0]?.id ?? null;
  if (top === seen) return;
  seen = top;
  // work brought back from earlier (My work, your account) isn't new
  if (top && Date.now() - (s.results[0]?.createdAt ?? 0) > 120_000) return;
  const today = localDay();
  const st = useChallenge.getState();
  if (!top || st.pending !== today || st.done.includes(today)) return;
  useChallenge.setState({ done: [...st.done, today].slice(-120), pending: null });
  save();
  const streak = streakOf(useChallenge.getState().done, today);
  award("challenge");
  actions.toast(streak > 1 ? `Challenge done. ${streak} days in a row.` : "Challenge done. Come back tomorrow for the next one.");
});
