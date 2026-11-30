import { describe, expect, it } from "vitest";
import { CREATIVE_ROLES, CREATIVE_SECTIONS, imageBrief, scriptToSrt, tables, toSeconds } from "./creative";
import { CREATIVE_IDS, TEAM_BY_ID } from "./team";

describe("Creative Studio", () => {
  it("has one section per person, in studio order", () => {
    expect(CREATIVE_SECTIONS.map((s) => s.role)).toEqual([...CREATIVE_ROLES]);
    expect(CREATIVE_SECTIONS.map((s) => s.who)).toEqual(CREATIVE_IDS);
    for (const id of CREATIVE_IDS) expect(TEAM_BY_ID[id].creative).toBe(true);
  });

  it("reads timecodes", () => {
    expect(toSeconds("0:03")).toBe(3);
    expect(toSeconds("00:01:02")).toBe(62);
    expect(toSeconds("4s")).toBe(4);
    expect(toSeconds("0:02.5")).toBe(2.5);
    expect(toSeconds("intro")).toBeNull();
  });

  it("turns a timed script into captions", () => {
    const md = `## Script

| Time | Voice-over | On screen |
|---|---|---|
| 0:00–0:03 | "Every candle starts as a block of wax." | Close-up of wax |
| 0:03–0:07 | We melt it slowly, at the right temperature. | Pouring |
| 0:07–0:09 | (music only) | Logo |
| 0:09 | Light one tonight. | CTA |

Caption: hand-poured, one by one.`;
    const srt = scriptToSrt(md)!;
    expect(srt).toContain("1\n00:00:00,000 --> 00:00:03,000\nEvery candle starts as a block of wax.");
    expect(srt).toContain("2\n00:00:03,000 --> 00:00:07,000\nWe melt it slowly, at the right temperature.");
    expect(srt).not.toContain("music only");
    expect(srt).toMatch(/3\n00:00:09,000 --> 00:00:1\d,\d{3}\nLight one tonight\./);
  });

  it("finds no captions without a timed table", () => {
    expect(scriptToSrt("## Script\n\nJust words.")).toBeNull();
  });

  it("finds every table and Valentina's brief", () => {
    expect(tables("| a | b |\n|---|---|\n| 1 | 2 |\n\ntext\n\n| c |\n|---|\n| 3 |")).toHaveLength(2);
    expect(imageBrief("Concepts…\n\nImage brief: A warm close-up of hands pouring wax into a jar, soft light, space on the left.")).toMatch(/^A warm close-up/);
    expect(imageBrief("**Image brief:** a short one")).toBeNull();
  });
});
