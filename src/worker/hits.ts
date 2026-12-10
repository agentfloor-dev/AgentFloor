// Private visitor counts (see shared/hits.ts): a number per day and step, nothing about who. The owner's own visits
// aren't counted. Read back by the owner only.
import { Hono } from "hono";
import { HIT_EVENTS, type HitEvent, type HitsRes } from "../shared/hits";
import type { Env } from "./env";
import { isOwnerRequest } from "./owner";

let ready = false;
async function ensureSchema(db: D1Database) {
  if (ready) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS hits (day TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, event))").run();
  ready = true;
}

const isEvent = (v: unknown): v is HitEvent => typeof v === "string" && (HIT_EVENTS as readonly string[]).includes(v);

export const hitRoutes = new Hono<{ Bindings: Env }>();

/** One step happened. The body is {"e": "<step>"}; anything else is ignored. Always 204, so it tells nothing back. */
hitRoutes.post("/", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { e?: unknown } | null;
  // the owner's own clicks (a real owner token, not local development) don't count
  const owner = !!c.req.header("X-Owner-Token") && isOwnerRequest();
  if (isEvent(body?.e) && !owner) {
    await ensureSchema(c.env.DB);
    const day = new Date().toISOString().slice(0, 10);
    await c.env.DB.prepare("INSERT INTO hits (day, event, n) VALUES (?, ?, 1) ON CONFLICT(day, event) DO UPDATE SET n = n + 1").bind(day, body.e).run();
  }
  return c.body(null, 204);
});

/** The last 30 days, newest first. Owner only. */
hitRoutes.get("/", async (c) => {
  if (!isOwnerRequest()) return c.json({ error: "Not here.", code: "invalid" }, 404);
  await ensureSchema(c.env.DB);
  const since = new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10);
  const rows = await c.env.DB.prepare("SELECT day, event, n FROM hits WHERE day >= ? ORDER BY day DESC").bind(since).all<{ day: string; event: string; n: number }>();
  const byDay = new Map<string, HitsRes["days"][number]>();
  for (const r of rows.results ?? []) {
    if (!isEvent(r.event)) continue;
    const d = byDay.get(r.day) ?? { day: r.day, counts: {} };
    d.counts[r.event] = r.n;
    byDay.set(r.day, d);
  }
  return c.json<HitsRes>({ days: [...byDay.values()] });
});

/** Counts older than a year go (from the daily maintenance). */
export async function cleanupHits(env: Env) {
  await ensureSchema(env.DB);
  await env.DB.prepare("DELETE FROM hits WHERE day < ?").bind(new Date(Date.now() - 366 * 86400_000).toISOString().slice(0, 10)).run();
}
