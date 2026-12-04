// Team Battle (agentfloor.works/battle): one brief, two employees, a week of votes. The answers are written once a
// week (claimed first, so two requests never write them twice), from the rotation in shared/battle.ts. One vote per
// visitor (changeable), a few per network; the counts show once you've voted.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { BATTLE_LIMITS, battlePrompt, battleVoteSchema, battleWinner, briefOfWeek, cleanAnswer, type Battle, type BattleRes, type Side } from "../shared/battle";
import { weekRange } from "../shared/community";
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { callLLM } from "./llm";
import { currentMode } from "./quota";
import { telegramPost } from "./telegram";

const nowS = () => Math.floor(Date.now() / 1000);
let ready = false;

export async function ensureBattleSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS battles (week TEXT PRIMARY KEY, data TEXT NOT NULL, made_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS battle_votes (week TEXT NOT NULL, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, side TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (week, visitor_key))"),
  ]);
  ready = true;
}

async function answer(env: Env, who: EmployeeId, rival: EmployeeId, brief: string): Promise<string> {
  const mode = await currentMode(env);
  // no model to write it: try again later rather than keep a placeholder all week
  if (mode === "demo") throw new Error("demo mode");
  const r = await callLLM(env, {
    tier: "staff",
    mode,
    maxTokens: 420,
    reasoning: false,
    build: () => ({ messages: [{ role: "system", content: battlePrompt(who, rival) }, { role: "user", content: `The brief: ${brief}` }] }),
  });
  const text = cleanAnswer(r.content);
  if (text.length < 20) throw new Error("empty answer");
  return text;
}

const side = (who: EmployeeId, text: string) => ({ who, name: TEAM_BY_ID[who].name, role: TEAM_BY_ID[who].role, text });

/** This week's battle: written now if it isn't yet (null while someone else is writing it). */
export async function battleOfWeek(env: Env, now = Date.now(), make = true): Promise<Battle | null> {
  await ensureBattleSchema(env.DB);
  const w = weekRange(now);
  const row = await env.DB.prepare("SELECT data, made_at FROM battles WHERE week = ?").bind(w.from).first<{ data: string; made_at: number }>();
  if (row?.data) return JSON.parse(row.data) as Battle;
  // a claim left over from a write that died: try again after 3 minutes
  if (row && nowS() - row.made_at < 180) return null;
  if (!make) return null;
  if (row) await env.DB.prepare("DELETE FROM battles WHERE week = ? AND data = ''").bind(w.from).run();
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO battles (week, data, made_at) VALUES (?, '', ?)").bind(w.from, nowS()).run();
  if (!claim.meta.changes) return null;
  const b = briefOfWeek(w.fromMs);
  try {
    const [ta, tb] = await Promise.all([answer(env, b.a, b.b, b.brief), answer(env, b.b, b.a, b.brief)]);
    const battle: Battle = { week: w.from, brief: b.brief, a: side(b.a, ta), b: side(b.b, tb) };
    await env.DB.prepare("UPDATE battles SET data = ?, made_at = ? WHERE week = ?").bind(JSON.stringify(battle), nowS(), w.from).run();
    // once a week: votes go after 120 days (the battles themselves are just the briefs and answers)
    await env.DB.prepare("DELETE FROM battle_votes WHERE created_at < ?").bind(nowS() - 120 * 86400).run().catch(() => undefined);
    await telegramPost(env, `This week's Team Battle: ${battle.a.name} (${battle.a.role}) against ${battle.b.name} (${battle.b.role}).\n\nThe brief: ${battle.brief}\n\nRead both answers and pick the winner: https://agentfloor.works/battle`);
    return battle;
  } catch (err) {
    console.error("[battle] write failed:", (err as Error).message);
    await env.DB.prepare("DELETE FROM battles WHERE week = ? AND data = ''").bind(w.from).run();
    return null;
  }
}

async function counts(env: Env, week: string): Promise<{ a: number; b: number }> {
  const r = await env.DB.prepare("SELECT side, COUNT(*) AS n FROM battle_votes WHERE week = ? GROUP BY side").bind(week).all<{ side: Side; n: number }>();
  const by = Object.fromEntries((r.results ?? []).map((x) => [x.side, x.n]));
  return { a: by.a ?? 0, b: by.b ?? 0 };
}

/** Last week's battle and its result (for the page, the Weekly and the standup). */
export async function lastBattle(env: Env, now = Date.now()): Promise<BattleRes["last"]> {
  await ensureBattleSchema(env.DB);
  const w = weekRange(now, 1);
  const row = await env.DB.prepare("SELECT data FROM battles WHERE week = ? AND data != ''").bind(w.from).first<{ data: string }>();
  if (!row) return null;
  const v = await counts(env, w.from);
  return { ...(JSON.parse(row.data) as Battle), votes: v, winner: battleWinner(v) };
}

export const battleRoutes = new Hono<{ Bindings: Env }>();

battleRoutes.get("/", async (c) => {
  const now = Date.now();
  const w = weekRange(now);
  const battle = await battleOfWeek(c.env, now);
  let mine: Side | null = null;
  const vid = c.req.query("visitorId");
  if (vid && /^[A-Za-z0-9_-]{8,64}$/.test(vid)) {
    const { visitorKey } = await keys(c, vid);
    mine = (await c.env.DB.prepare("SELECT side FROM battle_votes WHERE week = ? AND visitor_key = ?").bind(w.from, visitorKey).first<{ side: Side }>())?.side ?? null;
  }
  return c.json<BattleRes>(
    { battle, closesAt: w.toMs, votes: mine ? await counts(c.env, w.from) : null, mine, last: await lastBattle(c.env, now) },
    200,
    { "Cache-Control": "no-store" },
  );
});

battleRoutes.post("/vote", async (c) => {
  const body = await parse(c, battleVoteSchema);
  if (body instanceof Response) return body;
  const w = weekRange();
  const battle = await battleOfWeek(c.env, Date.now(), false);
  if (!battle) return c.json<ApiError>({ error: "This week's battle isn't ready yet. Try again in a minute.", code: "invalid" }, 409);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const had = await c.env.DB.prepare("SELECT 1 AS ok FROM battle_votes WHERE week = ? AND visitor_key = ?").bind(w.from, visitorKey).first();
  if (!had) {
    const net = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM battle_votes WHERE week = ? AND ip_key = ?").bind(w.from, ipKey).first<{ n: number }>();
    if ((net?.n ?? 0) >= BATTLE_LIMITS.votesPerNetwork) return c.json<ApiError>({ error: "Your network has already cast all its votes this week.", code: "invalid" }, 429);
  }
  await c.env.DB.prepare("INSERT INTO battle_votes (week, visitor_key, ip_key, side, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(week, visitor_key) DO UPDATE SET side = excluded.side, created_at = excluded.created_at")
    .bind(w.from, visitorKey, ipKey, body.side, nowS())
    .run();
  return c.json({ ok: true, mine: body.side, votes: await counts(c.env, w.from) });
});
