// Read-only Robinhood Chain data for Viktor (Chain Analyst) and the $AGFL ledger.
// Sources: the official JSON-RPC (always), DexScreener (prices and pools) and the Blockscout
// explorer API (holders, token balances) when it answers. Nothing here signs or sends anything.
import type { Env } from "./env";

export const CHAIN = { id: 4663, name: "Robinhood Chain", rpc: "https://rpc.mainnet.chain.robinhood.com", explorer: "https://robinhoodchain.blockscout.com" } as const;
const UA = "AgentFloor/1.0 (+https://agentfloor.works)";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc"; // EIP-1967

export const ADDRESS_RE = /\b0x[a-fA-F0-9]{40}\b/g;
export const TX_RE = /\b0x[a-fA-F0-9]{64}\b/g;

const alchemyUrl = (env: Env) => (env.ALCHEMY_API_KEY ? `https://robinhood-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}` : null);
/** A private RPC (Alchemy or RH_RPC_URL) takes batches and parallel calls. */
const privateRpc = (env: Env) => env.RH_RPC_URL || alchemyUrl(env);
const explorerUrl = (env: Env) => env.RH_EXPLORER_URL || CHAIN.explorer;

// The public RPC answers 429 to batches and parallel calls from Cloudflare's shared IPs, but
// sequential single calls pass. So without a private RPC, calls go out one at a time.
const limits = (env: Env) => (privateRpc(env) ? { inFlight: 4, batch: 20 } : { inFlight: 1, batch: 1 });
let inFlight = 0;
const waiting: (() => void)[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(url: string, body: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA }, body, signal: AbortSignal.timeout(10_000) });
    if (res.status !== 429 || attempt >= 3) return res;
    await sleep(400 * 2 ** attempt + Math.random() * 200);
  }
}

async function rpcFetch(env: Env, body: string, single: boolean): Promise<Response> {
  while (inFlight >= limits(env).inFlight) await new Promise<void>((r) => waiting.push(r));
  inFlight++;
  try {
    const priv = privateRpc(env);
    if (priv) {
      const res = await post(priv, body).catch(() => null);
      if (res?.ok) return res;
      // the private RPC is down or out of quota: fall back to the public one for single calls
      if (!single) return res ?? new Response(null, { status: 502 });
    }
    return await post(CHAIN.rpc, body);
  } finally {
    inFlight--;
    waiting.shift()?.();
  }
}

type Pending = { method: string; params: unknown[]; resolve: (v: unknown) => void; reject: (e: Error) => void };
let queue: Pending[] = [];
let queueEnv: Env | null = null;

async function flush() {
  const env = queueEnv as Env;
  const batch = queue.splice(0, limits(env).batch);
  if (queue.length) setTimeout(flush, 0);
  else queueEnv = null;
  try {
    const body = batch.map((c, i) => ({ jsonrpc: "2.0", id: i, method: c.method, params: c.params }));
    const res = await rpcFetch(env, JSON.stringify(body.length === 1 ? body[0] : body), body.length === 1);
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const reply = (await res.json()) as { id: number; result?: unknown; error?: { message?: string } } | { id: number; result?: unknown; error?: { message?: string } }[];
    const data = Array.isArray(reply) ? reply : [reply];
    const byId = new Map(data.map((d) => [d.id, d]));
    batch.forEach((c, i) => {
      const d = byId.get(i);
      if (!d) c.reject(new Error("RPC: missing reply"));
      else if (d.error) c.reject(new Error(`RPC: ${d.error.message ?? "error"}`));
      else c.resolve(d.result);
    });
  } catch (e) {
    if (batch.length === 1) {
      batch[0].reject(e as Error);
      return;
    }
    // a failed batch: send each call on its own, which can fall back to the public RPC
    for (const c of batch) {
      try {
        const res = await rpcFetch(env, JSON.stringify({ jsonrpc: "2.0", id: 0, method: c.method, params: c.params }), true);
        if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
        const d = (await res.json()) as { result?: unknown; error?: { message?: string } };
        if (d.error) c.reject(new Error(`RPC: ${d.error.message ?? "error"}`));
        else c.resolve(d.result);
      } catch (err) {
        c.reject(err as Error);
      }
    }
  }
}

function rpc<T = string>(env: Env, method: string, params: unknown[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (!queueEnv) {
      queueEnv = env;
      setTimeout(flush, 0);
    }
    queue.push({ method, params, resolve: resolve as (v: unknown) => void, reject });
  });
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// ABI helpers (no dependencies)

const strip = (h: string) => (h.startsWith("0x") ? h.slice(2) : h);
export const big = (h: string | null | undefined) => (h && h !== "0x" ? BigInt(h) : 0n);

export function decodeString(hex: string): string | null {
  const h = strip(hex);
  if (!h) return null;
  try {
    if (h.length >= 128) {
      const offset = Number(BigInt(`0x${h.slice(0, 64)}`)) * 2;
      const len = Number(BigInt(`0x${h.slice(offset, offset + 64)}`));
      const bytes = h.slice(offset + 64, offset + 64 + len * 2);
      return new TextDecoder().decode(Uint8Array.from(bytes.match(/../g) ?? [], (b) => parseInt(b, 16))).replace(/\0/g, "").slice(0, 80) || null;
    }
    // bytes32 style
    return new TextDecoder().decode(Uint8Array.from(h.slice(0, 64).match(/../g) ?? [], (b) => parseInt(b, 16))).replace(/\0/g, "").trim().slice(0, 80) || null;
  } catch {
    return null;
  }
}

/** A raw integer as a decimal string with `decimals` places (trimmed). */
export function formatUnits(v: bigint, decimals: number, maxFrac = 6): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = a / base;
  let frac = (a % base).toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${w}${frac ? `.${frac}` : ""}`;
}

/** eth_call; null when the call itself failed (network, rate limit), "0x" when the contract has no such function. */
const call = (env: Env, to: string, data: string) => rpc<string>(env, "eth_call", [{ to, data }, "latest"]).catch((e: Error) => (/execution reverted|revert/i.test(e.message) ? "0x" : null));
/** The same eth_call on Robinhood Chain, for other readers (the ERC-8004 registry). */
export const rhCall = call;

export interface TokenMeta {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: bigint;
}

const metaCache = new Map<string, TokenMeta>();
export async function tokenMeta(env: Env, address: string): Promise<TokenMeta | null> {
  const a = address.toLowerCase();
  const hit = metaCache.get(a);
  if (hit) return hit;
  const [name, symbol, decimals, supply] = await Promise.all([call(env, a, "0x06fdde03"), call(env, a, "0x95d89b41"), call(env, a, "0x313ce567"), call(env, a, "0x18160ddd")]);
  if ((supply ?? "0x") === "0x" && (symbol ?? "0x") === "0x") return null;
  const meta: TokenMeta = { address: a, name: decodeString(name ?? "0x"), symbol: decodeString(symbol ?? "0x"), decimals: Number(big(decimals)) || 18, totalSupply: big(supply) };
  if (metaCache.size > 500) metaCache.clear();
  // only cache a complete read, so a rate-limited call isn't remembered as "no name"
  if (name !== null && symbol !== null && decimals !== null && supply !== null) metaCache.set(a, meta);
  return meta;
}

// ---------------------------------------------------------------------------------------------
// Lookups

export interface TxReport {
  kind: "tx";
  hash: string;
  found: boolean;
  status?: "success" | "failed" | "pending";
  from?: string;
  to?: string | null;
  contractCreated?: string | null;
  valueEth?: string;
  feeEth?: string;
  block?: number;
  method?: string;
  transfers: { token: string; symbol: string | null; from: string; to: string; amount: string; nft?: boolean }[];
}

export async function explainTx(env: Env, hash: string): Promise<TxReport> {
  const [tx, receipt] = await Promise.all([
    rpc<Record<string, string> | null>(env, "eth_getTransactionByHash", [hash]),
    rpc<{ status?: string; gasUsed?: string; effectiveGasPrice?: string; logs?: { address: string; topics: string[]; data: string }[]; contractAddress?: string | null; blockNumber?: string } | null>(env, "eth_getTransactionReceipt", [hash]),
  ]);
  if (!tx) return { kind: "tx", hash, found: false, transfers: [] };
  const transfers: TxReport["transfers"] = [];
  for (const log of (receipt?.logs ?? []).slice(0, 40)) {
    if (log.topics[0] !== TRANSFER || log.topics.length < 3) continue;
    const nft = log.topics.length === 4;
    const meta = nft ? null : await tokenMeta(env, log.address);
    transfers.push({
      token: log.address,
      symbol: meta?.symbol ?? null,
      from: `0x${log.topics[1].slice(26)}`,
      to: `0x${log.topics[2].slice(26)}`,
      amount: nft ? `NFT #${big(log.topics[3]).toString()}` : formatUnits(big(log.data), meta?.decimals ?? 18),
      nft,
    });
  }
  const fee = receipt?.gasUsed && receipt.effectiveGasPrice ? big(receipt.gasUsed) * big(receipt.effectiveGasPrice) : 0n;
  return {
    kind: "tx",
    hash,
    found: true,
    status: !receipt ? "pending" : receipt.status === "0x1" ? "success" : "failed",
    from: tx.from,
    to: tx.to ?? null,
    contractCreated: receipt?.contractAddress ?? null,
    valueEth: formatUnits(big(tx.value), 18),
    feeEth: formatUnits(fee, 18, 8),
    block: receipt?.blockNumber ? Number(big(receipt.blockNumber)) : undefined,
    method: tx.input && tx.input.length >= 10 ? tx.input.slice(0, 10) : "plain transfer",
    transfers,
  };
}

export interface AddressReport {
  kind: "address";
  address: string;
  isContract: boolean;
  ethBalance: string;
  sentTxCount: number;
  token?: TokenReport;
  tokenBalances?: { symbol: string; amount: string; token: string }[];
}

export async function inspectAddress(env: Env, address: string, officialToken?: string): Promise<AddressReport> {
  const a = address.toLowerCase();
  const [code, bal, nonce] = await Promise.all([
    rpc<string>(env, "eth_getCode", [a, "latest"]),
    rpc<string>(env, "eth_getBalance", [a, "latest"]),
    rpc<string>(env, "eth_getTransactionCount", [a, "latest"]),
  ]);
  const isContract = !!code && code !== "0x";
  const out: AddressReport = { kind: "address", address: a, isContract, ethBalance: formatUnits(big(bal), 18), sentTxCount: Number(big(nonce)) };
  if (isContract) {
    const token = await inspectToken(env, a, code, officialToken);
    if (token) out.token = token;
  } else {
    const balances = await getJson<{ token?: { address_hash?: string; address?: string; symbol?: string; decimals?: string; type?: string }; value?: string }[]>(
      `${explorerUrl(env)}/api/v2/addresses/${a}/token-balances`,
    );
    if (Array.isArray(balances)) {
      out.tokenBalances = balances
        .filter((b) => b.token?.type === "ERC-20" && b.value && b.value !== "0")
        .slice(0, 25)
        .map((b) => ({ symbol: b.token?.symbol ?? "?", amount: formatUnits(BigInt(b.value!), Number(b.token?.decimals ?? 18)), token: (b.token?.address_hash ?? b.token?.address ?? "").toLowerCase() }));
    } else if (alchemyUrl(env)) {
      const list = await rpc<{ tokenBalances?: { contractAddress: string; tokenBalance: string | null }[] }>(env, "alchemy_getTokenBalances", [a]).catch(() => null);
      const held = (list?.tokenBalances ?? []).filter((b) => big(b.tokenBalance) > 0n).slice(0, 15);
      const metas = await Promise.all(held.map((b) => tokenMeta(env, b.contractAddress)));
      out.tokenBalances = held.map((b, i) => ({ symbol: metas[i]?.symbol ?? "?", amount: formatUnits(big(b.tokenBalance), metas[i]?.decimals ?? 18), token: b.contractAddress.toLowerCase() }));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Holders from the chain itself: replay the token's Transfer history (Alchemy's transfers API).

const ZERO = "0x0000000000000000000000000000000000000000";
const DEAD = "0x000000000000000000000000000000000000dead";
const hexBlock = (n: number) => `0x${n.toString(16)}`;

interface TransferPage { transfers?: { from: string; to: string; rawContract?: { value?: string | null } }[]; pageKey?: string }

/**
 * Holder count and top 10 for a token, counted from every Transfer since launch.
 * With `persist` (the official $AGFL only) balances are kept in D1 and each call replays only new blocks.
 * Returns null when there is no Alchemy key or the history is longer than `maxPages` × 1000 transfers.
 */
export async function chainHolders(env: Env, token: string, totalSupply: bigint, opts: { persist?: boolean; maxPages?: number } = {}) {
  if (!alchemyUrl(env) || totalSupply <= 0n) return null;
  const a = token.toLowerCase();
  const maxPages = opts.maxPages ?? 3;
  const latest = Number(big(await rpc<string>(env, "eth_blockNumber", [])));
  const bal = new Map<string, bigint>();
  let from = 0;
  if (opts.persist && env.DB) {
    const row = await env.DB.prepare("SELECT to_block, balances FROM chain_holders WHERE token = ?").bind(a).first<{ to_block: number; balances: string }>().catch(() => null);
    if (row) {
      from = row.to_block + 1;
      for (const [k, v] of Object.entries(JSON.parse(row.balances) as Record<string, string>)) bal.set(k, BigInt(v));
    }
  }
  if (from <= latest) {
    let pageKey: string | undefined;
    let pages = 0;
    do {
      const r = await rpc<TransferPage>(env, "alchemy_getAssetTransfers", [
        { fromBlock: hexBlock(from), toBlock: hexBlock(latest), contractAddresses: [a], category: ["erc20"], excludeZeroValue: true, maxCount: "0x3e8", ...(pageKey ? { pageKey } : {}) },
      ]);
      for (const x of r.transfers ?? []) {
        const v = big(x.rawContract?.value ?? "0x0");
        if (v === 0n) continue;
        const f = x.from.toLowerCase(), t = x.to.toLowerCase();
        if (f !== ZERO) bal.set(f, (bal.get(f) ?? 0n) - v);
        bal.set(t, (bal.get(t) ?? 0n) + v);
      }
      pageKey = r.pageKey;
      if (++pages >= maxPages && pageKey) return null; // too long to count here; never save a half-count
    } while (pageKey);
    for (const [k, v] of bal) if (v <= 0n) bal.delete(k);
    if (opts.persist && env.DB) {
      const json = JSON.stringify(Object.fromEntries([...bal].map(([k, v]) => [k, `0x${v.toString(16)}`])));
      await env.DB.prepare("INSERT INTO chain_holders (token, to_block, balances, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(token) DO UPDATE SET to_block = excluded.to_block, balances = excluded.balances, updated_at = excluded.updated_at")
        .bind(a, latest, json, Math.floor(Date.now() / 1000)).run().catch((e: Error) => console.error("chain_holders save failed:", e.message));
    }
  }
  const live = [...bal].filter(([k, v]) => v > 0n && k !== ZERO && k !== DEAD).sort((x, y) => (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0));
  const top = live.slice(0, 10);
  // contracts among the top holders are usually the pool, the launchpad or a locker
  const codes = await Promise.all(top.map(([k]) => rpc<string>(env, "eth_getCode", [k, "latest"]).catch(() => "0x")));
  return {
    holders: live.length,
    topHolders: top.map(([k, v], i) => ({ address: k, share: Number((v * 10000n) / totalSupply) / 100, label: codes[i] && codes[i] !== "0x" ? "contract" : undefined })),
    countedTo: latest,
  };
}

export interface TokenReport {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: string;
  isOfficialAgfl: boolean;
  owner: string | null;
  ownershipRenounced: boolean | null;
  upgradeableProxy: boolean;
  powers: string[];
  holders?: number;
  topHolders?: { address: string; share: number; label?: string }[];
  market?: { priceUsd: string | null; liquidityUsd: number | null; volume24hUsd: number | null; fdvUsd: number | null; pools: number; dex: string | null; url: string | null; createdAt: string | null };
}

const SELECTORS: [string, string][] = [
  ["40c10f19", "can mint new tokens (mint)"],
  ["8456cb59", "can pause transfers (pause)"],
  ["f9f92be4", "can blacklist addresses"],
  ["3659cfe6", "can be upgraded to new code (upgradeTo)"],
  ["4f1ef286", "can be upgraded to new code (upgradeToAndCall)"],
  ["42966c68", "has a burn function"],
];

export async function inspectToken(env: Env, address: string, code?: string, officialToken?: string): Promise<TokenReport | null> {
  const a = address.toLowerCase();
  const meta = await tokenMeta(env, a);
  if (!meta) return null;
  const bytecode = (code ?? (await rpc<string>(env, "eth_getCode", [a, "latest"]))).toLowerCase();
  const [ownerHex, implSlot] = await Promise.all([call(env, a, "0x8da5cb5b"), rpc<string>(env, "eth_getStorageAt", [a, IMPL_SLOT, "latest"]).catch(() => "0x")]);
  const owner = ownerHex && ownerHex !== "0x" && strip(ownerHex).length >= 40 ? `0x${strip(ownerHex).slice(-40)}` : null;
  const powers = SELECTORS.filter(([sel]) => bytecode.includes(`63${sel}`)).map(([, what]) => what);
  const report: TokenReport = {
    address: a,
    name: meta.name,
    symbol: meta.symbol,
    decimals: meta.decimals,
    totalSupply: formatUnits(meta.totalSupply, meta.decimals, 2),
    isOfficialAgfl: !!officialToken && officialToken.toLowerCase() === a,
    owner,
    ownershipRenounced: owner ? /^0x0{40}$/.test(owner) : null,
    upgradeableProxy: big(implSlot) !== 0n,
    powers,
  };
  const [info, holders, pairs] = await Promise.all([
    getJson<{ holders_count?: string; holders?: string }>(`${explorerUrl(env)}/api/v2/tokens/${a}`),
    getJson<{ items?: { address?: { hash?: string; name?: string | null; is_contract?: boolean }; value?: string }[] }>(`${explorerUrl(env)}/api/v2/tokens/${a}/holders`),
    getJson<{ priceUsd?: string; liquidity?: { usd?: number }; volume?: { h24?: number }; fdv?: number; dexId?: string; url?: string; pairCreatedAt?: number }[]>(
      `https://api.dexscreener.com/token-pairs/v1/robinhood/${a}`,
    ),
  ]);
  const count = Number(info?.holders_count ?? info?.holders);
  if (Number.isFinite(count) && count > 0) report.holders = count;
  if (holders?.items?.length && meta.totalSupply > 0n) {
    report.topHolders = holders.items.slice(0, 10).map((h) => ({
      address: (h.address?.hash ?? "").toLowerCase(),
      share: Number((BigInt(h.value ?? "0") * 10000n) / meta.totalSupply) / 100,
      label: h.address?.name ?? (h.address?.is_contract ? "contract" : undefined),
    }));
  }
  // Blockscout refused: count holders from the chain (persisted for the official token)
  if (report.holders === undefined) {
    const h = await chainHolders(env, a, meta.totalSupply, { persist: report.isOfficialAgfl, maxPages: report.isOfficialAgfl ? 40 : 3 }).catch(() => null);
    if (h) {
      report.holders = h.holders;
      report.topHolders = h.topHolders;
    }
  }
  if (Array.isArray(pairs) && pairs.length) {
    const top = [...pairs].sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0];
    report.market = {
      priceUsd: top.priceUsd ?? null,
      liquidityUsd: top.liquidity?.usd ?? null,
      volume24hUsd: top.volume?.h24 ?? null,
      fdvUsd: top.fdv ?? null,
      pools: pairs.length,
      dex: top.dexId ?? null,
      url: top.url ?? null,
      createdAt: top.pairCreatedAt ? new Date(top.pairCreatedAt).toISOString().slice(0, 10) : null,
    };
  }
  return report;
}

// ---------------------------------------------------------------------------------------------
// For prompts

/** Look up every address / transaction hash in a piece of text (max 3) and return a data block. */
export async function chainContext(env: Env, text: string): Promise<{ block: string; items: number }> {
  const hashes = [...new Set(text.match(TX_RE) ?? [])].slice(0, 2);
  const addresses = [...new Set((text.replace(TX_RE, " ").match(ADDRESS_RE) ?? []).map((a) => a.toLowerCase()))].slice(0, 3 - hashes.length);
  if (!hashes.length && !addresses.length) return { block: "", items: 0 };
  const official = env.AGFL_ADDRESS?.trim() || undefined;
  const results = await Promise.allSettled([...hashes.map((h) => explainTx(env, h)), ...addresses.map((a) => inspectAddress(env, a, official))]);
  const data = results.map((r, i) => (r.status === "fulfilled" ? r.value : { kind: "error", item: [...hashes, ...addresses][i], error: (r.reason as Error).message }));
  const json = JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 1).slice(0, 14000);
  return {
    items: data.length,
    block: `<chain_data network="${CHAIN.name} (chain id ${CHAIN.id})" read_at="${new Date().toISOString()}" sources="Robinhood Chain RPC; DexScreener; Blockscout when available" note="token symbols can be copied by anyone; wallet token lists may include spam airdrops">\n${json}\n</chain_data>`,
  };
}

/** What every employee knows about $AGFL (from server config, never from the model). */
export function tokenFacts(env: Env): string {
  const ca = env.AGFL_ADDRESS?.trim();
  return `About the $AGFL token (official facts; never invent or change them):
- $AGFL (name "AgentFloor") is a token on Robinhood Chain. It has no utility today and there is no promise of one. It is not an investment and gives no ownership or rights. AgentFloor stays free and never needs it.
- ${ca ? `The official contract address is ${ca}.` : "The token is not live yet, so there is no official contract address yet."} The only official source is https://agentfloor.works/token. If someone shares a different address, say it is not the official one.
- Never give financial advice, never predict prices, never say to buy, sell or hold. AgentFloor never DMs first, never asks for seed phrases or private keys, and never asks anyone to connect a wallet to agentfloor.works.`;
}

export async function probe(env: Env, address?: string) {
  const out: Record<string, unknown> = {};
  try {
    out.chainId = Number(big(await rpc<string>(env, "eth_chainId", [])));
    out.block = Number(big(await rpc<string>(env, "eth_blockNumber", [])));
  } catch (e) {
    out.rpc = (e as Error).message;
  }
  const bs = await fetch(`${explorerUrl(env)}/api/v2/stats`, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(10_000) }).catch((e: Error) => e);
  out.blockscout = bs instanceof Error ? bs.message : bs.status;
  if (address) {
    // raw calls, so a failure shows its reason instead of a silent "0x"
    out.raw = await Promise.all(
      ["0x95d89b41", "0x18160ddd"].map((data) =>
        rpc<string>(env, "eth_call", [{ to: address, data }, "latest"]).then((r) => r.slice(0, 80), (e: Error) => `ERR ${e.message}`),
      ),
    );
    out.token = await inspectToken(env, address).catch((e: Error) => e.message);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Holder checks: an ERC-20 balance now and at a block about `hours` ago (archive read).

/** A block number (hex) from roughly `hours` ago, estimated from the chain's recent block rate. */
export async function blockHoursAgo(env: Env, hours: number): Promise<string> {
  const latest = await rpc<{ number: string; timestamp: string }>(env, "eth_getBlockByNumber", ["latest", false]);
  const n = Number(BigInt(latest.number));
  const span = Math.min(n - 1, 200_000);
  const past = await rpc<{ timestamp: string }>(env, "eth_getBlockByNumber", [`0x${(n - span).toString(16)}`, false]);
  const perBlock = Math.max(0.05, (Number(BigInt(latest.timestamp)) - Number(BigInt(past.timestamp))) / span);
  const back = Math.round((hours * 3600) / perBlock);
  return `0x${Math.max(1, n - back).toString(16)}`;
}

/** balanceOf(holder) on `token` at a block ("latest" or a hex number). Null when the read fails. */
export async function balanceAt(env: Env, token: string, holder: string, block: string): Promise<bigint | null> {
  const data = `0x70a08231${holder.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
  try {
    const r = await rpc<string>(env, "eth_call", [{ to: token.toLowerCase(), data }, block]);
    return r && r !== "0x" ? BigInt(r) : 0n;
  } catch (e) {
    // before the token existed, the call reverts: no balance then
    return /execution reverted|revert/i.test((e as Error).message) ? 0n : null;
  }
}

/**
 * A burn of `token` in one transaction: who sent it, how much went to the burn addresses (0x…dEaD and the
 * zero address) from that sender, and when (block time, seconds). Null when the transaction isn't found.
 */
export async function burnReceipt(env: Env, hash: string, token: string): Promise<{ success: boolean; from: string; burned: bigint; time: number } | null> {
  const receipt = await rpc<{ status?: string; from?: string; blockNumber?: string; logs?: { address: string; topics: string[]; data: string }[] } | null>(env, "eth_getTransactionReceipt", [hash]);
  if (!receipt || !receipt.from || !receipt.blockNumber) return null;
  const from = receipt.from.toLowerCase();
  const t = token.toLowerCase();
  let burned = 0n;
  for (const log of receipt.logs ?? []) {
    if (log.address.toLowerCase() !== t || log.topics[0] !== TRANSFER || log.topics.length !== 3) continue;
    const src = `0x${log.topics[1].slice(26)}`.toLowerCase();
    const dst = `0x${log.topics[2].slice(26)}`.toLowerCase();
    if (src === from && (dst === DEAD || dst === ZERO)) burned += big(log.data);
  }
  const block = await rpc<{ timestamp?: string } | null>(env, "eth_getBlockByNumber", [receipt.blockNumber, false]);
  return { success: receipt.status === "0x1", from, burned, time: block?.timestamp ? Number(big(block.timestamp)) : 0 };
}

/**
 * Every transfer of a token on Robinhood Chain, oldest first (from Alchemy): for the holder snapshot and the linked
 * holders check. Null without an Alchemy key, or when the history is longer than `maxPages` × 1000 transfers.
 */
export async function tokenTransfers(env: Env, token: string, maxPages = 6): Promise<{ from: string; to: string; value: bigint; block: number }[] | null> {
  if (!alchemyUrl(env)) return null;
  const a = token.toLowerCase();
  const out: { from: string; to: string; value: bigint; block: number }[] = [];
  let pageKey: string | undefined;
  let pages = 0;
  do {
    const r = await rpc<TransferPage & { transfers?: { blockNum?: string }[] }>(env, "alchemy_getAssetTransfers", [
      { fromBlock: "0x0", toBlock: "latest", contractAddresses: [a], category: ["erc20"], excludeZeroValue: true, maxCount: "0x3e8", order: "asc", ...(pageKey ? { pageKey } : {}) },
    ]);
    for (const x of (r.transfers ?? []) as { from: string; to: string; blockNum?: string; rawContract?: { value?: string | null } }[]) {
      const v = big(x.rawContract?.value ?? "0x0");
      if (v > 0n) out.push({ from: x.from.toLowerCase(), to: x.to.toLowerCase(), value: v, block: Number(big(x.blockNum ?? "0x0")) });
    }
    pageKey = r.pageKey;
    if (++pages >= maxPages && pageKey) return null;
  } while (pageKey);
  return out;
}

/** Balances and each holder's first incoming transfer, replayed from a token's transfers (biggest first; burns left out). */
export function replayTransfers(list: { from: string; to: string; value: bigint; block: number }[]) {
  const bal = new Map<string, bigint>();
  const first = new Map<string, { block: number; from: string }>();
  for (const x of list) {
    if (x.from !== ZERO) bal.set(x.from, (bal.get(x.from) ?? 0n) - x.value);
    bal.set(x.to, (bal.get(x.to) ?? 0n) + x.value);
    if (!first.has(x.to)) first.set(x.to, { block: x.block, from: x.from });
  }
  return [...bal]
    .filter(([k, v]) => v > 0n && k !== ZERO && k !== DEAD)
    .sort((x, y) => (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0))
    .map(([address, balance]) => ({ address, balance, first: first.get(address) ?? null }));
}

export const rhCode = (env: Env, a: string) => rpc<string>(env, "eth_getCode", [a, "latest"]).catch(() => "0x");
