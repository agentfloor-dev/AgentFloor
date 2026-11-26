import type { Context } from "hono";
import type { z } from "zod";
import type { ApiError } from "../shared/api";
import type { Env } from "./env";
import { sha256Hex, verifyToken } from "./token";

export type C = Context<{ Bindings: Env }>;

export function secret(env: Env): string {
  return env.TOKEN_SECRET || "dev-only-insecure-secret";
}

export async function keys(c: C, visitorId: string) {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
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

/** Validate a task token and use one LLM step of its budget. */
/** Returns the task session id when a step was available, otherwise null. */
export async function useTaskStep(c: C, token: string): Promise<string | null> {
  const id = await verifyToken(secret(c.env), token);
  if (!id) return null;
  const r = await c.env.DB.prepare(
    "UPDATE task_sessions SET steps_used = steps_used + 1 WHERE id = ? AND steps_used < max_steps AND expires_at > ?",
  )
    .bind(id, Math.floor(Date.now() / 1000))
    .run();
  return (r.meta.changes ?? 0) === 1 ? id : null;
}
