// "Hire your own": an employee the visitor designs (name, role, skills, look). Kept in the browser and
// sent with each request, so Jason can delegate to them and the visitor can chat with them.
import { z } from "zod";
import { HIRE_IDS, TEAM, type HireId } from "./team";

export const HIRE_LIMITS = { name: 20, role: 40, skills: 400 } as const;

const taken = new Set(TEAM.map((e) => e.name.toLowerCase()));
/** A first name: letters (any script), spaces, dots, apostrophes and hyphens; not a team member's name. */
export const hireNameOk = (n: string) => /^\p{L}[\p{L} .'-]{1,19}$/u.test(n.trim()) && !taken.has(n.trim().toLowerCase());

export const hireSchema = z.object({
  id: z.enum(HIRE_IDS as unknown as [HireId, ...HireId[]]),
  name: z.string().trim().min(2).max(HIRE_LIMITS.name).refine(hireNameOk, "Pick a first name that isn't already on the team."),
  role: z.string().trim().min(2).max(HIRE_LIMITS.role),
  skills: z.string().trim().min(10).max(HIRE_LIMITS.skills),
});
export type HireDef = z.infer<typeof hireSchema>;
export const hiresField = z.array(hireSchema).max(HIRE_IDS.length).optional();
