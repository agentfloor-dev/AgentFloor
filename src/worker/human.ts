// Turnstile: a quick invisible "are you human?" check before anything that uses quota or money.
// Skipped for the owner and when no TURNSTILE_SECRET_KEY is configured (local development).
import type { ApiError } from "../shared/api";
import type { Env } from "./env";
import { secret, type C } from "./http";
import { isOwnerRequest } from "./owner";
import { sha256Hex } from "./token";

export async function verifyHuman(c: C): Promise<boolean> {
  if (isOwnerRequest()) return true;
  const key = c.env.TURNSTILE_SECRET_KEY;
  if (!key) return true;
  const token = c.req.header("X-Turnstile") ?? "";
  if (!token || token.length > 4096) return false;
  const form = new FormData();
  form.append("secret", key);
  form.append("response", token);
  const ip = c.req.header("CF-Connecting-IP");
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { success?: boolean; hostname?: string };
    if (data.success !== true) return false;
    // the check has to have been solved on this site (Cloudflare's test keys answer with a made-up host)
    const host = new URL(c.req.url).hostname;
    const testKey = /^[123]x0{10}/.test(key);
    return testKey || !data.hostname || data.hostname === host || data.hostname.endsWith(".agentfloor.works") || data.hostname === "agentfloor.works";
  } catch (err) {
    console.error("turnstile verify failed:", (err as Error).message);
    return false;
  }
}

export const humanError = (c: C) =>
  c.json<ApiError>({ error: "Please confirm you're human, then try again.", code: "human" }, 403);

/** After one verified chat message, later messages in the session pass with a signed pass. */
const PASS_TTL = 2 * 3600;
export async function chatPass(env: Env, visitorKey: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + PASS_TTL;
  return `${exp}.${(await sha256Hex(`${secret(env)}:chat:${visitorKey}:${exp}`)).slice(0, 40)}`;
}
export async function validChatPass(env: Env, visitorKey: string, pass: string | undefined): Promise<boolean> {
  const m = /^(\d{10})\.([0-9a-f]{40})$/.exec(pass ?? "");
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  return (await sha256Hex(`${secret(env)}:chat:${visitorKey}:${m[1]}`)).slice(0, 40) === m[2];
}
