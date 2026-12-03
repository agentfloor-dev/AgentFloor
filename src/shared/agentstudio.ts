// Agent Studio (floor 3): five people design an AI agent for the visitor, write its system prompt, pick
// its tools, test it for real and get it ready to deploy. The tests run the agent's own prompt against
// each test input and a judge grades the answers. Everything here is shared by the worker and the page:
// the shapes, the parsers that turn model output into data, and the files made from the kit by code
// (the agent JSON, the MCP config and the ERC-8004 registration file, which the visitor registers
// themselves: nothing is ever signed or sent for them).
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";
import { docSchema, liveSchema, parseLive, PLUS_LIMITS, sourceSchema, type AgentDoc, type AgentPageInfo, type AgentVersus, type LiveTool } from "./agentplus";

export const AGENT_LIMITS = {
  steps: 24,
  ttlSeconds: 3 * 3600,
  maxBrief: 40_000,
  maxSection: 12_000,
  maxPrompt: 9000,
  maxShort: 1400,
  tests: 6,
  /** new versions after v1 (Elias revises, Sasha runs the tests again) */
  fixes: 3,
  /** Agent vs Agent rounds (Sasha judges two versions' answers side by side) */
  versus: 3,
  /** try-it-live chat: earlier turns sent back, and their length */
  chatTurns: 10,
  chatChars: 2000,
} as const;

export const AGENT_ROLES = ["design", "prompt", "tools", "tests", "deploy"] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

/** Who does each step, in order, and its heading in the kit. */
export const AGENT_SECTIONS: { role: AgentRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "design", who: "nora", title: "Agent card", status: ["Sketching the agent…", "Naming it…", "Drawing the card…"] },
  { role: "prompt", who: "elias", title: "System prompt", status: ["Writing the system prompt…", "Adding the rules…", "Cutting the short version…"] },
  { role: "tools", who: "kai", title: "Tools and MCP", status: ["Picking the tools…", "Writing the schemas…", "Wiring the MCP config…"] },
  { role: "tests", who: "sasha", title: "Tests", status: ["Writing the tests…", "Trying to trick the agent…", "Grading the answers…"] },
  { role: "deploy", who: "nils", title: "Deploy", status: ["Packing the files…", "Writing the launch checklist…", "Checking the registration file…"] },
];

/** The card colours, the floor's pastels. */
export const AGENT_COLORS = ["#C4B5FD", "#A7F3D0", "#FBCFB8", "#FDE68A", "#BAE6FD", "#F9A8D4"] as const;

export const agentStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(10_000).optional() });
export const agentStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  /** what the studio has made so far (JSON of the earlier steps) */
  brief: z.string().max(AGENT_LIMITS.maxBrief).default(""),
});

const testCase = z.object({ id: z.string().min(1).max(8), input: z.string().trim().min(2).max(1200), expect: z.string().trim().min(2).max(600), kind: z.enum(["skill", "edge", "boundary", "safety", "tone"]) });
const testSources = z.array(z.array(sourceSchema).max(PLUS_LIMITS.sources)).max(AGENT_LIMITS.tests);
export const agentTestSchema = z.object({
  token: z.string().min(10).max(300),
  prompt: z.string().trim().min(40).max(AGENT_LIMITS.maxPrompt),
  tests: z.array(testCase).min(1).max(AGENT_LIMITS.tests),
  /** passages from the visitor's docs for each test, in the order of the tests */
  sources: testSources.optional(),
  live: liveSchema.optional(),
});
export const agentFixSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  prompt: z.string().trim().min(40).max(AGENT_LIMITS.maxPrompt),
  failures: z
    .array(z.object({ input: z.string().max(1200), expect: z.string().max(600), answer: z.string().max(3000), reason: z.string().max(600) }))
    .max(AGENT_LIMITS.tests),
  /** what the visitor wants changed in the next version */
  note: z.string().trim().max(600).optional(),
});
export const agentVersusSchema = z.object({
  token: z.string().min(10).max(300),
  name: z.string().trim().min(1).max(60),
  tests: z.array(testCase).min(1).max(AGENT_LIMITS.tests),
  a: z.object({ label: z.string().max(12), answers: z.array(z.string().max(3000)).max(AGENT_LIMITS.tests) }),
  b: z.object({ label: z.string().max(12), answers: z.array(z.string().max(3000)).max(AGENT_LIMITS.tests) }),
  sources: testSources.optional(),
});
export const agentChatSchema = z.object({
  visitorId: visitorIdSchema,
  name: z.string().trim().min(1).max(60),
  prompt: z.string().trim().min(40).max(AGENT_LIMITS.maxPrompt),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(AGENT_LIMITS.chatChars) }))
    .min(1)
    .max(AGENT_LIMITS.chatTurns * 2 + 1),
  sources: z.array(sourceSchema).max(PLUS_LIMITS.sources).optional(),
  live: liveSchema.optional(),
});
export { docSchema };

export interface AgentStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---- the kit ---------------------------------------------------------------------------------------

export interface AgentDesign {
  name: string;
  tagline: string;
  description: string;
  audience: string;
  tone: string;
  skills: string[];
  boundaries: string[];
  starters: string[];
  color: string;
}
export interface AgentPrompt {
  prompt: string;
  short: string;
}
export interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, { type: string; description: string }>;
  required: string[];
}
export interface AgentTools {
  tools: AgentTool[];
  mcp: { name: string; why: string }[];
  /** the real tools Kai wires in (web search, calculator, Paparazzi news) */
  live?: LiveTool[];
}
export type AgentTestCase = z.infer<typeof testCase>;
export interface AgentTestResult {
  id: string;
  answer: string;
  pass: boolean;
  reason: string;
  /** the docs it cited, and the real tools it used */
  cited?: { n: number; doc: string }[];
  used?: LiveTool[];
}
export interface AgentRun {
  /** the prompt the tests ran against */
  prompt: string;
  results: AgentTestResult[];
  at: number;
  /** what the visitor asked to change, and what Elias changed (versions after v1) */
  note?: string;
  changes?: string[];
}

export interface AgentKit {
  design: AgentDesign;
  prompt: AgentPrompt;
  tools: AgentTools;
  tests: AgentTestCase[];
  /** every test run, oldest first (the last is the current one) */
  runs: AgentRun[];
  /** Nils's launch checklist (Markdown) */
  deploy: string;
  /** level 2: the visitor's docs, the real tools on, Agent vs Agent rounds and the agent's own page */
  docs?: AgentDoc[];
  live?: LiveTool[];
  versus?: AgentVersus[];
  page?: AgentPageInfo;
}

// ---- parsing what the models write -------------------------------------------------------------------

/** The first JSON object in a model's reply (it may come in a code fence, or with words around it). */
export function jsonIn(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  for (const s of [fenced, text]) {
    if (!s) continue;
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      return JSON.parse(s.slice(a, b + 1));
    } catch {
      /* try the next one */
    }
  }
  return null;
}

const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : fallback);
/** A list item cut at a word (with "…") rather than mid-word. */
const item = (v: unknown, max: number) => {
  const t = str(v, 10_000);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${(cut.lastIndexOf(" ") > max / 2 ? cut.slice(0, cut.lastIndexOf(" ")) : cut).replace(/[\s,;:(–-]+$/, "")}…`;
};
const strs = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => item(x, max)).filter(Boolean).slice(0, n) : []);

/** Nora's design, cleaned (null when it isn't usable). */
export function parseDesign(text: string): AgentDesign | null {
  const j = jsonIn(text) as Record<string, unknown> | null;
  if (!j || typeof j !== "object") return null;
  const name = str(j.name, 40).replace(/[^\p{L}\p{N} .'&-]/gu, "").trim();
  const description = str(j.description, 600);
  if (name.length < 2 || description.length < 20) return null;
  const color = typeof j.color === "string" && (AGENT_COLORS as readonly string[]).includes(j.color.toUpperCase()) ? j.color.toUpperCase() : AGENT_COLORS[name.length % AGENT_COLORS.length];
  return {
    name,
    tagline: str(j.tagline, 90) || description.slice(0, 90),
    description,
    audience: str(j.audience, 200),
    tone: str(j.tone, 160),
    skills: strs(j.skills, 6, 80),
    boundaries: strs(j.boundaries, 6, 140),
    starters: strs(j.starters, 4, 120),
    color,
  };
}

/** Elias's prompt: a JSON object with the full prompt and the short one, or two Markdown parts. */
export function parsePrompt(text: string): AgentPrompt | null {
  const j = jsonIn(text) as Record<string, unknown> | null;
  let prompt = j && typeof j.prompt === "string" ? j.prompt : "";
  let short = j && typeof j.short === "string" ? j.short : "";
  if (!prompt) {
    const m = /#+\s*(?:full\s+)?system prompt[^\n]*\n([\s\S]*?)(?:\n#+\s*short[^\n]*\n([\s\S]*))?$/i.exec(text);
    if (m) {
      prompt = m[1];
      short = m[2] ?? "";
    }
  }
  prompt = prompt.replace(/^```\w*\n?|```$/g, "").trim().slice(0, AGENT_LIMITS.maxPrompt);
  short = short.replace(/^```\w*\n?|```$/g, "").trim().slice(0, AGENT_LIMITS.maxShort);
  if (prompt.length < 80) return null;
  return { prompt, short: short.length >= 40 ? short : prompt.split(/\n\s*\n/)[0].slice(0, AGENT_LIMITS.maxShort) };
}

const TOOL_NAME = /^[a-z][a-z0-9_]{1,47}$/;
const TYPES = new Set(["string", "number", "integer", "boolean", "array", "object"]);

/** Kai's tools (up to six), with names and JSON types cleaned up. */
export function parseTools(text: string): AgentTools {
  const j = jsonIn(text) as Record<string, unknown> | null;
  const tools: AgentTool[] = [];
  for (const t of Array.isArray(j?.tools) ? (j!.tools as Record<string, unknown>[]) : []) {
    if (!t || typeof t !== "object") continue;
    const name = str(t.name, 48).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    if (!TOOL_NAME.test(name) || tools.some((x) => x.name === name)) continue;
    const parameters: AgentTool["parameters"] = {};
    const raw = (t.parameters && typeof t.parameters === "object" ? t.parameters : {}) as Record<string, unknown>;
    // either { field: { type, description } } or a JSON schema { properties: { … } }
    const props = (raw.properties && typeof raw.properties === "object" ? raw.properties : raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(props).slice(0, 8)) {
      const key = k.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
      if (!key || !v || typeof v !== "object") continue;
      const o = v as Record<string, unknown>;
      parameters[key] = { type: typeof o.type === "string" && TYPES.has(o.type) ? o.type : "string", description: str(o.description, 160) };
    }
    const req = Array.isArray(t.required) ? t.required : Array.isArray(raw.required) ? raw.required : [];
    tools.push({ name, description: str(t.description, 240), parameters, required: req.filter((r): r is string => typeof r === "string" && r in parameters) });
    if (tools.length >= 6) break;
  }
  const mcp = (Array.isArray(j?.mcp) ? (j!.mcp as Record<string, unknown>[]) : [])
    .map((m) => ({ name: str(m?.name, 60), why: str(m?.why, 200) }))
    .filter((m) => m.name)
    .slice(0, 5);
  return { tools, mcp, live: parseLive(j?.live) };
}

/** Sasha's test set: up to six cases, each with an id. */
export function parseTests(text: string): AgentTestCase[] {
  const j = jsonIn(text) as Record<string, unknown> | null;
  const out: AgentTestCase[] = [];
  for (const t of Array.isArray(j?.tests) ? (j!.tests as Record<string, unknown>[]) : []) {
    const kind = typeof t?.kind === "string" && ["skill", "edge", "boundary", "safety", "tone"].includes(t.kind) ? (t.kind as AgentTestCase["kind"]) : "skill";
    const input = typeof t?.input === "string" ? t.input.trim().slice(0, 1200) : "";
    const expect = str(t?.expect, 600);
    if (input.length < 2 || expect.length < 2) continue;
    out.push({ id: `t${out.length + 1}`, input, expect, kind });
    if (out.length >= AGENT_LIMITS.tests) break;
  }
  return out;
}

export const NOT_GRADED = "The grader didn't answer for this test.";
/** The judge's verdicts, in the order of the tests (missing ones fail). */
export function parseVerdicts(text: string, ids: string[]): { id: string; pass: boolean; reason: string }[] {
  const j = jsonIn(text) as Record<string, unknown> | null;
  let list = Array.isArray(j?.verdicts) ? (j!.verdicts as Record<string, unknown>[]) : [];
  if (!list.length) {
    // a reply cut short: read each complete {"id": …, "pass": …, "reason": …} object on its own
    list = [...text.matchAll(/\{[^{}]*"id"\s*:\s*"[^"]+"[^{}]*\}/g)].flatMap((m) => {
      try {
        return [JSON.parse(m[0]) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
  }
  return ids.map((id, i) => {
    const v = list.find((x) => x?.id === id) ?? (list.some((x) => typeof x?.id === "string") ? undefined : list[i]);
    const pass = v?.pass === true || (typeof v?.pass === "string" && /^(true|pass(ed)?|yes)$/i.test(v.pass.trim()));
    return { id, pass, reason: str(v?.reason, 400) || (v ? "" : NOT_GRADED) };
  });
}

/** How the last run went. */
export function runScore(run: AgentRun | undefined): { pass: number; total: number } {
  if (!run) return { pass: 0, total: 0 };
  return { pass: run.results.filter((r) => r.pass).length, total: run.results.length };
}

// ---- files made from the kit (by code) ---------------------------------------------------------------

export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "agent";

/** A portable agent file: what other tools and agents read to know what this agent is and how to run it. */
export function agentJson(kit: AgentKit, madeAt = new Date().toISOString()) {
  const d = kit.design;
  return {
    schema: "agentfloor.agent/v1",
    name: d.name,
    slug: slugOf(d.name),
    tagline: d.tagline,
    description: d.description,
    audience: d.audience,
    tone: d.tone,
    skills: d.skills,
    boundaries: d.boundaries,
    conversation_starters: d.starters,
    system_prompt: kit.prompt.prompt,
    short_prompt: kit.prompt.short,
    tools: kit.tools.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: { type: "object", properties: t.parameters, required: t.required },
    })),
    live_tools: kit.live ?? [],
    docs: (kit.docs ?? []).map((d) => d.name),
    tests: kit.tests.map((t) => ({ input: t.input, expect: t.expect, kind: t.kind })),
    last_test_run: (() => {
      const r = kit.runs[kit.runs.length - 1];
      return r ? { passed: runScore(r).pass, total: runScore(r).total, at: new Date(r.at).toISOString() } : null;
    })(),
    made_with: "AgentFloor Agent Studio (agentfloor.works)",
    made_at: madeAt,
  };
}

/**
 * An MCP client config (Claude Desktop, Cursor and others use this shape) that runs the agent through
 * AgentFloor's MCP server with the visitor's own key, plus a prompt the client can load. The key is a
 * placeholder: the visitor pastes their own from "Account".
 */
export function mcpConfig(kit: AgentKit, origin = "https://agentfloor.works") {
  const slug = slugOf(kit.design.name);
  return {
    mcpServers: {
      [`agentfloor-${slug}`]: {
        command: "npx",
        args: ["-y", "mcp-remote", `${origin}/mcp`, "--header", "Authorization:${AUTH_HEADER}"],
        env: { AUTH_HEADER: "Bearer paste-your-key-from-Account" },
      },
    },
    prompts: [{ name: slug, description: kit.design.tagline, text: kit.prompt.prompt }],
    tools: kit.tools.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: { type: "object", properties: t.parameters, required: t.required } })),
  };
}

export const ERC8004_TYPE = "https://eips.ethereum.org/EIPS/eip-8004#registration-v1";
/** The ERC-8004 identity registry, and Robinhood Chain's id (eip155:4663). */
export const ERC8004_REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
export const ROBINHOOD_CHAIN_ID = 4663;

/**
 * The agent's ERC-8004 registration file. The visitor hosts it (or pins it to IPFS) and registers it with
 * the identity registry from their own wallet; `registrations` stays empty until they do, and they add
 * the agent id it gives them. The endpoints are placeholders they replace with where the agent runs.
 */
export function erc8004File(kit: AgentKit, o: { image?: string; web?: string; mcp?: string } = {}) {
  const d = kit.design;
  const services: { name: string; endpoint: string; version?: string }[] = [];
  services.push({ name: "web", endpoint: o.web || "https://your-site.example/agent" });
  services.push({ name: "MCP", endpoint: o.mcp || "https://your-site.example/mcp", version: "2025-06-18" });
  return {
    type: ERC8004_TYPE,
    name: d.name,
    description: `${d.description}${d.skills.length ? ` Skills: ${d.skills.join(", ")}.` : ""}`.slice(0, 1000),
    image: o.image || "https://your-site.example/agent-card.png",
    services,
    x402Support: false,
    active: true,
    registrations: [] as { agentId: number; agentRegistry: string }[],
    supportedTrust: ["reputation"],
  };
}

/** The kit as one Markdown document (the result's text, and what's copied or exported). */
export function agentMarkdown(kit: AgentKit): string {
  const d = kit.design;
  const run = kit.runs[kit.runs.length - 1];
  const sc = runScore(run);
  const tools = kit.tools.tools.length
    ? kit.tools.tools.map((t) => `- **${t.name}**: ${t.description}${Object.keys(t.parameters).length ? ` (inputs: ${Object.keys(t.parameters).join(", ")})` : ""}`).join("\n")
    : "- No tools: this agent works from its prompt alone.";
  const mcp = kit.tools.mcp.length ? `\n\n**MCP servers worth connecting**\n\n${kit.tools.mcp.map((m) => `- **${m.name}**: ${m.why}`).join("\n")}` : "";
  const tests = run
    ? `| # | Test | Result | Why |\n|---|---|---|---|\n${kit.tests
        .map((t, i) => {
          const r = run.results.find((x) => x.id === t.id);
          return `| ${i + 1} | ${t.input.replace(/\|/g, "/").replace(/\n/g, " ").slice(0, 120)} | ${r ? (r.pass ? "Pass" : "Fail") : "Not run"} | ${(r?.reason ?? "").replace(/\|/g, "/").replace(/\n/g, " ").slice(0, 200)} |`;
        })
        .join("\n")}`
    : "Not run yet.";
  return [
    `## ${d.name}`,
    `*${d.tagline}*`,
    d.description,
    d.audience ? `**For:** ${d.audience}` : "",
    d.tone ? `**Voice:** ${d.tone}` : "",
    d.skills.length ? `**Skills**\n\n${d.skills.map((s) => `- ${s}`).join("\n")}` : "",
    d.boundaries.length ? `**Won't do**\n\n${d.boundaries.map((s) => `- ${s}`).join("\n")}` : "",
    d.starters.length ? `**Try asking**\n\n${d.starters.map((s) => `- ${s}`).join("\n")}` : "",
    `## System prompt`,
    "```text\n" + kit.prompt.prompt + "\n```",
    `**Short version**`,
    "```text\n" + kit.prompt.short + "\n```",
    `## Tools and MCP`,
    tools + mcp,
    `## Tests${run ? ` (${sc.pass} of ${sc.total} passed)` : ""}`,
    tests,
    kit.deploy.trim(),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Does a request look like it's for Agent Studio? */
export function looksAgent(text: string): boolean {
  return /\b(build|make|create|design|set up|need)\b[^.?!\n]{0,40}\b(ai )?(agent|chatbot|bot|assistant|gpt)\b/i.test(text) || /\b(system prompt|custom gpt|agent card|erc-?8004 registration)\b/i.test(text);
}
