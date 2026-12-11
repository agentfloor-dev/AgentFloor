import type { Context } from "hono";
import type { z } from "zod";
import type { ApiError } from "../shared/api";
import type { Env } from "./env";
import { randomId, sha256Hex, verifyToken } from "./token";

export type C = Context<{ Bindings: Env }>;

export function secret(env: Env): string {
  // the fallback only ever works on localhost: configGuard refuses every other request without TOKEN_SECRET
  return env.TOKEN_SECRET || "dev-only-insecure-secret";
}

/**
 * The visitor's network, for limits: the IPv4 address, or the /64 an IPv6 address belongs to (one
 * home or phone gets a whole /64, so full IPv6 addresses would give one person endless limits).
 */
export function clientNet(c: Pick<C, "req">): string {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** True on a developer's own machine. */
export const isLocalHost = (c: Pick<C, "req">) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(c.req.url).hostname);

export async function keys(c: C, visitorId: string) {
  const ip = clientNet(c);
  const s = secret(c.env);
  const [v, i] = await Promise.all([sha256Hex(`${s}:v:${visitorId}`), sha256Hex(`${s}:ip:${ip}`)]);
  return { visitorKey: `v:${v.slice(0, 32)}`, ipKey: `ip:${i.slice(0, 32)}` };
}

export async function parse<T extends z.ZodTypeAny>(c: C, schema: T): Promise<z.infer<T> | Response> {
  const body = await c.req.json().catch(() => null);
  const r = schema.safeParse(body);
  if (!r.success) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  return r.data;
}

export const tokenError = (c: C, what = "task") =>
  c.json<ApiError>({ error: `This ${what} session has expired. Please start again.`, code: "token" }, 401);

/** The studios each start their own session ("app-…", "site-…"), with their own quota and daily cap. */
export type StudioKind = "app" | "site" | "launch" | "commerce" | "creative" | "onchain" | "agent" | "game" | "support" | "finance" | "people" | "legal" | "podcast" | "events" | "datadesk";
export const studioSessionId = (kind: StudioKind) => `${kind}-${randomId()}`;

/**
 * Validate a task token and use one LLM step of its budget. Returns the task session id when a step was
 * available, otherwise null. A studio's routes pass their kind: a session started elsewhere (a plain
 * team task, or another studio) can't spend steps there.
 */
export async function useTaskStep(c: C, token: string, kind?: StudioKind): Promise<string | null> {
  const id = await verifyToken(secret(c.env), token);
  if (!id) return null;
  if (kind && !id.startsWith(`${kind}-`)) return null;
  const r = await c.env.DB.prepare(
    "UPDATE task_sessions SET steps_used = steps_used + 1 WHERE id = ? AND steps_used < max_steps AND expires_at > ?",
  )
    .bind(id, Math.floor(Date.now() / 1000))
    .run();
  return (r.meta.changes ?? 0) === 1 ? id : null;
}
