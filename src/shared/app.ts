// App Studio: ten engineers build one app from an idea. Request shapes, what each of them hands
// over, and the checks on the files they write (paths, sizes). Shared by the worker and the browser.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const APP_LIMITS = {
  /** Change requests on a delivered app (the prototype or the backend). */
  revisions: 3,
  /** Steps in one App Studio session: ten roles, a fix round, a re-review, revisions, Kofi's fixes and spare. */
  steps: 21,
  ttlSeconds: 4 * 3600,
  maxHtml: 150_000,
  maxFile: 60_000,
  maxFiles: 40,
  /** Material passed between the roles (the browser carries it from one step to the next). */
  maxBrief: 200_000,
} as const;

/** Every step of the pipeline, in order. "fix" and "rereview" only run when Ada asks for changes. */
export const APP_ROLES = ["spec", "architecture", "design", "frontend", "backend", "database", "qa", "security", "devops", "review", "fix", "rereview", "revise"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const appStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000) });
export const appStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(8000).optional(),
  /** What the earlier roles delivered (Markdown/JSON blocks put together by the browser). */
  brief: z.string().max(APP_LIMITS.maxBrief).default(""),
  /** fix: which part to fix. */
  area: z.enum(["frontend", "backend"]).optional(),
  /** revise: the visitor's change request. */
  change: z.string().trim().max(1000).optional(),
});
export type AppStepReq = z.infer<typeof appStepSchema>;

// Lenient parsing: a good answer with one list item too many or a long sentence is cut to fit,
// never thrown away.
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().catch(undefined);
const str = (max: number) => z.unknown().optional().transform((v) => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, max));
function list<T extends z.ZodTypeAny>(item: T, max: number) {
  return z
    .unknown()
    .optional()
    .transform((v) => (Array.isArray(v) ? v : []))
    .transform((a) => a.map((x) => item.safeParse(x)).filter((r) => r.success).map((r) => r.data as z.infer<T>).slice(0, max));
}
const severity = z.enum(["high", "medium", "low"]).catch("medium");

export const appSpecSchema = z.object({
  refused: z.boolean().optional().catch(undefined),
  reason: str(400).optional(),
  title: str(80).transform((t) => t.trim() || "App"),
  lang: str(12).transform((t) => t || "en"),
  pitch: str(400),
  audience: str(400),
  features: list(z.object({ id: str(8), name: str(80), story: str(400), priority: z.enum(["must", "should", "could"]).catch("should") }), 14),
  outOfScope: list(str(200), 8),
});
export type AppSpec = z.infer<typeof appSpecSchema>;

export const appArchSchema = z.object({
  summary: str(800),
  stack: z.object({ frontend: str(200), backend: str(200), database: str(200), tooling: str(200) }).partial().catch({}),
  folders: list(z.object({ path: str(120), purpose: str(200) }), 24),
  entities: list(z.object({ name: str(60), fields: list(z.object({ name: str(60), type: str(40), note: str(160) }), 20) }), 12),
  api: list(z.object({ method: str(8).transform((m) => m.toUpperCase() || "GET"), path: str(120), summary: str(240), request: str(400), response: str(400) }), 24),
  decisions: list(str(300), 8),
});
export type AppArch = z.infer<typeof appArchSchema>;

export const appDesignSchema = z.object({
  style: str(200),
  palette: z.object({ background: hex, surface: hex, text: hex, muted: hex, primary: hex, accent: hex }).catch({}),
  fonts: z.object({ heading: str(40), body: str(40) }).partial().catch({}),
  screens: list(z.object({ id: str(40), name: str(80), purpose: str(300), elements: list(str(200), 14), navigatesTo: list(str(40), 8) }), 10),
});
export type AppDesign = z.infer<typeof appDesignSchema>;

export const appFileSchema = z.object({ path: z.string().max(160), content: z.string().max(APP_LIMITS.maxFile) });
export type AppFile = z.infer<typeof appFileSchema>;
export const appFilesSchema = z.object({ files: z.array(appFileSchema).max(16).default([]), notes: str(1500) });
export type AppFiles = z.infer<typeof appFilesSchema>;

const finding = z.object({ severity, area: str(40), issue: str(400), fix: str(400) });
export type AppFinding = z.infer<typeof finding>;
export const appQaSchema = z.object({ summary: str(800), bugs: list(finding, 14), files: z.array(appFileSchema).max(4).default([]) });
export type AppQa = z.infer<typeof appQaSchema>;
export const appSecuritySchema = z.object({ summary: str(800), findings: list(finding, 14) });
export type AppSecurity = z.infer<typeof appSecuritySchema>;
export const appReviewSchema = z.object({
  verdict: z.enum(["approved", "revise"]).catch("revise"),
  summary: str(1200),
  strengths: list(str(300), 6),
  frontend: list(str(400), 8),
  backend: list(str(400), 8),
});
export type AppReview = z.infer<typeof appReviewSchema>;

export interface AppStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

/** Where each role may write. Exact paths, or prefixes ending in "/". */
export const FILE_RULES: Record<"backend" | "database" | "qa" | "devops", { allow: string[]; max: number }> = {
  backend: { allow: ["backend/"], max: 12 },
  database: { allow: ["database/schema.sql", "database/seed.sql"], max: 2 },
  qa: { allow: ["backend/test/"], max: 3 },
  devops: { allow: ["README.md", "Dockerfile", ".dockerignore", ".env.example", "docker-compose.yml", ".github/workflows/ci.yml"], max: 6 },
};

/** A safe relative path inside the project, or null. */
export function cleanPath(path: string): string | null {
  const p = path.trim().replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/\/{2,}/g, "/");
  if (!p || p.length > 160 || p.startsWith("/") || /^[a-z]:/i.test(p)) return null;
  if (p.split("/").some((seg) => seg === ".." || seg === "." || seg === "")) return null;
  if (!/^[\w.\-/@]+$/.test(p)) return null;
  return p;
}

/** Keep only files a role may write, with safe paths, de-duplicated (the last one wins). */
export function filterFiles(files: AppFile[], rule: { allow: string[]; max: number }): AppFile[] {
  const out = new Map<string, AppFile>();
  for (const f of files) {
    const path = cleanPath(f.path);
    if (!path) continue;
    if (!rule.allow.some((a) => (a.endsWith("/") ? path.startsWith(a) && path.length > a.length : path === a))) continue;
    out.set(path, { path, content: f.content.slice(0, APP_LIMITS.maxFile) });
  }
  return [...out.values()].slice(0, rule.max);
}

/** Put updated files over the current ones (same path replaces, new paths are added). */
export function mergeFiles(base: AppFile[], updates: AppFile[]): AppFile[] {
  const m = new Map(base.map((f) => [f.path, f]));
  for (const f of updates) m.set(f.path, f);
  return [...m.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** Files as one block for the next role to read, cut to `max` characters. */
export function filesBlock(files: AppFile[], max = 60_000): string {
  let out = "";
  for (const f of files) {
    const part = `--- ${f.path} ---\n${f.content}\n`;
    if (out.length + part.length > max) {
      out += `--- ${f.path} --- (left out: the brief is full)\n`;
      continue;
    }
    out += part;
  }
  return out;
}
