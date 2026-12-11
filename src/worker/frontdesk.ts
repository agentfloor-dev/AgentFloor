// The front page's daily task and "Ask any leader".
// - /api/today: one leader and one sample task a UTC day (see shared/frontdesk.ts), written once by that leader's
//   desk, on the scheduler's clock just after midnight or on the first visit (claimed first, so it's written once).
//   Kept 60 days.
// - /api/ask: a visitor asks a leader a question (one chat from today's allowance, after the human check). The
//   answer decides, when written, whether it helps others; questions with links, emails, handles or long numbers
//   never do. Only those are stored, and listed on the leader's world, ranked by "helpful" votes; two reports hide one.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import {
  ASK_LIMITS,
  EMBED_LIMITS,
  embedAskSchema,
  parseBanter,
  type BanterRes,
  askIdSchema,
  askSchema,
  askVoteSchema,
  isLeaderId,
  looksPersonal,
  todayPick,
  type AskItem,
  type AskListRes,
  type AskRes,
  type TodayRes,
} from "../shared/frontdesk";
import { LEADERS } from "../shared/leaders";
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { humanError, verifyHuman } from "./human";
import { callLLM, DemoModeError } from "./llm";
import { consume, currentMode, ensureSchema, quotaInfo, refund, utcDay } from "./quota";
import { randomId } from "./token";
import { takeDaily } from "./agenttools";
import { isOwnerRequest } from "./owner";

const nowS = () => Math.floor(Date.now() / 1000);
let ready = false;

export async function ensureFrontDeskSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS today_tasks (day TEXT PRIMARY KEY, leader TEXT NOT NULL, task TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', markdown TEXT NOT NULL DEFAULT '', made_at INTEGER NOT NULL)"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS leader_asks (id TEXT PRIMARY KEY, leader TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, public INTEGER NOT NULL DEFAULT 0, helpful INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS leader_asks_shown ON leader_asks (leader, public, hidden, helpful)"),
    db.prepare("CREATE TABLE IF NOT EXISTS ask_votes (ask_id TEXT NOT NULL, ip_key TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (ask_id, ip_key, kind))"),
  ]);
  ready = true;
}

function who(id: EmployeeId) {
  const e = TEAM_BY_ID[id];
  const L = LEADERS.find((l) => l.id === id)!;
  return `You are ${e.name}, ${e.role}${id === "jason" ? ", who runs the whole office" : ` and the lead of ${L.desk}`} at AgentFloor, an office of AI employees. ${e.bio} Your work: ${e.skills}`;
}

// ---------------------------------------------------------------------------------------------
// Today's task

function todayPrompt(id: EmployeeId) {
  return `${who(id)}

Today you show visitors what your desk does with one sample task. Write the finished piece of work, not a plan to make it.
- Markdown. Start with one "# " title that names the thing you made (not "Today's task").
- 250 to 450 words. Concrete and usable as it is: real numbers, real lines, real steps.
- Invent any names you need; never leave blanks like [Your name].
- Labelled details (name, price, category and the like) go in a list, one per line.
- No prices of cryptocurrencies or tokens, and no advice to buy or sell anything.
- Legal or money topics: plain words, and one short line at the end saying it's general information, not advice.
- End with one line, in italics, on what you would do next with more time.`;
}

const titleOf = (md: string, fallback: string) => /^#\s+(.+)$/m.exec(md)?.[1].trim().slice(0, 120) || fallback;

async function writeToday(env: Env, id: EmployeeId, task: string): Promise<string | null> {
  const mode = await currentMode(env);
  try {
    const r = await callLLM(env, {
      tier: "staff",
      mode,
      maxTokens: 1400,
      reasoning: false,
      build: () => ({ messages: [{ role: "system", content: todayPrompt(id) }, { role: "user", content: `Today's task: ${task}` }] }),
    });
    const md = r.content.trim();
    return md.length > 200 ? md.slice(0, 12_000) : null;
  } catch (err) {
    if (!(err instanceof DemoModeError)) console.error("[today] write failed:", (err as Error).message);
    return null;
  }
}

/** Today's task: written now if it isn't yet (writing: true while someone else is writing it). */
export async function makeToday(env: Env, now = Date.now()): Promise<TodayRes> {
  await ensureFrontDeskSchema(env.DB);
  const day = utcDay(new Date(now));
  const pick = todayPick(day);
  const row = await env.DB.prepare("SELECT leader, task, title, markdown, made_at FROM today_tasks WHERE day = ?").bind(day).first<{ leader: string; task: string; title: string; markdown: string; made_at: number }>();
  if (row?.markdown) return { day, leader: row.leader as EmployeeId, task: row.task, title: row.title, markdown: row.markdown };
  if (row && nowS() - row.made_at < 180) return { day, ...pick, writing: true };
  if (row) await env.DB.prepare("DELETE FROM today_tasks WHERE day = ? AND markdown = ''").bind(day).run();
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO today_tasks (day, leader, task, made_at) VALUES (?, ?, ?, ?)").bind(day, pick.leader, pick.task, nowS()).run();
  if (!claim.meta.changes) return { day, ...pick, writing: true };
  const md = await writeToday(env, pick.leader, pick.task);
  if (!md) {
    await env.DB.prepare("DELETE FROM today_tasks WHERE day = ? AND markdown = ''").bind(day).run();
    return { day, ...pick };
  }
  const title = titleOf(md, pick.task);
  await env.DB.batch([
    env.DB.prepare("UPDATE today_tasks SET title = ?, markdown = ?, made_at = ? WHERE day = ?").bind(title, md, nowS(), day),
    env.DB.prepare("DELETE FROM today_tasks WHERE day < ?").bind(utcDay(new Date(now - 60 * 86400_000))),
  ]);
  return { day, ...pick, title, markdown: md };
}

export const todayRoutes = new Hono<{ Bindings: Env }>();

todayRoutes.get("/", async (c) => {
  const t = await makeToday(c.env);
  return c.json<TodayRes>(t, 200, { "Cache-Control": t.markdown ? "public, max-age=300" : "no-store" });
});

// ---------------------------------------------------------------------------------------------
// Ask any leader

function askPrompt(id: EmployeeId) {
  return `${who(id)}

A visitor on AgentFloor's front page asks you a question. Answer as yourself, in your own voice.
- At most ${ASK_LIMITS.answerWords} words, plain text, no headings or lists. Warm, direct and useful: give the actual answer.
- Off your subject: answer briefly anyway, or say which colleague's desk would do it better.
- Never give prices of cryptocurrencies or tokens, or advice to buy or sell anything. Legal or money questions: general information only.
- Rude, harmful or nonsense questions: a short, polite reply that doesn't play along.

Then decide "public": true only if the question and your answer would help other visitors reading ${TEAM_BY_ID[id].name}'s page: on your work, general, kind, and with no names of real private people, no contact details, no links and nothing personal about the person asking. When unsure, false.

Reply with JSON only: {"answer": "...", "public": true|false}`;
}

function readAsk(text: string): { answer: string; public: boolean } | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { answer?: unknown; public?: unknown };
    const answer = typeof j.answer === "string" ? j.answer.replace(/\s+/g, " ").trim() : "";
    if (answer.length < 2) return null;
    return { answer: answer.slice(0, 900), public: j.public === true };
  } catch {
    return null;
  }
}

export const askRoutes = new Hono<{ Bindings: Env }>();

/** Ask a leader: the answer, and whether it may be kept on their world (then it's stored, with its id). */
async function answerAsk(env: Env, id: EmployeeId, question: string): Promise<{ answer: string; shown: boolean; id?: string; mode: string } | null> {
  const mode = await currentMode(env);
  let out: { answer: string; public: boolean } | null = null;
  for (let attempt = 0; attempt < 2 && !out; attempt++) {
    const r = await callLLM(env, {
      tier: "staff",
      mode,
      maxTokens: 450,
      reasoning: false,
      build: () => ({ messages: [{ role: "system", content: askPrompt(id) }, { role: "user", content: question }] }),
    });
    out = readAsk(r.content);
  }
  if (!out) return null;
  const shown = out.public && !looksPersonal(question) && !looksPersonal(out.answer);
  // only answers that may be shown are kept; the rest are never stored
  if (!shown) return { answer: out.answer, shown, mode };
  const askId = randomId(10);
  await env.DB.prepare("INSERT INTO leader_asks (id, leader, question, answer, public, created_at) VALUES (?, ?, ?, ?, 1, ?)").bind(askId, id, question, out.answer, nowS()).run();
  return { answer: out.answer, shown, id: askId, mode };
}
const DEMO_ANSWER = "Demo mode: the AI team is offline, so I can't answer for real right now.";

askRoutes.post("/", async (c) => {
  const body = await parse(c, askSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  await Promise.all([ensureSchema(c.env.DB), ensureFrontDeskSchema(c.env.DB)]);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "chat", visitorKey, ipKey))) {
    return c.json<ApiError>({ error: "You've used today's free chats. Come back tomorrow, or open the office for more.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  }
  const id = body.leader as EmployeeId;
  try {
    const a = await answerAsk(c.env, id, body.question);
    if (!a) {
      await refund(c.env, "chat", visitorKey, ipKey, utcDay());
      return c.json<ApiError>({ error: `${TEAM_BY_ID[id].name} didn't answer. Try again.`, code: "upstream" }, 502);
    }
    return c.json<AskRes>({ answer: a.answer, public: a.shown, ...(a.id ? { id: a.id } : {}), mode: a.mode });
  } catch (err) {
    if (!(err instanceof DemoModeError)) throw err;
    return c.json<AskRes>({ answer: DEMO_ANSWER, public: false, mode: "demo" });
  }
});

/** The Ask box on someone else's site (/embed/ask/<leader>): no human check in a frame, so small daily caps per
 * network, per leader and in all; the same answer and the same keep-or-not rules. */
askRoutes.post("/embed/:leader", async (c) => {
  const leader = c.req.param("leader");
  if (!isLeaderId(leader)) return c.json<ApiError>({ error: "Unknown leader.", code: "invalid" }, 404);
  const body = await parse(c, embedAskSchema);
  if (body instanceof Response) return body;
  await Promise.all([ensureSchema(c.env.DB), ensureFrontDeskSchema(c.env.DB)]);
  const id = leader as EmployeeId;
  const name = TEAM_BY_ID[id].name;
  const { ipKey } = await keys(c, "embed-ask-visitor");
  const day = utcDay();
  if (!isOwnerRequest() && !(await takeDaily(c.env, `ea:${ipKey}`, "embedask", EMBED_LIMITS.perIp, day))) {
    return c.json<ApiError>({ error: `That's all the questions ${name} can take from you here today. Ask more on agentfloor.works.`, code: "quota" }, 429);
  }
  if (!isOwnerRequest() && (!(await takeDaily(c.env, `ea:l:${id}`, "embedask", EMBED_LIMITS.perLeader, day)) || !(await takeDaily(c.env, "ea:global", "embedask", EMBED_LIMITS.global, day)))) {
    return c.json<ApiError>({ error: `${name} has answered a lot of questions today. Try again tomorrow, or ask on agentfloor.works.`, code: "quota" }, 429);
  }
  try {
    const a = await answerAsk(c.env, id, body.question);
    if (!a) return c.json<ApiError>({ error: `${name} didn't answer. Try again.`, code: "upstream" }, 502);
    return c.json<AskRes>({ answer: a.answer, public: a.shown, ...(a.id ? { id: a.id } : {}), mode: a.mode });
  } catch (err) {
    if (!(err instanceof DemoModeError)) throw err;
    return c.json<AskRes>({ answer: DEMO_ANSWER, public: false, mode: "demo" });
  }
});

askRoutes.get("/:leader", async (c) => {
  const leader = c.req.param("leader");
  if (!isLeaderId(leader)) return c.json<ApiError>({ error: "Unknown leader.", code: "invalid" }, 404);
  await ensureFrontDeskSchema(c.env.DB);
  const rows = await c.env.DB.prepare("SELECT id, question, answer, helpful, created_at FROM leader_asks WHERE leader = ? AND public = 1 AND hidden = 0 ORDER BY helpful DESC, created_at DESC LIMIT ?")
    .bind(leader, ASK_LIMITS.shown)
    .all<{ id: string; question: string; answer: string; helpful: number; created_at: number }>();
  const asks: AskItem[] = (rows.results ?? []).map((r) => ({ id: r.id, question: r.question, answer: r.answer, helpful: r.helpful, at: r.created_at }));
  return c.json<AskListRes>({ asks }, 200, { "Cache-Control": "no-store" });
});

askRoutes.post("/:id/vote", async (c) => {
  const id = c.req.param("id");
  if (!askIdSchema.safeParse(id).success) return c.json<ApiError>({ error: "Not found.", code: "invalid" }, 404);
  const body = await parse(c, askVoteSchema);
  if (body instanceof Response) return body;
  await Promise.all([ensureSchema(c.env.DB), ensureFrontDeskSchema(c.env.DB)]);
  const { ipKey } = await keys(c, "ask-vote-visitor");
  // one of each per IP and answer, and a daily cap per IP
  if (!(await consume(c.env, "vote", `a:${ipKey}`, ipKey))) return c.json({ ok: true });
  const ins = await c.env.DB.prepare("INSERT OR IGNORE INTO ask_votes (ask_id, ip_key, kind) VALUES (?, ?, ?)").bind(id, ipKey, body.kind).run();
  if ((ins.meta.changes ?? 0) === 1) {
    if (body.kind === "helpful") await c.env.DB.prepare("UPDATE leader_asks SET helpful = helpful + 1 WHERE id = ?").bind(id).run();
    else
      await c.env.DB.prepare(`UPDATE leader_asks SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= ${ASK_LIMITS.reportsToHide} THEN 1 ELSE hidden END WHERE id = ?`)
        .bind(id)
        .run();
  }
  return c.json({ ok: true });
});

/** Housekeeping: hidden answers go after a month, and votes go with their answer. */
export async function cleanupAsks(env: Env, now = nowS()): Promise<void> {
  await ensureFrontDeskSchema(env.DB);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM leader_asks WHERE hidden = 1 AND created_at < ?").bind(now - 30 * 86400),
    env.DB.prepare("DELETE FROM ask_votes WHERE ask_id NOT IN (SELECT id FROM leader_asks)"),
  ]);
}

// ---------------------------------------------------------------------------------------------
// The lobby: leaders talking to the one next to them, written once a UTC day

function banterPrompt(today: { leader: EmployeeId; task: string }) {
  const people = LEADERS.map((l, k) => {
    const e = TEAM_BY_ID[l.id];
    const next = TEAM_BY_ID[LEADERS[(k + 1) % LEADERS.length].id];
    return `- ${l.id}: ${e.name}, ${e.role}${l.id === "jason" ? " (runs the whole office)" : ` (leads ${l.desk})`}. ${e.bio} Stands next to ${next.name}.`;
  }).join("\n");
  return `AgentFloor is an office of AI employees. On its front page the ${LEADERS.length} desk leaders stand in a ring; each one stands next to the next in this list (the last one next to the first).

${people}

Today's sample task on the front page: ${TEAM_BY_ID[today.leader].name}'s desk is doing "${today.task}".

Write one short exchange for each of the ${LEADERS.length} pairs of neighbours (the first with the second, the second with the third, ... the last with the first): small talk at work, the way colleagues chat between tasks.
- 2 or 3 lines per exchange, alternating, each line at most 80 characters.
- Warm, specific to their jobs and a little funny. They may ask each other for help, tease kindly, or mention today's task or the year-end party on December 19.
- No prices of cryptocurrencies or tokens, nothing about buying or selling them, no real people or companies, no emoji.

Reply with JSON only: [{"a": "<id>", "b": "<id of the next>", "lines": [{"who": "<id>", "text": "..."}]}]`;
}

let banterReady = false;
async function ensureBanter(db: D1Database) {
  if (banterReady) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS banter (day TEXT PRIMARY KEY, data TEXT NOT NULL, made_at INTEGER NOT NULL)").run();
  banterReady = true;
}

/** Today's lobby talk: written now if it isn't yet (empty while someone else is writing it, or in demo mode). */
export async function makeBanter(env: Env, now = Date.now()): Promise<BanterRes> {
  await ensureBanter(env.DB);
  const day = utcDay(new Date(now));
  const row = await env.DB.prepare("SELECT data, made_at FROM banter WHERE day = ?").bind(day).first<{ data: string; made_at: number }>();
  if (row?.data) return { day, talks: JSON.parse(row.data) };
  if (row && nowS() - row.made_at < 180) return { day, talks: [] };
  if (row) await env.DB.prepare("DELETE FROM banter WHERE day = ? AND data = ''").bind(day).run();
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO banter (day, data, made_at) VALUES (?, '', ?)").bind(day, nowS()).run();
  if (!claim.meta.changes) return { day, talks: [] };
  const drop = () => env.DB.prepare("DELETE FROM banter WHERE day = ? AND data = ''").bind(day).run();
  const mode = await currentMode(env);
  try {
    const r = await callLLM(env, {
      tier: "staff",
      mode,
      maxTokens: 2200,
      reasoning: false,
      build: () => ({ messages: [{ role: "system", content: banterPrompt(todayPick(day)) }, { role: "user", content: "Write today's exchanges now." }] }),
    });
    const talks = parseBanter(r.content);
    if (talks.length < 4) {
      await drop();
      return { day, talks: [] };
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE banter SET data = ?, made_at = ? WHERE day = ?").bind(JSON.stringify(talks), nowS(), day),
      env.DB.prepare("DELETE FROM banter WHERE day < ?").bind(utcDay(new Date(now - 14 * 86400_000))),
    ]);
    return { day, talks };
  } catch (err) {
    if (!(err instanceof DemoModeError)) console.error("[banter] write failed:", (err as Error).message);
    await drop();
    return { day, talks: [] };
  }
}

export const banterRoutes = new Hono<{ Bindings: Env }>();

banterRoutes.get("/", async (c) => {
  const b = await makeBanter(c.env);
  return c.json<BanterRes>(b, 200, { "Cache-Control": b.talks.length ? "public, max-age=600" : "no-store" });
});
