// The burn tracker for Onchain Desk: how much of a token sits at the burn addresses (the "dead" address
// and the zero address), and, when the chain's RPC lets us read the whole window, the burns per day from
// the token's Transfer logs. Read-only: eth_call, eth_getLogs and block headers, nothing is signed or sent.
import type { Context } from "hono";
import { BURN_ADDRESSES, burnDays, interpolateTime, type BurnReport } from "../shared/onchain";
import type { ApiError } from "../shared/api";
import type { Env } from "./env";
import { big, decodeString } from "./chain";
import { evmCall, evmChain, evmRpc, type EvmChain } from "./multichain";

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topicOf = (a: string) => `0x${a.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;

/** Blocks per eth_getLogs call: Robinhood Chain's RPC takes up to 10,000,000, most public RPCs far less. */
const LOG_CHUNK: Record<string, number> = { robinhood: 9_000_000 };
const DEFAULT_CHUNK = 45_000;
/** At most this many eth_getLogs calls per report; a longer window gets no daily history. */
const MAX_LOG_CALLS = 12;
/** At most this many block headers for log times; past that, times are interpolated. */
const MAX_BLOCK_READS = 16;
/** The official token's launch block on Robinhood Chain (AGFL_START_BLOCK overrides it). */
export const AGFL_LAUNCH_BLOCK = 123_600_000;

export class BurnInputError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 502) {
    super(message);
  }
}

/** A raw amount in whole tokens (a float; fine for display). */
function toTokens(raw: bigint, decimals: number): number {
  const base = 10n ** BigInt(decimals);
  return Number(raw / base) + Number(raw % base) / 10 ** decimals;
}
const round2 = (n: number) => Math.round(n * 100) / 100;
const hex = (n: number) => `0x${n.toString(16)}`;

/** The public Robinhood Chain RPC refuses bursts of parallel calls, so calls there go one at a time. */
async function each<T, R>(c: EvmChain, items: T[], fn: (x: T) => Promise<R>): Promise<R[]> {
  if (c.key !== "robinhood") return Promise.all(items.map(fn));
  const out: R[] = [];
  for (const x of items) out.push(await fn(x));
  return out;
}

async function blockTime(c: EvmChain, n: number | "latest"): Promise<{ n: number; t: number } | null> {
  const b = await evmRpc<{ number?: string; timestamp?: string } | null>(c, "eth_getBlockByNumber", [n === "latest" ? "latest" : hex(n), false]);
  if (!b?.number || !b.timestamp) return null;
  return { n: Number(big(b.number)), t: Number(big(b.timestamp)) };
}

/** The first block of a window `days` long ending at `latest`, estimated from the recent block rate and refined once. */
async function blockDaysAgo(c: EvmChain, latest: { n: number; t: number }, days: number): Promise<number | null> {
  const target = latest.t - days * 86400;
  const span = Math.min(latest.n - 1, 200_000);
  if (span <= 0) return 0;
  const past = await blockTime(c, latest.n - span);
  if (!past) return null;
  const perBlock = Math.max(0.01, (latest.t - past.t) / span);
  let n = Math.max(0, Math.round(latest.n - (latest.t - target) / perBlock));
  const at = await blockTime(c, n);
  if (at) n = Math.max(0, Math.min(latest.n, Math.round(n + (target - at.t) / perBlock)));
  return n;
}

interface Log { blockNumber: string; data: string }

/** Every burn Transfer in [from, to], or null when the window can't be read in full. */
async function burnLogs(c: EvmChain, token: string, from: number, to: number): Promise<Log[] | null> {
  const chunk = LOG_CHUNK[c.key] ?? DEFAULT_CHUNK;
  const ranges: [number, number][] = [];
  for (let s = from; s <= to; s += chunk) ranges.push([s, Math.min(to, s + chunk - 1)]);
  // one burn address per query: RPCs allow far shorter ranges when a topic position has several values
  const jobs = BURN_ADDRESSES.flatMap((a) => ranges.map(([s, e]) => ({ s, e, topic: topicOf(a) })));
  if (jobs.length > MAX_LOG_CALLS) return null;
  const pages = await each(c, jobs, ({ s, e, topic }) => evmRpc<Log[] | null>(c, "eth_getLogs", [{ address: token, fromBlock: hex(s), toBlock: hex(e), topics: [TRANSFER, null, topic] }]));
  if (pages.some((p) => !Array.isArray(p))) return null;
  return (pages as Log[][]).flat();
}

/** The times (seconds) of these blocks: read each one when there are few, otherwise interpolated between the first and the last. */
async function blockTimes(c: EvmChain, blocks: number[]): Promise<Map<number, number> | null> {
  const distinct = [...new Set(blocks)].sort((x, y) => x - y);
  const out = new Map<number, number>();
  if (!distinct.length) return out;
  if (distinct.length <= MAX_BLOCK_READS) {
    const read = await each(c, distinct, (n) => blockTime(c, n));
    if (read.some((r) => !r)) return null;
    for (const r of read) out.set(r!.n, r!.t);
    return out;
  }
  const [a, b] = await each(c, [distinct[0], distinct[distinct.length - 1]], (n) => blockTime(c, n));
  if (!a || !b) return null;
  for (const n of distinct) out.set(n, interpolateTime(n, a, b));
  return out;
}

/** Burn transfers through Alchemy's transfer index (any range, with timestamps), or null when it can't be read in full. */
async function alchemyBurns(url: string, token: string, from: number, decimals: number): Promise<{ t: number; amount: number }[] | null> {
  const out: { t: number; amount: number }[] = [];
  for (const to of BURN_ADDRESSES) {
    let pageKey: string | undefined;
    for (let page = 0; page < 5; page++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "alchemy_getAssetTransfers", params: [{ fromBlock: hex(from), toBlock: "latest", toAddress: to, contractAddresses: [token], category: ["erc20"], withMetadata: true, excludeZeroValue: true, maxCount: "0x3e8", ...(pageKey ? { pageKey } : {}) }] }),
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null);
      const j = res?.ok ? ((await res.json().catch(() => null)) as { result?: { transfers?: { rawContract?: { value?: string }; metadata?: { blockTimestamp?: string } }[]; pageKey?: string } } | null) : null;
      if (!j?.result) return null;
      for (const x of j.result.transfers ?? []) {
        const t = Date.parse(x.metadata?.blockTimestamp ?? "");
        if (!Number.isFinite(t) || !x.rawContract?.value) return null;
        out.push({ t: Math.floor(t / 1000), amount: toTokens(big(x.rawContract.value), decimals) });
      }
      pageKey = j.result.pageKey;
      if (!pageKey) break;
      if (page === 4) return null; // too many to count here; never show a partial history as the whole
    }
  }
  return out;
}

/**
 * The burn report for a token: what the burn addresses hold now and, when the whole window can be read,
 * the burns per UTC day over the last `days` days (default 30) or since `fromBlock`.
 */
export async function burnReport(env: Env, chainKey: string, token: string, opts: { fromBlock?: number; days?: number } = {}): Promise<BurnReport> {
  const pub = evmChain(chainKey);
  if (!pub) throw new BurnInputError("Unknown chain.", 400);
  // Robinhood Chain: the office's own RPC (Alchemy or RH_RPC_URL) first; the public node refuses many server calls
  const own = pub.key === "robinhood" ? env.RH_RPC_URL || (env.ALCHEMY_API_KEY ? `https://robinhood-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}` : "") : "";
  const c: EvmChain = own ? { ...pub, rpc: own } : pub;
  if (!/^0x[a-fA-F0-9]{40}$/.test(token)) throw new BurnInputError("Paste a token address (0x followed by 40 hex characters).", 400);
  const a = token.toLowerCase();
  const balanceOf = (holder: string) => evmCall(c, a, `0x70a08231${holder.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`);
  const [symbol, decimals, supply, ...held] = await each(c, ["0x95d89b41", "0x313ce567", "0x18160ddd", ...BURN_ADDRESSES], (x) => (x.length === 42 ? balanceOf(x) : evmCall(c, a, x)));
  if (supply === null || held.some((h) => h === null)) throw new BurnInputError(`${c.name}'s RPC didn't answer. Try again in a minute.`, 502);
  if (supply === "0x" && (symbol ?? "0x") === "0x") throw new BurnInputError(`That address isn't a token on ${c.name}.`, 404);
  const dec = Math.min(36, Number(big(decimals)) || 18);
  const totalSupply = toTokens(big(supply), dec);
  const byAddress = BURN_ADDRESSES.map((addr, i) => ({ address: addr.toLowerCase(), amount: round2(toTokens(big(held[i]), dec)) }));
  const burned = round2(byAddress.reduce((s, x) => s + x.amount, 0));

  let byDay: BurnReport["byDay"] = null;
  let historyFrom: string | null = null;
  try {
    const latest = await blockTime(c, "latest");
    if (latest) {
      const from = opts.fromBlock !== undefined ? Math.max(0, Math.min(latest.n, Math.floor(opts.fromBlock))) : await blockDaysAgo(c, latest, Math.max(1, Math.min(365, opts.days ?? 30)));
      if (from !== null) {
        const start = opts.fromBlock !== undefined ? await blockTime(c, from) : { n: from, t: latest.t - Math.max(1, Math.min(365, opts.days ?? 30)) * 86400 };
        // the public node allows long log ranges; a private RPC may cap them (or answer empty): try both
        let logs = start ? await burnLogs(pub, a, from, latest.n) : null;
        if (start && c !== pub && (!logs || (!logs.length && burned > 0))) logs = (await burnLogs(c, a, from, latest.n)) ?? logs;
        // a burn balance with no burn since launch can't be right: say the history is unknown instead
        if (logs && !logs.length && burned > 0 && opts.fromBlock !== undefined) logs = null;
        // still nothing: Alchemy's transfer index answers any range, with timestamps
        if (start && (!logs || (!logs.length && burned > 0)) && /alchemy\.com/.test(own)) {
          const entries = await alchemyBurns(own, a, from, dec);
          if (entries && (entries.length || !burned)) {
            historyFrom = new Date(start.t * 1000).toISOString().slice(0, 10);
            byDay = burnDays(entries);
            logs = null; // the history is done
          }
        }
        const times = logs ? await blockTimes(c, logs.map((l) => Number(big(l.blockNumber)))) : null;
        if (start && logs && times) {
          historyFrom = new Date(start.t * 1000).toISOString().slice(0, 10);
          byDay = burnDays(logs.map((l) => ({ t: times.get(Number(big(l.blockNumber)))!, amount: toTokens(big(l.data), dec) })));
        }
      }
    }
  } catch (e) {
    console.error(`[burns] history for ${a} on ${c.key} failed:`, (e as Error).message);
    byDay = null;
    historyFrom = null;
  }

  return {
    chain: c.name,
    chainKey: c.key,
    token: a,
    symbol: decodeString(symbol ?? "0x"),
    decimals: dec,
    totalSupply: round2(totalSupply),
    burned,
    burnedPct: totalSupply > 0 ? round2((burned / totalSupply) * 100) : 0,
    byAddress,
    byDay,
    historyFrom,
    readAt: new Date().toISOString(),
    explorer: `${c.explorer}/token/${a}`,
  };
}

/** Serve a burn report as JSON, cached for ten minutes under `cachePath` (a normalized URL path and query). */
export async function burnResponse(c: Context<{ Bindings: Env }>, cachePath: string, chainKey: string, token: string, opts: { fromBlock?: number; days?: number } = {}): Promise<Response> {
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(new URL(cachePath, c.req.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const report = await burnReport(c.env, chainKey, token, opts);
    // a report without its history (the RPC refused the window) is only kept for a minute
    const age = report.byDay || opts.days === 0 ? 600 : 60;
    const res = new Response(JSON.stringify(report), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${age}` } });
    c.executionCtx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    if (e instanceof BurnInputError) return c.json<ApiError>({ error: e.message, code: e.status === 502 ? "upstream" : "invalid" }, e.status);
    throw e;
  }
}
