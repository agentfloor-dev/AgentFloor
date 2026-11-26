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

const rpcUrl = (env: Env) => env.RH_RPC_URL || CHAIN.rpc;
const explorerUrl = (env: Env) => env.RH_EXPLORER_URL || CHAIN.explorer;

async function rpc<T = string>(env: Env, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpcUrl(env), {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const data = (await res.json()) as { result?: T; error?: { message?: string } };
  if (data.error) throw new Error(`RPC: ${data.error.message ?? "error"}`);
  return data.result as T;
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

const call = (env: Env, to: string, data: string) => rpc<string>(env, "eth_call", [{ to, data }, "latest"]).catch(() => "0x");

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
  if (supply === "0x" && symbol === "0x") return null;
  const meta: TokenMeta = { address: a, name: decodeString(name), symbol: decodeString(symbol), decimals: Number(big(decimals)) || 18, totalSupply: big(supply) };
  if (metaCache.size > 500) metaCache.clear();
  metaCache.set(a, meta);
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
    }
  }
  return out;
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
  const owner = ownerHex !== "0x" && strip(ownerHex).length >= 40 ? `0x${strip(ownerHex).slice(-40)}` : null;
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
    block: `<chain_data network="${CHAIN.name} (chain id ${CHAIN.id})" read_at="${new Date().toISOString()}" sources="Robinhood Chain RPC; DexScreener; Blockscout when available">\n${json}\n</chain_data>`,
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
  if (address) out.token = await inspectToken(env, address).catch((e: Error) => e.message);
  return out;
}
