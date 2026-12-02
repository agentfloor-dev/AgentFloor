// App Studio v2: the tools around a finished build. Pure functions shared by the browser and the
// worker: Clara's roadmap as issues, Priya's demo data as tables, links between tables, what changed
// between two versions, Zoe's test plan for the prototype, and the files picked from an uploaded
// project for Ada and Bruno.
import { z } from "zod";
import type { AppArch, AppDesign, AppFile, AppFinding, AppReview, AppSpec } from "./app";

// ---------------------------------------------------------------------------------------------
// Clara: the roadmap as issues

export interface RoadmapIssue {
  title: string;
  body: string;
  labels: string[];
}

const one = (s: string) => s.replace(/\s+/g, " ").trim();

/** Every feature as an issue (priority as a label), then what v1 leaves out, then Ada's open points and Kofi's notes. */
export function roadmapIssues(b: { spec: AppSpec; review?: AppReview; security?: { findings: AppFinding[] } }): RoadmapIssue[] {
  const out: RoadmapIssue[] = [];
  for (const f of b.spec.features) {
    const id = one(f.id);
    out.push({
      title: one(`${id ? `${id}: ` : ""}${f.name}`).slice(0, 200),
      body: `${one(f.story)}\n\n**Priority:** ${f.priority}\n\n_From the App Studio spec for ${one(b.spec.title)} (Clara)._`,
      labels: ["feature", f.priority, "v1"],
    });
  }
  for (const s of b.spec.outOfScope) {
    if (!one(s)) continue;
    out.push({ title: one(s).slice(0, 200), body: `Left out of version 1 on purpose. A candidate for the next version.\n\n_From the App Studio spec (Clara)._`, labels: ["later"] });
  }
  if (b.review?.verdict === "revise") {
    for (const n of [...b.review.frontend, ...b.review.backend]) {
      if (one(n)) out.push({ title: one(n).slice(0, 200), body: `Still open after Ada's review.\n\n_From the App Studio review (Ada)._`, labels: ["tech-debt"] });
    }
  }
  for (const f of b.security?.findings ?? []) {
    if (!one(f.issue)) continue;
    out.push({ title: one(`Security: ${f.issue}`).slice(0, 200), body: `**Severity:** ${f.severity} · **Area:** ${one(f.area)}\n\n**Fix:** ${one(f.fix)}\n\n_From Kofi's security review._`, labels: ["security", f.severity] });
  }
  return out.slice(0, 60);
}

// ---------------------------------------------------------------------------------------------
// Priya: demo data from seed.sql as tables

export interface SeedTable {
  table: string;
  columns: string[];
  rows: (string | number | null)[][];
}

/** One SQL value as it reads: quoted text unquoted, numbers as numbers, NULL as null, anything else (datetime('now')) as written. */
function sqlValue(raw: string): string | number | null {
  const v = raw.trim();
  if (/^null$/i.test(v)) return null;
  if (/^'.*'$/s.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

/** Split on commas that are not inside quotes or brackets. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = false;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      cur += ch;
      if (ch === "'") {
        if (s[i + 1] === "'") cur += s[++i];
        else q = false;
      }
      continue;
    }
    if (ch === "'") q = true;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** The groups "( … )" at the top level of a VALUES list. */
function tuples(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = false;
  let start = -1;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === "'") {
        if (s[i + 1] === "'") i++;
        else q = false;
      }
      continue;
    }
    if (ch === "'") q = true;
    else if (ch === "(") {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (ch === ")") {
      depth--;
      if (depth === 0 && start >= 0) {
        out.push(s.slice(start, i));
        start = -1;
      }
    } else if (ch === ";" && depth === 0) break;
  }
  return out;
}

/** Statements split on ";" outside quotes. */
function statements(sql: string): string[] {
  const out: string[] = [];
  let q = false;
  let cur = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (q) {
      cur += ch;
      if (ch === "'") {
        if (sql[i + 1] === "'") cur += sql[++i];
        else q = false;
      }
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i);
      i = nl < 0 ? sql.length : nl;
      cur += "\n";
      continue;
    }
    if (ch === "'") q = true;
    if (ch === ";") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** The rows of every INSERT in a seed file, grouped per table (column lists must be given). */
export function seedTables(sql: string): SeedTable[] {
  const byName = new Map<string, SeedTable>();
  for (const st of statements(sql)) {
    const m = /insert\s+(?:or\s+\w+\s+)?into\s+["`[]?(\w+)["`\]]?\s*\(([^)]*)\)\s*values\s*([\s\S]*)$/i.exec(st.trim());
    if (!m) continue;
    const table = m[1];
    const columns = m[2].split(",").map((c) => c.trim().replace(/^["`[]|["`\]]$/g, "")).filter(Boolean);
    if (!columns.length) continue;
    let t = byName.get(table);
    if (!t) {
      t = { table, columns, rows: [] };
      byName.set(table, t);
    }
    for (const tup of tuples(m[3])) {
      const vals = splitTop(tup).map(sqlValue);
      // a different column order for the same table: line the values up by name
      const row = t.columns.map((c) => {
        const i = columns.indexOf(c);
        return i >= 0 ? (vals[i] ?? null) : null;
      });
      if (t.rows.length < 500) t.rows.push(row);
    }
  }
  return [...byName.values()];
}

// ---------------------------------------------------------------------------------------------
// Henrik and Priya: links between tables

export interface TableLink {
  from: string;
  field: string;
  to: string;
}

const singular = (s: string) => s.toLowerCase().replace(/ies$/, "y").replace(/(ss|x|ch|sh)es$/, "$1").replace(/s$/, "");

/** Fields named <thing>_id (or <thing>Id) that point at another entity. */
export function tableLinks(entities: AppArch["entities"]): TableLink[] {
  const names = entities.map((e) => e.name);
  const out: TableLink[] = [];
  for (const e of entities) {
    for (const f of e.fields) {
      const m = /^(\w+?)_?id$/i.exec(f.name.trim());
      if (!m || !m[1] || /^id$/i.test(f.name.trim())) continue;
      const want = singular(m[1].replace(/_$/, ""));
      const to = names.find((n) => singular(n) === want) ?? names.find((n) => singular(n).endsWith(want));
      if (to && to !== e.name) out.push({ from: e.name, field: f.name, to });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Mateo + Felix: what changed between two versions

export interface FileChange {
  path: string;
  plus: number;
  minus: number;
  status: "added" | "removed" | "changed";
}

/** Lines added and removed per file (as a multiset of lines, good enough for a change note). */
export function changeSummary(before: AppFile[], after: AppFile[]): FileChange[] {
  const a = new Map(before.map((f) => [f.path, f.content]));
  const b = new Map(after.map((f) => [f.path, f.content]));
  const out: FileChange[] = [];
  const count = (text: string) => {
    const m = new Map<string, number>();
    for (const l of text.split("\n")) {
      const k = l.trim();
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(path);
    const y = b.get(path);
    if (x === y) continue;
    if (x === undefined) {
      out.push({ path, plus: count(y!).size ? [...count(y!).values()].reduce((s, n) => s + n, 0) : 0, minus: 0, status: "added" });
      continue;
    }
    if (y === undefined) {
      out.push({ path, plus: 0, minus: [...count(x).values()].reduce((s, n) => s + n, 0), status: "removed" });
      continue;
    }
    const cx = count(x);
    const cy = count(y);
    let plus = 0;
    let minus = 0;
    for (const [k, n] of cy) plus += Math.max(0, n - (cx.get(k) ?? 0));
    for (const [k, n] of cx) minus += Math.max(0, n - (cy.get(k) ?? 0));
    if (plus || minus) out.push({ path, plus, minus, status: "changed" });
  }
  return out.sort((p, q) => p.path.localeCompare(q.path));
}

/** One version in an app's history. */
export interface AppVersion {
  v: number;
  who: string;
  what: string;
  at: number;
  changes: FileChange[];
}

// ---------------------------------------------------------------------------------------------
// Zoe: tests that run inside the prototype

export interface ZoePlan {
  api: { method: string; path: string; body: unknown; empty: boolean }[];
  screens: { id: string; name: string }[];
}

export interface ZoeResult {
  name: string;
  pass: boolean;
  detail: string;
}

const parseJson = (s: string): unknown => {
  const t = s.trim();
  if (!t) return undefined;
  for (const cand of [t, t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1), t.slice(t.indexOf("["), t.lastIndexOf("]") + 1)]) {
    if (!cand) continue;
    try {
      return JSON.parse(cand);
    } catch {
      /* try the next shape */
    }
  }
  return undefined;
};

/** From the API contract and the screens: what Zoe checks (at most 14 endpoints, 8 screens). */
export function zoePlan(arch: Pick<AppArch, "api">, design: Pick<AppDesign, "screens">): ZoePlan {
  const order: Record<string, number> = { GET: 0, POST: 1, PUT: 2, PATCH: 2, DELETE: 3 };
  const api = arch.api
    .filter((e) => /^\/\S*$/.test(e.path) && e.method in order && !/\/health$/.test(e.path))
    .slice()
    .sort((x, y) => (order[x.method] - order[y.method]) || (x.path.includes(":") ? 1 : 0) - (y.path.includes(":") ? 1 : 0))
    .slice(0, 14)
    .map((e) => {
      // a write whose example can't be read still sends an object, never nothing
      const body = e.method === "GET" || e.method === "DELETE" ? undefined : (parseJson(e.request) ?? {});
      return { method: e.method, path: e.path, body, empty: false };
    });
  // the validation check: the first create with a real example body is sent once more, empty
  const create = api.find((e) => e.method === "POST" && !e.path.includes(":") && e.body && typeof e.body === "object" && Object.keys(e.body as object).length);
  if (create) api.push({ ...create, body: {}, empty: true });
  const screens = design.screens.filter((s) => /^[\w-]{1,40}$/.test(s.id)).slice(0, 8).map((s) => ({ id: s.id, name: s.name || s.id }));
  return { api, screens };
}

/** Runs first, in the head: catches errors from the moment the prototype starts. */
export const ZOE_HEAD = `<script>window.__zoeErr=[];addEventListener("error",function(e){__zoeErr.push(String(e.message||"error"))});addEventListener("unhandledrejection",function(e){var r=e.reason;__zoeErr.push(String(r&&r.message||r))});</script>`;

/** Runs last: works through the plan and posts the results to the page around it. */
export function zoeTail(plan: ZoePlan, nonce: string): string {
  const data = JSON.stringify(plan).replace(/</g, "\\u003c");
  return `<script>(function(){var P=${data},N=${JSON.stringify(nonce)},out=[];
function add(n,p,d){out.push({name:n,pass:!!p,detail:String(d==null?"":d).slice(0,200)})}
function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
function errs(){return (window.__zoeErr||[]).length}
function bad(r){return r===undefined||(r&&typeof r==="object"&&!Array.isArray(r)&&("error" in r)&&Object.keys(r).length<=3)}
function call(m,p,b){return Promise.race([Promise.resolve().then(function(){return api(m,p,b)}),wait(4000).then(function(){throw new Error("no answer in 4 s")})])}
function fill(path,ids){var miss=false;var p=path.replace(/:(\\w+)/g,function(_,k){var base=path.slice(0,path.indexOf(":"+k)).replace(/\\/$/,"");var v=ids[base];if(v==null){miss=true;return ""}return encodeURIComponent(v)});return miss?null:p}
async function run(){await wait(800);var e0=window.__zoeErr||[];add("Opens without errors",e0.length===0,e0[0]||"");
var has=typeof api==="function";var off=true;try{off=typeof API_BASE==="undefined"||API_BASE===""}catch(e){}
add("Demo data works offline",has&&off,has?(off?"":"API_BASE is set"):"no api() function");
if(has){var ids={};for(var i=0;i<P.api.length;i++){var t=P.api[i];var p=fill(t.path,ids);if(p===null)continue;var name=t.empty?("Rejects an empty "+t.method+" "+t.path):(t.method+" "+t.path);
try{var r=await call(t.method,p,t.body===undefined?undefined:JSON.parse(JSON.stringify(t.body)));
if(t.empty){add(name,bad(r),bad(r)?"":"an empty form was saved")}else{add(name,!bad(r),bad(r)?("answered "+JSON.stringify(r).slice(0,120)):"");
if(t.method==="GET"&&Array.isArray(r)&&r[0]&&r[0].id!=null)ids[t.path.replace(/\\/$/,"")]=r[0].id;
if(t.method==="POST"&&r&&r.id!=null&&!t.path.includes(":")&&ids[t.path.replace(/\\/$/,"")]==null)ids[t.path.replace(/\\/$/,"")]=r.id}}
catch(e){if(t.empty)add(name,true,"");else add(name,false,e&&e.message||e)}}}
for(var j=0;j<P.screens.length;j++){var s=P.screens[j];var before=errs();try{location.hash="#"+s.id}catch(e){}await wait(400);
var txt=(document.body&&document.body.innerText||"").trim();var ok=errs()===before&&txt.length>0;add("Screen: "+s.name,ok,ok?"":(errs()>before?(window.__zoeErr[window.__zoeErr.length-1]):"the screen is empty"))}
if(P.screens[0]){try{location.hash="#"+P.screens[0].id}catch(e){}}
parent.postMessage({zoe:N,results:out},"*")}
run().catch(function(e){add("Zoe's test run",false,e&&e.message||e);parent.postMessage({zoe:N,results:out},"*")})})();</script>`;
}

/** The prototype with Zoe's checks around it. */
export function withZoe(html: string, plan: ZoePlan, nonce: string): string {
  const head = /<head(\s[^>]*)?>/i.test(html) ? html.replace(/<head(\s[^>]*)?>/i, (h) => `${h}${ZOE_HEAD}`) : `${ZOE_HEAD}${html}`;
  const tail = zoeTail(plan, nonce);
  const i = head.toLowerCase().lastIndexOf("</body>");
  return i >= 0 ? `${head.slice(0, i)}${tail}${head.slice(i)}` : `${head}${tail}`;
}

/** The failures as one change request for Mateo. */
export function zoeChange(results: ZoeResult[]): string {
  const fails = results.filter((r) => !r.pass);
  return `Zoe ran the tests on the prototype and these failed. Fix them without changing anything else:\n${fails
    .slice(0, 10)
    .map((r) => `- ${r.name}${r.detail ? `: ${r.detail}` : ""}`)
    .join("\n")}`.slice(0, 1000);
}

// ---------------------------------------------------------------------------------------------
// Ada + Bruno: bring your own code

export const BRING_LIMITS = {
  files: 30,
  chars: 240_000,
  fileChars: 40_000,
  /** The uploaded zip itself. */
  zipBytes: 15 * 1024 * 1024,
} as const;

const SKIP_DIR = /(^|\/)(node_modules|\.git|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|dist|build|out|coverage|vendor|target|__pycache__|\.venv|venv|\.idea|\.vscode|__MACOSX)\//i;
const LOCK = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|composer\.lock|Gemfile\.lock|poetry\.lock|Cargo\.lock|go\.sum)$/i;
const TEXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|astro|html?|css|scss|sass|less|json|ya?ml|toml|ini|md|mdx|txt|py|rb|php|go|rs|java|kt|kts|swift|c|h|cpp|hpp|cs|sql|prisma|graphql|gql|sh|bash|env\.example|dockerfile|gradle|xml|svg)$/i;
const SPECIAL = /(^|\/)(Dockerfile|Makefile|Procfile|\.env\.example|\.gitignore|\.dockerignore|\.editorconfig|\.nvmrc|LICENSE)$/i;
const SECRET = /(^|\/)(\.env(\.(?!example)[\w.-]+)?|.*\.(pem|key|p12|pfx|keystore)|id_rsa[\w.]*|credentials\.json|service-account[\w.-]*\.json)$/i;

/** Higher first: what tells Ada what the project is, then config, then source by depth. */
function rank(path: string): number {
  const p = path.toLowerCase();
  const name = p.split("/").pop() ?? p;
  const depth = p.split("/").length - 1;
  if (/^readme(\.\w+)?$/.test(name)) return 100 - depth;
  if (/^(package\.json|pyproject\.toml|requirements\.txt|go\.mod|cargo\.toml|composer\.json|gemfile|pom\.xml|build\.gradle(\.kts)?)$/.test(name)) return 90 - depth;
  if (/^(dockerfile|docker-compose\.ya?ml|tsconfig\.json|vite\.config\.\w+|next\.config\.\w+|wrangler\.(toml|jsonc?)|\.env\.example)$/.test(name) || p.startsWith(".github/workflows/")) return 80 - depth;
  if (/(^|\/)(src|app|lib|server|api|pages|routes|components)\//.test(p)) return 60 - depth;
  if (/\.(test|spec)\.\w+$/.test(name) || /(^|\/)(tests?|__tests__)\//.test(p)) return 40 - depth;
  if (/\.(md|txt|svg|xml)$/.test(name)) return 20 - depth;
  return 50 - depth;
}

/** A common top folder ("my-app/…" in every path) is taken off. */
export function stripRoot(paths: string[]): string {
  const firsts = new Set(paths.map((p) => (p.includes("/") ? p.slice(0, p.indexOf("/") + 1) : "")));
  return firsts.size === 1 && [...firsts][0] ? [...firsts][0] : "";
}

/** Which files from an uploaded project Ada reads: text only, no secrets, no dependencies, within the limits. */
export function pickCode(entries: { path: string; text: string }[]): { files: { path: string; text: string }[]; skipped: string[]; secrets: string[] } {
  const root = stripRoot(entries.map((e) => e.path));
  const skipped: string[] = [];
  const secrets: string[] = [];
  const cand: { path: string; text: string }[] = [];
  for (const e of entries) {
    const path = root && e.path.startsWith(root) ? e.path.slice(root.length) : e.path;
    if (!path || path.endsWith("/")) continue;
    if (SECRET.test(path)) {
      secrets.push(path);
      continue;
    }
    if (SKIP_DIR.test(`${path}`) || LOCK.test(path) || !(TEXT.test(path) || SPECIAL.test(path)) || /\.min\.(js|css)$/i.test(path)) {
      skipped.push(path);
      continue;
    }
    // binary content that slipped through an extension
    if (/\u0000/.test(e.text.slice(0, 2000))) {
      skipped.push(path);
      continue;
    }
    cand.push({ path, text: e.text });
  }
  cand.sort((a, b) => rank(b.path) - rank(a.path) || a.text.length - b.text.length || a.path.localeCompare(b.path));
  const files: { path: string; text: string }[] = [];
  let used = 0;
  for (const c of cand) {
    const text = c.text.length > BRING_LIMITS.fileChars ? `${c.text.slice(0, BRING_LIMITS.fileChars)}\n… (cut)` : c.text;
    if (files.length >= BRING_LIMITS.files || used + text.length > BRING_LIMITS.chars) {
      skipped.push(c.path);
      continue;
    }
    files.push({ path: c.path, text });
    used += text.length;
  }
  return { files, skipped, secrets };
}

export const bringSchema = z.object({
  token: z.string().min(10).max(300),
  project: z.string().trim().max(120).default("project"),
  instruction: z.string().trim().max(1500).default(""),
  files: z
    .array(z.object({ path: z.string().max(300), text: z.string().max(BRING_LIMITS.fileChars + 200) }))
    .min(1)
    .max(BRING_LIMITS.files),
  skipped: z.array(z.string().max(300)).max(800).default([]),
});
export type BringReq = z.input<typeof bringSchema>;

const sev = z.enum(["high", "medium", "low"]).catch("medium");
const txt = (max: number) => z.unknown().optional().transform((v) => (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max));
const arr = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z
    .unknown()
    .optional()
    .transform((v) => (Array.isArray(v) ? v : []))
    .transform((a) => a.map((x) => item.safeParse(x)).filter((r) => r.success).map((r) => r.data as z.infer<T>).slice(0, max));

export const bringReviewSchema = z.object({
  summary: txt(1500),
  stack: txt(300),
  verdict: z.enum(["solid", "needs-work", "risky"]).catch("needs-work"),
  strengths: arr(txt(300), 6),
  findings: arr(z.object({ severity: sev, area: txt(40), file: txt(200), issue: txt(400), fix: txt(500) }), 14),
  plan: arr(z.object({ step: txt(300), who: txt(40), why: txt(300) }), 10),
});
export type BringReview = z.infer<typeof bringReviewSchema>;

export interface BringRes {
  review: BringReview;
  files: AppFile[];
  mode: "normal" | "fallback" | "demo";
}

/** Bruno may only add these files to a project he didn't write. */
export const BRING_FILES = { allow: [".github/workflows/ci.yml", "Dockerfile", ".dockerignore", ".env.example"], max: 4 } as const;

const VERDICT: Record<BringReview["verdict"], string> = { solid: "Solid", "needs-work": "Needs work", risky: "Risky" };
const cell = (s: string) => one(s).replace(/\|/g, "\\|");

/** The result document: Ada's review and plan, and what Bruno added. */
export function bringMarkdown(project: string, r: BringReview, files: AppFile[], read: number, skipped: number, secrets: string[]): string {
  const out: string[] = [`# Code review: ${project}`, `**${VERDICT[r.verdict]}**${r.stack ? ` · ${one(r.stack)}` : ""} · ${read} file${read === 1 ? "" : "s"} read${skipped ? `, ${skipped} skipped` : ""}`, one(r.summary)];
  if (secrets.length) out.push(`> **Left out on purpose:** ${secrets.slice(0, 8).map((s) => `\`${s}\``).join(", ")}. These look like secrets (keys, certificates or a real .env). They were never read or sent. Keep them out of your repository.`);
  if (r.findings.length) {
    out.push("## What to fix", "| Severity | Area | File | Issue | Fix |\n|---|---|---|---|---|\n" + r.findings.map((f) => `| ${f.severity[0].toUpperCase()}${f.severity.slice(1)} | ${cell(f.area)} | ${f.file ? `\`${cell(f.file)}\`` : ""} | ${cell(f.issue)} | ${cell(f.fix)} |`).join("\n"));
  }
  if (r.plan.length) out.push("## The fix plan", r.plan.map((p, i) => `${i + 1}. **${one(p.step)}**${p.who ? ` (${one(p.who)})` : ""}${p.why ? `: ${one(p.why)}` : ""}`).join("\n"));
  if (r.strengths.length) out.push("## What's good", r.strengths.map((s) => `- ${one(s)}`).join("\n"));
  if (files.length) out.push("## Added by Bruno", files.map((f) => `- \`${f.path}\``).join("\n") + "\n\nDownload them below and drop them into your project.");
  out.push("*Reviewed by Ada (tech lead) with Bruno (DevOps) from App Studio. AI review: check every change before you merge it.*");
  return out.join("\n\n");
}
