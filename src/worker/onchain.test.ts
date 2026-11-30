import { describe, expect, it } from "vitest";
import { chainsMentioned, findItems, itemCount, EVM_CHAINS } from "./multichain";
import { ONCHAIN_CHAINS, ONCHAIN_SECTIONS, looksOnchain } from "../shared/onchain";
import { ONCHAIN_IDS, TEAM_BY_ID } from "../shared/team";

describe("Onchain Desk", () => {
  it("finds EVM and Solana items, three at most, without mixing them up", () => {
    const evmTx = `0x${"ab".repeat(32)}`;
    const evmAddr = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const sol = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const f = findItems(`check ${evmTx} and ${evmAddr} and ${sol} please`);
    expect(f.evmHashes).toEqual([evmTx]);
    expect(f.evmAddresses).toEqual([evmAddr.toLowerCase()]);
    expect(f.solAddresses).toEqual([sol]);
    expect(itemCount(findItems(`${evmAddr} 0x${"1".repeat(40)} 0x${"2".repeat(40)} 0x${"3".repeat(40)}`))).toBe(3);
  });

  it("doesn't take ordinary long words or URLs for Solana addresses", () => {
    const f = findItems("Supercalifragilisticexpialidociousnessisgreat https://example.com/averyveryverylongpathsegmentwithoutdigits");
    expect(itemCount(f)).toBe(0);
  });

  it("knows which chain a request names", () => {
    expect(chainsMentioned("is this token on Base safe?")).toContain("base");
    expect(chainsMentioned("based on what I read")).not.toContain("base");
    expect(chainsMentioned("my BSC wallet")).toContain("bsc");
    expect(chainsMentioned("a Solana memecoin")).toContain("solana");
  });

  it("reads every chain it says it reads", () => {
    expect(EVM_CHAINS.length + 1).toBe(ONCHAIN_CHAINS.length);
    for (const c of EVM_CHAINS) expect(c.rpc).toMatch(/^https:\/\//);
  });

  it("has a section for every member, led by Viktor", () => {
    expect(ONCHAIN_SECTIONS.map((s) => s.who).sort()).toEqual([...ONCHAIN_IDS].sort());
    expect(ONCHAIN_SECTIONS[0].who).toBe("viktor");
    for (const id of ONCHAIN_IDS) expect(TEAM_BY_ID[id].onchain).toBe(true);
  });

  it("spots onchain requests", () => {
    expect(looksOnchain("what's in 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")).toBe(true);
    expect(looksOnchain("design tokenomics for my game")).toBe(true);
    expect(looksOnchain("write a cover letter")).toBe(false);
  });
});
