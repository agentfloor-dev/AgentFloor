import { describe, expect, it } from "vitest";
import { cellNumber, COMMERCE_ROLES, COMMERCE_SECTIONS, productFacts } from "./commerce";
import { COMMERCE_IDS, TEAM_BY_ID } from "./team";

describe("Commerce Desk", () => {
  it("has one section per person, in desk order", () => {
    expect(COMMERCE_SECTIONS.map((s) => s.role)).toEqual([...COMMERCE_ROLES]);
    expect(COMMERCE_SECTIONS.map((s) => s.who)).toEqual(COMMERCE_IDS);
    for (const id of COMMERCE_IDS) expect(TEAM_BY_ID[id].commerce).toBe(true);
  });

  it("reads numbers the way shops write them", () => {
    expect(cellNumber("€25.000")).toBe(25000);
    expect(cellNumber("$12.50")).toBe(12.5);
    expect(cellNumber("1,200")).toBe(1200);
    expect(cellNumber("4,5")).toBe(4.5);
    expect(cellNumber("1.234.567,89")).toBe(1234567.89);
    expect(cellNumber("1,234,567.89")).toBe(1234567.89);
    expect(cellNumber(42)).toBe(42);
    expect(cellNumber("n/a")).toBeNull();
    expect(cellNumber(null)).toBeNull();
  });

  it("works out margins and stock cover by code", () => {
    const f = productFacts(
      [
        ["Product", "Price", "Cost", "Stock", "Sold"],
        ["Vanilla Candle", "$120.00", "$45.00", 30, 60],
        ["Coffee Candle", "$100.00", "$85.00", 200, 40],
        ["", "", "", "", ""],
      ],
      "candles.xlsx",
    );
    expect(f.products).toBe(2);
    expect(f.columns).toMatchObject({ name: "Product", price: "Price", cost: "Cost", stock: "Stock", sold: "Sold" });
    expect(f.markdown).toContain("candles.xlsx");
    expect(f.markdown).toContain("| Vanilla Candle | 120 | 45 | 75 | 62.5% | 30 | 60 | 15 |");
    expect(f.markdown).toContain("| Coffee Candle | 100 | 85 | 15 | 15% | 200 | 40 | 150 |");
    expect(f.markdown).toContain("Average margin 38.8%");
    expect(f.markdown).toContain("1 product has a margin under 20%");
    expect(f.markdown).toContain("Nothing is under 14 days");
  });

  it("summarises ratings and quotes the low reviews first", () => {
    const f = productFacts([
      ["Rating", "Review"],
      [5, "Smells amazing"],
      [1, "Arrived broken | box too small"],
      [4, "Nice"],
    ]);
    expect(f.reviews).toBe(3);
    expect(f.markdown).toContain("Average rating 3.33 from 3 ratings. 5★ 1 · 4★ 1 · 3★ 0 · 2★ 0 · 1★ 1.");
    const lines = f.markdown.split("\n");
    expect(lines.findIndex((l) => l.includes("Arrived broken / box too small"))).toBeLessThan(lines.findIndex((l) => l.includes("Smells amazing")));
  });

  it("finds nothing in an unrelated sheet", () => {
    expect(productFacts([["Date", "Note"], ["Mon", "hello"]]).markdown).toBe("");
  });
});

// ---- the desk's new tools ---------------------------------------------------------------------------
import { icsCalendar, listingProducts, marketplaceCsv, parseReviewsText, priceMaths, pricesFrom, ratingSpread, restockPlan, stockFrom, toCsv, weekCompare } from "./commerce";

const MARGOT = `## Product listings

### Stoneware Mug, Sand
**Title:** Stoneware Mug, Sand Glaze, 12 oz, Hand-Glazed Coffee Cup
**Description:** A hand-glazed mug that keeps your coffee warm and feels good in the hand.
**Bullets:**
- Hand-glazed, so no two are the same
- Holds 12 oz
- Dishwasher safe
**Specs:**
| Spec | Value |
| --- | --- |
| Capacity | 12 oz |
| Material | Stoneware |
| Height | [height] |
**Search words:** stoneware mug, handmade mug, coffee cup, a-very-long-search-word-over-twenty

### Mug Set of Two
**Title:** Mug Set of Two, Sand and Moss
**Description:**
Two mugs, gift-boxed.

**Bullets:**
- Gift-ready box
**Search words:** mug set, gift for her

### Photo shot list
1. Front on white
`;

describe("listingProducts", () => {
  it("reads each product's labelled parts and skips the shot list", () => {
    const p = listingProducts(MARGOT);
    expect(p.map((x) => x.name)).toEqual(["Stoneware Mug, Sand", "Mug Set of Two"]);
    expect(p[0].title).toMatch(/^Stoneware Mug, Sand Glaze/);
    expect(p[0].bullets).toHaveLength(3);
    expect(p[0].specs).toContainEqual(["Material", "Stoneware"]);
    expect(p[0].searchWords).toContain("handmade mug");
    expect(p[1].description).toBe("Two mugs, gift-boxed.");
    expect(p[1].bullets).toEqual(["Gift-ready box"]);
  });
});

describe("marketplaceCsv", () => {
  const rows = listingProducts(MARGOT).map((product, i) => ({ product, price: i ? 44 : 24, cost: 9, stock: i ? null : 120 }));
  it("writes Shopify's columns, as drafts", () => {
    const csv = marketplaceCsv("shopify", rows, { vendor: "Kiln & Co" });
    const lines = csv.split("\r\n");
    expect(lines[0].startsWith("Title,URL handle,Description,Vendor")).toBe(true);
    expect(lines[1]).toContain("stoneware-mug-sand");
    expect(lines[1]).toContain(",draft,");
    expect(lines[1]).toContain("24.00");
  });
  it("keeps Etsy tags to 13 of up to 20 characters", () => {
    const csv = marketplaceCsv("etsy", rows);
    expect(csv).toContain("stoneware mug,handmade mug,coffee cup");
    expect(csv).not.toContain("a-very-long-search-word");
    expect(csv).toContain(",USD,");
  });
  it("fills Amazon's five bullet points and WooCommerce's draft flag", () => {
    expect(marketplaceCsv("amazon", rows).split("\r\n")[0]).toContain("bullet_point5");
    expect(marketplaceCsv("woocommerce", rows).split("\r\n")[1]).toMatch(/^simple,STONEWARE-MUG-SAND-1,/);
  });
});

describe("toCsv", () => {
  it("quotes commas, quotes and new lines, and defuses formulas", () => {
    expect(toCsv([["a,b", 'say "hi"', "=SUM(A1)", 3]])).toBe('"a,b","say ""hi""",SUM(A1),3\r\n');
  });
});

describe("priceMaths", () => {
  const base = { price: 24, cost: 9, feePct: 2.9, feeFixed: 0.3, shipping: 3, discountPct: 0, fixedSpend: 0, targetMargin: 40 };
  it("works out profit and margin after fees and shipping", () => {
    const o = priceMaths(base);
    expect(o.fees).toBeCloseTo(0.996, 2);
    expect(o.profit).toBeCloseTo(11, 1);
    expect(o.salesNeeded).toBeNull();
  });
  it("says how many more sales a discount needs, and the break-even", () => {
    const o = priceMaths({ ...base, discountPct: 20, fixedSpend: 100 });
    expect(o.salePrice).toBe(19.2);
    expect(o.salesNeeded!).toBeGreaterThan(1.5);
    expect(o.breakEven).toBe(Math.ceil(100 / o.profit));
  });
  it("finds the price for a target margin", () => {
    const o = priceMaths(base);
    const check = priceMaths({ ...base, price: o.priceForTarget! });
    expect(check.marginFull).toBeGreaterThanOrEqual(0.399);
  });
});

describe("restockPlan", () => {
  it("orders the products that run out first, with dates and quantities", () => {
    const plan = restockPlan(
      [
        { name: "Slow", stock: 300, sold: 30 },
        { name: "Fast", stock: 20, sold: 60 },
        { name: "Unknown", stock: 5, sold: null },
      ],
      { leadDays: 14, safetyDays: 7, coverDays: 60 },
      new Date("2026-12-01T10:00:00Z"),
    );
    expect(plan.map((l) => l.name)).toEqual(["Fast", "Slow", "Unknown"]);
    expect(plan[0]).toMatchObject({ status: "now", orderBy: "2026-12-01", qty: 120, reorderPoint: 42 });
    expect(plan[1]).toMatchObject({ status: "ok", orderBy: "2027-09-06", reorderPoint: 21 });
    expect(plan[2].status).toBe("unknown");
  });
  it("reads Sven's stock table", () => {
    const rows = stockFrom("| Product | Stock | Sold / month | Days of stock |\n| --- | --- | --- | --- |\n| Mug | 120 | 45 | 80 |");
    expect(rows[0]).toMatchObject({ name: "Mug", stock: 120, sold: 45 });
  });
});

describe("icsCalendar", () => {
  it("writes all-day events with an alert, escaped and folded", () => {
    const ics = icsCalendar([{ date: "2026-12-14", title: "Reorder Mug, Sand; 120 units", uid: "abc", description: "x".repeat(200) }], new Date("2026-12-01T00:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20261214\r\nDTEND;VALUE=DATE:20261215");
    expect(ics).toContain("SUMMARY:Reorder Mug\\, Sand\; 120 units");
    expect(ics).toContain("TRIGGER:PT9H");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });
});

describe("reviews", () => {
  it("reads pasted reviews with or without a rating", () => {
    const r = parseReviewsText("5★ Lovely glaze\n2/5 - Box too thin\n★★★★ Nice\n2 mugs arrived broken\n4 stars great gift");
    expect(r.map((x) => x.stars)).toEqual([5, 2, 4, null, 4]);
    expect(r[3].text).toBe("2 mugs arrived broken");
  });
  it("counts the rating spread", () => {
    const s = ratingSpread([{ stars: 5, text: "" }, { stars: 4.6, text: "" }, { stars: 1, text: "" }, { stars: null, text: "x" }]);
    expect(s.count).toBe(3);
    expect(s.buckets.find((b) => b.stars === 5)!.n).toBe(2);
  });
  it("keeps the rows and reviews of a sheet for later", () => {
    const f = productFacts([["Product", "Price", "Stock", "Sold", "Rating", "Review"], ["Mug", "24", "100", "30", "5", "Lovely"]]);
    expect(f.items[0]).toMatchObject({ name: "Mug", price: 24, stock: 100, sold: 30 });
    expect(f.reviewList).toEqual([{ stars: 5, text: "Lovely" }]);
  });
});

describe("weekCompare and pricesFrom", () => {
  it("compares two weeks by product name", () => {
    const row = (name: string, sold: number, price = 24) => ({ name, price, cost: null, stock: 50, sold });
    const c = weekCompare([row("Mug Sand", 30), row("Old Bowl", 4)], [row("Mug sand", 45, 26), row("New Plate", 10)]);
    expect(c.lines.map((l) => l.status)).toEqual(["both", "new", "gone"]);
    expect(c.markdown).toContain("+50%");
    expect(c.markdown).toContain("Price changed: Mug sand 24 → 26");
  });
  it("reads Arjun's prices", () => {
    expect(pricesFrom("| Product | Cost | Price | Margin |\n| --- | --- | --- | --- |\n| Mug | 9.00 | $24.00 | 62% |")[0]).toEqual({ name: "Mug", price: 24, cost: 9 });
  });
});

