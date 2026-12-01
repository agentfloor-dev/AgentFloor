// Hana's web research via Tavily: 24h cache, monthly cap, max 3 searches per team task.
import { num, type Env } from "./env";
import { sha256Hex } from "./token";

export interface WebResult {
  title: string;
  url: string;
  content: string;
  published?: string;
}

export const MAX_SEARCHES_PER_TASK = 5; // Hana researches, Ingrid fact-checks
/** Deep research: two rounds of searches in one task. */
export const DEEP_SEARCHES_PER_TASK = 8;

const month = () => new Date().toISOString().slice(0, 7);

export async function searchAvailable(env: Env): Promise<boolean> {
  if (!env.TAVILY_API_KEY) return false;
  const row = await env.DB.prepare("SELECT count FROM search_usage WHERE month = ?").bind(month()).first<{ count: number }>();
  return (row?.count ?? 0) < num(env.TAVILY_MONTHLY_CAP, 900);
}

/** Reserve up to `wanted` searches for this task; returns how many may run. */
export async function reserveSearches(env: Env, taskId: string, wanted: number, cap = MAX_SEARCHES_PER_TASK): Promise<number> {
  const row = await env.DB.prepare("SELECT used FROM task_searches WHERE task_id = ?").bind(taskId).first<{ used: number }>();
  const allowed = Math.max(0, Math.min(wanted, cap - (row?.used ?? 0)));
  if (allowed > 0) {
    await env.DB.prepare(
      "INSERT INTO task_searches (task_id, used) VALUES (?, ?) ON CONFLICT(task_id) DO UPDATE SET used = used + excluded.used",
    )
      .bind(taskId, allowed)
      .run();
  }
  return allowed;
}

export async function webSearch(env: Env, query: string): Promise<WebResult[]> {
  const key = (await sha256Hex(query.trim().toLowerCase())).slice(0, 40);
  const cached = await env.DB.prepare("SELECT json, created_at FROM search_cache WHERE query = ?").bind(key).first<{ json: string; created_at: number }>();
  if (cached && Date.now() / 1000 - cached.created_at < 86400) return JSON.parse(cached.json) as WebResult[];

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.TAVILY_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: query.slice(0, 380), max_results: 5, search_depth: "basic", include_answer: false }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string; published_date?: string }[] };
  const results: WebResult[] = (data.results ?? []).slice(0, 5).map((r) => ({
    title: String(r.title ?? "").slice(0, 200),
    url: String(r.url ?? ""),
    content: String(r.content ?? "").slice(0, 1500),
    published: r.published_date ?? undefined,
  }));
  await env.DB.batch([
    env.DB.prepare("INSERT INTO search_cache (query, created_at, json) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET created_at = excluded.created_at, json = excluded.json").bind(
      key,
      Math.floor(Date.now() / 1000),
      JSON.stringify(results),
    ),
    env.DB.prepare("INSERT INTO search_usage (month, count) VALUES (?, 1) ON CONFLICT(month) DO UPDATE SET count = count + 1").bind(month()),
  ]);
  return results;
}
