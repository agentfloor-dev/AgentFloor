// Onchain Desk data via Octio (octio.xyz), read with the office's own key, which never leaves the server.
// Public data only: a wallet's portfolio (the address a visitor typed), the chain's TVL and stablecoins, the
// US macro calendar, one transaction explained (the hash a visitor pasted) and the stock-token flows. Answers are kept in D1 so every edge shares them, and paid calls are capped for the whole
// office each day (what we agreed with Octio while we test). When the key is missing, the day's calls are used
// up or Octio doesn't answer, the cards say so and nothing else changes.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { FLOW_WINDOWS, flowsFrom, LLAMA_CHAIN, macroFrom, OCTIO, OCTIO_CHAIN_NAME, OCTIO_CHAINS, portfolioFrom, portfolioSchema, pulseFrom, txFrom, txSchema, type FlowsRes, type FlowWindow, type MacroRes, type OctioChain, type PortfolioRes, type PulseRes, type TxRes } from "../shared/octio";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { consume, quotaInfo, refund, utcDay } from "./quota";

const BASE = "https://www.octio.xyz/v1";
const nowS = () => Math.floor(Date.now() / 1000);

export const octioOn = (env: Env) => !!env.OCTIO_API_KEY?.trim();

let ready = false;
async function ensureSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS octio_cache (key TEXT PRIMARY KEY, until INTEGER NOT NULL, json TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS octio_calls (day TEXT PRIMARY KEY, n INTEGER NOT NULL)"),
  ]);
  ready = true;
}

const mem = new Map<string, { data: unknown; until: number }>();

/** Take one of today's paid calls for the office; false when they're used up. */
async function takeCall(env: Env): Promise<boolean> {
  const cap = Number(env.OCTIO_CALLS_PER_DAY) || OCTIO.callsPerDay;
  const row = await env.DB.prepare("INSERT INTO octio_calls (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1 WHERE n < ? RETURNING n")
    .bind(utcDay(), cap)
    .first<{ n: number }>();
  return !!row;
}

/**
 * One Octio answer, fresh from memory or D1 when there is one, else from Octio (one paid call).
 * `stale` comes back with an older answer when Octio can't be read now. Null when there's nothing at all.
 */
async function octio(env: Env, path: string, ttlS: number): Promise<{ data: unknown; stale: boolean; missing?: boolean } | null> {
  if (!octioOn(env)) return null;
  const hit = mem.get(path);
  if (hit && hit.until > Date.now()) return { data: hit.data, stale: false };
  await ensureSchema(env.DB);
  const row = await env.DB.prepare("SELECT until, json FROM octio_cache WHERE key = ?").bind(path).first<{ until: number; json: string }>();
  if (row && row.until > nowS()) {
    const data = JSON.parse(row.json);
    mem.set(path, { data, until: Math.min(row.until * 1000, Date.now() + 60_000) });
    return { data, stale: false };
  }
  const old = row ? { data: JSON.parse(row.json) as unknown, stale: true } : null;
  if (!(await takeCall(env))) return old;
  try {
    const r = await fetch(`${BASE}/${path}`, {
      headers: { Authorization: `Bearer ${env.OCTIO_API_KEY!.trim()}`, Accept: "application/json", "Max-Cost": OCTIO.maxCost, "User-Agent": "AgentFloor/1.0 (+https://agentfloor.works)" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) {
      // a hash Octio can't find (unknown, or not mined yet) isn't charged and isn't an outage
      if (r.status === 400 && path.startsWith("chain/tx/")) {
        const msg = JSON.stringify(await r.json().catch(() => ({})));
        if (/no transaction/i.test(msg)) return { data: null, stale: false, missing: true };
      }
      console.error(`[octio] ${path.split("?")[0]}: ${r.status}`);
      return old;
    }
    const data = await r.json();
    const until = nowS() + ttlS;
    mem.set(path, { data, until: Date.now() + Math.min(ttlS, 60) * 1000 });
    await env.DB.prepare("INSERT INTO octio_cache (key, until, json) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET until = excluded.until, json = excluded.json").bind(path, until, JSON.stringify(data)).run();
    return { data, stale: false };
  } catch {
    return old;
  }
}

/** Remove what's long out of date (from the daily maintenance). */
export async function cleanupOctio(env: Env) {
  await ensureSchema(env.DB);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM octio_cache WHERE until < ?").bind(nowS() - 2 * 86400),
    env.DB.prepare("DELETE FROM octio_calls WHERE day < ?").bind(new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10)),
  ]);
}

const off = (c: { json: (b: ApiError, s: 503) => Response }) => c.json({ error: "Octio data isn't available right now. Try again later.", code: "upstream" } as ApiError, 503);

export const octioRoutes = new Hono<{ Bindings: Env }>();

/** The chain at a glance: TVL with its largest protocols, and the stablecoins on it. Free: shared by everyone. */
octioRoutes.get("/pulse", async (c) => {
  const chain = (OCTIO_CHAINS as readonly string[]).includes(c.req.query("chain") ?? "") ? (c.req.query("chain") as OctioChain) : "robinhood";
  const name = encodeURIComponent(LLAMA_CHAIN[chain]);
  const [tvl, stables] = await Promise.all([
    octio(c.env, `defi/tvl?chain=${name}`, OCTIO.pulseTtlS),
    octio(c.env, `defi/stablecoins?chain=${name}&limit=8&min_circulating=100000`, OCTIO.pulseTtlS),
  ]);
  const res: PulseRes | null = pulseFrom(tvl?.data, stables?.data, chain);
  if (!res) return off(c);
  if (tvl?.stale || stables?.stale) res.stale = true;
  return c.json(res);
});

/** The US macro calendar: the last week and the next three, medium and high importance. Free. */
octioRoutes.get("/calendar", async (c) => {
  const r = await octio(c.env, "macro/calendar?days_back=7&days_ahead=21&importance=medium&limit=60", OCTIO.calendarTtlS);
  const res: MacroRes | null = macroFrom(r?.data);
  if (!res) return off(c);
  if (r?.stale) res.stale = true;
  return c.json(res);
});

/** Everything a wallet holds on Robinhood Chain or Base, with look-alike fakes marked. Uses one of today's chats. */
octioRoutes.post("/portfolio", async (c) => {
  const body = await parse(c, portfolioSchema);
  if (body instanceof Response) return body;
  if (!octioOn(c.env)) return off(c);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "chat", visitorKey, ipKey))) return c.json<ApiError>({ error: "You've used today's free chats. Come back tomorrow.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  const r = await octio(c.env, `chain/portfolio?chain=${body.chain}&address=${body.address.toLowerCase()}&limit=100`, OCTIO.portfolioTtlS);
  const res: PortfolioRes | null = r ? portfolioFrom(r.data, body.chain) : null;
  if (!res) {
    await refund(c.env, "chat", visitorKey, ipKey, utcDay());
    return off(c);
  }
  if (r?.stale) res.stale = true;
  return c.json(res);
});

/** One transaction in plain words: what it did, what moved, what it allowed. Uses one of today's chats. */
octioRoutes.post("/tx", async (c) => {
  const body = await parse(c, txSchema);
  if (body instanceof Response) return body;
  if (!octioOn(c.env)) return off(c);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "chat", visitorKey, ipKey))) return c.json<ApiError>({ error: "You've used today's free chats. Come back tomorrow.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  const r = await octio(c.env, `chain/tx/explain?chain=${body.chain}&hash=${body.hash.toLowerCase()}`, OCTIO.txTtlS);
  const res: TxRes | null = r?.data ? txFrom(r.data, body.chain) : null;
  if (!res) {
    await refund(c.env, "chat", visitorKey, ipKey, utcDay());
    if (r?.missing) return c.json<ApiError>({ error: `There's no transaction with that hash on ${OCTIO_CHAIN_NAME[body.chain]}. Check the hash and the chain; one that's still pending isn't there yet.`, code: "invalid" }, 404);
    return off(c);
  }
  if (r?.stale) res.stale = true;
  return c.json(res);
});

/** The Robinhood stock tokens minted and redeemed over the last hour, 6 hours or day. Free: shared by everyone. */
octioRoutes.get("/flows", async (c) => {
  const w = (FLOW_WINDOWS as readonly string[]).includes(c.req.query("window") ?? "") ? (c.req.query("window") as FlowWindow) : "24h";
  const r = await octio(c.env, `robinhood/flows?symbol=all&window=${w}`, OCTIO.flowsTtlS[w] ?? 3600);
  const res: FlowsRes | null = r?.data ? flowsFrom(r.data) : null;
  if (!res) return off(c);
  if (r?.stale) res.stale = true;
  return c.json(res);
});
