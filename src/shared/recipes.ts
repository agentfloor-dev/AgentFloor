// Shared recipes: visitors publish a recipe (a task that works well) and anyone can use it.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const RECIPE_LIMITS = { name: 60, task: 1500, page: 30, reportsToHide: 3, keepDays: 120 } as const;

/** No links in shared recipes (they're instructions for the team, not a place for URLs). */
export const hasLink = (s: string) => /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|ru|cn|app|link|ly|gg)\b)/i.test(s);

export const recipePublishSchema = z.object({
  visitorId: visitorIdSchema,
  name: z.string().trim().min(3).max(RECIPE_LIMITS.name),
  task: z.string().trim().min(15).max(RECIPE_LIMITS.task),
});

export interface SharedRecipe {
  id: string;
  name: string;
  task: string;
  uses: number;
  createdAt: number;
}

export interface RecipePublishRes {
  id: string;
  deleteToken: string;
}
