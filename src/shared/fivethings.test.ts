import { describe, expect, it } from "vitest";
import { BATTLE_BRIEFS, battleIndex, battleWinner, briefOfWeek, cleanAnswer } from "./battle";
import { CONTEST_IDEAS, entryPath, entryShareText, ideaHref } from "./contest";
import { amountText, decodeSign, linkedGroups, signKind, signTokens, sortFunctions, UNLIMITED, worstLevel } from "./onchainplus";
import { plausibleWin } from "./pingpong";
import { parseStandup, plainStandup, type StandupFacts } from "./standup";
import { TEAM_BY_ID } from "./team";

const pad = (h: string) => h.replace(/^0x/, "").padStart(64, "0");
const SPENDER = "0x1111111111111111111111111111111111111111";

describe("contest kit", () => {
  it("shares an entry by its own page", () => {
    expect(entryPath("abcdef123456")).toBe("/c/abcdef123456");
    expect(entryShareText({ title: "Snow Run", kind: "game" }, true)).toContain('my game "Snow Run"');
    expect(entryShareText({ title: "Snow Run" }, true)).toContain("my build");
    expect(entryShareText({ title: "Snow Run", kind: "game" }, false)).toMatch(/^Vote for "Snow Run"/);
  });
  it("ideas open the office with the brief", () => {
    expect(CONTEST_IDEAS.length).toBeGreaterThanOrEqual(6);
    expect(ideaHref("a game & more")).toBe("/?task=a%20game%20%26%20more");
  });
});

describe("standup", () => {
  const facts: StandupFacts = { about: "2026-12-03", visitors: 12, tasks: 30, sites: 4, kits: 3, images: 9, meetings: 1, jobsDone: ["A plan for a bakery"], published: 2, contest: { phase: "open", entries: 3, newYesterday: 1, newest: "Snow Run" }, shipped: ["Support Desk levels up"], event: null, battle: { brief: "x", a: "Leo", b: "Chloe" } };
  it("has a plain version with Jason first and last", () => {
    const l = plainStandup(facts);
    expect(l[0].who).toBe("jason");
    expect(l[l.length - 1].who).toBe("jason");
    expect(l.some((x) => x.text.includes("Snow Run"))).toBe(true);
  });
  it("keeps only known speakers and adds Jason around them", () => {
    const l = parseStandup('noise {"lines":[{"who":"leo","text":"We shipped a thing."},{"who":"stranger","text":"hi there"},{"who":"pablo","text":"Nine pictures."},{"who":"ravi","text":"Four sites."}]} end');
    expect(l?.map((x) => x.who)).toEqual(["jason", "leo", "pablo", "ravi", "jason"]);
    expect(parseStandup("not json")).toBeNull();
  });
});

describe("team battle", () => {
  it("rotates one brief a week with real employees", () => {
    const mon = Date.UTC(2026, 10, 30);
    expect(battleIndex(mon)).toBe(0);
    expect(briefOfWeek(mon + 7 * 86400_000)).toBe(BATTLE_BRIEFS[1]);
    expect(briefOfWeek(mon + BATTLE_BRIEFS.length * 7 * 86400_000)).toBe(BATTLE_BRIEFS[0]);
    for (const b of BATTLE_BRIEFS) {
      expect(TEAM_BY_ID[b.a]).toBeTruthy();
      expect(TEAM_BY_ID[b.b]).toBeTruthy();
      expect(b.a).not.toBe(b.b);
    }
  });
  it("names a winner only with more votes", () => {
    expect(battleWinner({ a: 3, b: 1 })).toBe("a");
    expect(battleWinner({ a: 2, b: 2 })).toBeNull();
    expect(cleanAnswer("Sure! Here you go:\n**Bold** line")).toBe("Bold line");
  });
});

describe("ping pong", () => {
  it("takes only a real-looking win", () => {
    expect(plausibleWin({ you: 7, them: 3, hits: 40, ms: 60_000 })).toBe(true);
    expect(plausibleWin({ you: 7, them: 3, hits: 40, ms: 2_000 })).toBe(false);
    expect(plausibleWin({ you: 6, them: 7, hits: 40, ms: 60_000 })).toBe(false);
    expect(plausibleWin({ you: 7, them: 0, hits: 2, ms: 60_000 })).toBe(false);
  });
});

describe("check before you sign", () => {
  it("tells the kinds apart", () => {
    expect(signKind(`0x${"ab".repeat(32)}`)).toBe("hash");
    expect(signKind(`0x095ea7b3${pad(SPENDER)}${pad("ff")}`)).toBe("calldata");
    expect(signKind('{"primaryType":"Permit"}')).toBe("typed");
    expect(signKind("Sign in to example.com")).toBe("message");
  });
  it("flags an unlimited approval", () => {
    const data = `0x095ea7b3${pad(SPENDER)}${"f".repeat(64)}`;
    const c = decodeSign(data, { to: "0x2222222222222222222222222222222222222222", meta: { "0x2222222222222222222222222222222222222222": { symbol: "USDC", decimals: 6 } } });
    expect(c.title).toBe("A token approval");
    expect(c.spender).toBe(SPENDER);
    expect(worstLevel(c.findings)).toBe("danger");
    expect(c.summary).toContain("unlimited USDC");
  });
  it("reads a revoke and a set amount", () => {
    expect(decodeSign(`0x095ea7b3${pad(SPENDER)}${pad("0")}`).title).toBe("A revoke");
    expect(amountText(1_500_000n, 6, "USDC")).toBe("1.5 USDC");
    expect(amountText(UNLIMITED, 18, "X")).toBe("unlimited X");
  });
  it("reads a permit and a free Seaport listing", () => {
    const permit = JSON.stringify({ domain: { name: "USD Coin", chainId: 1, verifyingContract: "0x2222222222222222222222222222222222222222" }, primaryType: "Permit", message: { owner: "0x3333333333333333333333333333333333333333", spender: SPENDER, value: (2n ** 256n - 1n).toString(), deadline: "99999999999" } });
    const p = decodeSign(permit, { nowS: 1_800_000_000 });
    expect(p.chainId).toBe(1);
    expect(worstLevel(p.findings)).toBe("danger");
    expect(signTokens(permit)).toContain("0x2222222222222222222222222222222222222222");
    const order = JSON.stringify({ primaryType: "OrderComponents", domain: { name: "Seaport" }, message: { offerer: "0x3333333333333333333333333333333333333333", offer: [{ token: "0x4444444444444444444444444444444444444444", identifierOrCriteria: "1", startAmount: "1" }], consideration: [{ token: "0x0000000000000000000000000000000000000000", startAmount: "1", recipient: SPENDER }], endTime: "99999999999" } });
    expect(decodeSign(order).findings[0].text).toMatch(/for nothing/);
  });
  it("calls a raw hash blind", () => {
    expect(worstLevel(decodeSign(`0x${"cd".repeat(32)}`).findings)).toBe("danger");
  });
});

describe("contract reader and linked holders", () => {
  it("sorts functions into admin, anyone and read", () => {
    const abi = [
      { type: "function", name: "balanceOf", inputs: [{ type: "address" }], stateMutability: "view" },
      { type: "function", name: "transfer", inputs: [{ type: "address" }, { type: "uint256" }], stateMutability: "nonpayable" },
      { type: "function", name: "setFee", inputs: [{ type: "uint256" }], stateMutability: "nonpayable" },
      { type: "function", name: "skim", inputs: [], stateMutability: "nonpayable" },
    ];
    const f = sortFunctions(abi, "function skim() external onlyOwner { }");
    expect(f.find((x) => x.name === "setFee")?.kind).toBe("admin");
    expect(f.find((x) => x.name === "skim")).toMatchObject({ kind: "admin", guard: "onlyOwner" });
    expect(f.find((x) => x.name === "transfer")?.kind).toBe("write");
    expect(f[f.length - 1].kind).toBe("read");
  });
  it("groups wallets by first block and sender, not pools", () => {
    const h = (a: string, share: number, block: number, from: string) => ({ address: a, share, contract: false, firstIn: { block, from, at: "" } });
    const g = linkedGroups([h("0xa", 3, 100, "0xpool"), h("0xb", 2, 100, "0xpool"), h("0xc", 1, 200, "0xfunder"), h("0xd", 1.5, 300, "0xfunder")], ["0xpool"]);
    expect(g.find((x) => x.why === "same block")).toMatchObject({ key: "100", share: 5 });
    expect(g.find((x) => x.why === "same sender")?.holders).toEqual(["0xc", "0xd"]);
    expect(g.some((x) => x.key === "0xpool")).toBe(false);
  });
});

import { chartFromGecko } from "./onchainplus";
describe("chartFromGecko", () => {
  it("takes the biggest pool and sorts the candles oldest first", async () => {
    const get = async (u: string) =>
      u.includes("/tokens/")
        ? { data: [{ attributes: { address: "0xsmall", name: "A / B", reserve_in_usd: "10" } }, { attributes: { address: "0xbig", name: "PEPE / WETH", reserve_in_usd: "9000" }, relationships: { dex: { data: { id: "uniswap_v2" } } } }] }
        : u.includes("/pools/0xbig/") ? { data: { attributes: { ohlcv_list: [[200, 1, 2, 0.5, 1.5, 9], [100, 1, 1, 1, 1, 3]] } } } : null;
    const r = await chartFromGecko(get, "ethereum", "0xABC");
    expect("error" in r).toBe(false);
    if ("error" in r) return;
    expect(r.pool.name).toBe("PEPE / WETH");
    expect(r.candles.map((c) => c[0])).toEqual([100, 200]);
    expect(r.chain).toBe("Ethereum");
  });
  it("says why when there's no pool or no answer", async () => {
    expect(await chartFromGecko(async () => ({ data: [] }), "base", "0x1")).toMatchObject({ code: "invalid" });
    expect(await chartFromGecko(async () => null, "base", "0x1")).toMatchObject({ code: "upstream" });
  });
});
