import { describe, expect, it } from "vitest";
import { connectorUrl, DESK_KINDS, isDeskKind, MCP_DESKS, MCP_DESK_BY_TOOL, officeLink, parseDeskPlan } from "./mcpdesks";
import { HOLDER_ONLY_IDS, TEAM_BY_ID } from "./team";

describe("MCP desks", () => {
  it("has one tool per desk, with unique names and kinds", () => {
    expect(MCP_DESKS).toHaveLength(14);
    expect(new Set(MCP_DESKS.map((d) => d.tool)).size).toBe(14);
    expect(new Set(DESK_KINDS).size).toBe(14);
    for (const d of MCP_DESKS) {
      expect(d.tool).toMatch(/^[a-z_]+$/);
      expect(MCP_DESK_BY_TOOL[d.tool]).toBe(d);
    }
    expect(MCP_DESK_BY_TOOL.list_team).toBeUndefined();
  });
  it("leads belong to their desk and every desk has people to split the work among", () => {
    for (const d of MCP_DESKS) {
      expect(d.ids).toContain(d.lead);
      const members = d.ids.filter((id) => id !== d.lead && !HOLDER_ONLY_IDS.includes(id));
      expect(members.length).toBeGreaterThanOrEqual(2);
      for (const id of d.ids) expect(TEAM_BY_ID[id]).toBeTruthy();
    }
  });
  it("opens the office with the desk picked and the request typed in", () => {
    const u = new URL(officeLink("legal", "A freelance contract: logo, $1,200 & two rounds"));
    expect(u.origin + u.pathname).toBe("https://agentfloor.works/office");
    expect(u.searchParams.get("task")).toBe("A freelance contract: logo, $1,200 & two rounds");
    expect(u.searchParams.get("out")).toBe("legal");
    expect(u.searchParams.get("from")).toBe("mcp");
    expect(new URL(officeLink("datadesk", "x".repeat(5000))).searchParams.get("task")).toHaveLength(1200);
    expect(isDeskKind("datadesk")).toBe(true);
    expect(isDeskKind("sales")).toBe(false);
    expect(isDeskKind(null)).toBe(false);
  });
  it("puts the key in the connector link", () => {
    expect(connectorUrl("afk_" + "a".repeat(40))).toBe(`https://agentfloor.works/mcp/k/afk_${"a".repeat(40)}`);
  });
  it("keeps only the desk's own people from the lead's plan, once each, at most four", () => {
    const legal = MCP_DESK_BY_TOOL.legal_desk;
    const members = legal.ids.filter((id) => id !== legal.lead);
    const [a, b] = members;
    const plan = `Sure! {"parts": [{"id": "${a.toUpperCase()}", "instruction": "Draft the contract."}, {"id": "jason", "instruction": "Not on this desk."}, {"id": "${a}", "instruction": "Again."}, {"id": "${b}", "instruction": "ok"}, {"id": "${b}", "instruction": "Check the payment terms."}]}`;
    expect(parseDeskPlan(plan, members)).toEqual([
      { id: a, instruction: "Draft the contract." },
      { id: b, instruction: "Check the payment terms." },
    ]);
    expect(parseDeskPlan("no json here", members)).toEqual([]);
    expect(parseDeskPlan('{"parts": "nope"}', members)).toEqual([]);
    const many = JSON.stringify({ parts: MCP_DESK_BY_TOOL.app_studio.ids.map((id) => ({ id, instruction: "Do a part." })) });
    expect(parseDeskPlan(many, MCP_DESK_BY_TOOL.app_studio.ids).length).toBeLessThanOrEqual(4);
  });
});
