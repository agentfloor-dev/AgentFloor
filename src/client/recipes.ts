export interface Recipe {
  id: string;
  name: string;
  task: string;
  builtIn?: boolean;
  /** shared in the public gallery: its id there and the token that deletes it */
  shared?: { id: string; token: string };
}

const KEY = "agentfloor.recipes";

export const BUILT_IN_RECIPES: Recipe[] = [
  {
    id: "b-weekly",
    name: "Weekly report outline",
    task: "Create a clear weekly team report outline: highlights, metrics to track, risks, and next week's priorities. Include a short example for each section.",
    builtIn: true,
  },
  {
    id: "b-launch",
    name: "Product launch plan",
    task: "Write a 4-week launch plan for a new mobile app for a small coffee shop: target audience, key messages, channels, weekly timeline and a simple budget table.",
    builtIn: true,
  },
  {
    id: "b-cold-email",
    name: "Cold email to a client",
    task: "Write a short, friendly cold email offering website redesign services to a local bakery, plus two follow-up emails and three subject line options.",
    builtIn: true,
  },
  {
    id: "b-compare",
    name: "Compare tools",
    task: "Compare 3 popular project-management tools for a 10-person team: features, pricing approach, pros and cons, and a recommendation. Note anything that should be double-checked.",
    builtIn: true,
  },
];

export const EXAMPLE_TASKS = [
  "Write a launch plan for a coffee shop app",
  "Ideas for an Instagram campaign for a bakery",
  "Plan a budget for a 3-day team offsite",
  "Explain how to automate monthly invoices in Excel",
  "Draft a polite email asking a client to pay a late invoice",
  "Translate our welcome message into Japanese and Spanish",
];

export function loadRecipes(): Recipe[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Recipe[];
    return [...saved.filter((r) => r && typeof r.task === "string"), ...BUILT_IN_RECIPES];
  } catch {
    return [...BUILT_IN_RECIPES];
  }
}

export function saveRecipe(name: string, task: string): Recipe[] {
  const saved = loadRecipes().filter((r) => !r.builtIn);
  const r: Recipe = { id: crypto.randomUUID(), name: name.trim().slice(0, 60) || task.slice(0, 40), task: task.slice(0, 4000) };
  localStorage.setItem(KEY, JSON.stringify([r, ...saved].slice(0, 50)));
  return loadRecipes();
}

/** Remember that one of your recipes is in the public gallery (or isn't any more). */
export function markShared(id: string, shared: Recipe["shared"] | null): Recipe[] {
  const saved = loadRecipes()
    .filter((r) => !r.builtIn)
    .map((r) => (r.id === id ? { ...r, shared: shared ?? undefined } : r));
  localStorage.setItem(KEY, JSON.stringify(saved));
  return loadRecipes();
}

/** Keep a shared recipe from the gallery in your own list. */
export function keepRecipe(name: string, task: string): Recipe[] {
  if (loadRecipes().some((r) => r.task === task)) return loadRecipes();
  return saveRecipe(name, task);
}

export function deleteRecipe(id: string): Recipe[] {
  const saved = loadRecipes().filter((r) => !r.builtIn && r.id !== id);
  localStorage.setItem(KEY, JSON.stringify(saved));
  return loadRecipes();
}
