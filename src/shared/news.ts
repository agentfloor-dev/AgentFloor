// Verified news from our partner Paparazzi (paparazzi.fun), wired into the office: the shapes the
// office uses, and the pure functions that pick stories for a token, a topic or AgentFloor itself.
// The office shows news and facts only: never prices, never a buy or sell call.

export const NEWS_CREDIT = "via Paparazzi";
export const NEWS_HOME = "https://paparazzi.fun";
/** The plan behind the key runs until this day (UTC); after it the features stay quiet. */
export const NEWS_UNTIL = "2027-01-01";

export type NewsTone = "good" | "bad" | "neutral";

export interface NewsStory {
  id: string;
  headline: string;
  summary: string;
  url: string;
  category: string;
  /** 0–100, Paparazzi's trust score for the story */
  trust: number | null;
  /** how many outlets reported it */
  sources: number;
  publishedAt: string;
  /** projects it names */
  projects: { slug: string; name: string }[];
  /** coins and stocks it names (symbols), with how the story reads for each */
  assets: { symbol: string; tone: NewsTone }[];
  launch: boolean;
}

export interface NewsAlert {
  id: string;
  kind: "breaking" | "launch_risk" | "other";
  title: string;
  body: string;
  url: string;
  /** token contract addresses the alert is about (launch risks) */
  tokens: string[];
  at: string;
}

export interface LobbyNews {
  stories: NewsStory[];
  breaking: NewsAlert[];
  readAt: string;
}

export interface TokenNews {
  stories: NewsStory[];
  alerts: NewsAlert[];
  readAt: string;
}

const s = (v: unknown, max: number) => (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, max);

/** Emoji and pictographs out, and a leading "Breaking:" (the screen says it already). */
export function cleanTitle(t: string): string {
  return t
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/^\s*(breaking|alert|high risk)\s*:\s*/i, (m) => (/high risk/i.test(m) ? "High risk: " : ""))
    .replace(/\s+/g, " ")
    .trim();
}

/** A story link without the API's tracking parameter. */
const cleanUrl = (u: unknown) => {
  const url = s(u, 500);
  if (!/^https:\/\/paparazzi\.fun\//.test(url)) return url.startsWith("https://") ? url : "";
  return url.replace(/[?&]src=api\b/, "").replace(/\?$/, "");
};

export const toneOf = (v: unknown): NewsTone => (v === "BULLISH" ? "good" : v === "BEARISH" ? "bad" : "neutral");
export const TONE_LABEL: Record<NewsTone, string> = { good: "good news", bad: "bad news", neutral: "neutral" };

/** One story from the API, in the office's shape (prices and price moves left out on purpose). */
export function normalizeStory(raw: unknown): NewsStory | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const headline = cleanTitle(s(r.headline, 300));
  const url = cleanUrl(r.url);
  if (!headline || !url) return null;
  const assets: NewsStory["assets"] = [];
  for (const a of Array.isArray(r.asset_sentiment) ? r.asset_sentiment : []) {
    const m = /^(coin|stock|token):([\w.$-]{1,20})$/i.exec(s((a as Record<string, unknown>)?.asset, 60));
    if (m) assets.push({ symbol: m[2].toUpperCase(), tone: toneOf((a as Record<string, unknown>).sentiment) });
  }
  const projects = (Array.isArray(r.projects) ? r.projects : [])
    .map((p) => ({ slug: s((p as Record<string, unknown>)?.slug, 60), name: s((p as Record<string, unknown>)?.name, 80) }))
    .filter((p) => p.name);
  const trust = typeof r.trust_score === "number" && Number.isFinite(r.trust_score) ? Math.max(0, Math.min(100, Math.round(r.trust_score))) : null;
  return {
    id: s(r.id, 80) || url,
    headline,
    summary: s(r.summary, 600),
    url,
    category: s(r.category, 40),
    trust,
    sources: typeof r.source_count === "number" ? Math.max(1, Math.round(r.source_count)) : 1,
    publishedAt: s(r.published_at, 40),
    projects: projects.slice(0, 6),
    assets: assets.slice(0, 8),
    launch: s(r.tag, 20).toUpperCase() === "LAUNCH",
  };
}

export function normalizeAlert(raw: unknown): NewsAlert | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = cleanTitle(s(r.title, 300));
  if (!title) return null;
  const kind = s(r.kind, 40).toUpperCase();
  const tokens = (Array.isArray(r.assets) ? r.assets : [])
    .map((a) => /^token:(0x[0-9a-f]{40})$/i.exec(s(a, 80))?.[1]?.toLowerCase())
    .filter((a): a is string => !!a);
  return {
    id: s(r.id, 80) || title,
    kind: kind === "BREAKING_STORY" ? "breaking" : kind === "LAUNCH_RISK" ? "launch_risk" : "other",
    title,
    body: s(r.body, 600),
    url: cleanUrl(r.url),
    tokens,
    at: s(r.at, 40),
  };
}

/** Items from an API list reply ({ data: [...] }), normalized, duplicates out. */
export function storiesFrom(reply: unknown): NewsStory[] {
  const data = (reply as { data?: unknown })?.data;
  const seen = new Set<string>();
  const out: NewsStory[] = [];
  for (const x of Array.isArray(data) ? data : []) {
    const n = normalizeStory(x);
    if (n && !seen.has(n.id)) {
      seen.add(n.id);
      out.push(n);
    }
  }
  return out;
}
export function alertsFrom(reply: unknown): NewsAlert[] {
  const data = (reply as { data?: unknown })?.data;
  return (Array.isArray(data) ? data : []).map(normalizeAlert).filter((a): a is NewsAlert => !!a);
}

const MOVE = /\b(jumps?|jumped|falls?|fell|rips?|drops?|dropped|surges?|surged|plunges?|plunged|rall(y|ies|ied)|slides?|slid|sinks?|sank|soars?|soared|tumbles?|tumbled|climbs?|climbed|spikes?|spiked|dips?|dipped|crash(es|ed)?|pumps?|dumps?|moons?|slips?|slipped|tops?|topped|hits?|reclaims?|reclaimed|breaks?|below|above|rebounds?|rebounded|gains?|gained|loses?|lost)\b/i;
/** A headline about a price move ("X jumps 7%"): the office shows news, not price action. */
export const isPriceMove = (text: string) => (/\d+(\.\d+)?\s?%/.test(text) || /\$\s?\d[\d,.]*\s?[kKmMbB]?\b/.test(text)) && MOVE.test(text);

const CRYPTO_CATS = new Set(["ROBINHOOD_CHAIN", "WEB3_CRYPTO"]);
export const isChainStory = (x: NewsStory) => CRYPTO_CATS.has(x.category);

const newest = (a: NewsStory, b: NewsStory) => (b.publishedAt > a.publishedAt ? 1 : b.publishedAt < a.publishedAt ? -1 : 0);
export function mergeStories(...lists: NewsStory[][]): NewsStory[] {
  const m = new Map<string, NewsStory>();
  for (const l of lists) for (const x of l) if (!m.has(x.id)) m.set(x.id, x);
  return [...m.values()].sort(newest);
}

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (t: string) => `${t}`;

/** Stories about one token: its symbol among the story's assets, its name among its projects, or the symbol, name or address in the text. */
export function storiesAbout(stories: NewsStory[], q: { symbol?: string | null; name?: string | null; address?: string | null }, max = 5): NewsStory[] {
  const sym = (q.symbol ?? "").replace(/^\$/, "").trim().toUpperCase();
  const name = (q.name ?? "").trim();
  const addr = (q.address ?? "").trim().toLowerCase();
  const symRe = sym.length >= 3 && /^[A-Z0-9]+$/.test(sym) ? new RegExp(`(^|[^\\w$])\\$?${esc(sym)}(?![\\w])`) : null;
  const nameRe = name.length >= 4 ? new RegExp(`\\b${esc(name)}\\b`, "i") : null;
  const out = stories.filter((x) => {
    if (sym && x.assets.some((a) => a.symbol === sym)) return true;
    if (name && x.projects.some((p) => p.name.toLowerCase() === name.toLowerCase())) return true;
    const text = words(`${x.headline} ${x.summary}`);
    if (addr && text.toLowerCase().includes(addr)) return true;
    if (symRe && symRe.test(text)) return true;
    return !!nameRe && nameRe.test(text);
  });
  return out.sort(newest).slice(0, max);
}

export const alertsAbout = (alerts: NewsAlert[], address: string) => alerts.filter((a) => a.tokens.includes(address.toLowerCase()));

const CRYPTO = /\b(crypto|token|tokens|coin|coins|blockchain|on-?chain|defi|dex|nft|stablecoins?|bitcoin|btc|ethereum|eth|solana|web3|wallet|airdrop|memecoin|robinhood|hood|cftc|sec|exchange|l2|layer ?2|rollup|staking|launchpad)\b|\$[A-Z]{2,10}\b|0x[0-9a-fA-F]{40}/i;
/** Is this about crypto, Robinhood or markets (where the news helps)? */
export const isCryptoTopic = (text: string) => CRYPTO.test(text);

const MARKETS = /\b(markets?|stocks?|shares|equities|nasdaq|s&p|dow|fed|federal reserve|interest rates?|inflation|treasury|bonds?|etfs?|ipo|earnings|brokerage|trading|exchange|regulators?|cftc|sec|tokeni[sz]ed)\b/i;
/** A breaking alert for the lobby: about crypto, Robinhood or markets (not general world news). */
export const isMarketAlert = (a: { title: string; body: string }) => isCryptoTopic(a.title) || MARKETS.test(a.title);

const STOP = new Set(
  "the a an and or of to in on for with from by at as is are be our your my we you it its this that these those how what why when who which into about over new launch launching app apps make build kit".split(" "),
);
const tokensOf = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9$ ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));

/** The stories that share the most words with a topic (at least two), newest first among equals. */
export function relevantStories(stories: NewsStory[], topic: string, max = 5): NewsStory[] {
  const want = new Set(tokensOf(topic));
  if (!want.size) return [];
  return stories
    .map((x) => ({ x, n: new Set(tokensOf(`${x.headline} ${x.summary} ${x.projects.map((p) => p.name).join(" ")}`).filter((w) => want.has(w))).size }))
    .filter((r) => r.n >= 2)
    .sort((a, b) => b.n - a.n || newest(a.x, b.x))
    .slice(0, max)
    .map((r) => r.x);
}

const AF = /\bagent ?floor\b|\$?AGFL\b|0xbffd399c3b2a575b3dbbb89b4f77c257bd5254cc/i;
/** Stories that name AgentFloor or $AGFL. */
export const aboutAgentFloor = (stories: NewsStory[]) => stories.filter((x) => AF.test(`${x.headline} ${x.summary}`) || x.projects.some((p) => /agent ?floor/i.test(p.name) || p.slug === "agentfloor"));

const day = (iso: string) => (iso ? iso.slice(0, 10) : "");

/** One line per story for a prompt: date, headline, trust, sources, link. */
export function newsLines(stories: NewsStory[]): string {
  return stories
    .map((x, i) => `[P${i + 1}] ${day(x.publishedAt)} · ${x.headline}${x.trust != null ? ` · trust ${x.trust}/100` : ""} · ${x.sources} source${x.sources === 1 ? "" : "s"} · ${x.url}${x.summary ? `\n${x.summary}` : ""}`)
    .join("\n\n");
}

/** The news block the desks read, clearly marked as Paparazzi's verified news. */
export function newsBlock(stories: NewsStory[], alerts: NewsAlert[] = []): string {
  if (!stories.length && !alerts.length) return "";
  const a = alerts.map((x) => `- ${day(x.at)} · ${x.title}${x.body ? `: ${x.body}` : ""}${x.url ? ` · ${x.url}` : ""}`).join("\n");
  return `<paparazzi_news>\nVerified news from our partner Paparazzi (paparazzi.fun), read just now.${stories.length ? `\n\n${newsLines(stories)}` : ""}${a ? `\n\nAlerts:\n${a}` : ""}\n</paparazzi_news>`;
}

/** Markdown bullets for a result: headline linked, date, trust and sources, credit. */
export function newsMarkdown(stories: NewsStory[], alerts: NewsAlert[] = []): string {
  const lines = [
    ...alerts.map((x) => `- **${x.kind === "launch_risk" ? "Alert" : "Breaking"}:** ${x.url ? `[${x.title}](${x.url})` : x.title}${x.at ? ` (${day(x.at)})` : ""}`),
    ...stories.map((x) => `- [${x.headline}](${x.url}) (${day(x.publishedAt)}${x.trust != null ? `, trust ${x.trust}/100` : ""}, ${x.sources} source${x.sources === 1 ? "" : "s"})`),
  ];
  return lines.length ? `${lines.join("\n")}\n\n*News ${NEWS_CREDIT}. News, not financial advice.*` : "";
}

/** "3 min ago", "5 h ago", "2 d ago". */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((now - t) / 60000));
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}
