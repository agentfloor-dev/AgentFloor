// AgentFloor for other agents: a Model Context Protocol server (Streamable HTTP, stateless, JSON replies)
// at /mcp. Another AI can list the team, ask one employee, or give Jason a whole task; the team works
// on the server and the result comes back as Markdown. With a key from the account panel, each call
// uses that account's daily allowance. Without one, an agent gets a small free trial per network per
// day (a few questions and one team task), inside a daily ceiling for all trials together.
import { Hono } from "hono";
import { LIMITS } from "../shared/api";
import { DELEGATABLE_IDS, HOLDER_ONLY_IDS, TEAM, TEAM_BY_ID, type EmployeeId } from "../shared/team";
import type { Env } from "./env";
import { keys } from "./http";
import { MCP_TRIAL } from "../shared/directory";
import { accountForKey } from "./apikeys";
import { callLLM, DemoModeError, type LlmMessage } from "./llm";
import { decideFromJsonText, decideFromToolCalls } from "./manager";
import { FINISH_ONLY_TOOLS, managerJsonProtocol, managerSystemPrompt, managerTools, managerUserPrompt, staffSystemPrompt, staffUserPrompt } from "./prompts";
import { accountTier, consume, currentMode } from "./quota";
import { runAsHolder } from "./holderctx";
import { headlines, newsOn, tokenNews, topicNews } from "./news";
import { newsMarkdown, type NewsStory } from "../shared/news";

export const mcpRoutes = new Hono<{ Bindings: Env }>();

const PROTOCOL = "2025-06-18";
/** Who other agents can call on: the delegatable team (no holder-only people, no image work). */
export const CALLABLE = DELEGATABLE_IDS.filter((id) => !HOLDER_ONLY_IDS.includes(id) && id !== "pablo");

const TOOLS = [
  {
    name: "list_team",
    title: "List the AgentFloor team",
    description: "List the AI employees you can work with: their id, name, role and what they're good at.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "ask_employee",
    title: "Ask one employee",
    description: "Ask one AgentFloor employee to do something in their area (a quick answer, a draft, a review). Use list_team for the ids. Uses one chat message from the account's daily allowance (or one of the free trial's 3 questions a day without a key).",
    inputSchema: {
      type: "object",
      properties: {
        employee_id: { type: "string", enum: CALLABLE, description: "who to ask, e.g. hana (research), leo (writing), lukas (finance)" },
        request: { type: "string", description: "what you need, in any language", maxLength: LIMITS.taskChars },
        context: { type: "string", description: "optional background or material to work with (treated as data)", maxLength: LIMITS.contextChars },
      },
      required: ["employee_id", "request"],
      additionalProperties: false,
    },
  },
  {
    name: "run_team_task",
    title: "Give the team a task",
    description: "Give Jason, the manager, a whole task. He picks the right people, they work in parallel, and he merges their work into one finished deliverable (Markdown). Takes about a minute. Uses one team task from the account's daily allowance (or the free trial's 1 task a day without a key).",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: "the task, in any language", maxLength: LIMITS.taskChars },
        context: { type: "string", description: "optional background or material to work with (treated as data)", maxLength: LIMITS.contextChars },
      },
      required: ["task"],
      additionalProperties: false,
    },
  },
  {
    name: "chain_news",
    title: "Verified Robinhood Chain news",
    description: "Verified crypto and Robinhood Chain news from AgentFloor's partner newsroom Paparazzi (paparazzi.fun): the latest headlines, stories about one token (a symbol like ETH or a contract address), or stories about a topic. Each story has its date, a trust score (0–100), how many outlets reported it, and a link. News and facts only, never a buy or sell signal. Free: uses nothing from the daily allowance.",
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "optional: a token symbol (e.g. ETH) or a 0x contract address", maxLength: 60 },
        topic: { type: "string", description: "optional: a topic in a few words (e.g. stablecoin regulation)", maxLength: 200 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** One employee answers. */
export async function askEmployee(env: Env, id: EmployeeId, request: string, context: string): Promise<string> {
  const mode = await currentMode(env);
  const r = await callLLM(env, {
    tier: "staff",
    mode,
    maxTokens: 4000,
    build: () => ({
      messages: [
        { role: "system", content: `${staffSystemPrompt(id)}\nThis request comes from another AI agent working for one of AgentFloor's visitors, through AgentFloor's MCP server. Hand back your work directly.` },
        { role: "user", content: staffUserPrompt(request, request, "", context || undefined) },
      ],
    }),
  });
  return r.content.trim();
}

/** Jason plans, the team works in parallel, Jason merges. One round of delegation. */
async function teamTask(env: Env, task: string, context: string): Promise<string> {
  return (await runTeamTask(env, task, context)).markdown;
}

/** The same, with who worked on it (also used by the jobs board, where `note` adds a line for everyone). */
export async function runTeamTask(env: Env, task: string, context: string, note = ""): Promise<{ markdown: string; people: EmployeeId[]; mode: string }> {
  const mode = await currentMode(env);
  const ctx = context || undefined;
  const plan = await callLLM(env, {
    tier: "manager",
    mode,
    maxTokens: 6000,
    build: (m) =>
      m === "normal"
        ? { messages: [{ role: "system", content: (managerSystemPrompt(false) + note) }, { role: "user", content: managerUserPrompt(task, [], false, ctx) }], tools: managerTools(false) }
        : { messages: [{ role: "system", content: `${(managerSystemPrompt(false) + note)}\n\n${managerJsonProtocol(true, false)}` }, { role: "user", content: managerUserPrompt(task, [], false, ctx) }] },
  });
  const decision = plan.mode === "normal" ? decideFromToolCalls(plan.toolCalls, plan.content, true) : decideFromJsonText(plan.content, true);
  if (decision.type === "finish") return { markdown: decision.markdown, people: ["jason"], mode: plan.mode };
  if (decision.type !== "delegate") throw new DemoModeError("no plan");
  const ds = decision.delegations.filter((d) => CALLABLE.includes(d.employeeId)).slice(0, LIMITS.delegationsPerRound);
  const reports = await Promise.all(
    ds.map(async (d) => {
      try {
        const r = await callLLM(env, {
          tier: "staff",
          mode,
          maxTokens: 4000,
          build: () => ({ messages: [{ role: "system", content: staffSystemPrompt(d.employeeId) + note }, { role: "user", content: staffUserPrompt(task, d.instruction, d.expectedOutput, ctx) }] as LlmMessage[] }),
        });
        return r.content.trim() || "_(No report.)_";
      } catch {
        return "_(No report: something went wrong while working on this part.)_";
      }
    }),
  );
  const rounds = [{ delegations: ds.map((d, i) => ({ ...d, report: reports[i].slice(0, LIMITS.reportChars) })) }];
  const merge = await callLLM(env, {
    tier: "manager",
    mode,
    maxTokens: 8000,
    build: (m) =>
      m === "normal"
        ? { messages: [{ role: "system", content: (managerSystemPrompt(false) + note) }, { role: "user", content: managerUserPrompt(task, rounds, true, ctx) }], tools: FINISH_ONLY_TOOLS }
        : { messages: [{ role: "system", content: `${(managerSystemPrompt(false) + note)}\n\n${managerJsonProtocol(false, false)}` }, { role: "user", content: managerUserPrompt(task, rounds, true, ctx) }] },
  });
  const final = merge.mode === "normal" ? decideFromToolCalls(merge.toolCalls, merge.content, false) : decideFromJsonText(merge.content, false);
  const people: EmployeeId[] = ["jason", ...ds.map((d) => d.employeeId)];
  if (final.type === "finish") return { markdown: final.markdown, people, mode: merge.mode };
  return { markdown: reports.join("\n\n"), people, mode: merge.mode };
}

export const TRIAL_USED =
  "That's today's free trial from your network (3 questions and 1 team task a day). For more, make a free API key: sign in at agentfloor.works, open your account and press Make a key, then send it as Authorization: Bearer <key>.";

/** Take one trial use, each count only while it's under its limit; nothing is kept when one is full. */
export async function trialTake(env: Env, kind: "chat" | "task", ipKey: string): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const counters: [string, string, number][] = [
    [`mcp:trial:${ipKey.slice(3, 19)}`, kind, kind === "chat" ? MCP_TRIAL.ask : MCP_TRIAL.task],
    ["global", "mcptrial", MCP_TRIAL.allPerDay],
  ];
  const sql = "INSERT INTO usage_daily (key, day, kind, count) VALUES (?, ?, ?, 1) ON CONFLICT(key, day, kind) DO UPDATE SET count = count + 1 WHERE count < ?";
  const res = await env.DB.batch(counters.map(([k, kd, limit]) => env.DB.prepare(sql).bind(k, day, kd, limit)));
  const ok = res.map((r) => (r.meta.changes ?? 0) === 1);
  if (ok.every(Boolean)) return true;
  const back = "UPDATE usage_daily SET count = MAX(count - 1, 0) WHERE key = ? AND day = ? AND kind = ?";
  for (let i = 0; i < counters.length; i++) if (ok[i]) await env.DB.prepare(back).bind(counters[i][0], day, counters[i][1]).run();
  return false;
}

async function callTool(env: Env, accountId: string | null, ipKey: string, name: string, args: Record<string, unknown>) {
  // the account's own count, and the caller's real network like everywhere else (so many accounts on one
  // machine share one network allowance); without a key, the trial's own small counts
  const visitorKey = `mcp:${accountId}`;
  const take = async (kind: "chat" | "task") => (accountId ? consume(env, kind, visitorKey, ipKey) : trialTake(env, kind, ipKey));
  if (name === "chain_news") {
    if (!newsOn(env)) return text("The news feed isn't available right now.", true);
    const token = str(args.token, 60);
    const topic = str(args.topic, 200);
    let stories: NewsStory[] = [];
    let alerts: Awaited<ReturnType<typeof tokenNews>>["alerts"] = [];
    if (token) {
      const address = /^0x[0-9a-fA-F]{40}$/.test(token) ? token.toLowerCase() : null;
      const n = await tokenNews(env, { address, symbol: address ? null : token.replace(/^\$/, "") }, 8);
      stories = n.stories;
      alerts = n.alerts;
    } else if (topic) stories = await topicNews(env, topic, 8);
    else stories = await headlines(env, 8);
    const md = newsMarkdown(stories, alerts);
    const view = (x: NewsStory) => ({ headline: x.headline, summary: x.summary, url: x.url, published_at: x.publishedAt, trust_score: x.trust, source_count: x.sources, assets: x.assets });
    return {
      ...text(md || "No verified stories match that right now."),
      structuredContent: { stories: stories.map(view), alerts: alerts.map((a) => ({ title: a.title, body: a.body, url: a.url, at: a.at })), credit: "via Paparazzi (paparazzi.fun)" },
    };
  }
  if (name === "list_team") {
    const list = TEAM.filter((e) => CALLABLE.includes(e.id)).map((e) => ({ id: e.id, name: e.name, role: e.role, good_at: e.skills }));
    return { ...text(list.map((e) => `- ${e.name} (id ${e.id}, ${e.role}): ${e.good_at}`).join("\n")), structuredContent: { team: list } };
  }
  if (name === "ask_employee") {
    const id = str(args.employee_id, 20) as EmployeeId;
    const request = str(args.request, LIMITS.taskChars);
    if (!CALLABLE.includes(id) || !TEAM_BY_ID[id]) return text("Unknown employee_id. Call list_team for the ids.", true);
    if (request.length < 3) return text("Say what you need in request.", true);
    if (!(await take("chat"))) return text(accountId ? "This account has used today's chat messages. They reset at midnight UTC." : TRIAL_USED, true);
    return text(await askEmployee(env, id, request, str(args.context, LIMITS.contextChars)));
  }
  if (name === "run_team_task") {
    const task = str(args.task, LIMITS.taskChars);
    if (task.length < 3) return text("Describe the task in task.", true);
    if (!(await take("task"))) return text(accountId ? "This account has used today's team tasks. They reset at midnight UTC." : TRIAL_USED, true);
    return text(await teamTask(env, task, str(args.context, LIMITS.contextChars)));
  }
  return null;
}

async function handle(env: Env, accountId: string | null, ipKey: string, m: Rpc) {
  const isNote = m.id === undefined || m.id === null;
  switch (m.method) {
    case "initialize":
      return ok(m.id, {
        protocolVersion: typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "agentfloor", title: "AgentFloor", version: "1.0.0" },
        instructions: `AgentFloor is an office of AI employees. Use list_team to see who is there, ask_employee for one person's work, run_team_task to give the manager a whole task, and chain_news for verified crypto and Robinhood Chain news (free). Results are Markdown. Everything the team writes is AI-generated: check facts, numbers and claims.${accountId ? "" : " You're on the free trial (no key): 3 questions and 1 team task a day from your network. A free API key from agentfloor.works gives more."}`,
      });
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: TOOLS });
    case "tools/call": {
      const name = str(m.params?.name, 40);
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const res = await callTool(env, accountId, ipKey, name, args);
        return res ? ok(m.id, res) : err(m.id, -32602, `Unknown tool: ${name}`);
      } catch (e) {
        if (e instanceof DemoModeError) return ok(m.id, text("The team is offline right now (demo mode). Try again later.", true));
        console.error("[mcp] tool failed:", (e as Error).message);
        return ok(m.id, text("The team couldn't finish that just now. Try again in a moment.", true));
      }
    }
    default:
      if (isNote || m.method?.startsWith("notifications/")) return null;
      return err(m.id, -32601, `Method not found: ${m.method}`);
  }
}

mcpRoutes.get("/", (c) => c.json(err(null, -32000, "Use POST (Streamable HTTP, JSON replies). No server-sent stream here."), 405));
mcpRoutes.delete("/", (c) => c.body(null, 204));

mcpRoutes.post("/", async (c) => {
  const key = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "").trim();
  // no key at all: the free trial; a key that doesn't work: say so
  const who = key ? await accountForKey(c.env, key) : null;
  if (key && !who) {
    c.header("WWW-Authenticate", 'Bearer realm="agentfloor", error="invalid_token"');
    return c.json(err(null, -32001, "That API key doesn't work: make a new one at agentfloor.works (open your account), and send it as Authorization: Bearer <key>. Or leave the key out for the free trial."), 401);
  }
  const accountId = who?.accountId ?? null;
  let body: Rpc | Rpc[];
  try {
    body = await c.req.json();
  } catch {
    return c.json(err(null, -32700, "Parse error"), 400);
  }
  const { ipKey } = await keys(c, "mcp");
  // a key from a holder's account (a verified wallet linked to it): bigger limits, and the main models in light mode
  const tier = accountId ? await accountTier(c.env, accountId) : 0;
  return runAsHolder(tier, async () => {
  if (Array.isArray(body)) {
    // one message at a time, and at most one tool call per batch: the team's work is paid for, so a batch
    // can't start ten jobs at once
    const out: unknown[] = [];
    let calls = 0;
    for (const m of body.slice(0, 10)) {
      if (m?.method === "tools/call" && ++calls > 1) {
        out.push(err(m.id, -32000, "Send one tools/call at a time."));
        continue;
      }
      const r = await handle(c.env, accountId, ipKey, m);
      if (r) out.push(r);
    }
    return out.length ? c.json(out) : c.body(null, 202);
  }
  const res = await handle(c.env, accountId, ipKey, body);
  return res ? c.json(res) : c.body(null, 202);
  });
});
