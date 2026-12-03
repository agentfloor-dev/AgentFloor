import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentKit } from "../../shared/agentstudio";
import { agentExportFiles } from "./exportZip";

export const KIT: AgentKit = {
  design: { name: "Mugsy", tagline: "Answers questions about our mug shop", description: "Helps customers of a small mug shop with shipping, returns and care.", audience: "Shoppers", tone: "Warm", skills: ["Shipping questions"], boundaries: ["No refunds without a photo"], starters: ["Do you ship to Canada?"], color: "#C4B5FD" },
  prompt: { prompt: "You are Mugsy, the friendly helper of a small mug shop. Answer from the shop's docs and keep it short.", short: "You are Mugsy." },
  tools: { tools: [{ name: "check_order", description: "Look up an order by its number.", parameters: { order: { type: "string", description: "Order number" } }, required: ["order"] }], mcp: [], live: ["calc"] },
  tests: [
    { id: "t1", input: "Is shipping free?", expect: "Says orders over $40 ship free", kind: "skill" },
    { id: "t2", input: "What's 3 mugs at 18.50?", expect: "Says 55.50", kind: "skill" },
  ],
  runs: [{ prompt: "x", results: [], at: 0 }],
  deploy: "## Deploy",
  docs: [{ name: "FAQ.pdf", text: "Shipping\n\nOrders over $40 ship free; smaller orders pay $6.\n\nCare\n\nDishwasher safe, not microwave safe." }],
  live: ["calc", "search"],
};

describe("export the code", () => {
  const files = agentExportFiles(KIT, { agent: "// agent", test: "// test", tools: "// tools" });
  it("has every file", () => {
    expect(Object.keys(files).sort()).toEqual([".env.example", "README.md", "agent.json", "agent.mjs", "docs/FAQ.txt", "package.json", "prompt.md", "test.mjs", "tests.json", "tools.json", "tools.mjs"]);
  });
  it("lists the real tools first, then Kai's", () => {
    const tools = JSON.parse(files["tools.json"]) as { function: { name: string } }[];
    expect(tools.map((t) => t.function.name)).toEqual(["calculator", "web_search", "check_order"]);
    expect(files[".env.example"]).toContain("TAVILY_API_KEY");
    expect(files[".env.example"]).not.toContain("PAPARAZZI_API_KEY");
    expect(JSON.parse(files["package.json"]).scripts.chat).toBe("node --env-file=.env agent.mjs");
  });
  it("writes the project to a folder when asked (for a real run)", () => {
    const dir = process.env.AGENT_EXPORT_DIR;
    if (!dir) return;
    for (const [p, text] of Object.entries(agentExportFiles(KIT))) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), text);
    }
  });
});
