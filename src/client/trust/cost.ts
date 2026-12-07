// The cost meter: every API answer says what its AI models cost (X-AI-Cost), and the office adds it up per
// task and per employee. A cap you set stops a task before it spends more. Totals per employee are kept in
// this browser. Free models and demo mode cost nothing.
import { create } from "zustand";
import type { EmployeeId } from "../../shared/team";
import type { TaskCost } from "../../shared/trust";

const CAP_KEY = "agentfloor.costCap";
const TOTALS_KEY = "agentfloor.costTotals";

function loadTotals(): Partial<Record<EmployeeId, { usd: number; tasks: number }>> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TOTALS_KEY) || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    // only well-formed entries: a damaged or older value never breaks the cost panel
    const out: Partial<Record<EmployeeId, { usd: number; tasks: number }>> = {};
    for (const [id, t] of Object.entries(v as Record<string, unknown>)) {
      const r = t as { usd?: unknown; tasks?: unknown } | null;
      if (r && typeof r.usd === "number" && Number.isFinite(r.usd) && typeof r.tasks === "number" && Number.isFinite(r.tasks)) out[id as EmployeeId] = { usd: r.usd, tasks: r.tasks };
    }
    return out;
  } catch {
    return {};
  }
}

export const useCost = create<{ cap: number | null; live: TaskCost; totals: Partial<Record<EmployeeId, { usd: number; tasks: number }>> }>(() => ({
  cap: (() => {
    try {
      const v = Number(localStorage.getItem(CAP_KEY));
      return v > 0 ? v : null;
    } catch {
      return null;
    }
  })(),
  live: { usd: 0, by: {} },
  totals: loadTotals(),
}));

/** Who the next request is for, when the request itself doesn't say (set as each step starts). */
let current: EmployeeId | null = null;
const PATH_WHO: [RegExp, EmployeeId][] = [
  [/\/api\/agent\/manager/, "jason"],
  [/\/api\/agent\/triage/, "lucia"],
  [/\/api\/trust\/qa$/, "vera"],
  [/\/api\/trust\/qa\/fix/, "jason"],
  [/\/api\/trust\/sales/, "diego"],
];

export const costMeter = {
  /** a new task starts: the live meter goes back to zero */
  reset() {
    current = null;
    useCost.setState({ live: { usd: 0, by: {} } });
  },
  for(id: EmployeeId | null) {
    current = id;
  },
  /** an answer came back with its cost */
  add(path: string, usd: number, bodyWho?: string) {
    if (!(usd > 0)) return;
    const who = ((bodyWho as EmployeeId | undefined) ?? PATH_WHO.find(([re]) => re.test(path))?.[1] ?? current ?? "jason") as EmployeeId;
    useCost.setState((s) => ({ live: { usd: s.live.usd + usd, by: { ...s.live.by, [who]: (s.live.by[who] ?? 0) + usd } } }));
  },
  /** the task is done: hand over its cost and add it to the employees' totals */
  take(): TaskCost {
    const live = useCost.getState().live;
    const totals = { ...useCost.getState().totals };
    for (const [id, usd] of Object.entries(live.by) as [EmployeeId, number][]) {
      const t = totals[id] ?? { usd: 0, tasks: 0 };
      totals[id] = { usd: t.usd + usd, tasks: t.tasks + 1 };
    }
    try {
      localStorage.setItem(TOTALS_KEY, JSON.stringify(totals));
    } catch {
      /* storage full */
    }
    useCost.setState({ live: { usd: 0, by: {} }, totals });
    return live;
  },
  setCap(usd: number | null) {
    const cap = usd && usd > 0 ? Math.round(usd * 10000) / 10000 : null;
    try {
      if (cap) localStorage.setItem(CAP_KEY, String(cap));
      else localStorage.removeItem(CAP_KEY);
    } catch {
      /* storage full */
    }
    useCost.setState({ cap });
  },
  /** true when the running task has reached the cap */
  overCap() {
    const { cap, live } = useCost.getState();
    return cap !== null && live.usd >= cap;
  },
};
