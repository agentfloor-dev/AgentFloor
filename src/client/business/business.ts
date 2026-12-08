// Start a business, in the browser: Jason writes the brief, then each desk runs its own kit from it, one after the
// other, and the parts come back as one business kit. Runs are kept in this browser; a part that was running when
// the page closed starts over with Continue.
import { create } from "zustand";
import { BUSINESS, BUSINESS_PARTS, briefContext, PART_BY_ID, planMarkdown, type BusinessBrief, type BusinessPartId } from "../../shared/business";
import { TEAM_BY_ID } from "../../shared/team";
import { api, ApiFailure } from "../api";
import { services } from "../services";
import { actions, useStore, type ResultExtra } from "../store";

export interface RunPart {
  id: BusinessPartId;
  state: "todo" | "running" | "done" | "skipped";
  resultId?: string;
  note?: string;
}
export interface BusinessRun {
  id: string;
  idea: string;
  brief: BusinessBrief | null;
  parts: RunPart[];
  createdAt: number;
  kitId?: string;
}

const KEY = "agentfloor.business";
const load = (): BusinessRun[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as BusinessRun[];
    return Array.isArray(raw) ? raw.map((r) => ({ ...r, parts: r.parts.map((p) => (p.state === "running" ? { ...p, state: "todo" as const } : p)) })) : [];
  } catch {
    return [];
  }
};

interface BusinessState {
  runs: BusinessRun[];
  open: boolean;
  /** the sentence waiting for the parts to be picked */
  setup: string | null;
  /** the run going now */
  active: string | null;
}
export const useBusiness = create<BusinessState>(() => ({ runs: load(), open: false, setup: null, active: null }));

function save(runs: BusinessRun[]) {
  useBusiness.setState({ runs });
  try {
    localStorage.setItem(KEY, JSON.stringify(runs.slice(0, BUSINESS.keep)));
  } catch {
    /* storage full: keeps working for this visit */
  }
}
const update = (id: string, fn: (r: BusinessRun) => BusinessRun) => save(useBusiness.getState().runs.map((r) => (r.id === id ? fn(r) : r)));
const setPart = (id: string, part: BusinessPartId, p: Partial<RunPart>) => update(id, (r) => ({ ...r, parts: r.parts.map((x) => (x.id === part ? { ...x, ...p } : x)) }));

/** What kind of result each part comes back as. */
const RESULT_KIND: Record<BusinessPartId, NonNullable<ResultExtra>["kind"] | null> = {
  plan: null,
  logo: "images",
  site: "site",
  store: "commerce",
  launch: "launch",
  support: "support",
  agent: "agent",
  finance: "finance",
  legal: "legal",
  people: "people",
};

/** How many of a part's daily allowance are left (null: unlimited, as the owner). */
export function leftFor(part: BusinessPartId): number | null {
  const q = useStore.getState().quota;
  if (!q || q.owner) return null;
  const k = PART_BY_ID[part].quota;
  const limits = q.limits as Record<string, number>, used = q.used as Record<string, number>;
  if (limits[k] == null) return null;
  return Math.max(0, limits[k] - (used[k] ?? 0));
}

async function runPart(run: BusinessRun, part: BusinessPartId): Promise<void> {
  const docs = services.docs;
  const b = run.brief!;
  const ctx = briefContext(b, run.idea);
  const task = PART_BY_ID[part].task(b);
  if (!docs) return;
  const s = useStore.getState();
  switch (part) {
    case "logo":
      return docs.image(task, "square", s.imageQuality, "flat");
    case "site":
      return docs.site(task, ctx);
    case "store":
      return docs.commerce(task, ctx);
    case "launch":
      return docs.launch(task, ctx);
    case "support":
      return docs.support(task, ctx);
    case "agent":
      return docs.agent(task, ctx);
    case "finance":
      return docs.finance(task, ctx);
    case "people":
      return docs.people(task, ctx);
    case "legal":
      // Legal Desk takes the whole brief in the task (it has no separate context)
      return docs.legal(`${task}\n\n${ctx}`.slice(0, 3900));
    case "plan":
      return;
  }
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export const businessUi = {
  open: () => useBusiness.setState({ open: true }),
  close: () => useBusiness.setState({ open: false }),
  /** the sentence from the task box: pick the parts first */
  setup: (idea: string) => useBusiness.setState({ setup: idea, open: true }),
  cancelSetup: () => useBusiness.setState({ setup: null }),

  async start(idea: string, picked: BusinessPartId[]) {
    const parts: RunPart[] = BUSINESS_PARTS.filter((p) => p.id === "plan" || picked.includes(p.id)).map((p) => ({ id: p.id, state: "todo" }));
    const run: BusinessRun = { id: `b${Date.now().toString(36)}`, idea, brief: null, parts, createdAt: Date.now() };
    save([run, ...useBusiness.getState().runs]);
    // the panel steps aside so the office can be watched; the toolbar shows how far along it is
    useBusiness.setState({ setup: null, active: run.id, open: false });
    actions.toast("The whole office is on it. Watch them work; the toolbar shows how far along it is.");
    await businessUi.go(run.id);
  },

  /** run (or continue) every part that isn't done yet, in order */
  async go(id: string) {
    const scene = services.scene;
    useBusiness.setState({ active: id });
    try {
      let run = useBusiness.getState().runs.find((r) => r.id === id);
      if (!run) return;
      // 1. the brief, and Jason's plan from it
      if (!run.brief) {
        setPart(id, "plan", { state: "running" });
        scene?.setStatus("jason", "Writing the business brief…", "work");
        scene?.setWorking("jason", true);
        try {
          const { brief } = await api.businessBrief({ visitorId: useStore.getState().visitorId, idea: run.idea });
          const r = actions.addResult({ title: `${brief.name}: the plan`, markdown: planMarkdown(brief, run.idea, run.parts.map((p) => p.id)), task: run.idea, mode: "normal" });
          update(id, (x) => ({ ...x, brief, parts: x.parts.map((p) => (p.id === "plan" ? { ...p, state: "done", resultId: r.id } : p)) }));
          actions.log(`Jason wrote the brief for ${brief.name} and handed it to ${run.parts.length - 1} desks.`, "jason");
        } catch (err) {
          setPart(id, "plan", { state: "todo" });
          actions.toast(err instanceof ApiFailure ? err.message : "Jason couldn't write the brief just now. Please try again.");
          return;
        } finally {
          scene?.setWorking("jason", false);
          scene?.clearStatus("jason");
        }
        run = useBusiness.getState().runs.find((r) => r.id === id)!;
      }
      // 2. each desk, one after the other
      for (const p of run.parts) {
        const cur = useBusiness.getState().runs.find((r) => r.id === id);
        if (!cur || useBusiness.getState().active !== id) return;
        const part = cur.parts.find((x) => x.id === p.id)!;
        if (part.state === "done" || part.state === "skipped" || p.id === "plan") continue;
        const left = leftFor(p.id);
        if (left === 0) {
          setPart(id, p.id, { state: "skipped", note: "Today's allowance for this is used. Run it from the task box tomorrow." });
          continue;
        }
        while (useStore.getState().running) await wait(500);
        const def = PART_BY_ID[p.id];
        scene?.say("jason", `Over to ${TEAM_BY_ID[def.by as keyof typeof TEAM_BY_ID]?.name ?? def.desk}: ${def.label.toLowerCase()}.`, 3);
        setPart(id, p.id, { state: "running" });
        const started = Date.now();
        await runPart(cur, p.id).catch(() => undefined);
        const kind = RESULT_KIND[p.id];
        const res = useStore.getState().results.find((r) => r.createdAt >= started && r.extra?.kind === kind);
        setPart(id, p.id, res ? { state: "done", resultId: res.id, note: undefined } : { state: "skipped", note: "It didn't finish this time. Press Continue to try again." });
      }
      // 3. the business kit
      const done = useBusiness.getState().runs.find((r) => r.id === id)!;
      if (!done.brief) return;
      const kit = actions.addResult({
        title: `${done.brief.name}: the business kit`,
        task: done.idea,
        mode: "normal",
        markdown: `# ${done.brief.name}: the business kit\n\n> ${done.brief.line}\n\n${done.parts.map((x) => `- **${PART_BY_ID[x.id].label}** (${PART_BY_ID[x.id].desk}): ${x.state === "done" ? "ready" : x.note ?? "not made"}`).join("\n")}\n\nOpen each part below, or download everything as one ZIP.`,
        extra: { kind: "business", runId: done.id, idea: done.idea, brief: done.brief, parts: done.parts.map((x) => ({ id: x.id, resultId: x.resultId, note: x.note })) },
      });
      update(id, (x) => ({ ...x, kitId: kit.id }));
      scene?.say("jason", `${done.brief.name} is ready. Everything's in one kit.`, 4);
      actions.toast(`${done.brief.name}: the business kit is ready.`);
    } finally {
      if (useBusiness.getState().active === id) useBusiness.setState({ active: null });
    }
  },

  stop: () => useBusiness.setState({ active: null }),
  remove: (id: string) => save(useBusiness.getState().runs.filter((r) => r.id !== id)),
};
if (import.meta.env.DEV) (window as unknown as { __businessUi?: typeof businessUi }).__businessUi = businessUi;
