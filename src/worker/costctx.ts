// What the AI models cost while one request was handled (USD), sent back as the X-AI-Cost header so the
// office can show a cost meter per task and per employee. Free fallback models and demo mode cost 0.
import { AsyncLocalStorage } from "node:async_hooks";

const ctx = new AsyncLocalStorage<{ usd: number }>();

export function runCounted<T>(fn: () => T): { result: T; meter: { usd: number } } {
  const meter = { usd: 0 };
  return { result: ctx.run(meter, fn), meter };
}

/** Add to this request's AI cost (no-op outside a counted request). */
export function addCost(usd: number) {
  const m = ctx.getStore();
  if (m && Number.isFinite(usd) && usd > 0) m.usd += usd;
}
