import { describe, expect, it } from "vitest";
import { aspectOf, cameraMove, coldOpen, contrastRatio, creativeVoiceSchema, CREATIVE_ROLES, CREATIVE_SECTIONS, cuesToSrt, fallbackShorts, framesBrief, hookTest, imageBrief, imageBriefs, musicOf, panelForShots, parseShorts, scriptCues, scriptToSrt, storyboardShots, tables, thumbTitles, toSeconds, transitionOf } from "./creative";
import { CREATIVE_IDS, TEAM_BY_ID } from "./team";

describe("Creative Studio", () => {
  it("has one section per person, in studio order", () => {
    expect(CREATIVE_SECTIONS.map((s) => s.role)).toEqual([...CREATIVE_ROLES]);
    expect(CREATIVE_SECTIONS.slice(0, 5).map((s) => s.who)).toEqual(CREATIVE_IDS);
    // Hazel comes back at the end to cut the Shorts
    expect(CREATIVE_SECTIONS.at(-1)).toMatchObject({ role: "shorts", who: "hazel" });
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

  describe("level 2", () => {
    const script = `## Script

| Time | Voice-over | On screen |
|---|---|---|
| 0:00–0:03 | Your coffee is lying to you. | "THE TRUTH" |
| 0:03–0:08 | Most beans are roasted weeks before you buy them. | Roast date label |
| 0:08–0:14 | Fresh beans bloom when hot water hits them. | Bloom close-up |
| 0:14–0:20 | Look for a roast date, not a best-before date. | "ROAST DATE" |
| 0:20–0:25 | Grind right before you brew. | Grinder |
| 0:25–0:30 | Follow for a cup that tastes like it should. | CTA |`;
    const cues = scriptCues(script);

    it("snaps Hazel's Shorts to whole script lines", () => {
      const md = `## Three Shorts

| # | From | To | Hook on screen | Caption |
|---|---|---|---|---|
| 1 | 0:00 | 0:14 | Your coffee is lying | Why fresh beans bloom. |
| 2 | 0:14 | 0:25 | Check this date | The one label that matters. |
| 3 | 0:13 | 0:30 | **Grind it last** | "Two habits, better coffee." |
| 4 | 0:00 | 0:14 | Repeat | Same as one |`;
      const shorts = parseShorts(md, cues);
      expect(shorts).toHaveLength(3);
      expect(shorts[0]).toMatchObject({ first: 0, last: 2, a: 0, b: 14, hook: "Your coffee is lying", caption: "Why fresh beans bloom." });
      expect(shorts[1]).toMatchObject({ first: 3, last: 4, a: 14, b: 25 });
      // 0:13 is inside the slack of the line starting at 0:14
      expect(shorts[2]).toMatchObject({ first: 3, last: 5, hook: "Grind it last", caption: "Two habits, better coffee." });
    });

    it("reads a Time range column and drops rows that match no line", () => {
      const md = `| # | Time | Hook | Caption |
|---|---|---|---|
| 1 | 0:03–0:08 | Weeks old | x |
| 2 | 1:00–1:20 | Nothing there | y |`;
      expect(parseShorts(md, cues)).toEqual([{ a: 3, b: 8, first: 1, last: 1, hook: "Weeks old", caption: "x" }]);
      expect(parseShorts("no table", cues)).toEqual([]);
    });

    it("picks three stretches by code for older kits", () => {
      const s = fallbackShorts(cues);
      expect(s).toHaveLength(3);
      expect(s[0].first).toBe(0);
      expect(s[2].last).toBe(cues.length - 1);
      for (const x of s) expect(x.b - x.a).toBeGreaterThanOrEqual(14);
      expect(fallbackShorts([])).toEqual([]);
    });

    it("turns lines into captions with any timing", () => {
      expect(cuesToSrt([{ a: 0.2, b: 2.75, text: "Hi" }])).toBe("1\n00:00:00,200 --> 00:00:02,750\nHi\n");
    });

    it("reads Soren's camera moves and transitions", () => {
      expect(cameraMove("Slow push in on the cup")).toBe("in");
      expect(cameraMove("Pull back to reveal the kitchen")).toBe("out");
      expect(cameraMove("Pan left across the shelf")).toBe("left");
      expect(cameraMove("Tracking right with the hand")).toBe("right");
      expect(cameraMove("Tilt up to the face")).toBe("up");
      expect(cameraMove("Static, locked off")).toBe("still");
      expect(cameraMove("")).toBe("in");
      expect(transitionOf("Whip pan")).toBe("whip");
      expect(transitionOf("Cross-dissolve")).toBe("fade");
      expect(transitionOf("Punch-in zoom")).toBe("zoom");
      expect(transitionOf("Flash to white")).toBe("flash");
      expect(transitionOf("Hard cut")).toBe("cut");
    });

    it("matches Pablo's panels to the shots Soren named", () => {
      const board = `| # | Time | Shot | Camera and motion | On-screen text | Transition |
|---|---|---|---|---|---|
| 1 | 0:00–0:03 | Cup | Push in | "THE TRUTH" | Whip |
| 2 | 0:03–0:08 | Label | Static | — | Cut |
| 3 | 0:08–0:14 | Bloom | Pull back | — | Fade |
| 4 | 0:14–0:20 | Bag | Pan right | "ROAST DATE" | Cut |
| 5 | 0:20–0:25 | Grinder | Tilt down | — | Zoom |
| 6 | 0:25–0:28 | Pour | Push in | — | Flash |
| 7 | 0:28–0:30 | Logo | Static | Follow | Cut |

Frames brief: a storyboard sheet of six panels...
Panels: 1, 3, 4, 5, 6, 7`;
      const shots = storyboardShots(board);
      expect(shots.map((x) => x.camera)).toEqual(["in", "still", "out", "right", "down", "in", "still"]);
      expect(shots.map((x) => x.transition)).toEqual(["whip", "cut", "fade", "cut", "zoom", "flash", "cut"]);
      expect(shots[0]).toMatchObject({ n: 1, cameraText: "Push in", transitionText: "Whip" });
      // shot 2 has no panel of its own: it shows shot 1's
      expect(panelForShots(board, shots)).toEqual([0, 0, 1, 2, 3, 4, 5]);
      // no Panels line: spread evenly
      expect(panelForShots(board.replace(/Panels:.*/, ""), shots)).toEqual([0, 0, 1, 2, 3, 4, 5]);
      expect(panelForShots(board.replace(/Panels:.*/, "Panels: 9, 10"), shots.slice(0, 3))).toEqual([0, 2, 4]);
    });

    it("reads Valentina's three picture briefs and Kwame's tempo", () => {
      const md = `Image brief: a steaming cup on a wooden table, warm light, space on the left.
Image brief 2: a magnifying glass over a coffee bag label, bright studio.
Image brief 3: a hand grinder with beans flying, dark moody kitchen.`;
      expect(imageBriefs(md)).toHaveLength(3);
      expect(imageBriefs(md)[2]).toContain("hand grinder");
      expect(imageBriefs("Image brief: only the one picture is described here.")).toHaveLength(1);
      expect(musicOf("**Music:** warm lo-fi, 84 BPM, builds at 0:14")).toEqual({ bpm: 84, minor: false });
      expect(musicOf("Music: tense, dark synth pulse at 120–128 BPM")).toEqual({ bpm: 120, minor: true });
      expect(musicOf(undefined)).toEqual({ bpm: 96, minor: false });
      expect(musicOf("Music: 300 bpm")).toEqual({ bpm: 150, minor: false });
    });

    it("works out contrast like WCAG", () => {
      expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0);
      expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBe(1);
      expect(contrastRatio([118, 118, 118], [255, 255, 255])).toBeGreaterThan(4.5);
    });
  });
});
