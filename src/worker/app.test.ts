import { describe, expect, it } from "vitest";
import { cleanPath, FILE_RULES, filesBlock, filterFiles, mergeFiles } from "../shared/app";
import { parseFiles } from "./app";

describe("App Studio files", () => {
  it("accepts only safe relative paths", () => {
    expect(cleanPath("backend/src/app.ts")).toBe("backend/src/app.ts");
    expect(cleanPath("./backend//src/db.ts")).toBe("backend/src/db.ts");
    for (const bad of ["../etc/passwd", "/abs/file", "C:/x.ts", "backend/../../x", "a b.ts", "", "backend/src/"]) expect(cleanPath(bad), bad).toBeNull();
  });

  it("each role writes only where it may", () => {
    const files = [
      { path: "backend/src/app.ts", content: "a" },
      { path: "frontend/index.html", content: "<html>" },
      { path: "database/schema.sql", content: "x" },
      { path: "README.md", content: "r" },
      { path: "backend/test/api.test.ts", content: "t" },
    ];
    expect(filterFiles(files, FILE_RULES.backend).map((f) => f.path)).toEqual(["backend/src/app.ts", "backend/test/api.test.ts"]);
    expect(filterFiles(files, FILE_RULES.database).map((f) => f.path)).toEqual(["database/schema.sql"]);
    expect(filterFiles(files, FILE_RULES.devops).map((f) => f.path)).toEqual(["README.md"]);
    expect(filterFiles(files, FILE_RULES.qa).map((f) => f.path)).toEqual(["backend/test/api.test.ts"]);
    // a bare prefix is not a file
    expect(filterFiles([{ path: "backend/", content: "x" }], FILE_RULES.backend)).toEqual([]);
  });

  it("fixes replace files by path and keep the rest", () => {
    const merged = mergeFiles([{ path: "backend/a.ts", content: "old" }, { path: "backend/b.ts", content: "b" }], [{ path: "backend/a.ts", content: "new" }, { path: "backend/c.ts", content: "c" }]);
    expect(merged).toEqual([
      { path: "backend/a.ts", content: "new" },
      { path: "backend/b.ts", content: "b" },
      { path: "backend/c.ts", content: "c" },
    ]);
  });

  it("parses files written in the FILE protocol, with or without code fences", () => {
    const text = `Here you go.
=== FILE: backend/src/app.ts ===
export const a = 1;
=== END FILE ===
=== FILE: backend/package.json ===
\`\`\`json
{ "name": "x" }
\`\`\`
=== END FILE ===
NOTES:
Uses SQLite.`;
    const out = parseFiles(text);
    expect(out.files).toEqual([
      { path: "backend/src/app.ts", content: "export const a = 1;\n" },
      { path: "backend/package.json", content: '{ "name": "x" }\n' },
    ]);
    expect(out.notes).toBe("Uses SQLite.");
  });

  it("cuts the hand-over when it would be too long", () => {
    const block = filesBlock([{ path: "a.ts", content: "x".repeat(50) }, { path: "b.ts", content: "y".repeat(50) }], 80);
    expect(block).toContain("--- a.ts ---");
    expect(block).toContain("b.ts --- (left out");
  });
});


import { appReviewSchema, appSpecSchema } from "../shared/app";
describe("App Studio hand-overs are read leniently", () => {
  it("missing lists and long text never throw a good answer away", () => {
    const r = appReviewSchema.parse({ verdict: "approved", summary: "Looks good." });
    expect(r).toEqual({ verdict: "approved", summary: "Looks good.", strengths: [], frontend: [], backend: [] });
    const spec = appSpecSchema.parse({ title: "X", features: Array.from({ length: 20 }, (_, i) => ({ id: `F${i}`, name: "n", story: "s".repeat(900), priority: "urgent" })) });
    expect(spec.features).toHaveLength(14);
    expect(spec.features[0].story).toHaveLength(400);
    expect(spec.features[0].priority).toBe("should");
    expect(appReviewSchema.parse({ verdict: "maybe" }).verdict).toBe("revise");
  });
});

import { cleanLine, cleanPlan, langRule } from "./debate";
describe("meetings you can watch", () => {
  it("keeps 2–4 valid people, one language, and clean lines", () => {
    expect(cleanPlan({ title: "T", lang: "id", people: [{ id: "lukas", stance: "a" }, { id: "lukas", stance: "b" }, { id: "rosa", stance: "c" }, { id: "nobody", stance: "d" }] })).toBeNull();
    const p = cleanPlan({ title: "T", lang: "nonsense!!", people: [{ id: "lukas", stance: "a" }, { id: "chloe", stance: "b" }, { id: "theo", stance: "holder only" }] });
    expect(p).toEqual({ title: "T", lang: "en", people: [{ id: "lukas", stance: "a" }, { id: "chloe", stance: "b" }] });
    expect(cleanLine('**Lukas:** "Let\'s test delivery first."', "Lukas")).toBe("Let's test delivery first.");
    expect(langRule("id")).toContain("Indonesian");
    expect(langRule("en")).toContain("English");
  });
});

import { firstTable } from "../shared/launch";
describe("launch kits", () => {
  it("finds the social calendar table", () => {
    const md = "## Calendar\n\nIntro\n\n| Day | Platform | Post copy |\n|---|---|---|\n| 1 | Instagram | **Hello** world |\n| 2 | X | Pre-order by Thursday |\n\nAfter.";
    expect(firstTable(md)).toEqual({ columns: ["Day", "Platform", "Post copy"], rows: [["1", "Instagram", "Hello world"], ["2", "X", "Pre-order by Thursday"]] });
    expect(firstTable("no table here")).toBeNull();
  });
});

import { blocks, notionPageId, richText } from "./notion";
import { nextRunAfter } from "../shared/account";
describe("Send to Notion", () => {
  it("finds the page id in a link and turns Markdown into blocks", () => {
    expect(notionPageId("https://www.notion.so/My-page-0123456789abcdef0123456789abcdef?pvs=4")).toBe("01234567-89ab-cdef-0123-456789abcdef");
    expect(notionPageId("not a page")).toBeNull();
    const b = blocks("## Plan\n\n- **Goal:** 40 orders\n- [ ] Write the post\n1. First\n> A quote\n\n| A | B |\n|---|---|\n| 1 | 2 |") as { type: string }[];
    expect(b.map((x) => x.type)).toEqual(["heading_2", "bulleted_list_item", "to_do", "numbered_list_item", "quote", "code"]);
    expect(richText("**bold** and [a link](https://x.com)").map((r) => r.text.content)).toEqual(["bold", " and ", "a link"]);
  });
});
describe("schedules", () => {
  it("finds the next run for each cadence (UTC)", () => {
    const sun = Date.UTC(2026, 10, 29, 10) / 1000; // Sunday 29 Nov 2026, 10:00 UTC
    expect(new Date(nextRunAfter(sun, "daily", 8, 1) * 1000).toISOString()).toBe("2026-11-30T08:00:00.000Z");
    expect(new Date(nextRunAfter(sun, "daily", 12, 1) * 1000).toISOString()).toBe("2026-11-29T12:00:00.000Z");
    expect(new Date(nextRunAfter(sun, "weekdays", 8, 1) * 1000).toISOString()).toBe("2026-11-30T08:00:00.000Z");
    expect(new Date(nextRunAfter(Date.UTC(2026, 11, 4, 10) / 1000, "weekdays", 8, 1) * 1000).toISOString()).toBe("2026-12-07T08:00:00.000Z");
    expect(new Date(nextRunAfter(sun, "weekly", 9, 3) * 1000).toISOString()).toBe("2026-12-02T09:00:00.000Z");
  });
});
