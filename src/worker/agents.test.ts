import { describe, expect, it } from "vitest";
import { findAgentIds } from "./agentid";
import { listingSchema, badgeMarkdown, MCP_TRIAL } from "../shared/directory";
import { looksOnchain } from "../shared/onchain";

describe("agents (v1.7)", () => {
  it("finds the ERC-8004 agent ids someone asks about", () => {
    expect(findAgentIds("who is agent #8811?")).toEqual([8811]);
    expect(findAgentIds("check ERC-8004 id 42 and agent id 7")).toEqual([42, 7]);
    expect(findAgentIds("erc8004 agent #3")).toEqual([3]);
    // ordinary numbers and other ids aren't agent ids
    expect(findAgentIds("we have 3 agents and 42 customers, order #12")).toEqual([]);
    expect(findAgentIds("agent #1 agent #2 agent #3 agent #4")).toHaveLength(3);
    expect(looksOnchain("who owns agent #8811")).toBe(true);
  });

  it("keeps directory listings plain and safe", () => {
    const ok = listingSchema.safeParse({ name: "Shelf Scout", url: "https://example.com", about: "Checks listings.", erc8004Id: 12, listed: true });
    expect(ok.success).toBe(true);
    expect(listingSchema.safeParse({ name: "<b>x</b>", url: "", about: "", erc8004Id: null, listed: true }).success).toBe(false);
    expect(listingSchema.safeParse({ name: "Fine", url: "javascript:alert(1)", about: "", erc8004Id: null, listed: true }).success).toBe(false);
    expect(listingSchema.safeParse({ name: "Fine", url: "http://plain.example", about: "", erc8004Id: null, listed: true }).success).toBe(false);
    expect(badgeMarkdown("https://agentfloor.works")).toContain("/agents)");
  });

  it("keeps the keyless trial small", () => {
    expect(MCP_TRIAL.ask).toBeLessThanOrEqual(3);
    expect(MCP_TRIAL.task).toBe(1);
    expect(MCP_TRIAL.allPerDay).toBeLessThanOrEqual(200);
  });
});
