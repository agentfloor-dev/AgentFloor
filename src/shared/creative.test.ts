import { describe, expect, it } from "vitest";
import { aspectOf, coldOpen, creativeVoiceSchema, CREATIVE_ROLES, CREATIVE_SECTIONS, framesBrief, hookTest, imageBrief, scriptCues, scriptToSrt, storyboardShots, tables, thumbTitles, toSeconds } from "./creative";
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

  it("keeps the on-screen text with each spoken line", () => {
    const cues = scriptCues(`| Time | Voice-over | On screen |\n|---|---|---|\n| 0:00–0:03 | Smell that? | **AUTUMN** |\n| 0:03–0:06 | (music only: soft guitar, a match strikes) | Logo |\n| 0:06 | Out Friday. | CTA |`);
    expect(cues).toEqual([
      { a: 0, b: 3, text: "Smell that?", onScreen: "AUTUMN" },
      { a: 6, b: expect.any(Number), text: "Out Friday.", onScreen: "CTA" },
    ]);
  });

  it("reads Dante's hook test and finds the winner", () => {
    const t = hookTest(`## Concept\n\n| Hook | Stops the scroll | Clear in 2 s | True to the idea |\n|---|---|---|---|\n| "Smell that?" | 4 | 5 | 4 |\n| A match strikes | 5 | 4 | 5 |\n| Wax melting | 3 | 3 | 4 |\n\n**Winner:** the match.`)!;
    expect(t.columns).toHaveLength(3);
    expect(t.hooks.map((h) => h.total)).toEqual([13, 14, 10]);
    expect(t.winner).toBe(1);
    expect(t.hooks[0].hook).toBe("Smell that?");
    const tie = hookTest(`| Hook | A | B |\n|---|---|---|\n| 1. Match strike | 4 | 4 |\n| 2. Before and after cut | 5 | 3 |\n\n**Winner:** the before and after cut, because it shows the change.`)!;
    expect(tie.winner).toBe(1);
    expect(hookTest("| # | Shot |\n|---|---|\n| 1 | Wide |")).toBeNull();
  });

  it("reads Valentina's title words and Soren's frames brief", () => {
    expect(thumbTitles("Some concepts.\n\n**Title text:** Autumn in a jar | \"Light it\" | Hand-poured\n\nImage brief: ...")).toEqual(["Autumn in a jar", "Light it", "Hand-poured"]);
    expect(thumbTitles("No titles here")).toEqual([]);
    expect(framesBrief("Edit checklist.\n\nFrames brief: a storyboard sheet of six equal panels, panel 1: a candle")).toMatch(/^a storyboard sheet/);
  });

  it("times the storyboard shots and reads the cold open", () => {
    const shots = storyboardShots(`| # | Time | Shot | Camera and motion | On-screen text | Transition |\n|---|---|---|---|---|---|\n| 1 | 0:00–0:02 | Match strikes | Macro | SMELL THAT? | Cut |\n| 2 | 0:02 | Wax pours | Slow push | — | Dissolve |`);
    expect(shots[0]).toMatchObject({ a: 0, b: 2, shot: "Match strikes", onScreen: "SMELL THAT?" });
    expect(shots[1].a).toBe(2);
    const lines = coldOpen(`| Voice | Line |\n|---|---|\n| Host | What does autumn smell like? |\n| Guest | Smoke, apples and old books. |\n| Host | (laughs) |`);
    expect(lines).toEqual([
      { speaker: "Host", text: "What does autumn smell like?" },
      { speaker: "Guest", text: "Smoke, apples and old books." },
    ]);
  });

  it("picks the video shape and limits voice-overs", () => {
    expect(aspectOf("A 30-second Reel, vertical 9:16")).toBe("9:16");
    expect(aspectOf("A 3-minute YouTube video, 16:9")).toBe("16:9");
    const ok = { visitorId: "v_" + "a".repeat(20), lines: [{ text: "Hello there.", voice: "thalia" }] };
    expect(creativeVoiceSchema.safeParse(ok).success).toBe(true);
    expect(creativeVoiceSchema.safeParse({ ...ok, lines: [{ text: "Hi", voice: "zeus" }] }).success).toBe(false);
    expect(creativeVoiceSchema.safeParse({ ...ok, lines: Array.from({ length: 8 }, () => ({ text: "x".repeat(350), voice: "luna" })) }).success).toBe(false);
  });
});
