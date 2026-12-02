// The holder tier of the request being handled, from the signed pass the browser sends (X-Holder-Pass).
// Holders keep the main AI models when the day's public budget runs out, from a small reserve of its own.
import { AsyncLocalStorage } from "node:async_hooks";
import type { HolderTier } from "../shared/holder";

const ctx = new AsyncLocalStorage<HolderTier>();

/** The verified holder tier behind this request (0 when none). */
export const requestHolderTier = (): HolderTier => ctx.getStore() ?? 0;

export function runAsHolder<T>(tier: HolderTier, fn: () => T): T {
  return ctx.run(tier, fn);
}
