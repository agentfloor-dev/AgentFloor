// Getting people into the Holiday Build Contest: how many entries you have (so nothing nags once you're in),
// a brief to start from, a word when something you made could be entered, and Rosa's daily reminder.
import { create } from "zustand";
import { CONTEST_LIMITS, contestDaysLeft, daysLeftLabel, type CONTEST_IDEAS } from "../shared/contest";
import { api } from "./api";
import { contestNow, contestPhaseNow } from "./contestClock";
import { localDay } from "./progress/xp";
import { actions, useStore, type OutputKind } from "./store";

interface ContestMe {
  /** your entries, or null before the office answers */
  entries: number | null;
  nick: string | null;
}
export const useContestMe = create<ContestMe>(() => ({ entries: null, nick: null }));

const ROSA_KEY = "agentfloor.contestRosa";
const NUDGE_KEY = "agentfloor.contestNudge";

export const contestNudge = {
  open: () => contestPhaseNow() === "open",
  daysLeft: () => contestDaysLeft(contestNow()),
  label: () => daysLeftLabel(contestDaysLeft(contestNow())),
  /** room for another entry */
  canEnter: () => contestPhaseNow() === "open" && (useContestMe.getState().entries ?? 0) < CONTEST_LIMITS.entriesPerVisitor,
  async refresh() {
    const visitorId = useStore.getState().visitorId;
    if (!visitorId || contestPhaseNow() !== "open") return;
    try {
      const r = await api.contest(visitorId);
      useContestMe.setState({ entries: r.me.entries, nick: r.me.nick });
    } catch {
      /* the card still shows; the count comes next time */
    }
  },
  entered: () => useContestMe.setState((s) => ({ entries: (s.entries ?? 0) + 1 })),
  /** start one of the contest's briefs: it goes in the task box, with the right output picked */
  start(idea: (typeof CONTEST_IDEAS)[number]) {
    const out: OutputKind = idea.kind === "poster" ? "image" : idea.kind;
    useStore.setState({ draft: idea.brief, outputKind: out });
    document.getElementById("task")?.focus();
    actions.toast("The brief is in the task box. Press Give to Jason, then publish it and enter it.");
  },
};

/** Rosa says how long is left, once a day, while entries are open and you have none. */
export function rosaReminder(say: (text: string) => void) {
  if (!contestNudge.open() || (useContestMe.getState().entries ?? 0) > 0) return;
  const today = localDay();
  if (localStorage.getItem(ROSA_KEY) === today) return;
  localStorage.setItem(ROSA_KEY, today);
  const left = contestNudge.daysLeft();
  say(left <= 1 ? "Last day to enter the Holiday Build Contest!" : `${left} days left in the Holiday Build Contest. Build something and enter it!`);
}

// A website, app, game or picture just came back: say it can be entered (once a day, and not once you're in).
let seen = useStore.getState().results[0]?.id ?? null;
useStore.subscribe((s) => {
  const r = s.results[0];
  const top = r?.id ?? null;
  if (top === seen) return;
  seen = top;
  // work brought back from earlier (My work, your account) isn't new
  if (r && Date.now() - r.createdAt > 120_000) return;
  if (!r || !contestNudge.canEnter() || (useContestMe.getState().entries ?? 0) > 0) return;
  const kind = r.extra?.kind;
  const what = kind === "site" ? "website" : kind === "app" ? "app" : kind === "game" ? "game" : kind === "images" && r.extra?.kind === "images" && r.extra.images.some((i) => i.sig) ? "picture" : null;
  if (!what) return;
  const today = localDay();
  if (localStorage.getItem(NUDGE_KEY) === today) return;
  localStorage.setItem(NUDGE_KEY, today);
  window.setTimeout(() => actions.toast(`This ${what} could win the Holiday Build Contest (${contestNudge.label()}). ${what === "picture" ? "Press Enter as a poster under it." : "Publish it, then press Enter the contest."}`), 2500);
});
