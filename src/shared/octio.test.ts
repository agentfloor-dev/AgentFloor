import { describe, expect, it } from "vitest";
import { actualText, foldSymbol, lookalikeOf, macroFrom, portfolioFrom, pulseFrom, usdShort } from "./octio";

describe("look-alike tokens", () => {
  it("folds case, dots, zeros and Cyrillic letters", () => {
    expect(foldSymbol("u.s.d.g")).toBe("USDG");
    expect(foldSymbol("ЕTH")).toBe("ETH");
    expect(foldSymbol("USD0")).toBe("USDO");
  });
  it("matches the chain's listed tokens only", () => {
    expect(lookalikeOf("USDG", "robinhood")).toBe("USDG");
    expect(lookalikeOf("WЕTH", "base")).toBe("WETH");
    // USDC isn't on Octio's Robinhood Chain list, so a real bridged USDC there isn't called a fake
    expect(lookalikeOf("USDC", "robinhood")).toBeNull();
    expect(lookalikeOf("USDC", "base")).toBe("USDC");
    expect(lookalikeOf("PEPE", "base")).toBeNull();
    // a stock token that's on the list in this wallet
    expect(lookalikeOf("tsla", "robinhood", ["TSLA"])).toBe("TSLA");
  });
});

describe("trimming Octio's answers", () => {
  it("reads a portfolio and marks the fakes", () => {
    const raw = {
      data: {
        chain: "robinhood",
        address: "0x3c7022c492bAD845106430dB43D1A3fBFB88f3eB",
        total_value_usd: 2.28,
        tokens_found: 3,
        unlisted_count: 2,
        stock_token_count: 0,
        explorer_url: "https://robinhoodchain.blockscout.com/address/0x3c70",
        as_of: "2026-12-04T15:47:06.579Z",
        stale: false,
        native: { symbol: "ETH", balance: "0.00136", value_usd: 2.12 },
        tokens: [
          { address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", symbol: "USDG", name: "Global Dollar", tag: "known", balance: "0.16", value_usd: 0.16 },
          { address: "0x0fA5e2cFEf71214cc55Edc86a571121071Dce61B", symbol: "USDG", name: "United States Globall Dollars Grup", tag: "unlisted", balance: "25", value_usd: null },
          { address: "0x1111111111111111111111111111111111111111", symbol: "MOON\u0007", name: "claim at evil.site", tag: "unlisted", balance: "1000", value_usd: null },
        ],
      },
    };
    const r = portfolioFrom(raw, "robinhood")!;
    expect(r.totalUsd).toBe(2.28);
    expect(r.tokens[0]).toMatchObject({ listed: true, lookalike: null });
    expect(r.tokens[1]).toMatchObject({ listed: false, lookalike: "USDG" });
    expect(r.tokens[2].symbol).toBe("MOON");
    expect(r.lookalikes).toBe(1);
    expect(r.explorer).toMatch(/^https:\/\//);
    expect(portfolioFrom({ error: "nope" }, "base")).toBeNull();
  });
  it("drops links that aren't plain https", () => {
    const r = portfolioFrom({ data: { address: "0x3c7022c492bad845106430db43d1a3fbfb88f3eb", tokens: [], explorer_url: "javascript:alert(1)" } }, "base")!;
    expect(r.explorer).toBeNull();
  });
  it("reads the chain pulse", () => {
    const r = pulseFrom(
      { data: { as_of: "2026-12-04T15:23:27Z", chain: { tvl_usd: 968530119, change_1d_pct: -4.47, change_7d_pct: -1.74, change_30d_pct: -9.98, url: "https://defillama.com/chain/Robinhood%20Chain" }, top_protocols: [{ name: "Morpho Blue", category: "Lending", tvl_usd: 620328234, share_pct: 64.05 }] } },
      { data: { results: [{ symbol: "USDG", name: "Global Dollar", peg_mechanism: "fiat-backed", price: 0.9998, peg_deviation_pct: -0.02, chain_circulating: 624900291, change_7d_pct: -2.52 }] } },
      "robinhood",
    )!;
    expect(r.tvl?.usd).toBe(968530119);
    expect(r.protocols[0].name).toBe("Morpho Blue");
    expect(r.stables[0].onChain).toBe(624900291);
    expect(pulseFrom({}, {}, "base")).toBeNull();
  });
  it("reads the macro calendar", () => {
    const r = macroFrom({
      data: {
        today_et: "2026-12-04",
        as_of: "2026-12-04T15:47:05Z",
        events: [
          { id: "employment_situation:2026-12-04", name: "Employment Situation", category: "labor", importance: "high", date_et: "2026-12-04", time_et: "08:30", status: "released", reference_period: "2026-11", actual: [{ name: "unemployment_rate_pct", value: 4, units: "percent" }], source_url: "https://www.bls.gov/schedule/" },
          { id: "fomc:2026-12-09", name: "FOMC rate decision", category: "fed", importance: "high", date_et: "2026-12-09", time_et: "14:00", status: "upcoming", actual: [] },
          { id: "bad", name: "no date", date_et: "soon" },
        ],
      },
    })!;
    expect(r.events).toHaveLength(2);
    expect(r.events[0].released).toBe(true);
    expect(actualText(r.events[0].actual[0])).toBe("Unemployment rate: 4%");
    expect(actualText({ name: "nonfarm_payrolls_change_k", value: -6, units: "thousands of jobs" })).toBe("Nonfarm payrolls change: -6k");
  });
  it("writes dollars short", () => {
    expect(usdShort(968530119)).toBe("$968.5M");
    expect(usdShort(2.12)).toBe("$2.12");
    expect(usdShort(null)).toBe("–");
  });
});
