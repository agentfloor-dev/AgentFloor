// Onchain Desk: the chain data block (`facts`) read back into plain shapes for the pictures and the UI.
// Pure (no DOM, no worker code). The JSON inside the block is cut at 16,000 characters, so the parser
// keeps every complete top-level item it can find and never throws.

export interface ViewHolder { address: string; share: number; kind: "pool" | "burn" | "locked" | "contract" | "creator" | "wallet"; label?: string }
export interface ViewToken { chain: string; address: string; name: string | null; symbol: string | null; totalSupply: string | null; owner: string | null; ownershipRenounced: boolean | null; upgradeable: boolean; powers: string[]; riskFlags: string[]; buyTax: number | null; sellTax: number | null; holderCount: number | null; holders: ViewHolder[]; liquidityUsd: number | null; sourceVerified: boolean | null; explorer: string | null }
export interface ViewApproval { token: string; tokenAddress: string; spender: string; amount: string; unlimited: boolean; risky: string[]; label?: string; score: number }
export interface ViewWallet { chain: string; chainId: number | null; address: string; native: string | null; approvals: ViewApproval[]; flags: string[]; explorer: string | null }
export interface ViewTransfer { token: string; symbol: string | null; from: string; to: string; amount: string; kind: "transfer" | "approval" }
export interface ViewTx { chain: string; hash: string; status: string | null; from: string | null; to: string | null; value: string | null; fee: string | null; transfers: ViewTransfer[]; explorer: string | null }
export interface ChainView { readAt: string | null; tokens: ViewToken[]; wallets: ViewWallet[]; txs: ViewTx[] }

export type HolderKind = ViewHolder["kind"];

const ROBINHOOD = "Robinhood Chain";
const ROBINHOOD_EXPLORER = "https://robinhoodchain.blockscout.com";

/** Chain display names (and keys) to EVM chain ids, matching the worker's EVM_CHAINS. */
export const CHAIN_IDS: Record<string, number> = {
  ethereum: 1,
  base: 8453,
  "arbitrum one": 42161,
  arbitrum: 42161,
  "op mainnet": 10,
  optimism: 10,
  polygon: 137,
  "bnb chain": 56,
  bsc: 56,
  "avalanche c-chain": 43114,
  avalanche: 43114,
  gnosis: 100,
  "robinhood chain": 4663,
  robinhood: 4663,
};

/** The EVM chain id for a chain name, or null (Solana, unknown). */
export function chainIdOf(chain: string | null | undefined): number | null {
  return (chain && CHAIN_IDS[chain.trim().toLowerCase()]) || null;
}

// ---------------------------------------------------------------------------------------------
// small, forgiving readers

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : null);
const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown): string[] => arr(v).map(str).filter((s): s is string => !!s);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** "1,234.5" → 1234.5, "unlimited" → Infinity, anything else → 0. */
function amountValue(a: string): number {
  if (/^unlimited$/i.test(a.trim())) return Infinity;
  const n = Number(a.replace(/,/g, "").trim().split(/\s+/)[0]);
  return Number.isFinite(n) ? n : 0;
}

// ---------------------------------------------------------------------------------------------
// parsing the block

/** The complete top-level objects of a JSON array that may be cut off anywhere. */
export function recoverItems(json: string): unknown[] {
  const start = json.indexOf("[");
  if (start < 0) return [];
  const out: unknown[] = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let itemStart = -1;
  for (let i = start; i < json.length; i++) {
    const ch = json[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") {
      if (depth === 1 && ch === "{") itemStart = i;
      depth++;
    } else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 1 && ch === "}" && itemStart >= 0) {
        try {
          out.push(JSON.parse(json.slice(itemStart, i + 1)));
        } catch {
          /* skip a broken item */
        }
        itemStart = -1;
      }
      if (depth <= 0) break;
    }
  }
  return out;
}

function parseItems(facts: string): unknown[] {
  const open = facts.indexOf("<chain_data");
  let body = facts;
  if (open >= 0) {
    const gt = facts.indexOf(">", open);
    body = gt >= 0 ? facts.slice(gt + 1) : "";
  }
  const close = body.indexOf("</chain_data>");
  if (close >= 0) body = body.slice(0, close);
  body = body.trim();
  const first = body.search(/[[{]/);
  if (first < 0) return [];
  body = body.slice(first);
  try {
    const v = JSON.parse(body) as unknown;
    return Array.isArray(v) ? v : [v];
  } catch {
    return body.startsWith("{") ? recoverItems(`[${body}`) : recoverItems(body);
  }
}

// ---------------------------------------------------------------------------------------------
// holders

const BURN_ADDR = /^0x(0{40}|0+dead|dead0{4,}[0-9a-f]*)$/i;
const POOL_LABEL = /pool|pair|uniswap|\blp\b|liquidity|pancake|sushi|aerodrome|velodrome|raydium|orca|meteora|curve|balancer/i;
const LOCK_LABEL = /lock|unicrypt|team\.finance|pinksale|vesting/i;
const BURN_LABEL = /\bburn|\bdead\b|null address|black ?hole/i;

function holderKind(address: string, label: string | undefined, o: { locked?: boolean; contract?: boolean; pools: Set<string>; creator: string | null }): HolderKind {
  const a = address.toLowerCase();
  if (BURN_ADDR.test(a) || (label && BURN_LABEL.test(label))) return "burn";
  if ((label && POOL_LABEL.test(label)) || o.pools.has(a)) return "pool";
  if (o.locked || (label && LOCK_LABEL.test(label))) return "locked";
  if (o.creator && a === o.creator) return "creator";
  if (o.contract || (label && /^contract$/i.test(label.trim()))) return "contract";
  return "wallet";
}

/** Share held by the top holders, by the top holders that aren't pools or burn addresses, burned and pooled (percent). */
export function concentration(holders: ViewHolder[]): { top10: number; top10Wallets: number; burned: number; pooled: number } {
  const list = holders.filter((h) => Number.isFinite(h.share) && h.share > 0).sort((a, b) => b.share - a.share);
  const sum = (l: ViewHolder[]) => round2(l.reduce((s, h) => s + h.share, 0));
  return {
    top10: sum(list.slice(0, 10)),
    // wallets only: pools, burns, lockers and contracts (launchpads, routers) left out
    top10Wallets: sum(list.filter((h) => h.kind === "wallet" || h.kind === "creator").slice(0, 10)),
    burned: sum(list.filter((h) => h.kind === "burn")),
    pooled: sum(list.filter((h) => h.kind === "pool")),
  };
}

// ---------------------------------------------------------------------------------------------
// approvals

function approvalScore(a: Pick<ViewApproval, "risky" | "unlimited" | "label">): number {
  return (a.risky.length ? 100 : 0) + (a.unlimited ? 50 : 0) + (a.label ? 0 : 10);
}

/** Riskiest first: a spender flagged as risky, then unlimited, then no known label, then the bigger amount. */
export function rankApprovals(list: ViewApproval[]): ViewApproval[] {
  return [...list].sort((a, b) => {
    const s = b.score - a.score;
    if (s) return s;
    const x = amountValue(a.amount), y = amountValue(b.amount);
    if (x !== y) return y > x ? 1 : -1;
    return a.token.localeCompare(b.token) || a.spender.localeCompare(b.spender);
  });
}

/** Where a wallet's owner can review and revoke approvals. */
export function revokeUrl(chainId: number | null, wallet: string): string {
  return `https://revoke.cash/address/${encodeURIComponent(wallet)}${chainId !== null && chainId !== undefined ? `?chainId=${chainId}` : ""}`;
}

/** 0x1234…abcd (Solana: 4…4). */
export function shortAddr(a: string): string {
  const s = String(a ?? "").trim();
  if (s.startsWith("0x")) return s.length > 13 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s;
  return s.length > 11 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s;
}

// ---------------------------------------------------------------------------------------------
// one item → view shapes

function evmToken(o: Obj, chainFallback: string): ViewToken | null {
  const address = str(o.address);
  if (!address) return null;
  const chain = str(o.chain) ?? chainFallback;
  const creator = isObj(o.creator) ? str(o.creator.address)?.toLowerCase() ?? null : null;
  const pools = new Set(arr(o.liquidityPoolHolders).filter(isObj).map((h) => (str(h.address) ?? "").toLowerCase()).filter(Boolean));
  const holders: ViewHolder[] = [];
  // EVM (GoPlus) holders, Robinhood (Blockscout) holders, Solana token accounts
  for (const h of arr(o.topHolders).filter(isObj)) {
    const addr = str(h.address);
    if (!addr) continue;
    const label = str(h.label) ?? undefined;
    holders.push({ address: addr, share: num(h.sharePercent) ?? num(h.share) ?? 0, kind: holderKind(addr, label, { locked: h.locked === true, contract: h.contract === true, pools, creator }), ...(label ? { label } : {}) });
  }
  for (const h of arr(o.topAccounts).filter(isObj)) {
    const addr = str(h.tokenAccount) ?? str(h.address);
    if (!addr) continue;
    holders.push({ address: addr, share: num(h.sharePercent) ?? 0, kind: holderKind(addr, undefined, { pools, creator }), label: "token account" });
  }
  const taxes = isObj(o.taxes) ? o.taxes : null;
  const poolsInfo = isObj(o.pools) ? o.pools : null;
  const market = isObj(o.market) ? o.market : null;
  const owner = str(o.owner);
  const isRh = chain === ROBINHOOD;
  const powers = [...strings(o.powersInBytecode), ...strings(o.powers)];
  return {
    chain,
    address,
    name: str(o.name),
    symbol: str(o.symbol),
    totalSupply: str(o.totalSupply),
    owner,
    ownershipRenounced: bool(o.ownershipRenounced),
    upgradeable: o.upgradeableProxy === true,
    powers,
    riskFlags: strings(o.riskFlags),
    buyTax: taxes ? num(taxes.buyPercent) : null,
    sellTax: taxes ? num(taxes.sellPercent) : null,
    holderCount: num(o.holders),
    holders,
    liquidityUsd: (poolsInfo ? num(poolsInfo.totalLiquidityUsd) : null) ?? (market ? num(market.liquidityUsd) : null),
    sourceVerified: bool(o.sourceVerified),
    explorer: str(o.explorer) ?? (isRh ? `${ROBINHOOD_EXPLORER}/token/${address}` : null),
  };
}

function wallet(o: Obj, chainFallback: string): ViewWallet | null {
  const address = str(o.address);
  if (!address) return null;
  const chain = str(o.chain) ?? chainFallback;
  const approvals: ViewApproval[] = arr(o.openApprovals)
    .filter(isObj)
    .map((x) => {
      const amount = str(x.amount) ?? "";
      const label = str(x.spenderLabel) ?? undefined;
      const base = { token: str(x.token) ?? str(x.tokenAddress) ?? "?", tokenAddress: str(x.tokenAddress) ?? "", spender: str(x.spender) ?? "", amount, unlimited: /^unlimited$/i.test(amount.trim()), risky: strings(x.spenderRisk), ...(label ? { label } : {}) };
      return { ...base, score: approvalScore(base) };
    })
    .filter((a) => !!a.spender);
  const native = str(o.nativeBalance) ?? (str(o.ethBalance) ? `${str(o.ethBalance)} ETH` : null);
  return {
    chain,
    chainId: chainIdOf(chain),
    address,
    native,
    approvals: rankApprovals(approvals),
    flags: strings(o.maliciousFlags),
    explorer: str(o.explorer) ?? (chain === ROBINHOOD ? `${ROBINHOOD_EXPLORER}/address/${address}` : null),
  };
}

/** Solana balance changes paired into transfers per mint (largest sender to largest receiver first). */
function solTransfers(changes: unknown[]): ViewTransfer[] {
  const byMint = new Map<string, { owner: string; left: number }[]>();
  for (const c of changes.filter(isObj)) {
    const mint = str(c.mint), owner = str(c.owner), change = num(c.change);
    if (!mint || !owner || !change) continue;
    byMint.set(mint, [...(byMint.get(mint) ?? []), { owner, left: change }]);
  }
  const out: ViewTransfer[] = [];
  for (const [mint, list] of byMint) {
    const send = list.filter((x) => x.left < 0).map((x) => ({ ...x, left: -x.left })).sort((a, b) => b.left - a.left);
    const recv = list.filter((x) => x.left > 0).sort((a, b) => b.left - a.left);
    let i = 0, j = 0;
    while (i < send.length && j < recv.length) {
      const amt = Math.min(send[i].left, recv[j].left);
      if (amt > 0) out.push({ token: mint, symbol: null, from: send[i].owner, to: recv[j].owner, amount: String(round2(amt) || amt), kind: "transfer" });
      send[i].left -= amt;
      recv[j].left -= amt;
      if (send[i].left <= 1e-12) i++;
      if (recv[j].left <= 1e-12) j++;
    }
  }
  return out;
}

function tx(o: Obj, chainFallback: string): ViewTx | null {
  if (o.found === false) return null;
  const hash = str(o.hash) ?? str(o.signature);
  if (!hash) return null;
  const chain = str(o.chain) ?? chainFallback;
  const transfers: ViewTransfer[] = [];
  for (const e of arr(o.events).filter(isObj)) {
    const approval = e.type === "approval";
    const from = str(approval ? e.owner : e.from), to = str(approval ? e.spender : e.to);
    if (!from || !to) continue;
    transfers.push({ token: str(e.token) ?? "", symbol: str(e.symbol), from, to, amount: str(e.amount) ?? "", kind: approval ? "approval" : "transfer" });
  }
  for (const e of arr(o.transfers).filter(isObj)) {
    const from = str(e.from), to = str(e.to);
    if (!from || !to) continue;
    transfers.push({ token: str(e.token) ?? "", symbol: str(e.symbol), from, to, amount: str(e.amount) ?? "", kind: "transfer" });
  }
  transfers.push(...solTransfers(arr(o.tokenChanges)));
  const signers = strings(o.signers);
  return {
    chain,
    hash,
    status: str(o.status),
    from: str(o.from) ?? signers[0] ?? null,
    to: str(o.to),
    value: str(o.value) ?? (str(o.valueEth) ? `${str(o.valueEth)} ETH` : null),
    fee: str(o.fee) ?? (str(o.feeEth) ? `${str(o.feeEth)} ETH` : null),
    transfers,
    explorer: str(o.explorer) ?? (chain === ROBINHOOD ? `${ROBINHOOD_EXPLORER}/tx/${hash}` : null),
  };
}

function collect(item: unknown, view: ChainView, depth = 0) {
  if (!isObj(item) || depth > 3) return;
  const kind = str(item.kind);
  // Robinhood reports from the older reader carry no chain name
  const fallback = kind === "address" || "valueEth" in item ? ROBINHOOD : "Unknown chain";
  if (kind === "multi-chain wallet") {
    for (const d of arr(item.details)) collect(d, view, depth + 1);
  } else if (kind === "token") {
    const t = evmToken(item, fallback);
    if (t) view.tokens.push(t);
  } else if (kind === "wallet") {
    const w = wallet(item, fallback);
    if (w) view.wallets.push(w);
  } else if (kind === "tx") {
    const t = tx(item, fallback);
    if (t) view.txs.push(t);
  } else if (kind === "address") {
    const chain = str(item.chain) ?? ROBINHOOD;
    if (isObj(item.token)) {
      const t = evmToken({ ...item.token, chain, address: str(item.token.address) ?? item.address }, chain);
      if (t) view.tokens.push(t);
    } else if (item.isContract !== true) {
      const w = wallet({ ...item, chain }, chain);
      if (w) view.wallets.push(w);
    }
  }
}

/** Read a chain data block into tokens, wallets and transactions. Never throws; empty lists when nothing is usable. */
export function chainView(facts: string): ChainView {
  const view: ChainView = { readAt: null, tokens: [], wallets: [], txs: [] };
  if (typeof facts !== "string" || !facts) return view;
  try {
    const m = /read_at="([^"]+)"/.exec(facts);
    view.readAt = m ? m[1] : null;
    for (const item of parseItems(facts)) {
      try {
        collect(item, view);
      } catch {
        /* one odd item doesn't spoil the rest */
      }
    }
  } catch {
    /* nothing usable */
  }
  return view;
}
