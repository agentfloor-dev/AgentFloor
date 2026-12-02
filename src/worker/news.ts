// Verified news from our partner Paparazzi, read with the office's own key (it never leaves the server).
// A few base lists are fetched at most once every ten minutes and shared by every feature: the lobby
// screen, Onchain Desk, Viktor's watchlist, Lucia's brief, Hana, Camille, the token page and MCP.
// When the key is missing, the plan has ended or Paparazzi doesn't answer, everything stays quiet.
import { Hono } from "hono";
import {
  aboutAgentFloor,
  alertsAbout,
  alertsFrom,
  isChainStory,
  isMarketAlert,
  isPriceMove,
  mergeStories,
  NEWS_UNTIL,
  relevantStories,
  storiesAbout,
  storiesFrom,
  type LobbyNews,
  type NewsAlert,
  type NewsStory,
  type TokenNews,
} from "../shared/news";
import type { Env } from "./env";

const BASE = "https://backend.paparazzi.fun/api/v1";
const TTL_S = 600;
const mem = new Map<string, { data: unknown; until: number }>();

export const newsOn = (env: Env) => !!env.PAPARAZZI_API_KEY?.trim() && new Date().toISOString().slice(0, 10) < NEWS_UNTIL;

/** One API list, from this isolate's memory, the edge cache, or Paparazzi (ten minutes). Null when it can't be read. */
async function papa(env: Env, path: string): Promise<unknown | null> {
  if (!newsOn(env)) return null;
  const hit = mem.get(path);
  if (hit && hit.until > Date.now()) return hit.data;
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheKey = new Request(`https://news-cache.agentfloor.works/v1/${path}`);
  try {
    const c = await cache?.match(cacheKey);
    if (c) {
      const data = await c.json();
      mem.set(path, { data, until: Date.now() + 60_000 });
      return data;
    }
  } catch {
    /* no cache here: read it */
  }
  try {
    const r = await fetch(`${BASE}/${path}`, { headers: { "X-API-Key": env.PAPARAZZI_API_KEY!.trim(), Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      console.error(`[news] ${path.split("?")[0]}: ${r.status}`);
      mem.set(path, { data: null, until: Date.now() + 120_000 });
      return null;
    }
    const data = await r.json();
    mem.set(path, { data, until: Date.now() + TTL_S * 1000 });
    await cache?.put(cacheKey, new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${TTL_S}` } })).catch(() => {});
    return data;
  } catch {
    mem.set(path, { data: null, until: Date.now() + 60_000 });
    return null;
  }
}

/** Robinhood Chain and crypto stories, launches included, newest first. */
export async function chainStories(env: Env): Promise<NewsStory[]> {
  const [rh, web3, launches] = await Promise.all([papa(env, "stories?chain=robinhood&limit=50"), papa(env, "stories?category=WEB3_CRYPTO&limit=50"), papa(env, "launches?limit=30")]);
  return mergeStories(storiesFrom(rh), storiesFrom(web3), storiesFrom(launches));
}

/** Everything recent, every category (for topics outside crypto too). */
export async function allStories(env: Env): Promise<NewsStory[]> {
  return mergeStories(storiesFrom(await papa(env, "stories?limit=100")), await chainStories(env));
}

export async function marketAlerts(env: Env): Promise<NewsAlert[]> {
  return alertsFrom(await papa(env, "market-alerts?limit=40"));
}

/** For the lobby screen: Robinhood Chain and crypto headlines, plus breaking alerts from the last twelve hours. */
export async function lobbyNews(env: Env): Promise<LobbyNews> {
  const [stories, alerts] = await Promise.all([chainStories(env), marketAlerts(env)]);
  const since = new Date(Date.now() - 12 * 3600_000).toISOString();
  return {
    stories: stories.filter((x) => isChainStory(x) && !isPriceMove(x.headline)).slice(0, 8),
    breaking: alerts.filter((a) => a.kind === "breaking" && a.at >= since && isMarketAlert(a) && !isPriceMove(a.title)).slice(0, 3),
    readAt: new Date().toISOString(),
  };
}

/** News about one token: stories that name it, and alerts about its contract. */
export async function tokenNews(env: Env, q: { address?: string | null; symbol?: string | null; name?: string | null }, max = 5): Promise<TokenNews> {
  const [stories, alerts] = await Promise.all([allStories(env), q.address ? marketAlerts(env) : Promise.resolve([])]);
  return { stories: storiesAbout(stories, q, max), alerts: q.address ? alertsAbout(alerts, q.address).slice(0, 3) : [], readAt: new Date().toISOString() };
}

/** Stories that fit a topic (Hana's research, Camille's coverage). */
export async function topicNews(env: Env, topic: string, max = 5): Promise<NewsStory[]> {
  return relevantStories(await allStories(env), topic, max);
}

/** The top Robinhood Chain and crypto headlines right now (Lucia's brief, MCP). */
export async function headlines(env: Env, n = 3): Promise<NewsStory[]> {
  const s = (await chainStories(env)).filter((x) => isChainStory(x) && !isPriceMove(x.headline));
  // the most important first among the newest twenty
  return s.slice(0, 20).slice(0, n);
}

/** Stories that name AgentFloor or $AGFL. */
export async function agentfloorNews(env: Env): Promise<NewsStory[]> {
  const [own, chain, all] = await Promise.all([papa(env, "stories?project=agentfloor&limit=20"), chainStories(env), papa(env, "stories?limit=100")]);
  return mergeStories(storiesFrom(own), aboutAgentFloor(chain), aboutAgentFloor(storiesFrom(all))).slice(0, 10);
}

// ---- routes: /api/news ----------------------------------------------------------------------------

export const newsRoutes = new Hono<{ Bindings: Env }>();

const clip = (v: string | undefined, max: number) => (v ?? "").trim().slice(0, max);

newsRoutes.get("/lobby", async (c) => {
  if (!newsOn(c.env)) return c.json({ stories: [], breaking: [], readAt: new Date().toISOString(), off: true });
  c.header("Cache-Control", "public, max-age=120");
  return c.json(await lobbyNews(c.env));
});

newsRoutes.get("/token", async (c) => {
  const address = clip(c.req.query("address"), 42).toLowerCase();
  const symbol = clip(c.req.query("symbol"), 20);
  const name = clip(c.req.query("name"), 60);
  if (address && !/^0x[0-9a-f]{40}$/.test(address)) return c.json({ error: "That address doesn't look right.", code: "invalid" }, 400);
  if (!address && !symbol && !name) return c.json({ error: "Give an address, a symbol or a name.", code: "invalid" }, 400);
  if (!newsOn(c.env)) return c.json({ stories: [], alerts: [], readAt: new Date().toISOString(), off: true });
  c.header("Cache-Control", "public, max-age=120");
  return c.json(await tokenNews(c.env, { address: address || null, symbol: symbol || null, name: name || null }));
});

newsRoutes.get("/agentfloor", async (c) => {
  if (!newsOn(c.env)) return c.json({ stories: [], readAt: new Date().toISOString(), off: true });
  c.header("Cache-Control", "public, max-age=300");
  return c.json({ stories: await agentfloorNews(c.env), readAt: new Date().toISOString() });
});
