import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TEMPLATES,
  mergeSegments,
  parseTextTemplate,
  templateSchema,
  transcriptText,
  wordsToSegments,
  type Minutes,
} from "../../shared/meeting";
import { docxText, fillTaggedDocx, isTaggedDocx, markdownToDocx, mdToBlocks, sampleTemplateDocx, sectionsFromDocx, tagData } from "./docx";
import { minutesToMarkdown } from "./outputs";

const minutes: Minutes = {
  title: "Launch sync",
  language: "English",
  summary: "We planned the launch.",
  decisions: ["Budget is $300", "Launch on Dec 5"],
  actionItems: [
    { owner: "Dan", task: "Write 5 posts", due: "Friday", quote: "I'll do five posts", time: "00:18", aiCanHelp: true, aiTask: "Write 5 posts" },
    { owner: "Sam", task: "Call supplier", due: "Not set", quote: "I'll call them", time: "00:40", aiCanHelp: false, aiTask: "" },
  ],
  openQuestions: ["Who designs the logo?"],
  sections: [
    { title: "Summary", content: "We planned the launch." },
    { title: "Key Decisions", content: "- Budget is $300\n- Launch on Dec 5" },
    { title: "Action Items", content: "| Owner | Task | Due |\n|---|---|---|\n| Dan | Write 5 posts | Friday |" },
  ],
};
const info = { title: "Launch sync", date: "25 Nov 2026", attendees: "Dan, Sam", agenda: "" };

async function buf(b: Blob) {
  return b.arrayBuffer();
}

describe("templates", () => {
  it("built-in templates are valid", () => {
    for (const t of BUILT_IN_TEMPLATES) expect(templateSchema.safeParse(t).success, t.id).toBe(true);
    expect(BUILT_IN_TEMPLATES).toHaveLength(6);
  });

  it("parses pasted outlines in several styles", () => {
    const s = parseTextTemplate("# Opening\nWelcome and goals\n## Decisions\n1. Action Items\nNext meeting:");
    expect(s.map((x) => x.title)).toEqual(["Opening", "Decisions", "Action Items", "Next meeting"]);
    expect(s[0].instruction).toBe("Welcome and goals");
    expect(s.find((x) => x.title === "Action Items")?.format).toBe("table");
    expect(s.find((x) => x.title === "Decisions")?.format).toBe("list");
  });

  it("handles Indonesian headings", () => {
    const s = parseTextTemplate("Pembukaan:\nPembahasan:\nKeputusan:\nTindak Lanjut:");
    expect(s.map((x) => x.format)).toEqual(["paragraph", "paragraph", "list", "table"]);
  });
});

describe("transcripts", () => {
  it("merges same-speaker segments with short gaps", () => {
    const merged = mergeSegments([
      { speaker: 0, start: 0, end: 2, text: "Hi" },
      { speaker: 0, start: 2.5, end: 4, text: "there" },
      { speaker: 1, start: 4.2, end: 6, text: "Hello" },
      { speaker: 0, start: 9.5, end: 10, text: "Later" },
    ]);
    expect(merged.map((s) => s.text)).toEqual(["Hi there", "Hello", "Later"]);
  });

  it("groups word-level diarization into segments", () => {
    const segs = wordsToSegments([
      { word: "Hi,", start: 0, end: 0.3, speaker: 0 },
      { word: "Dan.", start: 0.3, end: 0.6, speaker: 0 },
      { word: "Hey!", start: 1, end: 1.3, speaker: 1 },
    ]);
    expect(segs).toHaveLength(2);
    expect(segs[0].text).toBe("Hi, Dan.");
    expect(segs[1].speaker).toBe(1);
  });

  it("formats lines with names and timestamps", () => {
    const t = transcriptText(
      { segments: [{ speaker: 1, start: 75, end: 80, text: "Deal." }], language: "en", duration: 80, provider: "demo" },
      { 1: "Sam" },
    );
    expect(t).toBe("[01:15] Sam: Deal.");
  });
});

describe("minutes output", () => {
  it("follows the template order and fills missing sections", () => {
    const md = minutesToMarkdown(minutes, BUILT_IN_TEMPLATES[0], info, true);
    const headings = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(headings).toEqual(BUILT_IN_TEMPLATES[0].sections.map((s) => s.title));
    expect(md).toContain("## Discussion Highlights\n\nNot discussed");
    expect(md).toContain("reviewed by Jason");
  });

  it("parses markdown blocks incl. tables", () => {
    const b = mdToBlocks("# T\n\nPara **bold**\n- item\n| A | B |\n|---|---|\n| 1 | 2 |");
    expect(b.map((x) => x.kind)).toEqual(["h", "p", "li", "table"]);
    const table = b[3] as { kind: "table"; rows: string[][] };
    expect(table.rows).toEqual([
      ["A", "B"],
      ["1", "2"],
    ]);
  });
});

describe("word documents", () => {
  it("builds a valid default docx", async () => {
    const md = minutesToMarkdown(minutes, BUILT_IN_TEMPLATES[0], info, false);
    const b = await buf(markdownToDocx(md));
    const text = docxText(b);
    expect(text).toContain("Launch sync");
    expect(text).toContain("Budget is $300");
    expect(new PizZip(b).file("word/document.xml")!.asText()).toContain("<w:tbl>");
  });

  it("fills a tagged template (sample) with real values", async () => {
    const sample = await buf(sampleTemplateDocx());
    expect(isTaggedDocx(sample)).toBe(true);
    const out = await buf(fillTaggedDocx(sample, tagData(minutes, info, "# x")));
    const text = docxText(out);
    expect(text).toContain("Launch sync");
    expect(text).toContain("Budget is $300");
    expect(text).toContain("Launch on Dec 5");
    expect(text).toContain("Write 5 posts");
    expect(text).toContain("Call supplier");
    expect(text).not.toMatch(/\{[#/]?[a-z_]+\}/);
  });

  it("reads headings from an untagged template and keeps its section properties", async () => {
    const styled = await buf(markdownToDocx("# Minutes of Meeting\n## Opening\nsome text\n## Discussion\n## Decisions\n## Follow-up"));
    expect(isTaggedDocx(styled)).toBe(false);
    expect(sectionsFromDocx(styled).map((s) => s.title)).toEqual(["Opening", "Discussion", "Decisions", "Follow-up"]);
    const out = await buf(markdownToDocx("# New\n## Opening\nHello", styled));
    const xml = new PizZip(out).file("word/document.xml")!.asText();
    expect(xml).toContain("<w:sectPr");
    expect(docxText(out)).toContain("Hello");
    expect(docxText(out)).not.toContain("some text");
  });
});
