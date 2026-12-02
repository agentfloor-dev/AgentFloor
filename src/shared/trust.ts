// Trust and value tools: Vera's QA check of every team task, the sales desk (target companies and outreach
// drafts, no personal contact data), the Board of Advisors (a skeptical panel), the cost meter's numbers,
// approvals before anything leaves the office, and teams from a single file. Shared by worker and page.
import { z } from "zod";
import type { EmployeeId } from "./team";

/** Extra steps every team task gets for Vera: her check, one fix with her notes, and her second look. */
export const QA_STEPS = 3;

// ---- Vera's QA check --------------------------------------------------------------------------------

export const QA_CHECKS = [
  "Answers the request",
  "Covers every part asked for",
  "No made-up facts, numbers or links",
  "Right format and length",
  "Same language as the request",
  "Clear next steps where they help",
  "Nothing unsafe, unkind or misleading",
] as const;

export const qaSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  markdown: z.string().min(1).max(40_000),
});
export const qaFixSchema = qaSchema.extend({ notes: z.string().min(3).max(4000) });

export interface QaItem {
  check: string;
  pass: boolean;
  note: string;
}
export interface QaReport {
  items: QaItem[];
  /** one line for the result ("Ready", or what's off) */
  verdict: string;
  at: number;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The first JSON object in a reply (in a code fence or not). */
export function jsonOf(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  for (const s of [fenced, text]) {
    if (!s) continue;
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      const v = JSON.parse(s.slice(a, b + 1));
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* the next one */
    }
  }
  return null;
}

/** Vera's checklist, in the fixed order; a check she didn't answer is marked not checked (it fails). */
export function parseQa(text: string): Omit<QaReport, "at"> {
  const j = jsonOf(text);
  const list = Array.isArray(j?.checks) ? (j!.checks as Record<string, unknown>[]) : [];
  const items = QA_CHECKS.map((check, i) => {
    const v = list.find((x) => str(x?.check, 80).toLowerCase() === check.toLowerCase()) ?? list[i];
    const pass = v?.pass === true || (typeof v?.pass === "string" && /^(true|pass(ed)?|yes)$/i.test(v.pass.trim()));
    return { check, pass: !!v && pass, note: v ? str(v.note, 240) : "Vera didn't get to this check." };
  });
  const fails = items.filter((x) => !x.pass).length;
  return { items, verdict: str(j?.verdict, 200) || (fails ? `${fails} check${fails > 1 ? "s" : ""} to look at` : "Ready to use") };
}

export const qaScore = (r: QaReport | undefined) => (r ? { pass: r.items.filter((x) => x.pass).length, total: r.items.length } : { pass: 0, total: 0 });

// ---- the sales desk (Diego) -------------------------------------------------------------------------------

export const salesSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(12_000).optional(),
});
export interface Prospect {
  company: string;
  website: string;
  why: string;
  signal: string;
  /** the source the fit was read from (a search result) */
  source: string;
  /** an outreach draft written for the company's team, never to a named person */
  draft: { subject: string; body: string };
}
const URL_RE = /^https?:\/\/[^\s<>"']{3,300}$/i;
/** Diego's list: companies only. Anything that looks like a personal email or phone number is dropped. */
export function parseProspects(text: string, sources: string[] = []): Prospect[] {
  const j = jsonOf(text);
  const out: Prospect[] = [];
  const personal = /[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s().-]{7,}\d/;
  for (const p of Array.isArray(j?.prospects) ? (j!.prospects as Record<string, unknown>[]) : []) {
    const company = str(p?.company, 80);
    if (company.length < 2) continue;
    const website = URL_RE.test(String(p?.website ?? "")) ? String(p.website) : "";
    const source = URL_RE.test(String(p?.source ?? "")) ? String(p.source) : "";
    const d = (p?.draft && typeof p.draft === "object" ? p.draft : {}) as Record<string, unknown>;
    const body = typeof d.body === "string" ? d.body.trim().slice(0, 1500) : "";
    const prospect = { company, website, why: str(p?.why, 300), signal: str(p?.signal, 200), source: sources.includes(source) || !sources.length ? source : "", draft: { subject: str(d.subject, 120), body } };
    // no personal contact data anywhere
    if (personal.test(`${prospect.why} ${prospect.signal} ${prospect.draft.subject}`)) continue;
    prospect.draft.body = prospect.draft.body.replace(new RegExp(personal.source, "g"), "[their contact page]");
    out.push(prospect);
    if (out.length >= 10) break;
  }
  return out;
}

export function prospectsCsv(list: Prospect[]): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return ["Company,Website,Why they fit,Signal,Source,Email subject,Email draft", ...list.map((p) => [p.company, p.website, p.why, p.signal, p.source, p.draft.subject, p.draft.body].map(q).join(","))].join("\n");
}

export function prospectsMarkdown(list: Prospect[], brief: string): string {
  const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");
  return [
    `## Target companies`,
    brief ? `*${brief}*` : "",
    `| Company | Why they fit | Signal | Source |\n|---|---|---|---|\n${list.map((p) => `| ${p.website ? `[${cell(p.company)}](${p.website})` : cell(p.company)} | ${cell(p.why)} | ${cell(p.signal)} | ${p.source ? `[source](${p.source})` : ""} |`).join("\n")}`,
    `## Outreach drafts`,
    `*Drafts for you to approve and send yourself, written to each company's team. Find the right person and channel on their own website.*`,
    ...list.map((p) => `### ${p.company}\n\n**Subject:** ${p.draft.subject}\n\n${p.draft.body}`),
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---- the Board of Advisors ------------------------------------------------------------------------------

export const BOARD: { who: EmployeeId; seat: string; lens: string }[] = [
  { who: "lukas", seat: "The investor", lens: "money: the business model, the unit economics, what it costs to get a customer, and when it pays back" },
  { who: "chloe", seat: "The customer", lens: "the buyer: who really needs this, how badly, what they use today, and why they'd switch" },
  { who: "diego", seat: "The competitor", lens: "the market: who already does this, how they'd respond, and what's hard to copy" },
  { who: "amara", seat: "The risk officer", lens: "what can go wrong: legal, safety, dependence on others, and the assumption most likely to be false" },
];
export const boardSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(12_000).optional(),
  seat: z.number().int().min(0).max(BOARD.length),
  /** what the advisors before this one said (JSON) */
  brief: z.string().max(20_000).default(""),
});
export interface AdvisorView {
  seat: string;
  who: EmployeeId;
  score: number;
  verdict: string;
  risks: string[];
  question: string;
  wouldChange: string;
}
export interface BoardVerdict {
  decision: "go" | "go with conditions" | "not yet";
  summary: string;
  conditions: string[];
  nextTests: string[];
}
export function parseAdvisor(text: string, seat: number): AdvisorView | null {
  const j = jsonOf(text);
  const b = BOARD[seat];
  if (!j || !b) return null;
  const verdict = str(j.verdict, 400);
  if (verdict.length < 10) return null;
  const score = typeof j.score === "number" ? Math.max(1, Math.min(10, Math.round(j.score))) : 5;
  return { seat: b.seat, who: b.who, score, verdict, risks: (Array.isArray(j.risks) ? j.risks : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 4), question: str(j.question, 240), wouldChange: str(j.wouldChange ?? j.would_change, 300) };
}
export function parseBoardVerdict(text: string): BoardVerdict | null {
  const j = jsonOf(text);
  if (!j) return null;
  const d = str(j.decision, 30).toLowerCase();
  const decision: BoardVerdict["decision"] = d.startsWith("go with") ? "go with conditions" : d === "go" ? "go" : "not yet";
  const summary = str(j.summary, 600);
  if (summary.length < 10) return null;
  const arr = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 200)).filter(Boolean).slice(0, 5) : []);
  return { decision, summary, conditions: arr(j.conditions), nextTests: arr(j.nextTests ?? j.next_tests) };
}
export function boardMarkdown(views: AdvisorView[], v: BoardVerdict): string {
  const avg = views.length ? Math.round((views.reduce((a, x) => a + x.score, 0) / views.length) * 10) / 10 : 0;
  return [
    `## The board's verdict: ${v.decision === "go" ? "Go" : v.decision === "go with conditions" ? "Go, with conditions" : "Not yet"} (${avg}/10)`,
    v.summary,
    v.conditions.length ? `**Conditions**\n\n${v.conditions.map((x) => `- ${x}`).join("\n")}` : "",
    v.nextTests.length ? `**Test these next**\n\n${v.nextTests.map((x) => `- ${x}`).join("\n")}` : "",
    `| Seat | Score | Their verdict |\n|---|---|---|\n${views.map((x) => `| ${x.seat} | ${x.score}/10 | ${x.verdict.replace(/\|/g, "/")} |`).join("\n")}`,
    ...views.map((x) => `### ${x.seat}\n\n${x.verdict}\n\n${x.risks.length ? `**Risks**\n\n${x.risks.map((r) => `- ${r}`).join("\n")}\n\n` : ""}**The hard question:** ${x.question}${x.wouldChange ? `\n\n**What would change my mind:** ${x.wouldChange}` : ""}`),
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---- the cost meter ----------------------------------------------------------------------------------------

export interface TaskCost {
  usd: number;
  /** by employee */
  by: Partial<Record<EmployeeId, number>>;
}
export const fmtUsd = (n: number) => (n <= 0 ? "$0.00" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(n < 1 ? 3 : 2)}`);

// ---- teams from a single file --------------------------------------------------------------------------------

export interface TeamFileHire {
  name: string;
  role: string;
  skills: string;
  look?: { shirt?: string; hair?: string; hairStyle?: string; skin?: string };
}
export interface TeamFile {
  team: string;
  hires: TeamFileHire[];
  recipes: { name: string; task: string }[];
}
const HEX = /^#[0-9a-fA-F]{6}$/;
/**
 * Read a team file: AgentFloor's own JSON ({ team, hires: [{ name, role, skills, look }], recipes }), an
 * Agent Studio agent file (agentfloor.agent/v1), or Markdown with one "## Name: Role" heading per person
 * and their skills under it. At most three hires (the office has three desks for them) and ten recipes.
 */
export function parseTeamFile(text: string): TeamFile | null {
  const t = text.trim();
  let hires: TeamFileHire[] = [];
  let recipes: TeamFile["recipes"] = [];
  let team = "";
  if (t.startsWith("{")) {
    let j: Record<string, unknown>;
    try {
      j = JSON.parse(t);
    } catch {
      return null;
    }
    if (j.schema === "agentfloor.agent/v1") {
      hires = [{ name: str(j.name, 20).split(/\s+/)[0], role: str(j.tagline, 40), skills: `${str(j.description, 300)} ${(Array.isArray(j.skills) ? j.skills : []).map((x) => str(x, 60)).join(", ")}`.trim().slice(0, 400) }];
      team = str(j.name, 60);
    } else {
      team = str(j.team ?? j.name, 60);
      const list = Array.isArray(j.hires) ? j.hires : Array.isArray(j.employees) ? j.employees : [];
      hires = (list as Record<string, unknown>[]).map((h) => {
        const l = (h?.look && typeof h.look === "object" ? h.look : {}) as Record<string, unknown>;
        const look: TeamFileHire["look"] = {};
        for (const k of ["shirt", "hair", "skin"] as const) if (typeof l[k] === "string" && HEX.test(l[k] as string)) look[k] = l[k] as string;
        if (typeof l.hairStyle === "string") look.hairStyle = l.hairStyle;
        return { name: str(h?.name, 20), role: str(h?.role, 40), skills: str(h?.skills, 400), look };
      });
      recipes = (Array.isArray(j.recipes) ? (j.recipes as Record<string, unknown>[]) : []).map((r) => ({ name: str(r?.name, 60), task: str(r?.task, 1000) })).filter((r) => r.name && r.task.length >= 3);
    }
  } else {
    team = str(/^#\s+(.+)$/m.exec(t)?.[1], 60);
    const parts = t.split(/^##\s+/m).slice(1);
    hires = parts.map((p) => {
      const [head, ...rest] = p.split("\n");
      const m = /^(.+?)\s*(?:[:|–—-]\s*(.+))?$/.exec(head.trim());
      return { name: str(m?.[1], 20), role: str(m?.[2] ?? "", 40), skills: str(rest.join(" "), 400) };
    });
  }
  hires = hires.filter((h) => h.name.length >= 2 && h.role.length >= 2 && h.skills.length >= 10).slice(0, 3);
  if (!hires.length && !recipes.length) return null;
  return { team, hires, recipes: recipes.slice(0, 10) };
}

/** The visitor's own hires and recipes as a team file they can keep or share. */
export function teamFileJson(team: string, hires: TeamFileHire[], recipes: TeamFile["recipes"]) {
  return { schema: "agentfloor.team/v1", team, hires, recipes };
}
