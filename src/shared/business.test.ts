import { describe, expect, it } from "vitest";
import { BUSINESS_PARTS, briefContext, parseBrief, planMarkdown, slugBiz } from "./business";

const reply = JSON.stringify({ name: "Ember & Wick", line: "Hand-poured soy candles, online first", what: "Candles.", who: "Gift buyers", where: "Austin", offer: [{ item: "Classic candle", price: "$24" }, { item: "" }], voice: "Warm.", colors: ["#3b2f2a", "red"], logo: "A flame", firstHire: "Packer", first30: ["Logo", "Site"], risks: ["Shipping"] });

describe("the business brief", () => {
  it("reads Jason's reply and fills sensible defaults", () => {
    const b = parseBrief("```json\n" + reply + "\n```", "a candle shop")!;
    expect(b.name).toBe("Ember & Wick");
    expect(b.offer).toEqual([{ item: "Classic candle", price: "$24" }]);
    expect(b.colors).toEqual(["#3B2F2A", "#E8960C"]);
    expect(b.first30).toEqual(["Logo", "Site"]);
  });
  it("refuses a reply without a name or JSON", () => {
    expect(parseBrief("no json here", "x")).toBeNull();
    expect(parseBrief(JSON.stringify({ line: "x" }), "x")).toBeNull();
  });
  it("gives every desk the same brief, with the prices as written", () => {
    const b = parseBrief(reply, "a candle shop in Austin")!;
    const ctx = briefContext(b, "a candle shop in Austin");
    expect(ctx).toContain("Classic candle ($24)");
    expect(ctx).toContain("a candle shop in Austin");
    for (const p of BUSINESS_PARTS) if (p.id !== "plan") expect(p.task(b)).toContain("Ember & Wick");
  });
  it("writes the plan with the parts picked", () => {
    const b = parseBrief(reply, "x")!;
    const md = planMarkdown(b, "x", ["plan", "site", "legal"]);
    expect(md).toContain("# Ember & Wick: the plan");
    expect(md).toContain("**The website**");
    expect(md).not.toContain("**The store**");
    expect(slugBiz("Ember & Wick")).toBe("ember-wick");
  });
});
