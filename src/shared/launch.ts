// Launch Studio (floor 2): eight people turn a product into a launch kit, one section each.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const LAUNCH_LIMITS = { steps: 12, ttlSeconds: 3 * 3600, maxBrief: 60_000, maxSection: 14_000 } as const;

export const LAUNCH_ROLES = ["plan", "brand", "seo", "social", "ads", "email", "pr", "metrics"] as const;
export type LaunchRole = (typeof LAUNCH_ROLES)[number];

/** Who writes each section, in order, and its heading in the kit. */
export const LAUNCH_SECTIONS: { role: LaunchRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "plan", who: "marcus", title: "Launch plan", status: ["Setting the goal…", "Picking the channels…", "Writing the timeline…"] },
  { role: "brand", who: "sienna", title: "Brand", status: ["Writing the positioning…", "Trying taglines…", "Setting the voice…"] },
  { role: "seo", who: "hugo", title: "Search (SEO)", status: ["Researching keywords…", "Writing page titles…"] },
  { role: "social", who: "freya", title: "30-day social calendar", status: ["Planning the month…", "Writing the posts…", "Colour-coding the calendar…"] },
  { role: "ads", who: "rafael", title: "Ads", status: ["Writing headlines…", "Picking the audience…", "Splitting the budget…"] },
  { role: "email", who: "oscar", title: "Emails", status: ["Writing the welcome email…", "Writing the launch email…"] },
  { role: "pr", who: "camille", title: "Press release", status: ["Finding the story…", "Writing the release…", "Drafting the pitch…"] },
  { role: "metrics", who: "jonas", title: "What to measure", status: ["Choosing the metrics…", "Setting up tracking…"] },
];

export const launchStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000) });
export const launchStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  /** the sections written so far */
  brief: z.string().max(LAUNCH_LIMITS.maxBrief).default(""),
});

export interface LaunchStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

/** The first Markdown table in a section, as rows (for the calendar spreadsheet). */
export function firstTable(md: string): { columns: string[]; rows: string[][] } | null {
  const lines = md.split("\n");
  const start = lines.findIndex((l, i) => /^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? ""));
  if (start < 0) return null;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/\*\*/g, ""));
  const columns = cells(lines[start]);
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) rows.push(cells(lines[i]));
  return rows.length ? { columns, rows } : null;
}
