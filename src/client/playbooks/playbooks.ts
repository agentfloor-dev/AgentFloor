// Ready-made recipes (playbooks): one idea, and the right divisions work through it in order.
// Each step reads the result before it. Every step uses its own daily allowance.
import { create } from "zustand";
import { services } from "../services";
import { actions, useStore, type Result } from "../store";

type StepKind = "task" | "site" | "app" | "launch" | "commerce" | "creative" | "slides";
interface Step {
  kind: StepKind;
  /** {idea} is replaced by what the visitor typed */
  prompt: string;
  label: string;
}
export interface Playbook {
  id: string;
  name: string;
  blurb: string;
  placeholder: string;
  steps: Step[];
}

export const PLAYBOOKS: Playbook[] = [
  {
    id: "shop",
    name: "Open an online shop",
    blurb: "Commerce Desk sets up the store, Ravi builds the shop's website, then Launch Studio plans the launch.",
    placeholder: "What do you sell? e.g. hand-made soy candles",
    steps: [
      { kind: "commerce", label: "Store kit (Commerce Desk)", prompt: "Set up an online shop for {idea}: the store plan, listings, prices, customer replies, stock and reviews." },
      { kind: "site", label: "Website (Ravi)", prompt: "A one-page online shop website for {idea}: products, how to order, delivery, about us and contact. Use the store kit above." },
      { kind: "launch", label: "Launch kit (Launch Studio)", prompt: "Launch the online shop for {idea}, using the website above." },
    ],
  },
  {
    id: "app",
    name: "Build and launch an app",
    blurb: "App Studio builds the app, then Launch Studio gets it to its first users.",
    placeholder: "The app idea, e.g. a habit tracker for students",
    steps: [
      { kind: "app", label: "App (App Studio)", prompt: "{idea}" },
      { kind: "launch", label: "Launch kit (Launch Studio)", prompt: "Launch the app: {idea}. Use the spec above." },
    ],
  },
  {
    id: "content",
    name: "A month of content",
    blurb: "Chloe sets the strategy, then Launch Studio fills a month of posts, ads and emails.",
    placeholder: "Your business or brand, e.g. a coffee shop in Lisbon",
    steps: [
      { kind: "task", label: "Content strategy (the team)", prompt: "Write a content strategy for {idea}: audience, three content pillars, tone of voice, the platforms that matter and why, and what success looks like in a month." },
      { kind: "launch", label: "Launch kit (Launch Studio)", prompt: "A month of content for {idea}, following the content strategy above." },
    ],
  },
  {
    id: "video",
    name: "A video from an idea",
    blurb: "Creative Studio writes the whole video, then Launch Studio plans how to get it seen.",
    placeholder: "The video idea, e.g. how we hand-pour our soy candles, for Instagram",
    steps: [
      { kind: "creative", label: "Video kit (Creative Studio)", prompt: "A short video: {idea}." },
      { kind: "launch", label: "Launch kit (Launch Studio)", prompt: "Get this video seen: {idea}. Use the video kit above." },
    ],
  },
  {
    id: "pitch",
    name: "Pitch to investors",
    blurb: "Lukas and the team write the business plan, then Leo and Kenji turn it into a deck.",
    placeholder: "Your company, e.g. a delivery app for local bakeries",
    steps: [
      { kind: "task", label: "Business plan (the team)", prompt: "Write a short business plan for {idea}: the problem, the solution, the market, the business model, a simple three-year projection with clear assumptions, the team needed and the ask." },
      { kind: "slides", label: "Pitch deck (Leo and Kenji)", prompt: "A 10-slide investor pitch deck for {idea}, based on the business plan above." },
    ],
  },
  {
    id: "event",
    name: "Plan an event",
    blurb: "The team plans it, Ravi builds the event page, and Launch Studio fills the room.",
    placeholder: "The event, e.g. a weekend food market in Austin",
    steps: [
      { kind: "task", label: "Event plan (the team)", prompt: "Plan {idea}: the goal, the programme, a timeline from now to the day, a budget table with assumptions, suppliers to find and a checklist." },
      { kind: "site", label: "Event page (Ravi)", prompt: "A one-page website for {idea}: what it is, the programme, date and place, tickets or sign-up, and FAQ. Use the plan above." },
      { kind: "launch", label: "Launch kit (Launch Studio)", prompt: "Promote {idea} so people come, using the plan and the event page above." },
    ],
  },
];

export const usePlaybook = create<{ running: { id: string; step: number; of: number } | null }>(() => ({ running: null }));

const waitIdle = async () => {
  for (let i = 0; i < 2400 && useStore.getState().running; i++) await new Promise((r) => setTimeout(r, 500));
};
const asContext = (r: Result) => `<previous_step title="${r.title.replace(/"/g, "'")}">\n${r.markdown.slice(0, 7000)}\n</previous_step>\n\nBuild on the previous step above and stay consistent with it.`;

/** Run a playbook: each step waits for the one before and reads its result. */
export async function runPlaybook(pb: Playbook, idea: string) {
  const docs = services.docs, tasks = services.tasks;
  if (!docs || !tasks || useStore.getState().running) return actions.toast("The team is busy. Try again in a moment.");
  let prev: Result | null = null;
  actions.toast(`${pb.name}: ${pb.steps.length} steps. The team will work through them in order.`);
  for (let i = 0; i < pb.steps.length; i++) {
    const st = pb.steps[i];
    usePlaybook.setState({ running: { id: pb.id, step: i + 1, of: pb.steps.length } });
    const prompt = st.prompt.replaceAll("{idea}", idea).slice(0, 3900);
    const context = prev ? asContext(prev) : undefined;
    const before = useStore.getState().results[0]?.id;
    actions.log(`Recipe “${pb.name}”, step ${i + 1} of ${pb.steps.length}: ${st.label}`);
    if (st.kind === "task") await tasks.run(prompt, context);
    else if (st.kind === "site") await docs.site(prompt, context);
    else if (st.kind === "app") await docs.app(prompt, context);
    else if (st.kind === "launch") await docs.launch(prompt, context);
    else if (st.kind === "commerce") await docs.commerce(prompt, context);
    else if (st.kind === "creative") await docs.creative(prompt, context);
    else await docs.deck(prompt, context);
    await waitIdle();
    const after = useStore.getState().results[0];
    if (!after || after.id === before) {
      // the step didn't produce a result (allowance used up, refused, an error): stop here
      usePlaybook.setState({ running: null });
      actions.toast(`“${pb.name}” stopped at step ${i + 1} (${st.label}). The steps before it are in your results.`);
      return;
    }
    prev = after;
  }
  usePlaybook.setState({ running: null });
  actions.toast(`“${pb.name}” is done: ${pb.steps.length} results are ready.`);
}
