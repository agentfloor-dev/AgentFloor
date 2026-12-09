import { describe, expect, it } from "vitest";
import { actualText, fakeOf, readableSummary, flowsFrom, foldSymbol, lookalikeOf, macroFrom, portfolioFrom, pulseFrom, txFrom, usdShort } from "./octio";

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

describe("a transaction in plain words", () => {
  const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const raw = {
    data: {
      chain: "base",
      hash: "0x82d3127ce1e168963fd995df0d3420dec41f57de0b68ed4d359f83e8d2da7f37",
      status: "success",
      block_time: "2026-12-09T16:24:11.000Z",
      from: "0xe13925F0bA42d44523E2D0d1B417b97dCCca4d30",
      to: "0x0fEf9e88A7b76BCDBF451780C6774FE32965Ee98",
      value_native: "0.039061812464307378",
      fee_native: "0.000002645005281643",
      native_symbol: "ETH",
      call: { name: "execute", standard: "universal-router", commands: ["WRAP_ETH", "UNKNOWN_0x25"] },
      summary: "0xe139…4d30 swapped 0.039 ETH and 90.36 USDC for WETH.",
      transfers: [
        { asset: "erc20", token: USDC, symbol: "USDC", from: "0xe13925F0bA42d44523E2D0d1B417b97dCCca4d30", to: "0x0fEf9e88A7b76BCDBF451780C6774FE32965Ee98", amount: "91.384228" },
        { asset: "erc20", token: "0x0fA5e2cFEf71214cc55Edc86a571121071Dce61B", symbol: "USDC", from: "0x0fEf9e88A7b76BCDBF451780C6774FE32965Ee98", to: "0xe13925F0bA42d44523E2D0d1B417b97dCCca4d30", amount: "1000000.000000" },
        { asset: "native", token: null, symbol: null, from: "0xe13925F0bA42d44523E2D0d1B417b97dCCca4d30", to: "0x0fEf9e88A7b76BCDBF451780C6774FE32965Ee98", amount: "0.1" },
      ],
      approvals: [{ token: USDC, symbol: "USDC", owner: "0xe13925F0bA42d44523E2D0d1B417b97dCCca4d30", spender: "0x4857DB576eE0e45F10525eC59527BfD10beeC60b", amount: "115792089237316195423570985008687907853269984665640564039457584007913129639935", unlimited: true, revoke: false }],
      swaps: [{ protocol: "uniswap-v3", pool: "0x4A7af46bC8aBc00048c6c7920a1488DAF568366c" }],
      events_total: 9,
      explorer_url: "https://basescan.org/tx/0x82d3",
    },
  };
  it("reads it, marks the fake USDC and the unlimited approval, keeps the real one clean", () => {
    const r = txFrom(raw, "base")!;
    expect(r.ok).toBe(true);
    expect(r.call.commands).toEqual(["WRAP_ETH", "UNKNOWN_0x25"]);
    expect(r.transfers[0].lookalike).toBeNull();
    expect(r.transfers[1].lookalike).toBe("USDC");
    expect(r.transfers[2]).toMatchObject({ symbol: "ETH", lookalike: null });
    expect(r.transfers[1].amount).toBe("1000000");
    expect(r.approvals[0].unlimited).toBe(true);
    expect(r.approvals[0].amount.length).toBeLessThan(12);
    expect(r.swaps).toHaveLength(1);
  });
  it("needs a real hash", () => {
    expect(txFrom({ data: { hash: "0x12" } }, "base")).toBeNull();
    expect(txFrom(null, "base")).toBeNull();
  });
  it("only calls a token fake when it is one", () => {
    // the real USDG on Robinhood Chain, and a copy at another address
    expect(fakeOf("USDG", "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", "robinhood")).toBeNull();
    expect(fakeOf("USDG", "0x0fA5e2cFEf71214cc55Edc86a571121071Dce61B", "robinhood")).toBe("USDG");
    // WETH's contract there isn't on our list: the plain name passes, a disguised one doesn't
    expect(fakeOf("WETH", "0x1111111111111111111111111111111111111111", "robinhood")).toBeNull();
    expect(fakeOf("WЕTH", "0x1111111111111111111111111111111111111111", "robinhood")).toBe("WETH");
    expect(fakeOf("PEPE", null, "base")).toBeNull();
  });
});

describe("stock-token flows", () => {
  it("reads the totals and each token", () => {
    const r = flowsFrom({
      data: {
        window: "24h",
        from_time: "2026-12-08T16:23:39.000Z",
        to_time: "2026-12-09T16:23:39.000Z",
        as_of: "2026-12-09T16:23:39.903Z",
        partial: false,
        totals: { minted_usd: 5138093.71, redeemed_usd: 5060611.82, net_usd: 77481.88, events: 2026 },
        tokens: [
          { symbol: "NVDA", name: "NVIDIA", token: "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC", supply_usd: 19353954.14, price_usd: 133.678, price_status: "fresh", flags: { token_paused: false, oracle_paused: false }, minted: { usd: 2127228.94, events: 325 }, redeemed: { usd: 1809498.75, events: 525 }, net: { usd: 317730.19, pct_of_supply: 1.6417 }, new_wallets: [] },
          { symbol: "MU", name: "Micron", token: "0x00000000000000000000000000000000000000aa", price_usd: null, price_status: "stale", flags: { oracle_paused: true }, minted: {}, redeemed: { usd: 301481, events: 3 }, net: { usd: -301481 }, new_wallets: [{}, {}] },
        ],
        new_wallets: [{}],
      },
    })!;
    expect(r.window).toBe("24h");
    expect(r.totals.events).toBe(2026);
    expect(r.tokens[0]).toMatchObject({ symbol: "NVDA", paused: false, net: { usd: 317730.19, pctOfSupply: 1.6417 } });
    expect(r.tokens[1]).toMatchObject({ symbol: "MU", paused: true, priceUsd: null, priceStatus: "stale", minted: { usd: null, events: 0 }, newWallets: 2 });
    expect(r.newWallets).toBe(1);
    expect(flowsFrom({ data: {} })).toBeNull();
  });
});

describe("Octio's sentence, readable", () => {
  it("cuts long decimals and names dust", () => {
    expect(readableSummary("0xe139…4d30 swapped 0.039061812464307378 ETH and 90.362186 USDC for 0.000000000000000485 WETH.")).toBe("0xe139…4d30 swapped 0.03906 ETH and 90.362186 USDC for a tiny amount of WETH.");
    expect(readableSummary("sent 1250.123456789 USDG")).toBe("sent 1250.1234 USDG");
    expect(readableSummary("sent 12 USDG")).toBe("sent 12 USDG");
  });
  it("keeps dust in the transfer list honest", () => {
    const r = txFrom({ data: { hash: "0x" + "a".repeat(64), status: "success", transfers: [{ asset: "erc20", token: null, symbol: "WETH", amount: "0.000000000000000485" }] } }, "base")!;
    expect(r.transfers[0].amount).toBe("<0.00000001");
  });
});
