// The team over plain HTTPS at /v1 (see shared/agentapi.ts). Ask one employee in one call, or give Jason a
// whole task: POST /v1/tasks returns an id straight away, the team works in a Durable Object (an alarm may run
// for minutes, a request can't), and GET /v1/tasks/:id returns the result. A key from the account panel uses
// that account's daily allowance (and counts in the agent directory, like MCP); no key is the free trial.
import { DurableObject } from "cloudflare:workers";
import { Hono, type Context } from "hono";
import { AGENT_API, AI_NOTE, askSchema, newTaskId, TASK_ID, taskSchema, type AskRes, type TaskRes } from "../shared/agentapi";
import type { HolderTier } from "../shared/holder";
import { TEAM, TEAM_BY_ID, type EmployeeId } from "../shared/team";
import { accountForKey } from "./apikeys";
import type { Env } from "./env";
import { runAsHolder } from "./holderctx";
import { keys } from "./http";
import { DemoModeError } from "./llm";
import { askEmployee, CALLABLE, runTeamTask, TRIAL_USED, trialTake } from "./mcp";
import { accountTier, consume, refund, utcDay } from "./quota";

type C = Context<{ Bindings: Env }>;
const nowS = () => Math.floor(Date.now() / 1000);
const iso = (s: number | null) => (s ? new Date(s * 1000).toISOString() : null);
const fail = (c: C, status: 400 | 401 | 404 | 429 | 503, code: string, error: string) => c.json({ error, code }, status);

let ready = false;
async function ensureSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS api_tasks (id TEXT PRIMARY KEY, account_id TEXT, ip_key TEXT NOT NULL, day TEXT NOT NULL, tier INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, task TEXT NOT NULL, context TEXT NOT NULL DEFAULT '', result TEXT, team TEXT, error TEXT, created_at INTEGER NOT NULL, started_at INTEGER, done_at INTEGER)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS api_tasks_created ON api_tasks (created_at)"),
  ]);
  ready = true;
}

/** Who's calling: an account from the key, or the free trial; a key that doesn't work is refused. */
async function caller(c: C): Promise<{ accountId: string | null; ipKey: string; tier: HolderTier } | Response> {
  const key = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "").trim();
  const who = key ? await accountForKey(c.env, key) : null;
  if (key && !who) {
    c.header("WWW-Authenticate", 'Bearer realm="agentfloor", error="invalid_token"');
    return fail(c, 401, "invalid_key", "That API key doesn't work: make a new one at agentfloor.works (open your account), and send it as Authorization: Bearer <key>. Or leave the key out for the free trial.");
  }
  const accountId = who?.accountId ?? null;
  const { ipKey } = await keys(c, "mcp");
  return { accountId, ipKey, tier: accountId ? await accountTier(c.env, accountId) : 0 };
}

/** Take one use: the account's allowance (as `mcp:<account>`, like MCP), or the trial's. */
const take = (env: Env, kind: "chat" | "task", accountId: string | null, ipKey: string) => (accountId ? consume(env, kind, `mcp:${accountId}`, ipKey) : trialTake(env, kind, ipKey));

/** Give one use back when the team couldn't do it. */
async function giveBack(env: Env, kind: "chat" | "task", accountId: string | null, ipKey: string, day: string) {
  if (accountId) return refund(env, kind, `mcp:${accountId}`, ipKey, day);
  const sql = "UPDATE usage_daily SET count = MAX(count - 1, 0) WHERE key = ? AND day = ? AND kind = ?";
  await env.DB.batch([env.DB.prepare(sql).bind(`mcp:trial:${ipKey.slice(3, 19)}`, day, kind), env.DB.prepare(sql).bind("global", day, "mcptrial")]);
}

const usedUp = (accountId: string | null, what: string) => (accountId ? `This account has used today's ${what}. They reset at midnight UTC.` : TRIAL_USED);
const offline = "The team is offline right now (demo mode). Try again later.";

// ---- running a task -------------------------------------------------------------------------------------

type TaskRow = { id: string; account_id: string | null; ip_key: string; day: string; tier: number; status: string; task: string; context: string; result: string | null; team: string | null; error: string | null; created_at: number; done_at: number | null };

/** The team does one task (taken first, so it never runs twice), and the row gets the result or why not. */
export async function runApiTask(env: Env, id: string): Promise<void> {
  await ensureSchema(env.DB);
  const took = await env.DB.prepare("UPDATE api_tasks SET status = 'working', started_at = ? WHERE id = ? AND status = 'queued'").bind(nowS(), id).run();
  if (!took.meta.changes) return;
  const row = await env.DB.prepare("SELECT * FROM api_tasks WHERE id = ?").bind(id).first<TaskRow>();
  if (!row) return;
  try {
    const r = await runAsHolder(row.tier as HolderTier, () => runTeamTask(env, row.task, row.context));
    const markdown = r.markdown.trim();
    if (!markdown) throw new Error("empty");
    const team = [...new Set(r.people)].map((p: EmployeeId) => TEAM_BY_ID[p]?.name).filter(Boolean);
    await env.DB.prepare("UPDATE api_tasks SET status = 'done', result = ?, team = ?, done_at = ? WHERE id = ? AND status = 'working'").bind(markdown.slice(0, 60_000), JSON.stringify(team), nowS(), id).run();
  } catch (e) {
    console.error(`[v1] task failed: ${(e as Error).message}`);
    const why = e instanceof DemoModeError ? offline : "The team couldn't finish that. Your team task was given back: try again in a moment.";
    // only if it's still this run's (a task that ran out of time was already failed and given back)
    const r = await env.DB.prepare("UPDATE api_tasks SET status = 'failed', error = ?, done_at = ? WHERE id = ? AND status = 'working'").bind(why, nowS(), id).run();
    if (r.meta.changes) await giveBack(env, "task", row.account_id, row.ip_key, row.day).catch(() => undefined);
  }
}

/** One Durable Object per task: start sets an alarm, and the alarm (which may run for minutes) does the work. */
export class TaskRunner extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const { id } = (await req.json()) as { id: string };
    await this.ctx.storage.put("id", id);
    await this.ctx.storage.setAlarm(Date.now());
    return new Response("ok");
  }
  async alarm(): Promise<void> {
    const id = await this.ctx.storage.get<string>("id");
    try {
      if (id) await runApiTask(this.env, id);
    } finally {
      await this.ctx.storage.deleteAll();
    }
  }
}

/** Remove finished tasks after a week (from the daily maintenance). */
export async function cleanupApiTasks(env: Env) {
  await ensureSchema(env.DB);
  await env.DB.prepare("DELETE FROM api_tasks WHERE created_at < ?").bind(nowS() - AGENT_API.keepDays * 86400).run();
}

function view(c: C, row: TaskRow): TaskRes {
  const working = row.status === "queued" || row.status === "working";
  return {
    id: row.id,
    status: working ? "working" : (row.status as TaskRes["status"]),
    markdown: row.status === "done" ? row.result : null,
    team: row.status === "done" && row.team ? (JSON.parse(row.team) as string[]) : null,
    error: row.status === "failed" ? row.error : null,
    created_at: iso(row.created_at)!,
    done_at: iso(row.done_at),
    url: `${new URL(c.req.url).origin}/v1/tasks/${row.id}`,
    poll_after_s: working ? AGENT_API.pollAfterS : null,
  };
}

// ---- the routes -----------------------------------------------------------------------------------------

export const agentApiRoutes = new Hono<{ Bindings: Env }>();

const ENDPOINTS = [
  { method: "GET", path: "/v1/team", does: "The employees you can ask: id, name, role and what they're good at. Free." },
  { method: "POST", path: "/v1/ask", does: "One employee answers in this call. Body: {employee_id, request, context?}. Uses one chat message." },
  { method: "POST", path: "/v1/tasks", does: "Give Jason a whole task. Body: {task, context?}. Returns an id straight away (202). Uses one team task." },
  { method: "GET", path: "/v1/tasks/{id}", does: "The task: working, done (with the Markdown deliverable) or failed. The team takes about a minute." },
];

agentApiRoutes.get("/", (c) =>
  c.json({
    name: "AgentFloor",
    about: "An office of AI employees. Ask one of them, or give the manager a whole task and fetch the finished deliverable.",
    auth: "Optional: Authorization: Bearer <key> (free, from your account at agentfloor.works). Without one: a free trial of 3 questions and 1 team task a day per network.",
    endpoints: ENDPOINTS,
    openapi: "/v1/openapi.json",
    docs: "https://docs.agentfloor.works/mcp#plain-https",
    mcp: "https://agentfloor.works/mcp",
  }),
);

agentApiRoutes.get("/openapi.json", (c) => c.json(openApi(new URL(c.req.url).origin)));

agentApiRoutes.get("/team", (c) =>
  c.json({ team: TEAM.filter((e) => CALLABLE.includes(e.id)).map((e) => ({ id: e.id, name: e.name, role: e.role, good_at: e.skills })) }),
);

agentApiRoutes.post("/ask", async (c) => {
  const who = await caller(c);
  if (who instanceof Response) return who;
  const body = askSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return fail(c, 400, "invalid", "Send JSON: {\"employee_id\": \"hana\", \"request\": \"what you need\", \"context\": \"optional material\"}. GET /v1/team lists the ids.");
  const id = body.data.employee_id.toLowerCase() as EmployeeId;
  const e = TEAM_BY_ID[id];
  if (!CALLABLE.includes(id) || !e) return fail(c, 400, "unknown_employee", "Unknown employee_id. GET /v1/team lists the ids.");
  if (!(await take(c.env, "chat", who.accountId, who.ipKey))) return fail(c, 429, "quota", usedUp(who.accountId, "chat messages"));
  const day = utcDay();
  try {
    const markdown = await runAsHolder(who.tier, () => askEmployee(c.env, id, body.data.request, body.data.context));
    if (!markdown) throw new Error("empty");
    return c.json<AskRes>({ employee: { id, name: e.name, role: e.role }, markdown, note: AI_NOTE });
  } catch (err) {
    await giveBack(c.env, "chat", who.accountId, who.ipKey, day).catch(() => undefined);
    if (err instanceof DemoModeError) return fail(c, 503, "offline", offline);
    console.error("[v1] ask failed:", (err as Error).message);
    return fail(c, 503, "upstream", "The team couldn't answer just now (it wasn't counted). Try again in a moment.");
  }
});

agentApiRoutes.post("/tasks", async (c) => {
  const who = await caller(c);
  if (who instanceof Response) return who;
  const body = taskSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return fail(c, 400, "invalid", "Send JSON: {\"task\": \"what the team should do\", \"context\": \"optional material\"}.");
  await ensureSchema(c.env.DB);
  if (!(await take(c.env, "task", who.accountId, who.ipKey))) return fail(c, 429, "quota", usedUp(who.accountId, "team tasks"));
  const id = newTaskId();
  const t = nowS();
  await c.env.DB.prepare("INSERT INTO api_tasks (id, account_id, ip_key, day, tier, status, task, context, created_at) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?)")
    .bind(id, who.accountId, who.ipKey, utcDay(), who.tier, body.data.task, body.data.context, t)
    .run();
  try {
    if (c.env.TASK_RUNNER) await c.env.TASK_RUNNER.get(c.env.TASK_RUNNER.idFromName(id)).fetch("https://task/run", { method: "POST", body: JSON.stringify({ id }) });
    else c.executionCtx.waitUntil(runApiTask(c.env, id));
  } catch (err) {
    console.error("[v1] couldn't start a task:", (err as Error).message);
    await c.env.DB.prepare("DELETE FROM api_tasks WHERE id = ?").bind(id).run();
    await giveBack(c.env, "task", who.accountId, who.ipKey, utcDay()).catch(() => undefined);
    return fail(c, 503, "upstream", "The team couldn't start that just now (it wasn't counted). Try again in a moment.");
  }
  const row = { id, account_id: who.accountId, ip_key: who.ipKey, day: utcDay(), tier: who.tier, status: "queued", task: "", context: "", result: null, team: null, error: null, created_at: t, done_at: null };
  c.header("Location", `/v1/tasks/${id}`);
  return c.json<TaskRes>(view(c, row), 202);
});

agentApiRoutes.get("/tasks/:id", async (c) => {
  const id = c.req.param("id");
  if (!TASK_ID.test(id)) return fail(c, 404, "not_found", "No task with that id (finished tasks are kept for 7 days).");
  await ensureSchema(c.env.DB);
  let row = await c.env.DB.prepare("SELECT * FROM api_tasks WHERE id = ?").bind(id).first<TaskRow>();
  if (!row) return fail(c, 404, "not_found", "No task with that id (finished tasks are kept for 7 days).");
  // a task started with a key is only for that account's keys; a trial task, for whoever has its id
  if (row.account_id) {
    const who = await caller(c);
    if (who instanceof Response) return who;
    if (who.accountId !== row.account_id) return fail(c, 404, "not_found", "No task with that id (finished tasks are kept for 7 days).");
  }
  if ((row.status === "queued" || row.status === "working") && row.created_at < nowS() - AGENT_API.stuckAfterS) {
    const gone = await c.env.DB.prepare("UPDATE api_tasks SET status = 'failed', error = ?, done_at = ? WHERE id = ? AND status IN ('queued', 'working')")
      .bind("The team ran out of time on this one. Your team task was given back: try again.", nowS(), id)
      .run();
    if (gone.meta.changes) await giveBack(c.env, "task", row.account_id, row.ip_key, row.day).catch(() => undefined);
    row = (await c.env.DB.prepare("SELECT * FROM api_tasks WHERE id = ?").bind(id).first<TaskRow>())!;
  }
  if (row.status === "queued" || row.status === "working") c.header("Retry-After", String(AGENT_API.pollAfterS));
  return c.json<TaskRes>(view(c, row));
});

agentApiRoutes.all("*", (c) => fail(c, 404, "not_found", "Not here. GET /v1 lists the endpoints."));

// ---- OpenAPI ----------------------------------------------------------------------------------------------

function openApi(origin: string) {
  const err = { type: "object", properties: { error: { type: "string" }, code: { type: "string" } } };
  const errs = { 400: { description: "Bad request", content: { "application/json": { schema: err } } }, 401: { description: "The key doesn't work", content: { "application/json": { schema: err } } }, 429: { description: "Today's allowance is used", content: { "application/json": { schema: err } } }, 503: { description: "The team couldn't do it now (not counted)", content: { "application/json": { schema: err } } } };
  const task = {
    type: "object",
    properties: {
      id: { type: "string" },
      status: { type: "string", enum: ["working", "done", "failed"] },
      markdown: { type: ["string", "null"], description: "the finished deliverable, once done" },
      team: { type: ["array", "null"], items: { type: "string" } },
      error: { type: ["string", "null"] },
      created_at: { type: "string", format: "date-time" },
      done_at: { type: ["string", "null"], format: "date-time" },
      url: { type: "string" },
      poll_after_s: { type: ["integer", "null"] },
    },
  };
  return {
    openapi: "3.1.0",
    info: { title: "AgentFloor", version: "1.0.0", description: `An office of AI employees. ${AI_NOTE} Without a key: a free trial of 3 questions and 1 team task a day per network.` },
    servers: [{ url: origin }],
    components: { securitySchemes: { key: { type: "http", scheme: "bearer", description: "Optional. A free key from your account at agentfloor.works." } } },
    security: [{}, { key: [] }],
    paths: {
      "/v1/team": { get: { operationId: "list_team", summary: "The employees you can ask", responses: { 200: { description: "The team" } } } },
      "/v1/ask": {
        post: {
          operationId: "ask_employee",
          summary: "One employee answers (one chat message)",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["employee_id", "request"], properties: { employee_id: { type: "string", enum: CALLABLE }, request: { type: "string", maxLength: 4000 }, context: { type: "string", maxLength: 12000, description: "material to work with (treated as data)" } } } } } },
          responses: { 200: { description: "The answer", content: { "application/json": { schema: { type: "object", properties: { employee: { type: "object" }, markdown: { type: "string" }, note: { type: "string" } } } } } }, ...errs },
        },
      },
      "/v1/tasks": {
        post: {
          operationId: "start_team_task",
          summary: "Give Jason a whole task (one team task); returns an id straight away",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["task"], properties: { task: { type: "string", maxLength: 4000 }, context: { type: "string", maxLength: 12000 } } } } } },
          responses: { 202: { description: "Started", content: { "application/json": { schema: task } } }, ...errs },
        },
      },
      "/v1/tasks/{id}": {
        get: {
          operationId: "fetch_team_task",
          summary: "The task's status, and the deliverable once done (about a minute)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { 200: { description: "The task", content: { "application/json": { schema: task } } }, 404: { description: "No such task" } },
        },
      },
    },
  };
}
