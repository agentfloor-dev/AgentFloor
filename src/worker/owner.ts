// Owner mode: requests carrying the secret OWNER_TOKEN (X-Owner-Token header) skip every daily
// quota and always get the main models, even after the public daily budget is used up.
import { AsyncLocalStorage } from "node:async_hooks";
import type { Env } from "./env";
import { sha256Hex } from "./token";

const ctx = new AsyncLocalStorage<boolean>();

/** True while handling a request from the owner. */
export const isOwnerRequest = (): boolean => ctx.getStore() === true;

export function runAs<T>(owner: boolean, fn: () => T): T {
  return ctx.run(owner, fn);
}

export async function checkOwner(env: Env, token: string | undefined): Promise<boolean> {
  // local development only (.dev.vars, never deployed): everyone on localhost is the owner
  if (env.OWNER_ALL === "1") return true;
  const expected = env.OWNER_TOKEN;
  if (!expected || expected.length < 24 || !token) return false;
  const [a, b] = await Promise.all([sha256Hex(`owner:${token}`), sha256Hex(`owner:${expected}`)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Bigger session budgets for the owner (task steps, website revisions). */
export const OWNER_STEPS = 60;
