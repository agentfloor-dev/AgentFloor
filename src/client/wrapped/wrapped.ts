// Office Wrapped in the browser: what this browser already keeps (the progress counts, the cost meter's tasks
// per employee, the pages you published, when you first signed in), plus your streaks from the server, counted
// up into the cards. Nothing is sent unless you make the share card.
import { create } from "zustand";
import { computeWrapped, type WrappedStats } from "../../shared/wrapped";
import { api } from "../api";
import { usePages } from "../pages/pages";
import { TEAM_SIZE, useProgress } from "../progress/progress";
import { levelFor } from "../progress/xp";
import { useStore } from "../store";
import { useCost } from "../trust/cost";

interface WrappedState {
  open: boolean;
  stats: WrappedStats | null;
  loading: boolean;
}
export const useWrapped = create<WrappedState>(() => ({ open: false, stats: null, loading: false }));

const SEEN_KEY = "agentfloor.wrappedSeen";

/** Count it all up now (the server's streaks when it answers, this browser's own when it doesn't). */
export async function gatherWrapped(): Promise<WrappedStats> {
  const { p } = useProgress.getState();
  const totals = useCost.getState().totals;
  const mine = usePages.getState().mine;
  const perEmployee = Object.fromEntries(Object.entries(totals).map(([id, t]) => [id, t?.tasks ?? 0]));
  const firsts = [...Object.values(p.badges), Number(localStorage.getItem("agentfloor.account.since") || 0)].filter((t) => t > 0);
  let server = { streakBest: p.bestStreak || p.streak, weeksBest: 0, invites: 0, nick: null as string | null };
  try {
    const me = await api.rewards(useStore.getState().visitorId);
    server = { streakBest: Math.max(me.streak.best, me.streak.days, p.bestStreak, p.streak), weeksBest: me.week.best, invites: me.invite.counted, nick: me.nick };
  } catch {
    /* offline: this browser's own streak */
  }
  return computeWrapped({
    counts: p.counts,
    perEmployee,
    met: p.employees,
    teamSize: TEAM_SIZE,
    level: levelFor(p.xp),
    xp: p.xp,
    badges: Object.keys(p.badges).length,
    games: mine.filter((m) => m.kind === "game").length,
    since: firsts.length ? Math.min(...firsts) : null,
    ...server,
  });
}


export const wrappedUi = {
  async open() {
    useWrapped.setState({ open: true, loading: true });
    localStorage.setItem(SEEN_KEY, "1");
    const stats = await gatherWrapped();
    useWrapped.setState({ stats, loading: false });
  },
  close: () => useWrapped.setState({ open: false }),
  /** has this browser played it yet (Rosa mentions it once) */
  seen: () => localStorage.getItem(SEEN_KEY) === "1",
};
if (import.meta.env.DEV) (window as unknown as { __wrappedUi?: typeof wrappedUi }).__wrappedUi = wrappedUi;
