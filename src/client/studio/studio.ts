// App Studio in the browser: what each role gets to read, the spec document the visitor receives,
// and the downloadable project. Pure functions (the office choreography lives in DocRunner.app).
import { filesBlock, type AppArch, type AppDesign, type AppFile, type AppFinding, type AppQa, type AppReview, type AppSecurity, type AppSpec } from "../../shared/app";
import type { ResultExtra } from "../store";

export type AppBuild = Extract<ResultExtra, { kind: "app" }>;

const json = (v: unknown) => JSON.stringify(v, null, 1);
const block = (tag: string, body: string) => (body.trim() ? `<${tag}>\n${body}\n</${tag}>` : "");
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}\n… (cut: ${Math.round((s.length - max) / 1000)} KB more)` : s);
const join = (...parts: string[]) => parts.filter(Boolean).join("\n\n");

/** The work so far, as the pipeline fills it in. */
export interface Draft {
  spec?: AppSpec;
  arch?: AppArch;
  design?: AppDesign;
  html?: string;
  backend?: AppFile[];
  database?: AppFile[];
  tests?: AppFile[];
  devops?: AppFile[];
  qa?: AppQa;
  security?: AppSecurity;
  review?: AppReview;
}

const apiContract = (a?: AppArch) => (a ? json({ entities: a.entities, api: a.api }) : "");

/** What each role reads before it starts. Kept well under the step's size limit. */
export const briefs = {
  architecture: (d: Draft) => block("spec", json(d.spec)),
  design: (d: Draft) => join(block("spec", json(d.spec)), block("architecture", json({ summary: d.arch?.summary, entities: d.arch?.entities, api: d.arch?.api }))),
  frontend: (d: Draft) => join(block("spec", json(d.spec)), block("api_contract", apiContract(d.arch)), block("design", json(d.design))),
  backend: (d: Draft) => join(block("spec", json(d.spec)), block("architecture", json(d.arch))),
  database: (d: Draft) => join(block("data_model", json(d.arch?.entities)), block("backend", filesBlock(d.backend ?? [], 70_000))),
  qa: (d: Draft) =>
    join(
      block("spec", json(d.spec)),
      block("api_contract", apiContract(d.arch)),
      block("prototype", cut(d.html ?? "", 60_000)),
      block("backend", filesBlock(d.backend ?? [], 60_000)),
      block("database", filesBlock(d.database ?? [], 20_000)),
    ),
  security: (d: Draft) =>
    join(block("backend", filesBlock(d.backend ?? [], 70_000)), block("database", filesBlock(d.database ?? [], 20_000)), block("prototype", cut(d.html ?? "", 50_000))),
  devops: (d: Draft) =>
    join(
      block("spec", json({ title: d.spec?.title, pitch: d.spec?.pitch, lang: d.spec?.lang })),
      block("architecture", json({ stack: d.arch?.stack, folders: d.arch?.folders })),
      block("files", [...(d.backend ?? []), ...(d.database ?? []), ...(d.tests ?? [])].map((f) => f.path).concat("frontend/index.html").join("\n")),
      block("backend_package_json", d.backend?.find((f) => f.path === "backend/package.json")?.content ?? ""),
    ),
  review: (d: Draft) =>
    join(
      block("spec", json(d.spec)),
      block("api_contract", apiContract(d.arch)),
      block("qa_report", json({ summary: d.qa?.summary, bugs: d.qa?.bugs })),
      block("security_review", json(d.security)),
      block("prototype", cut(d.html ?? "", 40_000)),
      block("backend", filesBlock(d.backend ?? [], 50_000)),
      block("database", filesBlock(d.database ?? [], 12_000)),
    ),
  /** The list a fixer works through: Ada's notes plus Zoe's and Kofi's findings for that part. */
  fixList: (d: Draft, area: "frontend" | "backend") => {
    const mine = (f: AppFinding) => (area === "frontend" ? f.area === "frontend" : f.area !== "frontend");
    // sign-in and API keys are a next step for v1, never part of the fix round
    const later = (t: string) => /\b(auth\w*|api[ -]?keys?|sign[ -]?in|log[ -]?in|password|rate[ -]?limit\w*)\b/i.test(t);
    const serious = (f: AppFinding) => f.severity !== "low" && !later(`${f.issue} ${f.fix}`);
    const lines = [
      ...(area === "frontend" ? d.review?.frontend ?? [] : d.review?.backend ?? []).filter((n) => !later(n)).map((n) => `- Ada: ${n}`),
      ...(d.qa?.bugs ?? []).filter((b) => mine(b) && serious(b)).map((b) => `- Zoe (${b.severity}): ${b.issue} → ${b.fix}`),
      ...(d.security?.findings ?? []).filter((f) => mine(f) && serious(f)).map((f) => `- Kofi (${f.severity}): ${f.issue} → ${f.fix}`),
    ];
    return lines.slice(0, 20).join("\n");
  },
  fix: (d: Draft, area: "frontend" | "backend") =>
    area === "frontend"
      ? join(block("change_list", briefs.fixList(d, "frontend")), block("api_contract", apiContract(d.arch)), block("prototype", cut(d.html ?? "", 120_000)))
      : join(block("change_list", briefs.fixList(d, "backend")), block("api_contract", apiContract(d.arch)), block("backend", filesBlock(d.backend ?? [], 90_000)), block("database", filesBlock(d.database ?? [], 20_000))),
  rereview: (d: Draft, asked: AppReview) =>
    join(
      block("your_change_list", json({ frontend: asked.frontend, backend: asked.backend })),
      block("prototype", cut(d.html ?? "", 35_000)),
      block("backend", filesBlock(d.backend ?? [], 45_000)),
    ),
  revise: (html: string) => block("prototype", cut(html, 140_000)),
  /** Felix changes the backend of a delivered app. */
  reviseBackend: (b: Pick<AppBuild, "arch" | "files">) =>
    join(block("api_contract", apiContract(b.arch)), block("backend", filesBlock(b.files.filter((f) => f.path.startsWith("backend/")), 100_000)), block("database", filesBlock(b.files.filter((f) => f.path.startsWith("database/")), 20_000))),
  /** Kofi's findings for one part, as the change list for its fixer. */
  securityList: (b: Pick<AppBuild, "security">, area: "frontend" | "backend") =>
    b.security.findings
      .filter((f) => (area === "frontend" ? f.area === "frontend" : f.area !== "frontend"))
      .slice(0, 12)
      .map((f) => `- Kofi (${f.severity}): ${f.issue} → ${f.fix}`)
      .join("\n"),
  securityFix: (b: Pick<AppBuild, "arch" | "files" | "html" | "security">, area: "frontend" | "backend") =>
    area === "frontend"
      ? join(block("change_list", briefs.securityList(b, "frontend")), block("api_contract", apiContract(b.arch)), block("prototype", cut(b.html, 120_000)))
      : join(block("change_list", briefs.securityList(b, "backend")), block("api_contract", apiContract(b.arch)), block("backend", filesBlock(b.files.filter((f) => f.path.startsWith("backend/")), 90_000)), block("database", filesBlock(b.files.filter((f) => f.path.startsWith("database/")), 20_000))),
};

/** A prototype that still works offline: the demo store behind API_BASE is there. */
export const keepsDemoStore = (html: string) => /\bAPI_BASE\s*=\s*(["'`])\1/.test(html) && /\bfunction\s+api\s*\(|\bapi\s*=\s*(async\s*)?\(/.test(html);

/** Does the pipeline need a fix round for this part? */
export function needsFix(d: Draft, area: "frontend" | "backend"): boolean {
  return d.review?.verdict === "revise" && briefs.fixList(d, area).trim().length > 0;
}

// ---------------------------------------------------------------------------------------------
// The spec document (the result's Markdown, also exported as PDF and Word)

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n+/g, " ");
const PRIORITY: Record<string, string> = { must: "Must", should: "Should", could: "Could" };
const SEV: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };

export function specMarkdown(b: Omit<AppBuild, "kind" | "token" | "revisions">): string {
  const { spec, arch, design, qa, security, review } = b;
  const out: string[] = [`# ${spec.title}`, spec.pitch];
  if (spec.audience) out.push(`**For:** ${spec.audience}`);
  out.push(
    "## Features (version 1)",
    "| ID | Feature | Priority | User story |\n|---|---|---|---|\n" +
      spec.features.map((f) => `| ${esc(f.id)} | ${esc(f.name)} | ${PRIORITY[f.priority] ?? f.priority} | ${esc(f.story)} |`).join("\n"),
  );
  if (spec.outOfScope.length) out.push("**Not in version 1:** " + spec.outOfScope.join(" · "));
  if (design.screens.length) {
    out.push("## Screens", design.screens.map((s) => `- **${s.name}**: ${s.purpose}`).join("\n"));
    if (design.style) out.push(`*Style: ${design.style}.*`);
  }
  out.push("## Architecture", arch.summary);
  const st = arch.stack;
  const stackRows = [["Prototype", st.frontend], ["Backend", st.backend], ["Database", st.database], ["Tooling", st.tooling]].filter(([, v]) => v);
  if (stackRows.length) out.push("| Part | Choice |\n|---|---|\n" + stackRows.map(([k, v]) => `| ${k} | ${esc(v!)} |`).join("\n"));
  if (arch.entities.length) {
    out.push(
      "### Data model",
      arch.entities.map((e) => `- **${e.name}**: ${e.fields.map((f) => `${f.name} (${f.type})`).join(", ")}`).join("\n"),
    );
  }
  if (arch.api.length) {
    out.push("### API", "| Method | Path | What it does |\n|---|---|---|\n" + arch.api.map((a) => `| ${esc(a.method)} | \`${esc(a.path)}\` | ${esc(a.summary)} |`).join("\n"));
  }
  if (arch.decisions.length) out.push("### Decisions", arch.decisions.map((d) => `- ${d}`).join("\n"));

  const table = (rows: AppFinding[]) => "| Severity | Area | Issue | Fix |\n|---|---|---|---|\n" + rows.map((r) => `| ${SEV[r.severity]} | ${esc(r.area)} | ${esc(r.issue)} | ${esc(r.fix)} |`).join("\n");
  out.push("## Quality (QA)", qa.summary || "Zoe tested the prototype and the backend against the spec.");
  if (qa.bugs.length) out.push(table(qa.bugs));
  else out.push("No bugs found in this pass.");
  if (b.files.some((f) => f.path.startsWith("backend/test/"))) out.push(`*Automated tests: ${b.files.filter((f) => f.path.startsWith("backend/test/")).map((f) => `\`${f.path}\``).join(", ")} (run \`npm test\` in backend/).*`);
  out.push("## Security", security.summary || "Kofi reviewed the code for security problems.");
  if (security.findings.length) out.push(table(security.findings));
  else out.push("No security findings in this pass.");

  out.push("## Run and deploy", "The download has everything: `frontend/index.html` (the prototype, works offline with demo data), `backend/` (the API), `database/` (schema and demo data) and the DevOps files. The README explains how to run it locally, test it and deploy it.");

  out.push("## Tech lead review");
  const fixed = b.firstVerdict === "revise";
  out.push(`**${review.verdict === "approved" ? "Approved" : "Needs more work"}${fixed ? " after one round of fixes" : ""}** by Ada.`, review.summary);
  if (review.strengths.length) out.push("**What's good:**\n" + review.strengths.map((s) => `- ${s}`).join("\n"));
  const open = [...review.frontend, ...review.backend];
  if (review.verdict === "revise" && open.length) out.push("**Still open:**\n" + open.map((s) => `- ${s}`).join("\n"));
  out.push(
    "*Built by App Studio at AgentFloor: Clara (product), Henrik (architecture), Aiko (design), Mateo (frontend), Felix (backend), Priya (database), Zoe (QA), Kofi (security) and Bruno (DevOps), reviewed by Ada (tech lead). AI-generated code: review and test it before you use it with real users or data.*",
  );
  return out.join("\n\n");
}

// ---------------------------------------------------------------------------------------------
// The project download

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .slice(0, 40) || "app";

/** Every file in the project, prototype and spec included, at its path in the repository. */
export function projectFiles(b: AppBuild, specMd: string): AppFile[] {
  const files = new Map<string, string>();
  for (const f of b.files) files.set(f.path, f.content);
  files.set("frontend/index.html", b.html);
  files.set("docs/SPEC.md", specMd);
  if (!files.has("README.md")) {
    files.set(
      "README.md",
      `# ${b.spec.title}\n\n${b.spec.pitch}\n\n- \`frontend/index.html\`: the prototype. Open it in a browser (demo data built in). Set \`API_BASE\` at the top of its script to use the backend.\n- \`backend/\`: \`npm install\`, then \`SEED=1 npm run dev\` (http://localhost:8787).\n- \`database/\`: the SQLite schema and demo data.\n- \`docs/SPEC.md\`: the product spec, architecture, QA and security notes.\n\nBuilt by App Studio at AgentFloor.\n`,
    );
  }
  return [...files.entries()].map(([path, content]) => ({ path, content })).sort((a, z) => a.path.localeCompare(z.path));
}

export async function projectZip(b: AppBuild, specMd: string): Promise<Blob> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const root = slug(b.spec.title);
  for (const f of projectFiles(b, specMd)) zip.file(`${root}/${f.path}`, f.content);
  return zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob;
}
