// OpenRouter gateway with budget tracking and graceful fallback: normal → free model → demo.
import { addCost } from "./costctx";
import type { AiMode } from "../shared/api";
import type { Env } from "./env";
import { adjustSpend, reserveSpend } from "./quota";

export type ContentPart =
  | {
      type: "text";
      text: string;
      /** Anthropic prompt caching via OpenRouter: mark large, stable blocks (documents). */
      cache_control?: { type: "ephemeral" };
    }
  | { type: "image_url"; image_url: { url: string } };

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

/** Free fallback models get plain strings (no cache_control support). */
function flatten(messages: LlmMessage[]): LlmMessage[] {
  return messages.map((m) => (typeof m.content === "string" ? m : { ...m, content: m.content.map((p) => (p.type === "text" ? p.text : "[image]")).join("\n\n") }));
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface LlmResult {
  content: string;
  toolCalls: ToolCall[];
  mode: Exclude<AiMode, "demo">;
}

export interface LlmRequest {
  messages: LlmMessage[];
  tools?: readonly unknown[];
}

/** Thrown when no real model can answer; callers switch to mock output. */
export class DemoModeError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "DemoModeError";
  }
}

class UpstreamError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Rough per-token prices (USD per 1M tokens) used only when OpenRouter does not report cost.
const PRICE_ESTIMATE: Record<string, { in: number; out: number }> = {
  "anthropic/claude-sonnet-5.5": { in: 2, out: 10 },
  "anthropic/claude-haiku-5.5": { in: 0.1, out: 0.5 },
};
/** USD per million tokens for a model we have no estimate for: on the high side, to be safe. */
const PRICE_UNKNOWN = { in: 3, out: 15 };
/** What a call could cost at most: a generous prompt and every output token. Held against the budget first. */
export const worstCost = (model: string, maxTokens: number) => {
  const p = PRICE_ESTIMATE[model] ?? PRICE_UNKNOWN;
  return (8000 * p.in + maxTokens * p.out) / 1e6;
};

interface OpenRouterResponse {
  choices?: {
    message?: {
      content?: string | { type: string; text?: string }[] | null;
      tool_calls?: { function?: { name?: string; arguments?: string } }[];
    };
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { message?: string; code?: number };
}

async function request(
  env: Env,
  model: string,
  req: LlmRequest,
  maxTokens: number,
  withReasoning: boolean,
  timeoutMs = 120_000,
  think = true,
): Promise<{ content: string; toolCalls: ToolCall[]; cost: number }> {
  const body: Record<string, unknown> = {
    model,
    messages: withReasoning ? req.messages : flatten(req.messages),
    max_tokens: maxTokens,
    usage: { include: true },
  };
  if (req.tools?.length) {
    body.tools = req.tools;
    body.tool_choice = "auto";
  }
  if (withReasoning && think && env.REASONING_EFFORT) body.reasoning = { effort: env.REASONING_EFFORT };
  // long code output: turn thinking off explicitly (models may think on their own and spend the whole budget)
  if (withReasoning && !think) body.reasoning = { enabled: false };

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://agentfloor.app",
      "X-Title": "AgentFloor",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as OpenRouterResponse;
  if (!res.ok || data.error) {
    throw new UpstreamError(res.status, data.error?.message ?? `OpenRouter HTTP ${res.status}`);
  }
  const msg = data.choices?.[0]?.message;
  const rawContent = msg?.content;
  const content =
    typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((p) => p.text ?? "").join("")
        : "";
  const toolCalls: ToolCall[] = [];
  for (const tc of msg?.tool_calls ?? []) {
    const name = tc.function?.name;
    if (!name) continue;
    try {
      const args = JSON.parse(tc.function?.arguments || "{}");
      if (args && typeof args === "object") toolCalls.push({ name, args });
    } catch {
      // A malformed tool call is dropped; the caller falls back to plain content.
    }
  }
  let cost = data.usage?.cost ?? 0;
  if (!cost && data.usage && PRICE_ESTIMATE[model]) {
    const p = PRICE_ESTIMATE[model];
    cost = ((data.usage.prompt_tokens ?? 0) * p.in + (data.usage.completion_tokens ?? 0) * p.out) / 1e6;
  }
  return { content: content.trim(), toolCalls, cost };
}

/**
 * Call the right model for the current mode. `build` lets the caller shape the request per mode
 * (e.g. tools for normal models, a JSON protocol for free fallback models).
 */
export async function callLLM(
  env: Env,
  opts: {
    tier: "manager" | "staff";
    mode: AiMode;
    maxTokens: number;
    build: (mode: "normal" | "fallback") => LlmRequest;
    /** Longer for steps that write a lot of code (default 120 s). */
    timeoutMs?: number;
    /** false: no reasoning tokens (long code output needs the whole token budget). */
    reasoning?: boolean;
  },
): Promise<LlmResult> {
  if (opts.mode === "demo") throw new DemoModeError("demo mode");

  const model = opts.tier === "manager" ? env.MODEL_MANAGER : env.MODEL_STAFF;
  const held = opts.mode === "normal" ? worstCost(model, opts.maxTokens) : 0;
  // the budget may have run out since the mode was read: then this call goes to the free models
  if (opts.mode === "normal" && (await reserveSpend(env, held))) {
    try {
      const started = Date.now();
      // reasoning can only be turned off on the staff model (the manager model requires it)
      const think = opts.reasoning !== false || opts.tier === "manager";
      const r = await request(env, model, opts.build("normal"), opts.maxTokens, true, opts.timeoutMs, think).catch((err: Error) => {
        // a model that insists on reasoning: ask again with it on
        if (!think && /reasoning is mandatory/i.test(err.message)) return request(env, model, opts.build("normal"), opts.maxTokens, true, opts.timeoutMs, true);
        throw err;
      });
      await adjustSpend(env.DB, r.cost - held);
      addCost(r.cost);
      // usage log for Workers Logs: model, cost and latency only, never content
      console.log(JSON.stringify({ evt: "llm", model, tier: opts.tier, cost: Number(r.cost.toFixed(5)), ms: Date.now() - started }));
      return { content: r.content, toolCalls: r.toolCalls, mode: "normal" };
    } catch (err) {
      await adjustSpend(env.DB, -held).catch(() => {});
      console.error("primary model failed, trying free fallback:", (err as Error).message);
    }
  }

  // Free models are often rate-limited upstream, so try each configured one in order.
  const freeModels = (env.MODEL_FREE_FALLBACK || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  for (const model of freeModels) {
    try {
      const r = await request(env, model, opts.build("fallback"), opts.maxTokens, false, opts.timeoutMs);
      if (!r.content && r.toolCalls.length === 0) throw new Error("empty response");
      return { content: r.content, toolCalls: r.toolCalls, mode: "fallback" };
    } catch (err) {
      console.error(`free model ${model} failed:`, (err as Error).message);
    }
  }
  throw new DemoModeError("no model available");
}
