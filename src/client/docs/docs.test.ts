import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { cleanPlan, languagesIn, type WorkbookSpec } from "../../shared/docs";
import { markdownToDocx } from "../meeting/docx";
import { parseCsv } from "./attach";
import { buildDeck } from "./deck";
import { buildTable, executePlan, profileTable, toNumber } from "./sheet";
import { applyTranslations, batches, extractUnits } from "./translate";
import { buildWorkbook, validateFormula } from "./workbook";

// Deterministic sample sales data: 2,000 rows
function salesCsv() {
  const products = ["Latte", "Croissant", "Espresso", "Bagel", "Tea"];
  const regions = ["North", "South", "East"];
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lines = ["Date,Product,Region,Units,Revenue"];
  const rows: { date: string; product: string; region: string; units: number; revenue: number }[] = [];
  for (let i = 0; i < 2000; i++) {
    const d = new Date(Date.UTC(2026, Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 28)));
    const product = products[Math.floor(rnd() * products.length)];
    const region = regions[Math.floor(rnd() * regions.length)];
    const units = 1 + Math.floor(rnd() * 20);
    const revenue = Math.round(units * (2 + rnd() * 3) * 100) / 100;
    rows.push({ date: d.toISOString().slice(0, 10), product, region, units, revenue });
    lines.push(`${d.toISOString().slice(0, 10)},${product},${region},${units},"${revenue.toLocaleString("en-US")}"`);
  }
  return { csv: lines.join("\n"), rows };
}

describe("parsing", () => {
  it("parses numbers in common formats", () => {
    expect(toNumber("1,234.50")).toBe(1234.5);
    expect(toNumber("1.234,50")).toBe(1234.5);
    expect(toNumber("Rp 12.000")).toBe(12000);
    expect(toNumber("$9.99")).toBe(9.99);
    expect(toNumber("15%")).toBeCloseTo(0.15);
    expect(toNumber("12,5")).toBe(12.5);
    expect(toNumber("abc")).toBeNull();
  });

  it("parses CSV with quotes, separators and newlines", () => {
    expect(parseCsv('a;b\n"x;y";2\n')).toEqual([
      ["a", "b"],
      ["x;y", "2"],
    ]);
    expect(parseCsv('name,note\n"Ann","line1\nline2"\n"Bob","say ""hi"""')).toEqual([
      ["name", "note"],
      ["Ann", "line1\nline2"],
      ["Bob", 'say "hi"'],
    ]);
  });

  it("detects language names in instructions", () => {
    expect(languagesIn("Translate into Japanese and Spanish")).toEqual(["Japanese", "Spanish"]);
    expect(languagesIn("terjemahkan ke bahasa Jepang")).toContain("Japanese");
  });
});

describe("analysis plan executor (2,000 rows)", () => {
  const { csv, rows } = salesCsv();
  const table = buildTable(parseCsv(csv));

  it("types columns and profiles the sheet", () => {
    expect(table.types).toMatchObject({ Date: "date", Product: "category", Region: "category", Units: "number", Revenue: "number" });
    const p = profileTable(table, "sales.csv", "CSV");
    expect(p.rowCount).toBe(2000);
    expect(p.columns.find((c) => c.name === "Units")?.sum).toBe(rows.reduce((a, r) => a + r.units, 0));
  });

  it("computes totals, group-bys, top-N and monthly buckets exactly", () => {
    const plan = cleanPlan({
      queries: [
        { title: "Totals", ops: [{ op: "groupBy", by: [], metrics: [{ fn: "sum", column: "Revenue", as: "Revenue" }, { fn: "count", as: "Orders" }] }] },
        {
          title: "By product",
          ops: [
            { op: "groupBy", by: ["Product"], metrics: [{ fn: "sum", column: "Revenue", as: "Revenue" }] },
            { op: "sort", column: "Revenue", dir: "desc" },
            { op: "topN", n: 2 },
          ],
        },
        {
          title: "North by month",
          ops: [
            { op: "filter", column: "Region", cmp: "=", value: "north" },
            { op: "dateBucket", column: "Date", unit: "month", as: "Month" },
            { op: "groupBy", by: ["Month"], metrics: [{ fn: "sum", column: "Units", as: "Units" }] },
            { op: "percentChange", column: "Units", as: "Change %" },
          ],
        },
        { title: "Bad", ops: [{ op: "groupBy", by: ["Nope"], metrics: [{ fn: "count", as: "n" }] }] },
      ],
      charts: [{ query: 1, type: "bar", x: "Product", y: ["Revenue"], title: "Top products" }],
    })!;
    expect(plan).not.toBeNull();
    const res = executePlan(table, plan);

    const total = Math.round(rows.reduce((a, r) => a + r.revenue, 0) * 1e6) / 1e6;
    expect(res[0].rows[0][0]).toBeCloseTo(total, 6);
    expect(res[0].rows[0][1]).toBe(2000);

    const byProduct = new Map<string, number>();
    for (const r of rows) byProduct.set(r.product, (byProduct.get(r.product) ?? 0) + r.revenue);
    const top2 = [...byProduct.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
    expect(res[1].rows.map((r) => r[0])).toEqual(top2.map(([p]) => p));
    expect(res[1].rows[0][1]).toBeCloseTo(top2[0][1], 6);

    const north = new Map<string, number>();
    for (const r of rows.filter((r) => r.region === "North")) north.set(r.date.slice(0, 7), (north.get(r.date.slice(0, 7)) ?? 0) + r.units);
    const months = [...north.keys()].sort();
    expect(res[2].rows.map((r) => r[0])).toEqual(months);
    expect(res[2].rows.map((r) => r[1])).toEqual(months.map((m) => north.get(m)));
    expect(res[2].rows[0][2]).toBeNull();

    expect(res[3].error).toMatch(/Unknown column/);
  });

  it("drops invalid ops instead of failing the whole plan", () => {
    const plan = cleanPlan({ queries: [{ title: "x", ops: [{ op: "explode" }, { op: "topN", n: 3 }] }], charts: [{ query: 0, type: "radar" }] });
    expect(plan?.queries[0].ops).toEqual([{ op: "topN", n: 3 }]);
    expect(plan?.charts).toEqual([]);
  });
});

describe("workbooks", () => {
  const spec: WorkbookSpec = {
    title: "Budget",
    sheets: [
      {
        name: "Budget",
        columns: [{ header: "Item" }, { header: "Qty", format: "number" }, { header: "Cost", format: "currency" }, { header: "Total", format: "currency" }],
        rows: [
          ["Venue", "1", "800", "=B2*C2"],
          ["Food", "30", "25", "=B3*C3"],
          ["Bad", "1", "1", "=Z99*2"],
        ],
        totalsRow: true,
      },
    ],
  };

  it("validates formula references", () => {
    expect(validateFormula("SUM(D2:D4)", spec, 0)).toBeNull();
    expect(validateFormula("Z99*2", spec, 0)).toMatch(/outside/);
    expect(validateFormula("'Other'!A1", spec, 0)).toMatch(/sheet/);
  });

  it("builds an xlsx with live formulas and reports bad ones", async () => {
    const { blob, issues } = await buildWorkbook(spec);
    expect(issues.map((i) => i.cell)).toEqual(["D4"]);
    const zip = new PizZip(await blob.arrayBuffer());
    const sheet = zip.file("xl/worksheets/sheet1.xml")!.asText();
    expect(sheet).toContain("<f>B2*C2</f>");
    expect(sheet).toContain("<f>SUM(D2:D4)</f>");
  });
});

describe("decks", () => {
  it("builds a valid pptx with every layout", async () => {
    const blob = await buildDeck({
      title: "Pitch",
      theme: "midnight",
      slides: [
        { layout: "title", title: "Pitch", subtitle: "Sub" },
        { layout: "bullets", title: "Points", bullets: ["a", "b"] },
        { layout: "two-column", title: "Compare", left: ["x"], right: ["y"], leftTitle: "L", rightTitle: "R" },
        { layout: "quote", title: "Q", quote: "Hello", author: "Me" },
        { layout: "stats", title: "Numbers", stats: [{ value: "3x", label: "faster" }] },
        { layout: "image-placeholder", title: "Pic", imageBrief: "a cat", notes: "say hi" },
        { layout: "section", title: "Thanks" },
      ],
    });
    const zip = new PizZip(await blob.arrayBuffer());
    expect(Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))).toHaveLength(7);
  });
});

describe("format-preserving translation", () => {
  it("swaps run text and keeps bold formatting and tables", async () => {
    const src = await markdownToDocx("# Title\nHello **bold world** and more\n| A | B |\n|---|---|\n| one | two |\n2026").arrayBuffer();
    const { zip, units } = extractUnits(src, "docx");
    expect(units.map((u) => u.runs.join(""))).toEqual(["Title", "Hello bold world and more", "A", "B", "one", "two"]);
    expect(batches(units)).toHaveLength(1);
    const translated = units.map((u) => u.runs.map((r) => r.toUpperCase()));
    const out = await applyTranslations(zip, units, translated, "docx").arrayBuffer();
    const xml = new PizZip(out).file("word/document.xml")!.asText();
    expect(xml).toContain("BOLD WORLD");
    expect(xml).toContain("HELLO ");
    expect(xml.match(/<w:b\/>/g)?.length).toBe((new PizZip(src).file("word/document.xml")!.asText().match(/<w:b\/>/g) ?? []).length);
    expect(xml).toContain("<w:tbl>");
    expect(xml).toContain("2026");
  });
});

describe("deck images (phase 4)", () => {
  it("embeds Pablo's image in an image-placeholder slide", async () => {
    const { buildDeck } = await import("./deck");
    const PizZip = (await import("pizzip")).default;
    // 1×1 PNG
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const spec = {
      title: "Test",
      theme: "agentfloor" as const,
      slides: [
        { layout: "title" as const, title: "Hello" },
        { layout: "image-placeholder" as const, title: "Picture", imageBrief: "a cat" },
      ],
    };
    const blob = await buildDeck(spec, "agentfloor", { 1: { dataUrl: png, width: 1, height: 1, prompt: "a cat", provider: "demo", model: "demo" } });
    const zip = new PizZip(await blob.arrayBuffer());
    const media = Object.keys(zip.files).filter((f) => f.startsWith("ppt/media/") && !f.endsWith("/"));
    expect(media).toEqual(["ppt/media/image-2-1.png"]);
    expect(zip.file("ppt/slides/slide2.xml")!.asText()).toContain("AI-generated");
  });
});
