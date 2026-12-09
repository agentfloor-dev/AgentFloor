// Onchain Desk data via Octio (octio.xyz), our data partner: a wallet's whole portfolio on Robinhood Chain or
// Base, the chain's TVL and stablecoins (DefiLlama, through Octio), the US macro calendar, one transaction
// explained in plain words, and the Robinhood stock tokens minted and redeemed. Public data only:
// the server asks Octio with the office's own key, and the only thing a visitor's request sends is the public
// address they typed. Octio's answers are trimmed to these shapes here, never passed on raw.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const OCTIO_HOME = "https://www.octio.xyz";
export const OCTIO_CHAINS = ["robinhood", "base"] as const;
export type OctioChain = (typeof OCTIO_CHAINS)[number];
export const OCTIO_CHAIN_NAME: Record<OctioChain, string> = { robinhood: "Robinhood Chain", base: "Base" };
/** DefiLlama's name for each chain, as Octio takes it */
export const LLAMA_CHAIN: Record<OctioChain, string> = { robinhood: "Robinhood Chain", base: "Base" };

export const OCTIO = {
  /** paid calls a day for the whole office, together (what we agreed with Octio while we test) */
  callsPerDay: 250,
  /** the most one call may cost, in CREDIT */
  maxCost: "0.005",
  /** how long answers are kept: TVL and stablecoins refresh every 30 min at the source, the calendar every 12 h */
  pulseTtlS: 3600,
  calendarTtlS: 3 * 3600,
  portfolioTtlS: 120,
  /** a mined transaction never changes: one answer per hash, kept a week */
  txTtlS: 7 * 86400,
  /** stock-token flows, per window: the short window refreshes more often */
  flowsTtlS: { "1h": 900, "6h": 1800, "24h": 3600 } as Record<string, number>,
  /** tokens shown in a portfolio */
  portfolioTokens: 60,
} as const;

const ADDR = /^0x[0-9a-fA-F]{40}$/;
export const portfolioSchema = z.object({ visitorId: visitorIdSchema, address: z.string().trim().regex(ADDR), chain: z.enum(OCTIO_CHAINS) });
const HASH = /^0x[0-9a-fA-F]{64}$/;
export const isTxHash = (v: string) => HASH.test(v.trim());
export const txSchema = z.object({ visitorId: visitorIdSchema, hash: z.string().trim().regex(HASH), chain: z.enum(OCTIO_CHAINS) });
export const FLOW_WINDOWS = ["1h", "6h", "24h"] as const;
export type FlowWindow = (typeof FLOW_WINDOWS)[number];

export interface PortfolioToken {
  address: string;
  symbol: string;
  name: string;
  balance: string;
  valueUsd: number | null;
  /** on Octio's list (priced where a price is cheap), or not (often spam airdrops) */
  listed: boolean;
  /** a stock token: the shares it stands for */
  shares: string | null;
  /** not on the list, but named like a token that is: a likely fake */
  lookalike: string | null;
}
export interface PortfolioRes {
  chain: OctioChain;
  address: string;
  totalUsd: number;
  native: { symbol: string; balance: string; valueUsd: number | null };
  tokens: PortfolioToken[];
  found: number;
  unlisted: number;
  lookalikes: number;
  stockTokens: number;
  explorer: string | null;
  readAt: string;
  stale: boolean;
}
export interface PulseRes {
  chain: OctioChain;
  tvl: { usd: number | null; d1: number | null; d7: number | null; d30: number | null; url: string | null } | null;
  protocols: { name: string; category: string; usd: number; share: number }[];
  stables: { symbol: string; name: string; mechanism: string; price: number | null; depeg: number | null; onChain: number | null; d7: number | null }[];
  readAt: string;
  stale: boolean;
}
export interface TxTransfer {
  symbol: string;
  token: string | null;
  from: string;
  to: string;
  amount: string;
  /** an NFT moved: its id */
  tokenId: string | null;
  /** named like a listed token but isn't it: a likely fake */
  lookalike: string | null;
}
export interface TxApproval {
  symbol: string;
  token: string;
  owner: string;
  spender: string;
  amount: string;
  unlimited: boolean;
  revoke: boolean;
}
export interface TxRes {
  chain: OctioChain;
  hash: string;
  ok: boolean;
  blockTime: string | null;
  from: string;
  to: string | null;
  contractCreated: string | null;
  value: string;
  fee: string;
  nativeSymbol: string;
  /** what was called: execute, transfer, approve… with the standard it belongs to, when known */
  call: { name: string | null; standard: string | null; commands: string[] };
  /** Octio's one sentence. Token names in it come from the chain and anyone can make them up */
  summary: string;
  transfers: TxTransfer[];
  approvals: TxApproval[];
  swaps: { protocol: string; pool: string }[];
  events: number;
  explorer: string | null;
  stale: boolean;
}
export interface FlowToken {
  symbol: string;
  name: string;
  token: string;
  priceUsd: number | null;
  /** fresh, or how the price stands when it isn't */
  priceStatus: string;
  paused: boolean;
  supplyUsd: number | null;
  minted: { usd: number | null; events: number };
  redeemed: { usd: number | null; events: number };
  net: { usd: number | null; pctOfSupply: number | null };
  newWallets: number;
}
export interface FlowsRes {
  window: FlowWindow;
  from: string;
  to: string;
  totals: { mintedUsd: number | null; redeemedUsd: number | null; netUsd: number | null; events: number };
  tokens: FlowToken[];
  newWallets: number;
  partial: boolean;
  readAt: string;
  stale: boolean;
}
export interface MacroEvent {
  id: string;
  name: string;
  category: string;
  importance: "high" | "medium" | "low";
  dateEt: string;
  timeEt: string | null;
  atUtc: string | null;
  released: boolean;
  period: string | null;
  actual: { name: string; value: number; units: string }[];
  source: string | null;
}
export interface MacroRes {
  events: MacroEvent[];
  todayEt: string;
  readAt: string;
  stale: boolean;
}

// ---- trimming Octio's answers ---------------------------------------------------------------------------------

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "");
const opt = (v: unknown, max = 120): string | null => str(v, max) || null;
const safeUrl = (v: unknown): string | null => {
  const s = str(v, 300);
  return /^https:\/\/[\w.-]+(\/[^\s"'<>]*)?$/.test(s) ? s : null;
};

/** The tokens on Octio's list for each chain: a token named like one of these but not on the list is a likely fake. */
const LISTED: Record<OctioChain, string[]> = {
  robinhood: ["ETH", "WETH", "USDG", "CREDIT"],
  base: ["ETH", "WETH", "USDC", "USDbC", "USDT", "DAI", "EURC", "cbBTC", "cbETH", "wstETH", "AERO", "DEGEN", "VIRTUAL"],
};
/** The contracts of the listed tokens we know by address (lowercase), so the real ones are never marked. */
const LISTED_ADDR: Record<OctioChain, Record<string, string>> = {
  robinhood: { USDG: "0x5fc5360d0400a0fd4f2af552add042d716f1d168" },
  base: {
    USDC: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    WETH: "0x4200000000000000000000000000000000000006",
    USDbC: "0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca",
    DAI: "0x50c5725949a6f0c72e6c4a641f24049a917db0cb",
    cbBTC: "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
    EURC: "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42",
  },
};
/** Cyrillic and Greek letters that look like Latin ones. */
const CONFUSABLE: Record<string, string> = {
  "\u0410": "A", "\u0391": "A", "\u0412": "B", "\u0392": "B", "\u0421": "C", "\u03f9": "C", "\u0415": "E", "\u0395": "E",
  "\u041d": "H", "\u0397": "H", "\u0406": "I", "\u0399": "I", "\u041a": "K", "\u039a": "K", "\u041c": "M", "\u039c": "M",
  "\u041e": "O", "\u039f": "O", "\u0420": "P", "\u03a1": "P", "\u0405": "S", "\u0422": "T", "\u03a4": "T", "\u0425": "X",
  "\u03a7": "X", "\u0423": "Y", "\u03a5": "Y", "\u0396": "Z",
};
/** Fold the tricks fakes use: case, spaces and dots, look-alike letters, a zero for an O. */
export function foldSymbol(s: string): string {
  return [...s.normalize("NFKC").toUpperCase().replace(/[\s._\-\u00b7\u2022]/g, "")]
    .map((ch) => CONFUSABLE[ch] ?? ch)
    .join("")
    .replace(/0/g, "O")
    .replace(/\$/g, "S");
}
/** The real token a fake is named after, when an unlisted token copies a listed symbol. */
export function lookalikeOf(symbol: string, chain: OctioChain, known: Iterable<string> = []): string | null {
  const f = foldSymbol(symbol);
  if (!f) return null;
  for (const k of new Set([...LISTED[chain], ...known])) if (foldSymbol(k) === f) return k;
  return null;
}

export function portfolioFrom(raw: unknown, chain: OctioChain): PortfolioRes | null {
  const d = obj(obj(raw).data);
  if (!d.address) return null;
  const all = arr(d.tokens).map(obj);
  const knownSymbols = all.filter((t) => t.tag === "known").map((t) => str(t.symbol, 20));
  const tokens: PortfolioToken[] = all.slice(0, OCTIO.portfolioTokens).map((t) => {
    const listed = t.tag === "known";
    const symbol = str(t.symbol, 24) || "?";
    return {
      address: ADDR.test(str(t.address, 42)) ? str(t.address, 42) : "",
      symbol,
      name: str(t.name, 60),
      balance: str(t.balance, 40) || "0",
      valueUsd: num(t.value_usd),
      listed,
      shares: opt(t.shares, 40),
      lookalike: listed ? null : lookalikeOf(symbol, chain, knownSymbols),
    };
  });
  const n = obj(d.native);
  return {
    chain,
    address: str(d.address, 42),
    totalUsd: num(d.total_value_usd) ?? 0,
    native: { symbol: str(n.symbol, 10) || "ETH", balance: str(n.balance, 40) || "0", valueUsd: num(n.value_usd) },
    tokens,
    found: num(d.tokens_found) ?? tokens.length,
    unlisted: num(d.unlisted_count) ?? tokens.filter((t) => !t.listed).length,
    lookalikes: tokens.filter((t) => t.lookalike).length,
    stockTokens: num(d.stock_token_count) ?? 0,
    explorer: safeUrl(d.explorer_url),
    readAt: str(d.as_of, 40) || new Date().toISOString(),
    stale: d.stale === true,
  };
}

export function pulseFrom(tvlRaw: unknown, stableRaw: unknown, chain: OctioChain): PulseRes | null {
  const t = obj(obj(tvlRaw).data);
  const s = obj(obj(stableRaw).data);
  if (!t.chain && !arr(s.results).length) return null;
  const c = obj(t.chain);
  return {
    chain,
    tvl: t.chain ? { usd: num(c.tvl_usd), d1: num(c.change_1d_pct), d7: num(c.change_7d_pct), d30: num(c.change_30d_pct), url: safeUrl(c.url) } : null,
    protocols: arr(t.top_protocols)
      .map(obj)
      .slice(0, 8)
      .map((p) => ({ name: str(p.name, 60), category: str(p.category, 40), usd: num(p.tvl_usd) ?? 0, share: num(p.share_pct) ?? 0 }))
      .filter((p) => p.name),
    stables: arr(s.results)
      .map(obj)
      .slice(0, 8)
      .map((r) => ({ symbol: str(r.symbol, 20), name: str(r.name, 60), mechanism: str(r.peg_mechanism, 30), price: num(r.price), depeg: num(r.peg_deviation_pct), onChain: num(r.chain_circulating), d7: num(r.change_7d_pct) }))
      .filter((r) => r.symbol),
    readAt: str(t.as_of, 40) || str(s.as_of, 40) || new Date().toISOString(),
    stale: t.stale === true || s.stale === true,
  };
}

const IMPORTANCE = new Set(["high", "medium", "low"]);
export function macroFrom(raw: unknown): MacroRes | null {
  const d = obj(obj(raw).data);
  if (!Array.isArray(d.events)) return null;
  const events: MacroEvent[] = arr(d.events)
    .map(obj)
    .map((e) => ({
      id: str(e.id, 80),
      name: str(e.name, 100),
      category: str(e.category, 20),
      importance: (IMPORTANCE.has(str(e.importance, 10)) ? str(e.importance, 10) : "low") as MacroEvent["importance"],
      dateEt: /^\d{4}-\d{2}-\d{2}$/.test(str(e.date_et, 10)) ? str(e.date_et, 10) : "",
      timeEt: /^\d{2}:\d{2}$/.test(str(e.time_et, 5)) ? str(e.time_et, 5) : null,
      atUtc: opt(e.at_utc, 30),
      released: e.status === "released",
      period: opt(e.reference_period, 20),
      actual: arr(e.actual)
        .map(obj)
        .slice(0, 4)
        .map((a) => ({ name: str(a.name, 40), value: num(a.value) ?? NaN, units: str(a.units, 30) }))
        .filter((a) => a.name && Number.isFinite(a.value)),
      source: safeUrl(e.source_url),
    }))
    .filter((e) => e.id && e.name && e.dateEt);
  return { events, todayEt: str(d.today_et, 10), readAt: str(d.as_of, 40) || new Date().toISOString(), stale: d.stale === true };
}

const addr = (v: unknown): string => (ADDR.test(str(v, 42)) ? str(v, 42) : "");
/** Token amounts as decimal strings, never more than 40 characters (huge raw values are a fake's tell, kept short) */
const amount = (v: unknown): string => {
  const s = str(v, 80);
  if (!/^-?\d+(\.\d+)?$/.test(s)) return "?";
  const [i, f = ""] = s.split(".");
  const frac = f.slice(0, 8).replace(/0+$/, "");
  // dust: something moved, but less than the 8 decimals we show
  if (!frac && /[1-9]/.test(f) && /^-?0+$/.test(i)) return "<0.00000001";
  const whole = i.length > 24 ? `${i.slice(0, 3)}e${i.length - 1}` : i;
  return frac ? `${whole}.${frac}` : whole;
};
/** Octio's sentence with its long decimals cut to something a person reads: 0.039061812464307378 → 0.039062 */
export const readableSummary = (s: string) =>
  s.replace(/\b(\d+)\.(\d{7,})\b/g, (_m, i: string, f: string) => {
    if (i !== "0") return `${i}.${f.slice(0, 4).replace(/0+$/, "") || "0"}`.replace(/\.0$/, "");
    const lead = f.match(/^0*/)![0].length;
    return lead >= 6 ? "a tiny amount of" : `0.${f.slice(0, lead + 4).replace(/0+$/, "")}`;
  });

/**
 * The listed token a transferred token pretends to be. Where we know the real contract, the same name at another
 * address is a fake; where we don't, only a disguised name (look-alike letters, a zero for an O) is marked, so a
 * real token is never called a fake.
 */
export function fakeOf(symbol: string, token: string | null, chain: OctioChain): string | null {
  const k = lookalikeOf(symbol, chain);
  if (!k) return null;
  const real = LISTED_ADDR[chain][k];
  if (real) return token && token.toLowerCase() === real ? null : k;
  return symbol === k ? null : k;
}

export function txFrom(raw: unknown, chain: OctioChain): TxRes | null {
  const d = obj(obj(raw).data);
  if (!HASH.test(str(d.hash, 66))) return null;
  const c = obj(d.call);
  const transfers = arr(d.transfers).map(obj).slice(0, 40);
  return {
    chain,
    hash: str(d.hash, 66),
    ok: d.status === "success",
    blockTime: opt(d.block_time, 30),
    from: addr(d.from),
    to: addr(d.to) || null,
    contractCreated: addr(d.contract_created) || null,
    value: amount(d.value_native),
    fee: amount(d.fee_native),
    nativeSymbol: str(d.native_symbol, 10) || "ETH",
    call: { name: opt(c.name, 60), standard: opt(c.standard, 40), commands: arr(c.commands).map((x) => str(x, 40)).filter(Boolean).slice(0, 12) },
    summary: readableSummary(str(d.summary, 400)),
    transfers: transfers.map((t) => {
      const native = t.asset === "native";
      const symbol = str(t.symbol, 24) || (native ? str(d.native_symbol, 10) || "ETH" : "?");
      const token = addr(t.token) || null;
      return { symbol, token, from: addr(t.from), to: addr(t.to), amount: amount(t.amount), tokenId: opt(t.token_id, 80), lookalike: native ? null : fakeOf(symbol, token, chain) };
    }),
    approvals: arr(d.approvals)
      .map(obj)
      .slice(0, 20)
      .map((a) => ({ symbol: str(a.symbol, 24) || "?", token: addr(a.token), owner: addr(a.owner), spender: addr(a.spender), amount: amount(a.amount), unlimited: a.unlimited === true, revoke: a.revoke === true })),
    swaps: arr(d.swaps).map(obj).slice(0, 20).map((w) => ({ protocol: str(w.protocol, 20), pool: addr(w.pool) })),
    events: num(d.events_total) ?? arr(d.events).length,
    explorer: safeUrl(d.explorer_url),
    stale: d.stale === true,
  };
}

export function flowsFrom(raw: unknown): FlowsRes | null {
  const d = obj(obj(raw).data);
  if (!Array.isArray(d.tokens)) return null;
  const t = obj(d.totals);
  const w = str(d.window, 4);
  return {
    window: ((FLOW_WINDOWS as readonly string[]).includes(w) ? w : "24h") as FlowWindow,
    from: str(d.from_time, 30),
    to: str(d.to_time, 30),
    totals: { mintedUsd: num(t.minted_usd), redeemedUsd: num(t.redeemed_usd), netUsd: num(t.net_usd), events: num(t.events) ?? 0 },
    tokens: arr(d.tokens)
      .map(obj)
      .slice(0, 20)
      .map((k) => {
        const m = obj(k.minted), r = obj(k.redeemed), n = obj(k.net), f = obj(k.flags);
        return {
          symbol: str(k.symbol, 12),
          name: str(k.name, 40),
          token: addr(k.token),
          priceUsd: num(k.price_usd),
          priceStatus: str(k.price_status, 20) || "unknown",
          paused: f.token_paused === true || f.oracle_paused === true,
          supplyUsd: num(k.supply_usd),
          minted: { usd: num(m.usd), events: num(m.events) ?? 0 },
          redeemed: { usd: num(r.usd), events: num(r.events) ?? 0 },
          net: { usd: num(n.usd), pctOfSupply: num(n.pct_of_supply) },
          newWallets: arr(k.new_wallets).length,
        };
      })
      .filter((k) => k.symbol),
    newWallets: arr(d.new_wallets).length,
    partial: d.partial === true,
    readAt: str(d.as_of, 40) || new Date().toISOString(),
    stale: d.stale === true,
  };
}

// ---- words ------------------------------------------------------------------------------------------------

/** "nonfarm_payrolls_change_k" → "Nonfarm payrolls change" with its units in words. */
export function actualText(a: { name: string; value: number; units: string }): string {
  const label = a.name.replace(/_(k|pct|usd)$/, "").replace(/_/g, " ");
  const nice = label.charAt(0).toUpperCase() + label.slice(1);
  const v = a.value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (/percent/i.test(a.units)) return `${nice}: ${v}%`;
  if (/thousand/i.test(a.units)) return `${nice}: ${v}k`;
  return `${nice}: ${v}${a.units ? ` ${a.units}` : ""}`;
}

/** $968.5M, $1.2B, $5,300 */
export function usdShort(v: number | null): string {
  if (v == null) return "–";
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `$${(v / 1e3).toFixed(1)}k`;
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: a < 1 ? 4 : 2 })}`;
}
export const pct = (v: number | null) => (v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);
