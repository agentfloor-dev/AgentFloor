import { describe, expect, it } from "vitest";
import { aboutAgentFloor, alertsAbout, alertsFrom, cleanTitle, isCryptoTopic, newsBlock, newsMarkdown, relevantStories, storiesAbout, storiesFrom } from "./news";

const raw = {
  data: [
    {
      id: "a",
      url: "https://paparazzi.fun/news/eth-thing?src=api",
      headline: "Ethereum devs ship the upgrade",
      summary: "The ETH core developers shipped it.",
      category: "WEB3_CRYPTO",
      tag: null,
      trust_score: 81.6,
      source_count: 3,
      projects: [],
      impact_tags: [{ kind: "COIN", symbol: "ETH", price_now: 1660 }],
      asset_sentiment: [{ asset: "coin:ETH", sentiment: "BULLISH", confidence: 0.6 }],
      published_at: "2026-12-02T01:00:00Z",
    },
    {
      id: "b",
      url: "https://paparazzi.fun/news/df?src=api",
      headline: "DEFADE Goes Live",
      summary: "DeFade is now available on Robinhood Chain.",
      category: "ROBINHOOD_CHAIN",
      tag: "LAUNCH",
      trust_score: 59,
      source_count: 1,
      projects: [{ slug: "defade", name: "DeFade" }],
      asset_sentiment: [{ asset: "project:cfb0", sentiment: "BEARISH" }],
      published_at: "2026-12-01T19:00:00Z",
    },
    { id: "c", url: "javascript:alert(1)", headline: "bad link" },
    { id: "a", url: "https://paparazzi.fun/news/eth-thing", headline: "dup" },
  ],
};

describe("normalizing", () => {
  const st = storiesFrom(raw);
  it("keeps good stories once, drops bad links, prices and the tracking parameter", () => {
    expect(st.map((x) => x.id)).toEqual(["a", "b"]);
    expect(st[0].url).toBe("https://paparazzi.fun/news/eth-thing");
    expect(st[0].trust).toBe(82);
    expect(st[0].assets).toEqual([{ symbol: "ETH", tone: "good" }]);
    expect(JSON.stringify(st)).not.toContain("1660");
    expect(st[1].launch).toBe(true);
    expect(st[1].assets).toEqual([]);
  });
  it("cleans emoji and the breaking prefix from alert titles", () => {
    expect(cleanTitle("\u{1F4F0} Breaking: Big thing happens")).toBe("Big thing happens");
    expect(cleanTitle("⚠️ High risk: $RKLB")).toBe("High risk: $RKLB");
    const al = alertsFrom({ data: [{ id: "x", kind: "LAUNCH_RISK", title: "⚠️ High risk: $ABC", assets: ["token:0xABCDEF0123456789abcdef0123456789ABCDEF01"], at: "2026-12-02T00:00:00Z" }] });
    expect(al[0].kind).toBe("launch_risk");
    expect(alertsAbout(al, "0xabcdef0123456789abcdef0123456789abcdef01")).toHaveLength(1);
  });
});

describe("picking stories", () => {
  const st = storiesFrom(raw);
  it("finds stories about a token by symbol, project name or text", () => {
    expect(storiesAbout(st, { symbol: "eth" }).map((x) => x.id)).toEqual(["a"]);
    expect(storiesAbout(st, { name: "DeFade" }).map((x) => x.id)).toEqual(["b"]);
    expect(storiesAbout(st, { symbol: "XYZ", name: "Nothing" })).toEqual([]);
    // short symbols don't match loose text
    expect(storiesAbout(st, { symbol: "TH" })).toEqual([]);
  });
  it("ranks by shared words and needs at least two", () => {
    expect(relevantStories(st, "launch of a DeFade style app on Robinhood Chain").map((x) => x.id)).toEqual(["b"]);
    expect(relevantStories(st, "a bakery in town")).toEqual([]);
  });
  it("knows crypto topics and AgentFloor stories", () => {
    expect(isCryptoTopic("What does the SEC think about stablecoins?")).toBe(true);
    expect(isCryptoTopic("Best sourdough recipe")).toBe(false);
    const af = storiesFrom({ data: [{ id: "z", url: "https://paparazzi.fun/news/z", headline: "AgentFloor joins Paparazzi", summary: "", published_at: "2026-12-02" }] });
    expect(aboutAgentFloor([...st, ...af]).map((x) => x.id)).toEqual(["z"]);
  });
  it("writes the prompt block and the result bullets with the credit", () => {
    expect(newsBlock([])).toBe("");
    const b = newsBlock(st.slice(0, 1));
    expect(b).toContain("<paparazzi_news>");
    expect(b).toContain("trust 82/100 · 3 sources");
    const md = newsMarkdown(st.slice(0, 1));
    expect(md).toContain("[Ethereum devs ship the upgrade](https://paparazzi.fun/news/eth-thing)");
    expect(md).toContain("via Paparazzi");
  });
});

import { isPriceMove } from "./news";
describe("price moves", () => {
  it("spots headlines about price action, not other numbers", () => {
    expect(isPriceMove("Oil rips nearly 5% higher on strike report")).toBe(true);
    expect(isPriceMove("Robinhood jumps 7.9% as weekend trading nears")).toBe(true);
    expect(isPriceMove("USDT and USDC take 84% of the stablecoin market")).toBe(false);
    expect(isPriceMove("CFTC taps Coinbase for a roundtable")).toBe(false);
    expect(isPriceMove("Bitcoin slips back below $61K as oil rises")).toBe(true);
    expect(isPriceMove("Stablecoin market reaches $306B")).toBe(false);
  });
});

import { isMarketAlert } from "./news";
describe("lobby breaking alerts", () => {
  it("keeps market and crypto alerts, drops general world news", () => {
    expect(isMarketAlert({ title: "SEC approves tokenized stock trading on Robinhood", body: "" })).toBe(true);
    expect(isMarketAlert({ title: "Oxford launches Ebola vaccine trial in Congo", body: "The outbreak has killed thousands." })).toBe(false);
    expect(isMarketAlert({ title: "Trump says US can end Iran war anytime", body: "Oil and stocks moved." })).toBe(false);
  });
});
