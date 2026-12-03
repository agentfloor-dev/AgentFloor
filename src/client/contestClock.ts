// The contest's clock on the client. In development, `?contestAt=<UTC ms>` (kept in this tab) pretends it's
// another moment, to try entering, voting and the reveal before December 7; the server honours the same
// moment only locally.
import { contestPhase, type ContestPhase } from "../shared/contest";

const KEY = "agentfloor.contestAt";

export function contestTestAt(): number | null {
  if (!import.meta.env.DEV) return null;
  try {
    const q = new URLSearchParams(location.search).get("contestAt");
    if (q) sessionStorage.setItem(KEY, q);
    const v = Number(q ?? sessionStorage.getItem(KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

export const contestNow = () => contestTestAt() ?? Date.now();
export const contestPhaseNow = (): ContestPhase => contestPhase(contestNow());
