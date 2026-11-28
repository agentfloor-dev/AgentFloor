// Projects: Jason breaks a bigger goal into steps; each step is a team task that builds on the results
// of the steps before it. Saved in this browser; the steps also sit on the task board.
import { create } from "zustand";
import type { ProjectStepPlan } from "../../shared/extras";
import { api, ApiFailure } from "../api";
import { board } from "../board/board";
import { services } from "../services";
import { actions, useStore } from "../store";

export interface ProjectStep extends ProjectStepPlan {
  state: "todo" | "running" | "done";
  resultId?: string;
  cardId?: string;
}
export interface Project {
  id: string;
  goal: string;
  title: string;
  createdAt: number;
  steps: ProjectStep[];
}

const KEY = "agentfloor.projects";
const load = (): Project[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as Project[];
    // a step that was running when the page closed starts over
    return Array.isArray(raw) ? raw.map((p) => ({ ...p, steps: p.steps.map((s) => (s.state === "running" ? { ...s, state: "todo" as const } : s)) })) : [];
  } catch {
    return [];
  }
};

export const useProjects = create<{ projects: Project[]; open: boolean; planning: boolean }>(() => ({ projects: load(), open: false, planning: false }));

function save(projects: Project[]) {
  useProjects.setState({ projects });
  try {
    localStorage.setItem(KEY, JSON.stringify(projects.slice(0, 20)));
  } catch {
    // storage full: keeps working for this visit
  }
}

function update(id: string, fn: (p: Project) => Project) {
  save(useProjects.getState().projects.map((p) => (p.id === id ? fn(p) : p)));
}

const CONTEXT_MAX = 11_000;

/** The goal and the results so far, as reference material for the next step. */
function contextFor(p: Project, index: number): string {
  const results = useStore.getState().results;
  const done = p.steps.slice(0, index).filter((s) => s.state === "done" && s.resultId).map((s) => ({ s, r: results.find((r) => r.id === s.resultId) })).filter((x) => x.r);
  const head = `<project title="${p.title.replace(/"/g, "'")}">\nGoal: ${p.goal}\nThis is step ${index + 1} of ${p.steps.length}: ${p.steps[index].title}.\nAll steps: ${p.steps.map((s, i) => `${i + 1}. ${s.title}`).join("; ")}\n</project>`;
  if (!done.length) return head;
  const per = Math.floor((CONTEXT_MAX - head.length) / done.length);
  const prev = done.map(({ s, r }) => `<earlier_step title="${s.title.replace(/"/g, "'")}">\n${r!.markdown.slice(0, per - 80)}\n</earlier_step>`).join("\n\n");
  return `${head}\n\n${prev}\n\nBuild on the earlier steps above and stay consistent with them.`;
}

export const projectsUi = {
  open: () => useProjects.setState({ open: true }),
  close: () => useProjects.setState({ open: false }),

  async plan(goal: string) {
    const scene = services.scene;
    useProjects.setState({ planning: true, open: true });
    scene?.setStatus("jason", "Planning your project…", "work");
    scene?.setWorking("jason", true);
    try {
      const plan = await api.plan({ visitorId: useStore.getState().visitorId, goal });
      const id = `p${Date.now().toString(36)}`;
      const steps: ProjectStep[] = plan.steps.map((s) => ({ ...s, state: "todo", cardId: board.add(`${plan.title}: ${s.title}`, "manual", { color: "#E9E5FF" }) }));
      save([{ id, goal, title: plan.title, createdAt: Date.now(), steps }, ...useProjects.getState().projects]);
      actions.log(`Jason planned “${plan.title}” in ${steps.length} steps. They're on the task board.`, "jason");
      return true;
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Jason couldn't plan that one. Please try again.");
      return false;
    } finally {
      useProjects.setState({ planning: false });
      scene?.setWorking("jason", false);
      scene?.clearStatus("jason");
    }
  },

  async runStep(projectId: string, index: number) {
    const tasks = services.tasks;
    const p = useProjects.getState().projects.find((x) => x.id === projectId);
    if (!tasks || !p || useStore.getState().running) return;
    const step = p.steps[index];
    const started = Date.now();
    update(projectId, (x) => ({ ...x, steps: x.steps.map((s, i) => (i === index ? { ...s, state: "running" } : s)) }));
    if (step.cardId) board.move(step.cardId, "doing");
    useProjects.setState({ open: false });
    await tasks.run(step.task, contextFor(p, index));
    const result = useStore.getState().results.find((r) => r.createdAt >= started);
    update(projectId, (x) => ({ ...x, steps: x.steps.map((s, i) => (i === index ? { ...s, state: result ? "done" : "todo", resultId: result?.id } : s)) }));
    if (step.cardId) {
      board.move(step.cardId, result ? "done" : "todo");
      if (result) board.linkResult([step.cardId], result.id);
    }
    const next = p.steps.findIndex((s, i) => i > index && s.state !== "done");
    if (result) actions.toast(next >= 0 ? `Step ${index + 1} is done. Open Projects to run the next one.` : `“${p.title}” is complete.`);
  },

  remove(projectId: string) {
    const p = useProjects.getState().projects.find((x) => x.id === projectId);
    for (const s of p?.steps ?? []) if (s.cardId && s.state !== "done") board.remove(s.cardId);
    save(useProjects.getState().projects.filter((x) => x.id !== projectId));
  },
};
