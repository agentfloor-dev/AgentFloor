// Close the year, in the browser: the parts worked out in code from the kits already here (Evelyn's money from a
// finance kit, Marlow's months from a data kit, Naomi's renewals from the reviewed contracts), then Quinn's
// year-in-review episode from those figures and Sloane's night to close the year, one after the other, and one
// year-end kit back. The night's budget goes to Finance Desk as a handoff that waits for your OK.
import { create } from "zustand";
import { level2 } from "../../shared/datadesk2";
import { budgetTotals } from "../../shared/events";
import { budgetFlows } from "../../shared/floors45";
import type { ContractDoc } from "../../shared/legal";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { episodeTask, nightTask, renewals, YEAR_END, yearMoney, yearNumbers, yearReport } from "../../shared/yearend";
import { handoffs } from "../handoffs";
import { showsUi } from "../podcast/shows";
import { services } from "../services";
import { actions, useStore, type Result } from "../store";

export type YearStepId = "money" | "numbers" | "contracts" | "episode" | "night";
export const YEAR_STEPS: { id: YearStepId; label: string; by: EmployeeId; desk: string; ai: boolean }[] = [
  { id: "money", label: "The year's money, and the last month closed", by: "evelyn", desk: "Finance Desk", ai: false },
  { id: "numbers", label: "The year in numbers", by: "marlow", desk: "Data Desk", ai: false },
  { id: "contracts", label: "What renews or ends next year", by: "naomi", desk: "Legal Desk", ai: false },
  { id: "episode", label: "A year-in-review episode", by: "quinn", desk: "Podcast Studio", ai: true },
  { id: "night", label: "A night to close the year", by: "sloane", desk: "Events Desk", ai: true },
];
export const STEP_BY_ID = Object.fromEntries(YEAR_STEPS.map((s) => [s.id, s])) as Record<YearStepId, (typeof YEAR_STEPS)[number]>;

export interface YearStep {
  id: YearStepId;
  state: "todo" | "running" | "done" | "skipped";
  resultId?: string;
  note?: string;
}
export interface YearRun {
  id: string;
  business: string;
  year: number;
  financeId: string | null;
  dataId: string | null;
  /** "" starts a new show */
  showId: string;
  nightDate: string;
  guests: number;
  steps: YearStep[];
  createdAt: number;
  kitId?: string;
}

const KEY = "agentfloor.yearend";
const load = (): YearRun[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as YearRun[];
    return Array.isArray(raw) ? raw.map((r) => ({ ...r, steps: r.steps.map((p) => (p.state === "running" ? { ...p, state: "todo" as const } : p)) })) : [];
  } catch {
    return [];
  }
};
export const useYearEnd = create<{ runs: YearRun[]; open: boolean; active: string | null }>(() => ({ runs: load(), open: false, active: null }));
function save(runs: YearRun[]) {
  useYearEnd.setState({ runs });
  try {
    localStorage.setItem(KEY, JSON.stringify(runs.slice(0, YEAR_END.keep)));
  } catch {
    /* storage full: keeps working for this visit */
  }
}
const update = (id: string, fn: (r: YearRun) => YearRun) => save(useYearEnd.getState().runs.map((r) => (r.id === id ? fn(r) : r)));
const setStep = (id: string, step: YearStepId, p: Partial<YearStep>) => update(id, (r) => ({ ...r, steps: r.steps.map((x) => (x.id === step ? { ...x, ...p } : x)) }));
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const first = (id: EmployeeId) => TEAM_BY_ID[id]?.name.split(" ")[0] ?? id;

/** Every contract Naomi reviewed in this browser, once each. */
export function reviewedContracts(results: Result[]): ContractDoc[] {
  const out: ContractDoc[] = [];
  const seen = new Set<string>();
  for (const x of results) {
    if (x.extra?.kind !== "legal") continue;
    for (const d of x.extra.kit.docs) {
      if (!d.review) continue;
      const k = `${d.file}|${d.review.title}`;
      if (!seen.has(k)) (seen.add(k), out.push(d));
    }
  }
  return out;
}

/** How many of a desk's daily allowance are left (null: no limit, as the owner). */
export function leftFor(kind: "podcast" | "events" | "finance" | "datadesk"): number | null {
  const q = useStore.getState().quota;
  if (!q || q.owner) return null;
  const limits = q.limits as Record<string, number>, used = q.used as Record<string, number>;
  if (limits[kind] == null) return null;
  return Math.max(0, limits[kind] - (used[kind] ?? 0));
}

/** The figures, worked out again from the kits as they are now. */
function figures(run: YearRun) {
  const results = useStore.getState().results;
  const fin = results.find((x) => x.id === run.financeId)?.extra;
  const dat = results.find((x) => x.id === run.dataId)?.extra;
  const money = fin?.kind === "finance" ? yearMoney(fin.kit.txns, fin.kit.currency, run.year) : null;
  const numbers = dat?.kind === "datadesk" ? yearNumbers(level2(dat.kit.table), run.year) : null;
  const renew = renewals(reviewedContracts(results), today(), run.year + 1);
  return { money, numbers, renew, report: yearReport({ business: run.business, year: run.year, money, numbers, renew }) };
}

export const yearEndUi = {
  open: () => useYearEnd.setState({ open: true }),
  close: () => useYearEnd.setState({ open: false }),

  async start(o: Omit<YearRun, "id" | "steps" | "createdAt">, picked: YearStepId[]) {
    const run: YearRun = { ...o, id: `y${Date.now().toString(36)}`, steps: YEAR_STEPS.filter((s) => picked.includes(s.id)).map((s) => ({ id: s.id, state: "todo" })), createdAt: Date.now() };
    save([run, ...useYearEnd.getState().runs]);
    useYearEnd.setState({ active: run.id, open: false });
    actions.toast(`The office is closing ${o.year} for ${o.business}. Watch them work; the toolbar shows how far along it is.`);
    await yearEndUi.go(run.id);
  },

  async go(id: string) {
    const scene = services.scene;
    const docs = services.docs;
    useYearEnd.setState({ active: id });
    try {
      const run0 = useYearEnd.getState().runs.find((r) => r.id === id);
      if (!run0) return;
      for (const s of run0.steps) {
        const run = useYearEnd.getState().runs.find((r) => r.id === id);
        if (!run || useYearEnd.getState().active !== id) return;
        const step = run.steps.find((x) => x.id === s.id)!;
        if (step.state === "done" || step.state === "skipped") continue;
        const def = STEP_BY_ID[s.id];
        while (useStore.getState().running) await wait(500);
        setStep(id, s.id, { state: "running" });
        const f = figures(run);
        if (!def.ai) {
          // worked out in code: a moment at the desk, then the figures
          scene?.setWorking(def.by, true);
          scene?.setStatus(def.by, s.id === "money" ? "Closing the year's books…" : s.id === "numbers" ? "Putting every month side by side…" : "Reading next year's renewals…", "work");
          await wait(1600);
          scene?.setWorking(def.by, false);
          scene?.clearStatus(def.by);
          const ok = s.id === "money" ? f.money : s.id === "numbers" ? f.numbers : f.renew.length > 0;
          const line =
            s.id === "money" && f.money ? `${run.year} is on one page. ${f.money.closed ? `${new Date(`${f.money.closed.month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })} is closed.` : ""}`
            : s.id === "numbers" && f.numbers ? `Every month of ${run.year}, side by side.`
            : s.id === "contracts" && f.renew.length ? `${new Set(f.renew.map((r) => r.file)).size} contracts renew or end in ${run.year + 1}.`
            : "";
          if (line) scene?.say(def.by, line, 3);
          setStep(id, s.id, ok ? { state: "done", note: undefined } : { state: "skipped", note: s.id === "money" ? `No ${run.year} transactions in the finance kit.` : s.id === "numbers" ? `No ${run.year} months in the data kit.` : `No reviewed contract renews or ends in ${run.year + 1}.` });
          continue;
        }
        if (!docs) return;
        const kind = s.id === "episode" ? "podcast" : "events";
        if (leftFor(kind) === 0) {
          setStep(id, s.id, { state: "skipped", note: "Today's allowance for this is used. Press Continue tomorrow." });
          continue;
        }
        if (s.id === "episode" && !f.money && !f.numbers) {
          setStep(id, s.id, { state: "skipped", note: "The episode needs the year's money or numbers first." });
          continue;
        }
        scene?.say("evelyn", `Over to ${first(def.by)}: ${def.label.toLowerCase()}.`, 3);
        const started = Date.now();
        if (s.id === "episode") {
          showsUi.pick(run.showId);
          await docs.podcast(episodeTask(run.business, run.year), undefined, { name: `${run.business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "the"}-${run.year}-in-review.md`, text: f.report }).catch(() => undefined);
        } else {
          await docs.events(nightTask(run.business, run.year, run.nightDate, run.guests)).catch(() => undefined);
        }
        const res = useStore.getState().results.find((r) => r.createdAt >= started && r.extra?.kind === kind);
        setStep(id, s.id, res ? { state: "done", resultId: res.id, note: undefined } : { state: "skipped", note: "It didn't finish this time. Press Continue to try again." });
        // the night's budget goes on to Finance Desk, waiting for your OK there
        if (res?.extra?.kind === "events" && res.extra.kit.comms?.budget.length) {
          const k = res.extra.kit;
          const b = budgetTotals(k.comms!.budget, k.plan.capacity ?? run.guests);
          const day = k.plan.date || run.nightDate;
          const flows = budgetFlows(k.plan.name, b.rows, day);
          if (flows.length) {
            const title = `${k.plan.name}: the budget`;
            handoffs.send("budget", { business: k.plan.name, title, detail: `${b.total.toLocaleString("en-US", { style: "currency", currency: k.comms!.currency || "USD" })} in ${flows.length} line${flows.length === 1 ? "" : "s"}, planned for ${day}: into the cash flow as money out. Nico's prices are estimates until the suppliers quote.`, currency: k.comms!.currency || "USD", flows }, `The budget for ${k.plan.name}, for the cash flow.`, title);
          }
        }
      }
      // the year-end kit
      const done = useYearEnd.getState().runs.find((r) => r.id === id)!;
      const f = figures(done);
      const kit = actions.addResult({
        title: `${done.business}: ${done.year}, closed`,
        task: `Close ${done.year} for ${done.business}`,
        mode: "normal",
        markdown: f.report,
        extra: { kind: "yearend", runId: done.id, business: done.business, year: done.year, money: f.money, numbers: f.numbers, renew: f.renew, report: f.report, steps: done.steps.map((x) => ({ id: x.id, resultId: x.resultId, note: x.note })) },
      });
      update(id, (x) => ({ ...x, kitId: kit.id }));
      scene?.say("evelyn", `${done.year} is closed for ${done.business}. Everything's in one kit.`, 4);
      actions.toast(`${done.business}: the year-end kit is ready.`);
    } finally {
      if (useYearEnd.getState().active === id) useYearEnd.setState({ active: null });
    }
  },

  /** skipped parts that can try again go back to waiting, then carry on */
  retry(id: string) {
    update(id, (r) => ({ ...r, kitId: undefined, steps: r.steps.map((p) => (p.state === "skipped" && !p.note?.startsWith("Today") && STEP_BY_ID[p.id].ai ? { ...p, state: "todo" as const, note: undefined } : p)) }));
    void yearEndUi.go(id);
  },
  stop: () => useYearEnd.setState({ active: null }),
  remove: (id: string) => save(useYearEnd.getState().runs.filter((r) => r.id !== id)),
};
if (import.meta.env.DEV) (window as unknown as { __yearEndUi?: typeof yearEndUi }).__yearEndUi = yearEndUi;
