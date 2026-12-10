// A task given on the front page: the same run as the office's (the human check, today's free team task, Jason's
// plan, each person's part, Jason putting it together), without the office around it, so a visitor watches it
// happen on the leader's stage. The leader's desk is asked to lead it. The result goes in My work like any other,
// so the office opens it again. One task at a time; it keeps running if the visitor looks around meanwhile.
import { create } from "zustand";
import { LIMITS, type Round } from "../../shared/api";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { api, ApiFailure } from "../api";
import { hit } from "../hits";
import { startMyWork } from "../mywork/mywork";
import { actions, titleOf, useStore } from "../store";
import type { Leader } from "./leaders";

export interface StageStep {
  who: EmployeeId;
  label: string;
  state: "now" | "done" | "failed";
}
interface StageState {
  leader: string | null;
  task: string;
  status: "idle" | "running" | "done" | "failed";
  steps: StageStep[];
  resultId: string | null;
  markdown: string;
  title: string;
  error: string;
  /** the daily allowance was used up: the office has more ways (sign in, holders) */
  quota: boolean;
}
const IDLE: StageState = { leader: null, task: "", status: "idle", steps: [], resultId: null, markdown: "", title: "", error: "", quota: false };
export const useStage = create<StageState>(() => ({ ...IDLE }));

let abort: AbortController | null = null;
const name = (id: EmployeeId) => TEAM_BY_ID[id]?.name ?? id;
/** "Write the screens and the main flow for a habit tracker…" → a short line for the step list */
const brief = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > 70 ? `${one.slice(0, 68).replace(/[\s,;:.]+\S*$/, "")}…` : one;
};

function step(patch: (steps: StageStep[]) => StageStep[]) {
  useStage.setState((s) => ({ steps: patch(s.steps) }));
}
const finishNow = (state: StageStep["state"] = "done") => step((ss) => ss.map((x) => (x.state === "now" ? { ...x, state } : x)));

export const stageTask = {
  reset() {
    abort?.abort();
    abort = null;
    useStage.setState({ ...IDLE });
  },
  async run(L: Leader, task: string) {
    const text = task.trim().slice(0, 4000);
    if (text.length < 3 || useStage.getState().status === "running") return;
    void startMyWork(); // results are kept in this browser, so the office can open them again
    abort?.abort();
    abort = new AbortController();
    const signal = abort.signal;
    const lead = name(L.id);
    useStage.setState({ ...IDLE, leader: L.id, task: text, status: "running", steps: [{ who: "jason", label: "Reading your task", state: "now" }] });
    // the leader's desk leads it (Jason's own world: the whole office decides)
    const context =
      L.id === "jason" ? undefined : `The visitor picked ${lead} (${L.desk}) on AgentFloor's front page and gave this task to ${lead}. Plan it so ${lead}'s desk does the main part, with the right people from it.`;
    try {
      const start = await api.startTask({ visitorId: useStore.getState().visitorId, task: text });
      hit("stage_task");
      const token = start.token;
      const rounds: Round[] = [];
      let final: string | null = null;
      let mode = useStore.getState().lastMode;
      for (let r = 0; r <= LIMITS.maxRounds && !signal.aborted; r++) {
        const res = await api.managerStep({ token, task: text, rounds, context }, signal);
        mode = res.mode;
        if (res.type === "finish") {
          final = res.markdown;
          break;
        }
        const ds = res.delegations;
        finishNow();
        step((ss) => [
          ...ss.map((x, k) => (k === ss.length - 1 && x.who === "jason" && r === 0 ? { ...x, label: `Split it into ${ds.length} part${ds.length === 1 ? "" : "s"}` } : x)),
          ...ds.map((d) => ({ who: d.employeeId, label: brief(d.instruction), state: "now" as const })),
        ]);
        const base = useStage.getState().steps.length - ds.length;
        const reports = await Promise.all(
          ds.map((d, k) =>
            api
              .staffStep({ token, task: text, employeeId: d.employeeId, instruction: d.instruction, expectedOutput: d.expectedOutput, context }, signal)
              .then((x) => {
                step((ss) => ss.map((s, j) => (j === base + k ? { ...s, state: "done" } : s)));
                return x.markdown;
              })
              .catch((err) => {
                if (signal.aborted) throw err;
                step((ss) => ss.map((s, j) => (j === base + k ? { ...s, state: "failed" } : s)));
                return "_(No report: something went wrong while working on this part.)_";
              }),
          ),
        );
        if (signal.aborted) return;
        rounds.push({ delegations: ds.map((d, k) => ({ ...d, report: reports[k] })) });
        step((ss) => [...ss, { who: "jason", label: "Putting it together and checking it", state: "now" }]);
      }
      if (signal.aborted) return;
      if (!final) throw new ApiFailure("internal", "The team couldn't finish this one. Please try again.");
      finishNow();
      const result = actions.addResult({ title: titleOf(final, text), markdown: final, task: text, mode });
      useStage.setState({ status: "done", resultId: result.id, markdown: final, title: result.title });
      hit("stage_done");
    } catch (err) {
      if (signal.aborted || (err as Error).name === "AbortError") return;
      finishNow("failed");
      const quota = err instanceof ApiFailure && err.code === "quota";
      useStage.setState({
        status: "failed",
        quota,
        error: quota ? "That's today's free team task from this browser. The office has more ways to keep going." : err instanceof ApiFailure ? err.message : "Something went wrong. Please try again.",
      });
    } finally {
      if (abort?.signal === signal) abort = null;
    }
  },
};
