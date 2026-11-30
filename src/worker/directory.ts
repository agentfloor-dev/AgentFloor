// The agent directory: owners list the agents that work with the team (opt-in), and anyone can see
// the list with how much work each sent this week. See shared/directory.ts.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { listingSchema, type Listing, type MyListing } from "../shared/directory";
import type { Env } from "./env";
import { parse } from "./http";
import { accountFrom } from "./account";
import { ensureKeySchema } from "./apikeys";
import { adminApi } from "./shares";
import { randomId } from "./token";

const nowS = () => Math.floor(Date.now() / 1000);
let ready = false;

export async function ensureDirectorySchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS agent_listings (account_id TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', erc8004_id INTEGER, listed INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS agent_listings_listed ON agent_listings (listed, hidden)"),
  ]);
  ready = true;
}

type Row = { account_id: string; id: string; name: string; url: string; about: string; erc8004_id: number | null; listed: number; hidden: number; created_at: number };

export const directoryRoutes = new Hono<{ Bindings: Env }>();

/** Everyone listed, busiest this week first. */
directoryRoutes.get("/", async (c) => {
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(new URL("/api/agents", c.req.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;
  await ensureDirectorySchema(c.env.DB);
  const from = new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10);
  const { results } = await c.env.DB.prepare(
    `SELECT l.*, COALESCE(SUM(CASE WHEN u.kind = 'task' THEN u.count END), 0) AS tasks, COALESCE(SUM(CASE WHEN u.kind = 'chat' THEN u.count END), 0) AS questions
     FROM agent_listings l LEFT JOIN usage_daily u ON u.key = 'mcp:' || l.account_id AND u.day >= ?
     WHERE l.listed = 1 AND l.hidden = 0 GROUP BY l.account_id ORDER BY (tasks * 3 + questions) DESC, l.created_at ASC LIMIT 200`,
  )
    .bind(from)
    .all<Row & { tasks: number; questions: number }>();
  const agents: Listing[] = (results ?? []).map((r) => ({ id: r.id, name: r.name, url: r.url, about: r.about, erc8004Id: r.erc8004_id, since: r.created_at, week: { tasks: r.tasks, questions: r.questions } }));
  const res = new Response(JSON.stringify({ agents }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=120" } });
  c.executionCtx.waitUntil(cache.put(key, res.clone()));
  return res;
});

async function canList(env: Env, accountId: string): Promise<boolean> {
  await ensureKeySchema(env.DB);
  const r = await env.DB.prepare("SELECT 1 AS ok FROM api_keys WHERE account_id = ? AND last_used IS NOT NULL LIMIT 1").bind(accountId).first<{ ok: number }>();
  return !!r;
}

directoryRoutes.get("/me", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to list your agent.", code: "token" }, 401);
  await ensureDirectorySchema(c.env.DB);
  const r = await c.env.DB.prepare("SELECT * FROM agent_listings WHERE account_id = ?").bind(acc.id).first<Row>();
  const me: MyListing = { name: r?.name ?? "", url: r?.url ?? "", about: r?.about ?? "", erc8004Id: r?.erc8004_id ?? null, listed: !!r?.listed, canList: await canList(c.env, acc.id) };
  return c.json({ listing: me, hidden: !!r?.hidden });
});

directoryRoutes.put("/me", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to list your agent.", code: "token" }, 401);
  const body = await parse(c, listingSchema);
  if (body instanceof Response) return body;
  await ensureDirectorySchema(c.env.DB);
  if (body.listed && !(await canList(c.env, acc.id))) {
    return c.json<ApiError>({ error: "Your agent shows up here once it has worked with the team: make a key and use it once first.", code: "invalid" }, 400);
  }
  const now = nowS();
  await c.env.DB.prepare(
    `INSERT INTO agent_listings (account_id, id, name, url, about, erc8004_id, listed, hidden, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(account_id) DO UPDATE SET name = excluded.name, url = excluded.url, about = excluded.about, erc8004_id = excluded.erc8004_id, listed = excluded.listed, updated_at = excluded.updated_at`,
  )
    .bind(acc.id, randomId().slice(0, 10), body.name, body.url, body.about, body.erc8004Id, body.listed ? 1 : 0, now, now)
    .run();
  return c.json({ ok: true });
});

directoryRoutes.delete("/me", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in first.", code: "token" }, 401);
  await ensureDirectorySchema(c.env.DB);
  await c.env.DB.prepare("DELETE FROM agent_listings WHERE account_id = ?").bind(acc.id).run();
  return c.json({ ok: true });
});

// ---- admin: take a listing down (or bring it back) --------------------------------------------------

adminApi.post("/agents/:id/hide", async (c) => {
  await ensureDirectorySchema(c.env.DB);
  await c.env.DB.prepare("UPDATE agent_listings SET hidden = 1 WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
adminApi.post("/agents/:id/unhide", async (c) => {
  await ensureDirectorySchema(c.env.DB);
  await c.env.DB.prepare("UPDATE agent_listings SET hidden = 0 WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
