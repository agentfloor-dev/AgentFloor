// Ping pong results from the break room. Only a plausible win is taken; it counts as a leaderboard point source
// (usage kind "pingpong", a few a day per visitor and per network, like the other counters).
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { PINGPONG, pingPongResultSchema, plausibleWin, type PingPongRes } from "../shared/pingpong";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { consume, ensureSchema, utcDay } from "./quota";

export const pingPongRoutes = new Hono<{ Bindings: Env }>();

pingPongRoutes.post("/result", async (c) => {
  const body = await parse(c, pingPongResultSchema);
  if (body instanceof Response) return body;
  if (!plausibleWin(body)) return c.json<ApiError>({ error: "Only a finished win counts.", code: "invalid" }, 422);
  await ensureSchema(c.env.DB);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const counted = await consume(c.env, "pingpong", visitorKey, ipKey);
  const row = await c.env.DB.prepare("SELECT count FROM usage_daily WHERE key = ? AND day = ? AND kind = 'pingpong'").bind(visitorKey, utcDay()).first<{ count: number }>();
  return c.json<PingPongRes>({ ok: true, counted, winsToday: Math.min(row?.count ?? 0, PINGPONG.winsPerDay) });
});
