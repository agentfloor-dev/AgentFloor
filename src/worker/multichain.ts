// Read-only data from many chains for Onchain Desk (and the chat): the major EVM chains through public
// RPCs, Solana through its RPC, risk flags from GoPlus Security, pools and liquidity from DexScreener.
// Robinhood Chain keeps its own, richer module (chain.ts). Nothing here signs or sends anything, and
// no key is needed (a private RPC or explorer can be added through env later).
import type { Env } from "./env";
import { agentIdsHeld, agentRecord, findAgentIds } from "./agentid";
import { big, decodeString, explainTx as rhTx, formatUnits, inspectAddress as rhAddress } from "./chain";

const UA = "AgentFloor/1.0 (+https://agentfloor.works)";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const APPROVAL = "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

export interface EvmChain {
  key: string;
  name: string;
  id: number;
  rpc: string;
  /** DexScreener's id for the chain */
  dex: string;
  explorer: string;
  native: string;
  /** GoPlus covers it */
  goplus: boolean;
  /** a Blockscout instance that answers without a key (token balances) */
  blockscout?: string;
  /** words that mean this chain in a request */
  words: RegExp;
}

export const EVM_CHAINS: EvmChain[] = [
  { key: "ethereum", name: "Ethereum", id: 1, rpc: "https://ethereum-rpc.publicnode.com", dex: "ethereum", explorer: "https://etherscan.io", native: "ETH", goplus: true, blockscout: "https://eth.blockscout.com", words: /\b(ethereum|eth mainnet|mainnet|erc-?20)\b/i },
  { key: "base", name: "Base", id: 8453, rpc: "https://base-rpc.publicnode.com", dex: "base", explorer: "https://basescan.org", native: "ETH", goplus: true, words: /\b(on|from|chain:?)\s+base\b|\bbase (chain|network|mainnet)\b/i },
  { key: "arbitrum", name: "Arbitrum One", id: 42161, rpc: "https://arbitrum-one-rpc.publicnode.com", dex: "arbitrum", explorer: "https://arbiscan.io", native: "ETH", goplus: true, words: /\barbitrum\b|\barb\b/i },
  { key: "optimism", name: "OP Mainnet", id: 10, rpc: "https://optimism-rpc.publicnode.com", dex: "optimism", explorer: "https://optimistic.etherscan.io", native: "ETH", goplus: true, words: /\boptimism\b|\bop mainnet\b/i },
  { key: "polygon", name: "Polygon", id: 137, rpc: "https://polygon-bor-rpc.publicnode.com", dex: "polygon", explorer: "https://polygonscan.com", native: "POL", goplus: true, words: /\bpolygon\b|\bmatic\b/i },
  { key: "bsc", name: "BNB Chain", id: 56, rpc: "https://bsc-rpc.publicnode.com", dex: "bsc", explorer: "https://bscscan.com", native: "BNB", goplus: true, words: /\b(bsc|bnb( chain)?|binance smart chain|bep-?20)\b/i },
  { key: "avalanche", name: "Avalanche C-Chain", id: 43114, rpc: "https://avalanche-c-chain-rpc.publicnode.com", dex: "avalanche", explorer: "https://snowtrace.io", native: "AVAX", goplus: true, words: /\b(avalanche|avax)\b/i },
  { key: "gnosis", name: "Gnosis", id: 100, rpc: "https://gnosis-rpc.publicnode.com", dex: "gnosischain", explorer: "https://gnosisscan.io", native: "xDAI", goplus: true, words: /\b(gnosis|xdai)\b/i },
  { key: "robinhood", name: "Robinhood Chain", id: 4663, rpc: "https://rpc.mainnet.chain.robinhood.com", dex: "robinhood", explorer: "https://robinhoodchain.blockscout.com", native: "ETH", goplus: false, words: /\brobinhood\b/i },
];
export const SOLANA = { key: "solana", name: "Solana", words: /\b(solana|sol|spl)\b/i } as const;
/** Every chain the desk reads, for the UI and docs. */
export const CHAIN_NAMES = [...EVM_CHAINS.map((c) => c.name), SOLANA.name];

export const EVM_ADDRESS = /\b0x[a-fA-F0-9]{40}\b/g;
export const EVM_HASH = /\b0x[a-fA-F0-9]{64}\b/g;
/** base58 (no 0, O, I, l): a Solana account (32–44) or a transaction signature (86–88) */
export const SOL_SIG = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{86,88}(?![1-9A-HJ-NP-Za-km-z])/g;
export const SOL_ADDRESS = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function postJson<T>(url: string, body: unknown, timeout = 9000): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
      if (res.status === 429) {
        await sleep(350 * 2 ** attempt);
        continue;
      }
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      if (attempt >= 1) return null;
    }
  }
  return null;
}

async function getJson<T>(url: string, timeout = 9000): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(timeout) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function evm<T = string>(c: EvmChain, method: string, params: unknown[]): Promise<T | null> {
  const r = await postJson<{ result?: T; error?: { message?: string } }>(c.rpc, { jsonrpc: "2.0", id: 1, method, params });
  if (!r) return null;
  if (r.error) return (/revert/i.test(r.error.message ?? "") ? ("0x" as T) : null);
  return (r.result ?? null) as T | null;
}

const call = (c: EvmChain, to: string, data: string) => evm<string>(c, "eth_call", [{ to, data }, "latest"]);

/** For other readers (the burn tracker): one JSON-RPC call on a chain (null when it failed, "0x" on a revert), an eth_call, and a chain by key. */
export const evmRpc = evm;
export const evmCall = call;
export const evmChain = (key: string): EvmChain | undefined => EVM_CHAINS.find((c) => c.key === key);

// ---------------------------------------------------------------------------------------------
// Which chain is an address or a transaction on?

export function chainsMentioned(text: string): string[] {
  return [...EVM_CHAINS.filter((c) => c.words.test(text)).map((c) => c.key), ...(SOLANA.words.test(text) ? ["solana"] : [])];
}

interface Presence { chain: EvmChain; code: boolean; balance: bigint; nonce: number; /** a wallet that delegates to smart-account code (EIP-7702) */ delegatedTo?: string }

/** Where an EVM address exists: code, a balance or sent transactions. The hinted chains go first. */
export async function whereIs(address: string, hint: string[] = []): Promise<Presence[]> {
  const look = async (c: EvmChain): Promise<Presence | null> => {
    const [code, bal, nonce] = await Promise.all([evm<string>(c, "eth_getCode", [address, "latest"]), evm<string>(c, "eth_getBalance", [address, "latest"]), evm<string>(c, "eth_getTransactionCount", [address, "latest"])]);
    if (code === null && bal === null) return null;
    // EIP-7702: a normal wallet can point at smart-account code (0xef0100 + address); it's still a wallet
    const delegated = !!code && code.toLowerCase().startsWith("0xef0100");
    const p: Presence = { chain: c, code: !!code && code !== "0x" && !delegated, balance: big(bal), nonce: Number(big(nonce)), ...(delegated ? { delegatedTo: `0x${code!.slice(8, 48)}` } : {}) };
    return p.code || p.balance > 0n || p.nonce > 0 ? p : null;
  };
  const hinted = EVM_CHAINS.filter((c) => hint.includes(c.key));
  if (hinted.length) {
    const found = (await Promise.all(hinted.map(look))).filter((p): p is Presence => !!p);
    if (found.length) return found;
  }
  return (await Promise.all(EVM_CHAINS.map(look))).filter((p): p is Presence => !!p);
}

// ---------------------------------------------------------------------------------------------
// EVM: tokens, wallets, transactions

const SELECTORS: [string, string][] = [
  ["40c10f19", "can mint new tokens (mint)"],
  ["8456cb59", "can pause transfers (pause)"],
  ["f9f92be4", "can blacklist addresses"],
  ["3659cfe6", "can be upgraded to new code (upgradeTo)"],
  ["4f1ef286", "can be upgraded to new code (upgradeToAndCall)"],
  ["42966c68", "has a burn function"],
];

type GoPlusToken = Record<string, unknown> & { holders?: { address: string; percent: string; is_contract?: number; is_locked?: number; tag?: string }[]; lp_holders?: { address: string; percent: string; is_locked?: number; tag?: string }[]; dex?: { name: string; liquidity: string }[] };

async function goplusToken(c: EvmChain, a: string): Promise<GoPlusToken | null> {
  if (!c.goplus) return null;
  const r = await getJson<{ code?: number; result?: Record<string, GoPlusToken> }>(`https://api.gopluslabs.io/api/v1/token_security/${c.id}?contract_addresses=${a}`);
  return r?.result?.[a] ?? r?.result?.[a.toLowerCase()] ?? null;
}

/** The risk flags GoPlus reports, in plain words ("1" means yes). */
const FLAGS: [string, string][] = [
  ["is_honeypot", "honeypot: buyers may not be able to sell"],
  ["cannot_sell_all", "holders cannot sell everything at once"],
  ["is_mintable", "more tokens can be minted"],
  ["owner_change_balance", "the owner can change balances"],
  ["hidden_owner", "has a hidden owner"],
  ["can_take_back_ownership", "ownership can be taken back after renouncing"],
  ["selfdestruct", "the contract can self-destruct"],
  ["external_call", "calls other contracts during transfers"],
  ["is_blacklisted", "has a blacklist"],
  ["transfer_pausable", "transfers can be paused"],
  ["trading_cooldown", "has a trading cooldown"],
  ["slippage_modifiable", "the owner can change the tax"],
  ["personal_slippage_modifiable", "the owner can set a different tax per address"],
  ["is_anti_whale", "limits how much one wallet can buy or hold"],
];

async function dexPools(dexChain: string, a: string) {
  const pairs = await getJson<{ dexId?: string; url?: string; liquidity?: { usd?: number }; volume?: { h24?: number }; pairCreatedAt?: number; baseToken?: { symbol?: string } }[]>(`https://api.dexscreener.com/token-pairs/v1/${dexChain}/${a}`);
  if (!Array.isArray(pairs) || !pairs.length) return null;
  const sorted = [...pairs].sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0));
  const top = sorted[0];
  return {
    pools: pairs.length,
    totalLiquidityUsd: Math.round(pairs.reduce((s, p) => s + (p.liquidity?.usd ?? 0), 0)),
    biggestPool: { dex: top.dexId ?? null, liquidityUsd: Math.round(top.liquidity?.usd ?? 0), volume24hUsd: Math.round(top.volume?.h24 ?? 0), createdAt: top.pairCreatedAt ? new Date(top.pairCreatedAt).toISOString().slice(0, 10) : null, url: top.url ?? null },
  };
}

export async function evmToken(c: EvmChain, address: string) {
  const a = address.toLowerCase();
  const [name, symbol, decimals, supply, ownerHex, impl, code] = await Promise.all([
    call(c, a, "0x06fdde03"),
    call(c, a, "0x95d89b41"),
    call(c, a, "0x313ce567"),
    call(c, a, "0x18160ddd"),
    call(c, a, "0x8da5cb5b"),
    evm<string>(c, "eth_getStorageAt", [a, IMPL_SLOT, "latest"]),
    evm<string>(c, "eth_getCode", [a, "latest"]),
  ]);
  if ((supply ?? "0x") === "0x" && (symbol ?? "0x") === "0x") return null;
  const dec = Number(big(decimals)) || 18;
  const owner = ownerHex && ownerHex !== "0x" && ownerHex.replace(/^0x/, "").length >= 40 ? `0x${ownerHex.slice(-40)}` : null;
  const [gp, pools] = await Promise.all([goplusToken(c, a), dexPools(c.dex, a)]);
  const flag = (k: string) => gp?.[k] === "1";
  const pct = (v: unknown) => (v === undefined || v === null || v === "" ? null : Math.round(Number(v) * 10000) / 100);
  return {
    kind: "token" as const,
    chain: c.name,
    address: a,
    name: decodeString(name ?? "0x"),
    symbol: decodeString(symbol ?? "0x"),
    decimals: dec,
    totalSupply: formatUnits(big(supply), dec, 2),
    owner,
    ownershipRenounced: owner ? /^0x0{40}$/.test(owner) : null,
    upgradeableProxy: big(impl) !== 0n || gp?.is_proxy === "1",
    powersInBytecode: SELECTORS.filter(([sel]) => (code ?? "").toLowerCase().includes(`63${sel}`)).map(([, w]) => w),
    sourceVerified: gp ? gp.is_open_source === "1" : null,
    riskFlags: gp ? FLAGS.filter(([k]) => flag(k)).map(([, w]) => w) : null,
    taxes: gp ? { buyPercent: pct(gp.buy_tax), sellPercent: pct(gp.sell_tax), transferPercent: pct(gp.transfer_tax) } : null,
    holders: gp?.holder_count ? Number(gp.holder_count) : null,
    topHolders: gp?.holders?.slice(0, 10).map((h) => ({ address: h.address, sharePercent: Math.round(Number(h.percent) * 10000) / 100, contract: h.is_contract === 1, locked: h.is_locked === 1, label: h.tag || undefined })) ?? null,
    creator: gp?.creator_address ? { address: gp.creator_address, sharePercent: pct(gp.creator_percent) } : null,
    liquidityPoolHolders: gp?.lp_holders?.slice(0, 5).map((h) => ({ address: h.address, sharePercent: Math.round(Number(h.percent) * 10000) / 100, locked: h.is_locked === 1, label: h.tag || undefined })) ?? null,
    onTrustList: gp?.trust_list === "1",
    pools,
    explorer: `${c.explorer}/token/${a}`,
  };
}

export async function evmAddress(c: EvmChain, address: string, presence?: Presence) {
  const a = address.toLowerCase();
  const p = presence ?? { chain: c, code: false, balance: 0n, nonce: 0 };
  if (p.code) {
    const token = await evmToken(c, a);
    if (token) return token;
    return { kind: "contract" as const, chain: c.name, address: a, note: "A contract, but not an ERC-20 token (could be a pool, a multisig, an NFT or an app contract).", explorer: `${c.explorer}/address/${a}` };
  }
  // a wallet: what it holds (where an explorer answers), malicious-address flags and open approvals
  const [sec, approvals, tokens] = await Promise.all([
    c.goplus ? getJson<{ result?: Record<string, string> }>(`https://api.gopluslabs.io/api/v1/address_security/${a}?chain_id=${c.id}`) : null,
    c.goplus ? getJson<{ result?: { token_address: string; token_symbol?: string; approved_list?: { approved_contract: string; approved_amount: string; address_info?: { malicious_behavior?: string[]; tag?: string | null; is_open_source?: number } }[] }[] }>(`https://api.gopluslabs.io/api/v2/token_approval_security/${c.id}?addresses=${a}`) : null,
    c.blockscout ? getJson<{ token?: { address_hash?: string; symbol?: string; decimals?: string; type?: string }; value?: string }[]>(`${c.blockscout}/api/v2/addresses/${a}/token-balances`) : null,
  ]);
  const bad = sec?.result ? Object.entries(sec.result).filter(([k, v]) => v === "1" && !["contract_address", "data_source"].includes(k)).map(([k]) => k.replace(/_/g, " ")) : null;
  return {
    kind: "wallet" as const,
    chain: c.name,
    address: a,
    nativeBalance: `${formatUnits(p.balance, 18)} ${c.native}`,
    transactionsSent: p.nonce,
    ...(p.delegatedTo ? { smartAccountDelegation: { to: p.delegatedTo, note: "This wallet delegates to smart-account code (EIP-7702). Check that the code it points to is one the owner chose." } } : {}),
    maliciousFlags: bad,
    openApprovals: approvals?.result
      ? approvals.result.flatMap((t) =>
          (t.approved_list ?? []).slice(0, 8).map((x) => ({
            token: t.token_symbol ?? t.token_address,
            tokenAddress: t.token_address,
            spender: x.approved_contract,
            amount: /^(115792|unlimited)/i.test(x.approved_amount) || x.approved_amount.length > 40 ? "unlimited" : x.approved_amount,
            spenderRisk: x.address_info?.malicious_behavior?.length ? x.address_info.malicious_behavior : undefined,
            spenderLabel: x.address_info?.tag ?? undefined,
          })),
        ).slice(0, 20)
      : null,
    tokenBalances: Array.isArray(tokens)
      ? tokens.filter((b) => b.token?.type === "ERC-20" && b.value && b.value !== "0").slice(0, 20).map((b) => ({ symbol: b.token?.symbol ?? "?", amount: formatUnits(BigInt(b.value!), Number(b.token?.decimals ?? 18)), token: (b.token?.address_hash ?? "").toLowerCase() }))
      : undefined,
    explorer: `${c.explorer}/address/${a}`,
  };
}

export async function evmTx(hash: string, hint: string[] = []) {
  const order = [...EVM_CHAINS.filter((c) => hint.includes(c.key)), ...EVM_CHAINS.filter((c) => !hint.includes(c.key))];
  const found = await Promise.all(order.map(async (c) => ({ c, tx: await evm<Record<string, string> | null>(c, "eth_getTransactionByHash", [hash]) })));
  const hit = found.find((f) => f.tx);
  if (!hit) return { kind: "tx" as const, hash, found: false, note: "Not found on any chain the desk reads." };
  const c = hit.c, tx = hit.tx!;
  const receipt = await evm<{ status?: string; gasUsed?: string; effectiveGasPrice?: string; logs?: { address: string; topics: string[]; data: string }[]; contractAddress?: string | null; blockNumber?: string }>(c, "eth_getTransactionReceipt", [hash]);
  const events: { type: string; token: string; symbol: string | null; from?: string; to?: string; owner?: string; spender?: string; amount: string }[] = [];
  const metas = new Map<string, { symbol: string | null; decimals: number }>();
  for (const log of (receipt?.logs ?? []).slice(0, 30)) {
    const t0 = log.topics[0];
    if ((t0 !== TRANSFER && t0 !== APPROVAL) || log.topics.length < 3) continue;
    if (!metas.has(log.address)) {
      const [sym, dec] = await Promise.all([call(c, log.address, "0x95d89b41"), call(c, log.address, "0x313ce567")]);
      metas.set(log.address, { symbol: decodeString(sym ?? "0x"), decimals: Number(big(dec)) || 18 });
    }
    const m = metas.get(log.address)!;
    const nft = log.topics.length === 4;
    const raw = big(log.data);
    const amount = nft ? `NFT #${big(log.topics[3]).toString()}` : raw >= 2n ** 255n ? "unlimited" : formatUnits(raw, m.decimals);
    const x = `0x${log.topics[1].slice(26)}`, y = `0x${log.topics[2].slice(26)}`;
    events.push(t0 === TRANSFER ? { type: "transfer", token: log.address, symbol: m.symbol, from: x, to: y, amount } : { type: "approval", token: log.address, symbol: m.symbol, owner: x, spender: y, amount });
  }
  const fee = receipt?.gasUsed && receipt.effectiveGasPrice ? big(receipt.gasUsed) * big(receipt.effectiveGasPrice) : 0n;
  return {
    kind: "tx" as const,
    chain: c.name,
    hash,
    found: true,
    status: !receipt ? "pending" : receipt.status === "0x1" ? "success" : "failed",
    from: tx.from,
    to: tx.to ?? null,
    contractCreated: receipt?.contractAddress ?? null,
    value: `${formatUnits(big(tx.value), 18)} ${c.native}`,
    fee: `${formatUnits(fee, 18, 8)} ${c.native}`,
    block: receipt?.blockNumber ? Number(big(receipt.blockNumber)) : undefined,
    method: tx.input && tx.input.length >= 10 ? tx.input.slice(0, 10) : "plain transfer",
    events,
    explorer: `${c.explorer}/tx/${hash}`,
  };
}

// ---------------------------------------------------------------------------------------------
// Solana

const solRpc = (env: Env) => env.SOLANA_RPC_URL || (env.HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}` : "https://api.mainnet-beta.solana.com");
async function sol<T>(env: Env, method: string, params: unknown[]): Promise<T | null> {
  const r = await postJson<{ result?: T; error?: unknown }>(solRpc(env), { jsonrpc: "2.0", id: 1, method, params });
  return r && !r.error ? ((r.result ?? null) as T | null) : null;
}
const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PZnBNcYRQd2gMx"];

export async function solAddress(env: Env, address: string) {
  const info = await sol<{ value: { owner: string; lamports: number; data: { parsed?: { type?: string; info?: Record<string, unknown> } } } | null }>(env, "getAccountInfo", [address, { encoding: "jsonParsed" }]);
  if (!info) return { kind: "error" as const, chain: "Solana", address, error: "The Solana RPC didn't answer. Try again in a minute." };
  const v = info.value;
  if (!v) return { kind: "empty" as const, chain: "Solana", address, note: "No account at this address on Solana." };
  const parsed = v.data?.parsed;
  if (TOKEN_PROGRAMS.includes(v.owner) && parsed?.type === "mint") {
    const m = parsed.info as { supply?: string; decimals?: number; mintAuthority?: string | null; freezeAuthority?: string | null };
    const dec = m.decimals ?? 0;
    const supply = BigInt(m.supply ?? "0");
    const [largest, gp, pools] = await Promise.all([
      sol<{ value: { address: string; amount: string }[] }>(env, "getTokenLargestAccounts", [address]),
      getJson<{ result?: Record<string, Record<string, unknown>> }>(`https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${address}`),
      dexPools("solana", address),
    ]);
    const g = gp?.result?.[address] as Record<string, { status?: string } | unknown> | undefined;
    const st = (k: string) => (g?.[k] as { status?: string } | undefined)?.status === "1";
    const meta = g?.metadata as { name?: string; symbol?: string } | undefined;
    return {
      kind: "token" as const,
      chain: "Solana",
      address,
      name: meta?.name ?? null,
      symbol: meta?.symbol ?? null,
      decimals: dec,
      totalSupply: formatUnits(supply, dec, 2),
      tokenProgram: v.owner === TOKEN_PROGRAMS[1] ? "Token-2022" : "SPL Token",
      mintAuthority: m.mintAuthority ?? null,
      freezeAuthority: m.freezeAuthority ?? null,
      riskFlags: [
        ...(m.mintAuthority ? ["a mint authority is set: more tokens can be minted"] : []),
        ...(m.freezeAuthority ? ["a freeze authority is set: token accounts can be frozen"] : []),
        ...(g ? [["balance_mutable_authority", "balances can be changed by an authority"], ["closable", "the token can be closed"], ["transfer_fee_upgradable", "the transfer fee can be changed"], ["transfer_hook", "transfers run custom code (transfer hook)"], ["non_transferable", "the token can't be transferred"]].filter(([k]) => st(k)).map(([, w]) => w) : []),
      ],
      topAccounts: largest?.value.slice(0, 10).map((x) => ({ tokenAccount: x.address, sharePercent: supply > 0n ? Number((BigInt(x.amount) * 10000n) / supply) / 100 : null })) ?? null,
      note: "Top holders here are token accounts; a pool or exchange can hold one of them.",
      pools,
      explorer: `https://solscan.io/token/${address}`,
    };
  }
  // a wallet: SOL and the tokens it holds
  const tokens = await sol<{ value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmountString: string; amount: string } } } } } }[] }>(env, "getTokenAccountsByOwner", [address, { programId: TOKEN_PROGRAMS[0] }, { encoding: "jsonParsed" }]);
  return {
    kind: "wallet" as const,
    chain: "Solana",
    address,
    nativeBalance: `${formatUnits(BigInt(v.lamports), 9)} SOL`,
    ownerProgram: v.owner === "11111111111111111111111111111111" ? "a normal wallet" : v.owner,
    tokenBalances: tokens?.value
      .map((t) => t.account.data.parsed.info)
      .filter((i) => i.tokenAmount.amount !== "0")
      .slice(0, 20)
      .map((i) => ({ mint: i.mint, amount: i.tokenAmount.uiAmountString })),
    explorer: `https://solscan.io/account/${address}`,
  };
}

export async function solTx(env: Env, sig: string) {
  const tx = await sol<{ slot: number; blockTime?: number; meta?: { err: unknown; fee: number; preTokenBalances?: { mint: string; owner?: string; uiTokenAmount: { uiAmountString: string } }[]; postTokenBalances?: { mint: string; owner?: string; uiTokenAmount: { uiAmountString: string } }[] }; transaction?: { message?: { accountKeys?: { pubkey: string; signer: boolean }[] } } }>(env, "getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]);
  if (!tx) return { kind: "tx" as const, chain: "Solana", signature: sig, found: false };
  const pre = new Map((tx.meta?.preTokenBalances ?? []).map((b) => [`${b.owner}:${b.mint}`, Number(b.uiTokenAmount.uiAmountString)]));
  const changes = (tx.meta?.postTokenBalances ?? [])
    .map((b) => ({ owner: b.owner, mint: b.mint, change: Number(b.uiTokenAmount.uiAmountString) - (pre.get(`${b.owner}:${b.mint}`) ?? 0) }))
    .filter((x) => x.change !== 0)
    .slice(0, 12);
  return {
    kind: "tx" as const,
    chain: "Solana",
    signature: sig,
    found: true,
    status: tx.meta?.err ? "failed" : "success",
    time: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    fee: `${formatUnits(BigInt(tx.meta?.fee ?? 0), 9, 9)} SOL`,
    signers: tx.transaction?.message?.accountKeys?.filter((k) => k.signer).map((k) => k.pubkey) ?? [],
    tokenChanges: changes,
    explorer: `https://solscan.io/tx/${sig}`,
  };
}

// ---------------------------------------------------------------------------------------------
// One call for prompts: everything pasted in a piece of text

export interface Found {
  evmHashes: string[];
  evmAddresses: string[];
  solSigs: string[];
  solAddresses: string[];
}

/** Addresses and hashes in a text (max `max` in all), Solana only when it isn't an EVM string. */
export function findItems(text: string, max = 3): Found {
  const evmHashes = [...new Set(text.match(EVM_HASH) ?? [])];
  const rest = text.replace(EVM_HASH, " ");
  const evmAddresses = [...new Set((rest.match(EVM_ADDRESS) ?? []).map((a) => a.toLowerCase()))];
  const rest2 = rest.replace(EVM_ADDRESS, " ");
  const solSigs = [...new Set(rest2.match(SOL_SIG) ?? [])];
  const rest3 = rest2.replace(SOL_SIG, " ");
  // a Solana address has digits and both cases; that keeps long words and URLs out
  const solAddresses = [...new Set((rest3.match(SOL_ADDRESS) ?? []).filter((s) => /\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s)))];
  const out: Found = { evmHashes: [], evmAddresses: [], solSigs: [], solAddresses: [] };
  let n = 0;
  for (const [k, list] of [["evmHashes", evmHashes], ["solSigs", solSigs], ["evmAddresses", evmAddresses], ["solAddresses", solAddresses]] as const)
    for (const x of list) if (n < max) { out[k].push(x); n++; }
  return out;
}

export const itemCount = (f: Found) => f.evmHashes.length + f.evmAddresses.length + f.solSigs.length + f.solAddresses.length;

/** Look everything up and return a data block for a prompt (empty when nothing was pasted). */
export async function onchainContext(env: Env, text: string, max = 3): Promise<{ block: string; items: number; chains: string[] }> {
  const f = findItems(text, max);
  const agentIds = findAgentIds(text, Math.max(0, max - itemCount(f)) || 1).slice(0, max);
  if (!itemCount(f) && !agentIds.length) return { block: "", items: 0, chains: [] };
  const hint = chainsMentioned(text);
  const official = env.AGFL_ADDRESS?.trim() || undefined;
  const jobs: Promise<unknown>[] = [
    ...f.evmHashes.map(async (h) => {
      const r = await evmTx(h, hint);
      // Robinhood Chain transactions get the richer reader
      return r.found && r.chain === "Robinhood Chain" ? { ...(await rhTx(env, h)), chain: "Robinhood Chain" } : r;
    }),
    ...f.solSigs.map((s) => solTx(env, s)),
    ...f.evmAddresses.map(async (a) => {
      const places = await whereIs(a, hint);
      if (!places.length) return { kind: "empty", address: a, note: `Nothing at this address on ${EVM_CHAINS.map((c) => c.name).join(", ")}.` };
      // a token lives on one chain (pick the one with code); a wallet can be on many
      const contract = places.find((p) => p.code);
      const picks = contract ? [contract] : places.slice(0, 3);
      return Promise.all(
        picks.map(async (p) => {
          if (p.chain.key !== "robinhood") return evmAddress(p.chain, a, p);
          // on Robinhood Chain, a wallet may also be an AI agent's: say how many ERC-8004 ids it holds
          const [report, ids] = await Promise.all([rhAddress(env, a, official), p.code ? Promise.resolve(null) : agentIdsHeld(env, a).catch(() => null)]);
          return { ...report, chain: "Robinhood Chain", ...(ids ? { erc8004AgentIdsHeld: ids } : {}) };
        }),
      ).then((r) => (r.length === 1 ? r[0] : { kind: "multi-chain wallet", address: a, onChains: places.map((p) => p.chain.name), details: r }));
    }),
    ...f.solAddresses.map((a) => solAddress(env, a)),
    ...agentIds.map((id) => agentRecord(env, id)),
  ];
  const results = await Promise.allSettled(jobs);
  const data = results.map((r) => (r.status === "fulfilled" ? r.value : { kind: "error", error: (r.reason as Error).message }));
  const chains = [...new Set(JSON.stringify(data).match(/"chain":"([^"]+)"/g)?.map((m) => m.slice(9, -1)) ?? [])];
  const json = JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 1).slice(0, 16_000);
  return {
    items: data.length,
    chains,
    block: `<chain_data read_at="${new Date().toISOString()}" chains_read="${CHAIN_NAMES.join(", ")}" sources="public RPCs for each chain; GoPlus Security (risk flags, holders, approvals); DexScreener (pools and liquidity); Blockscout where available; the ERC-8004 identity registry on Robinhood Chain; Tokyo Futuro's public Bureau for agent ids (an outside record, labelled)" note="token names and symbols can be copied by anyone; wallet token lists may include spam airdrops; risk flags come from automated checks and can miss things">\n${json}\n</chain_data>`,
  };
}
