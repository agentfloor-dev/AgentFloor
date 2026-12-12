// Request hygiene for /api/*: same-origin writes only, body size caps, and a per-IP burst limit
// (on top of the daily quotas and Turnstile).
import type { MiddlewareHandler } from "hono";
import type { Env } from "./env";
import { clientNet, isLocalHost } from "./http";

const MB = 1024 * 1024;
/** Largest body each route accepts (longest prefix wins). */
const BODY_CAPS: [string, number][] = [
  ["/api/meeting/transcribe", 26 * MB],
  ["/api/voice/transcribe", 3.2 * MB],
  ["/api/vision", 2 * MB],
  ["/api/share", 1.6 * MB],
  ["/api/folder", 0.5 * MB],
  ["/api/docs", 1 * MB],
  ["/api/site", 0.4 * MB],
  ["/api/app", 0.5 * MB],
  ["/api/pages", 1 * MB],
  // a poster Pablo painted (the picture itself, up to ~1.9 MB as a data URL)
  ["/api/contest/enter/poster", 2 * MB],
  ["/api/contest", 0.01 * MB],
  // Podcast Studio: the episode carries Bea's painted cover (a 1440 square, up to ~2 MB as a data URL)
  ["/api/podcast/publish", 2.8 * MB],
  ["/api/podcast/cover", 2.8 * MB],
  // the guest's answer as an MP3 (up to 90 seconds at 32 kb/s, as base64)
  ["/api/podcast/guest", 0.6 * MB],
  ["/api/podcast", 0.1 * MB],
  // Events Desk: the plan travels back as the next step's brief, and an event page's details
  ["/api/events", 0.1 * MB],
  // Data Desk: column profiles and totals only (the file stays in the browser), and a dashboard's chart totals
  ["/api/datadesk", 0.12 * MB],
  ["/api/launch", 0.2 * MB],
  ["/api/commerce", 0.2 * MB],
  // Finance Desk level 2: up to 6 receipt photos at once, each shrunk in the browser first
  ["/api/finance/receipts", 6 * MB],
  ["/api/finance", 0.25 * MB],
  ["/api/invoice", 0.03 * MB],
  ["/api/creative", 0.2 * MB],
  ["/api/onchain", 0.2 * MB],
  ["/api/agentstudio", 0.2 * MB],
  // an agent's own page: its prompt and up to 50,000 characters of docs
  ["/api/agentpage", 0.4 * MB],
  ["/api/gamestudio", 0.2 * MB],
  ["/api/trust", 0.2 * MB],
  ["/api/supportdesk", 0.2 * MB],
  // a help desk: up to 30 help articles
  ["/api/helpdesk", 0.3 * MB],
  ["/api/office", 0.02 * MB],
  ["/api/widget", 0.03 * MB],
  ["/api/recipes", 0.02 * MB],
  ["/mcp", 0.1 * MB],
  ["/v1", 0.1 * MB],
  ["/api/keys", 0.01 * MB],
  ["/api/account/items", 3 * MB],
  ["/api/", 0.25 * MB],
];

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 180;
const hits = new Map<string, { n: number; start: number }>();

/** Approximate burst limit per IP (per worker instance; quotas are the real limit). */
export function tooManyRequests(ip: string, now = Date.now()): boolean {
  const h = hits.get(ip);
  if (!h || now - h.start > WINDOW_MS) {
    hits.set(ip, { n: 1, start: now });
    if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > WINDOW_MS) hits.delete(k);
    return false;
  }
  h.n++;
  return h.n > MAX_PER_WINDOW;
}

export function capFor(path: string): number {
  return BODY_CAPS.find(([p]) => path.startsWith(p))?.[1] ?? 0.25 * MB;
}

/**
 * Refuse to run anywhere but localhost without the production secrets: without them, signed passes
 * could be forged, the human check would be skipped and the local "everyone is the owner" switch could
 * leak into a deploy.
 */
export const configGuard: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  if (!isLocalHost(c) && (!c.env.TOKEN_SECRET || !c.env.TURNSTILE_SECRET_KEY || c.env.OWNER_ALL === "1")) {
    console.error("[config] refusing requests: TOKEN_SECRET or TURNSTILE_SECRET_KEY missing, or OWNER_ALL set");
    return c.json({ error: "The office is being set up. Please try again soon.", code: "internal" }, 503);
  }
  await next();
};

export const apiGuard: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const url = new URL(c.req.url);
  const method = c.req.method;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const origin = c.req.header("Origin");
    if (origin && origin !== url.origin) return c.json({ error: "Cross-site requests are not allowed.", code: "invalid" }, 403);
    const lenHeader = c.req.header("Content-Length");
    // a body sent without its length (chunked) could be any size: the size cap needs the length up front
    if (lenHeader === undefined && c.req.raw.body) return c.json({ error: "Send the request with its length.", code: "invalid" }, 411);
    const len = Number(lenHeader ?? 0);
    if (len > capFor(url.pathname)) return c.json({ error: "That request is too large.", code: "invalid" }, 413);
  }
  const ip = clientNet(c);
  if (ip !== "local" && tooManyRequests(ip)) return c.json({ error: "Too many requests. Please slow down a little.", code: "invalid" }, 429);
  await next();
};

let lastCheck = 0;
const EVERY_S = 6 * 3600;

/**
 * Housekeeping without a Cron Trigger (the account's cron slots are used by other projects):
 * at most once every 6 hours, a normal request runs the cleanup in the background.
 */
export async function maybeMaintain(env: Env, run: (env: Env) => Promise<void>, now = Date.now()): Promise<void> {
  if (now - lastCheck < 10 * 60_000) return; // check D1 at most every 10 minutes per instance
  lastCheck = now;
  const s = Math.floor(now / 1000);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS maintenance (key TEXT PRIMARY KEY, ran_at INTEGER NOT NULL)").run();
  const claim = await env.DB.prepare(
    "INSERT INTO maintenance (key, ran_at) VALUES ('cleanup', ?) ON CONFLICT(key) DO UPDATE SET ran_at = excluded.ran_at WHERE maintenance.ran_at < ?",
  )
    .bind(s, s - EVERY_S)
    .run();
  if ((claim.meta.changes ?? 0) !== 1) return; // someone else ran it recently
  await run(env);
}

/** Drop old quota counters, expired sessions and stale caches. */
export async function cleanupOld(env: Env, now = Date.now()): Promise<void> {
  const s = Math.floor(now / 1000);
  const weekAgo = new Date(now - 8 * 86400_000).toISOString().slice(0, 10);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM usage_daily WHERE day < ?").bind(weekAgo),
    env.DB.prepare("DELETE FROM budget_daily WHERE day < ?").bind(new Date(now - 90 * 86400_000).toISOString().slice(0, 10)),
    env.DB.prepare("DELETE FROM task_sessions WHERE expires_at < ?").bind(s - 86400),
    env.DB.prepare("DELETE FROM meeting_sessions WHERE expires_at < ?").bind(s - 86400),
    env.DB.prepare("DELETE FROM search_cache WHERE created_at < ?").bind(s - 2 * 86400),
    env.DB.prepare("DELETE FROM task_searches WHERE task_id NOT IN (SELECT id FROM task_sessions)"),
  ]);
  // holder links nobody has used for 30 days (the table exists once migration 0009 ran)
  await env.DB.prepare("DELETE FROM holder_links WHERE checked_at < ?").bind(s - 30 * 86400).run().catch(() => {});
  // sign-in links and account sessions past their time (the tables exist once someone signed in)
  await env.DB.prepare("DELETE FROM sign_links WHERE expires_at < ?").bind(s - 86400).run().catch(() => {});
  await env.DB.prepare("DELETE FROM email_links").run().catch(() => {}); // the old table, before links were tied to a browser
  await env.DB.prepare("DELETE FROM account_sessions WHERE expires_at < ?").bind(s).run().catch(() => {});
  await env.DB.prepare("DELETE FROM sign_nonces WHERE expires_at < ?").bind(s).run().catch(() => {});
  // the jobs board: open jobs nobody picked and finished jobs past their time, with their votes and reports
  await env.DB.batch([
    env.DB.prepare("DELETE FROM jobs WHERE (status IN ('open', 'failed') AND created_at < ?) OR (status = 'done' AND done_at < ?)").bind(s - 28 * 86400, s - 120 * 86400),
    env.DB.prepare("DELETE FROM job_votes WHERE job_id NOT IN (SELECT id FROM jobs)"),
    env.DB.prepare("DELETE FROM job_reports WHERE job_id NOT IN (SELECT id FROM jobs)"),
  ]).catch(() => {});
  // Employee of the Week votes after eight weeks, pet votes after the season, Secret Santa gifts after two years
  await env.DB.prepare("DELETE FROM eotw_votes WHERE created_at < ?").bind(s - 56 * 86400).run().catch(() => {});
  // contest entries (posters are big) and votes go 120 days after they were made
  await env.DB.prepare("DELETE FROM contest_votes WHERE created_at < ?").bind(s - 120 * 86400).run().catch(() => {});
  await env.DB.prepare("DELETE FROM contest_reports WHERE created_at < ?").bind(s - 120 * 86400).run().catch(() => {});
  await env.DB.prepare("DELETE FROM contest_entries WHERE created_at < ?").bind(s - 120 * 86400).run().catch(() => {});
  await env.DB.prepare("DELETE FROM contest_claims WHERE created_at < ?").bind(s - 120 * 86400).run().catch(() => {});
  await env.DB.prepare("DELETE FROM pet_votes WHERE created_at < ?").bind(s - 60 * 86400).run().catch(() => {});
  await env.DB.prepare("DELETE FROM santa_gifts WHERE made_at < ?").bind(s - 730 * 86400).run().catch(() => {});
  // shared office layouts past their 90 days (the table exists once someone shared one)
  await env.DB.prepare("DELETE FROM office_layouts WHERE expires_at < ?").bind(s).run().catch(() => {});
}
