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
    expect(cellNumber("Rp 25.000")).toBe(25000);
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
        ["Produk", "Harga", "Modal", "Stok", "Terjual"],
        ["Lilin Vanilla", "Rp 120.000", "Rp 45.000", 30, 60],
        ["Lilin Kopi", "Rp 100.000", "Rp 85.000", 200, 40],
        ["", "", "", "", ""],
      ],
      "candles.xlsx",
    );
    expect(f.products).toBe(2);
    expect(f.columns).toMatchObject({ name: "Produk", price: "Harga", cost: "Modal", stock: "Stok", sold: "Terjual" });
    expect(f.markdown).toContain("candles.xlsx");
    expect(f.markdown).toContain("| Lilin Vanilla | 120,000 | 45,000 | 75,000 | 62.5% | 30 | 60 | 15 |");
    expect(f.markdown).toContain("| Lilin Kopi | 100,000 | 85,000 | 15,000 | 15% | 200 | 40 | 150 |");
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
