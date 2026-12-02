// Approve before anything leaves the office: every result waits for your OK (approve, edit or reject), and
// anything that sends it out (email, share link, Drive, Notion, Canva, publish) asks for it first. You can
// switch the asking off in Office → Approvals. Rejecting notes your reason for everyone who worked on it.
import { create } from "zustand";
import type { EmployeeId } from "../../shared/team";
import { actions, useStore, type Result } from "../store";
import { memory } from "./memory";

const KEY = "agentfloor.approveFirst";

export const useApproval = create<{ on: boolean; ask: { resultId: string; action: string; go: () => void } | null }>(() => ({
  on: (() => {
    try {
      return localStorage.getItem(KEY) !== "0";
    } catch {
      return true;
    }
  })(),
  ask: null,
}));

/** Everyone whose work is in this result (from its cost meter; Jason when unknown). */
export function workersOf(r: Result): EmployeeId[] {
  const ids = Object.keys(r.cost?.by ?? {}) as EmployeeId[];
  return ids.length ? ids : ["jason"];
}

function setReview(r: Result, review: Result["review"]) {
  useStore.setState((s) => ({ results: s.results.map((x) => (x.id === r.id ? { ...x, review } : x)) }));
}

export const approval = {
  setOn(on: boolean) {
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      /* storage full */
    }
    useApproval.setState({ on });
  },
  approve(r: Result, edited = false) {
    setReview(r, { state: "approved", at: Date.now(), ...(edited || r.review?.edited ? { edited: true } : {}) });
    actions.toast("Approved. It can leave the office now.");
  },
  reject(r: Result, note: string) {
    const n = note.trim().slice(0, 300);
    setReview(r, { state: "rejected", at: Date.now(), ...(n ? { note: n } : {}) });
    if (n) for (const id of workersOf(r)) memory.add(id, n, "feedback");
  },
  /** your edits: the result is yours now, and still needs your OK */
  edited(r: Result) {
    if (r.review?.edited && r.review.state !== "approved") return;
    setReview(r, { state: r.review?.state === "rejected" ? "rejected" : "approved", at: Date.now(), edited: true });
  },
  /** run `go` when the result may leave the office; otherwise ask first */
  gate(r: Result, action: string, go: () => void) {
    if (r.review?.state === "rejected") {
      actions.toast("You rejected this result, so it stays in the office. Approve it first if you changed your mind.");
      return;
    }
    if (!useApproval.getState().on || r.review?.state === "approved") return go();
    useApproval.setState({ ask: { resultId: r.id, action, go } });
  },
};
