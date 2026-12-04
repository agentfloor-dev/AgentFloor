// Onchain Desk data via Octio (octio.xyz), our data partner: a wallet's whole portfolio on Robinhood Chain or
// Base, the chain's TVL and stablecoins (DefiLlama, through Octio), and the US macro calendar. Public data only:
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
  /** tokens shown in a portfolio */
  portfolioTokens: 60,
} as const;

const ADDR = /^0x[0-9a-fA-F]{40}$/;
export const portfolioSchema = z.object({ visitorId: visitorIdSchema, address: z.string().trim().regex(ADDR), chain: z.enum(OCTIO_CHAINS) });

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
