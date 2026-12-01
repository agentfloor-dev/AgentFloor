// "Check Jason's plan first": when it's on, a team task pauses after Jason's first plan (who does what)
// so the visitor can change the instructions, drop someone, then go ahead or cancel.
import { create } from "zustand";
import type { Delegation } from "../shared/api";

const KEY = "agentfloor.checkPlan";

interface PlanState {
  /** the visitor's choice, remembered in this browser */
  on: boolean;
  pending: { note: string; delegations: Delegation[] } | null;
}

export const usePlan = create<PlanState>(() => ({ on: localStorage.getItem(KEY) === "1", pending: null }));

let answer: ((d: Delegation[] | null) => void) | null = null;

export const planUi = {
  setOn(on: boolean) {
    usePlan.setState({ on });
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      /* private mode: lasts for this visit */
    }
  },
  /** Show the plan and wait: the (possibly edited) delegations, or null when the visitor cancels. */
  review(note: string, delegations: Delegation[], signal: AbortSignal): Promise<Delegation[] | null> {
    return new Promise((resolve) => {
      answer = resolve;
      usePlan.setState({ pending: { note, delegations } });
      signal.addEventListener("abort", () => planUi.answer(null), { once: true });
    });
  },
  answer(d: Delegation[] | null) {
    const a = answer;
    answer = null;
    usePlan.setState({ pending: null });
    a?.(d && d.length ? d.map((x) => ({ ...x, instruction: x.instruction.trim() })).filter((x) => x.instruction.length > 0) : null);
  },
};
