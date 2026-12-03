import { describe, expect, it } from "vitest";
import { calc, citedIn, diffCount, findMath, pageStamp, parseLive, passages, pickSources, promptDiff, sourcesBlock, versusScore } from "./agentplus";
import { parseTools } from "./agentstudio";

const FAQ = {
  name: "mug-shop-faq.pdf",
  text: `Shipping
We ship to the US and Canada. Orders over $40 ship free; smaller orders pay $6.

Returns
You can return a mug within 30 days if it is unused. Broken in transit? Send a photo and we send a new one.

Care
Our mugs are dishwasher safe but not microwave safe because of the gold rim.`,
};

describe("docs", () => {
  it("cuts docs into passages and finds the one that fits", () => {
    const list = passages([FAQ], 120);
    expect(list.length).toBeGreaterThan(1);
    const s = pickSources(list, "Can I put the mug in the microwave?");
    expect(s[0].text).toMatch(/microwave safe/);
    expect(s[0].n).toBe(1);
    expect(s[0].doc).toBe("mug-shop-faq.pdf");
    expect(pickSources(list, "How long do returns take?")[0].text).toMatch(/30 days/);
  });
  it("finds nothing for an unrelated question, and splits long paragraphs", () => {
    expect(pickSources(passages([FAQ]), "hello there")).toEqual([]);
    const long = passages([{ name: "x", text: "One sentence here. ".repeat(200) }], 300);
    expect(long.length).toBeGreaterThan(5);
    expect(long.every((p) => p.text.length <= 300)).toBe(true);
  });
  it("numbers the sources and reads which ones an answer cites", () => {
    const s = pickSources(passages([FAQ], 120), "free shipping returns");
    expect(sourcesBlock(s)).toContain('[1] from "mug-shop-faq.pdf"');
    expect(citedIn("Orders over $40 ship free [1].", s)).toEqual([{ n: 1, doc: "mug-shop-faq.pdf" }]);
    expect(citedIn("No citation.", s)).toEqual([]);
  });
});

describe("calculator", () => {
  it("works out sums safely", () => {
    expect(calc("(12.5 + 7) × 3")).toBe(58.5);
    expect(calc("2^3^2")).toBe(512);
    expect(calc("15%*240")).toBe(36);
    expect(calc("1,200 / 4")).toBe(300);
    expect(calc("sqrt(16)+1")).toBe(5);
    expect(calc("-3 + 5")).toBe(2);
  });
  it("refuses anything that isn't a sum", () => {
    expect(calc("alert(1)")).toBeNull();
    expect(calc("1/0")).toBeNull();
    expect(calc("2 +")).toBeNull();
    expect(calc("process.exit()")).toBeNull();
  });
  it("finds the sum in a message", () => {
    expect(findMath("what's 15% of 240?")).toBe("15%*240");
    expect(calc(findMath("If I buy 3 mugs at 18.50 each, that's 3 * 18.50 right?")!)).toBe(55.5);
    expect(findMath("I have 2 cats and 3 dogs")).toBeNull();
    expect(findMath("Open 9-5 on weekdays")).toBeNull();
    expect(findMath("Booked for 12/04/2026")).toBeNull();
    expect(findMath("what is 100 / 4")).toBe("100 / 4");
    expect(calc(findMath("and 250 - 40?")!)).toBe(210);
    expect(calc(findMath("So 3 Classic mugs and a gift box is 3 × $18.50 + $4?")!)).toBe(59.5);
  });
});

describe("versions", () => {
  it("shows what changed between two prompts", () => {
    const d = promptDiff("You are Mugsy.\nBe kind.\nKeep answers short.", "You are Mugsy.\nBe kind and warm.\nKeep answers short.\nAlways offer to help with an order.");
    expect(d.filter((x) => x.op === "same").map((x) => x.text)).toEqual(["You are Mugsy.", "Keep answers short."]);
    expect(diffCount(d)).toEqual({ add: 2, del: 1 });
  });
  it("counts an Agent vs Agent round", () => {
    expect(versusScore({ a: 0, b: 1, at: 0, verdict: "", calls: [{ id: "t1", winner: "b", reason: "" }, { id: "t2", winner: "b", reason: "" }, { id: "t3", winner: "tie", reason: "" }] })).toEqual({ a: 0, b: 2, tie: 1 });
  });
  it("gives the same stamp for the same page", () => {
    const p = { name: "Mugsy", prompt: "x".repeat(50), docs: [FAQ], live: ["calc" as const] };
    expect(pageStamp(p)).toBe(pageStamp({ ...p }));
    expect(pageStamp(p)).not.toBe(pageStamp({ ...p, live: [] }));
  });
});

describe("Kai's real tools", () => {
  it("reads his picks", () => {
    expect(parseLive(["web_search", "Calculator", "news", "made_up"])).toEqual(["search", "calc", "news"]);
    expect(parseLive("calculator")).toEqual([]);
    expect(parseTools('{"tools": [], "mcp": [], "live": ["calculator"]}').live).toEqual(["calc"]);
  });
});
