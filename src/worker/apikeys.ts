// API keys for other agents (MCP): made in the account panel, shown once, stored only as a hash, and
// revocable. Each key works on behalf of its account and uses that account's own daily allowance.
import { Hono } from "hono";
import { z } from "zod";
import type { ApiError } from "../shared/api";
import type { Env } from "./env";
import { parse, secret } from "./http";
import { accountFrom } from "./account";
import { randomId, sha256Hex } from "./token";

export const API_KEY_LIMITS = { perAccount: 3, name: 40 } as const;
const nowS = () => Math.floor(Date.now() / 1000);
const hashKey = (env: Env, key: string) => sha256Hex(`${secret(env)}:apikey:${key}`);
let ready = false;

export async function ensureKeySchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS api_keys (hash TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, account_id TEXT NOT NULL, name TEXT NOT NULL, hint TEXT NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS api_keys_account ON api_keys (account_id)"),
  ]);
  ready = true;
}

export interface ApiKeyView {
  id: string;
  name: string;
  hint: string;
  createdAt: number;
  lastUsed: number | null;
}

/** The account a key belongs to (and note that it was used), or null. */
export async function accountForKey(env: Env, key: string | undefined): Promise<{ accountId: string; keyId: string } | null> {
  if (!key || !/^afk_[0-9a-f]{40}$/.test(key)) return null;
  await ensureKeySchema(env.DB);
  const row = await env.DB.prepare("SELECT id, account_id FROM api_keys WHERE hash = ?").bind(await hashKey(env, key)).first<{ id: string; account_id: string }>();
  if (!row) return null;
  await env.DB.prepare("UPDATE api_keys SET last_used = ? WHERE id = ?").bind(nowS(), row.id).run();
  return { accountId: row.account_id, keyId: row.id };
}

export const apiKeyRoutes = new Hono<{ Bindings: Env }>();

apiKeyRoutes.get("/", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to manage keys.", code: "token" }, 401);
  await ensureKeySchema(c.env.DB);
  const { results } = await c.env.DB.prepare("SELECT id, name, hint, created_at, last_used FROM api_keys WHERE account_id = ? ORDER BY created_at DESC")
    .bind(acc.id)
    .all<{ id: string; name: string; hint: string; created_at: number; last_used: number | null }>();
  return c.json<{ keys: ApiKeyView[] }>({ keys: results.map((r) => ({ id: r.id, name: r.name, hint: r.hint, createdAt: r.created_at, lastUsed: r.last_used })) });
});

apiKeyRoutes.post("/", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to make a key.", code: "token" }, 401);
  const body = await parse(c, z.object({ name: z.string().trim().min(1).max(API_KEY_LIMITS.name) }));
  if (body instanceof Response) return body;
  await ensureKeySchema(c.env.DB);
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE account_id = ?").bind(acc.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= API_KEY_LIMITS.perAccount) return c.json<ApiError>({ error: `You can have ${API_KEY_LIMITS.perAccount} keys. Revoke one first.`, code: "invalid" }, 400);
  const key = `afk_${randomId()}${randomId().slice(0, 8)}`;
  const id = randomId().slice(0, 10);
  await c.env.DB.prepare("INSERT INTO api_keys (hash, id, account_id, name, hint, created_at, last_used) VALUES (?, ?, ?, ?, ?, ?, NULL)")
    .bind(await hashKey(c.env, key), id, acc.id, body.name, `afk_…${key.slice(-4)}`, nowS())
    .run();
  return c.json({ key, id });
});

apiKeyRoutes.post("/:id/revoke", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to manage keys.", code: "token" }, 401);
  await ensureKeySchema(c.env.DB);
  await c.env.DB.prepare("DELETE FROM api_keys WHERE id = ? AND account_id = ?").bind(c.req.param("id"), acc.id).run();
  return c.json({ ok: true });
});
