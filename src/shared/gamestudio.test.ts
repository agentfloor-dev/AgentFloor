import { describe, expect, it } from "vitest";
import { gameHtml, gameMarkdown, gameSlug, parseGameArt, parseGameCode, parseGameDesign, parseGameLevels, parseGameSound, runScore, sequelTitle, withHero, type GameKit } from "./gamestudio";

const design = parseGameDesign('```json\n{"title":"Whisker <Catch>","pitch":"A cat catches falling fish.","genre":"catcher","controls":{"left":"move left","right":"move right","jump":"nope"},"rules":["Catch fish"],"win":"w","lose":"l"}\n```')!;
const levels = parseGameLevels('{"levels":[{"name":"One","goal":"10 fish","params":{"speed":1,"bad key!":2,"label":"x"},"map":["....","#..#","####"]},{"name":"Two","params":{"speed":2}}]}');
const art = parseGameArt(JSON.stringify({ palette: { a: "#c4b5fd", b: "#FBCFB8", zz: "#000000", c: "red" }, sprites: { player: Array(8).fill("aab..xaa"), tiny: ["aa", "aa"], ragged: Array(8).fill("aaaaaaaa").map((r, i) => (i === 3 ? "aaa" : r)) } }))!;
const sound = parseGameSound('{"sfx":{"Coin!":{"wave":"square","from":880,"to":99999,"ms":5,"vol":3},"hit":{"wave":"laser"}},"music":{"tempo":500,"notes":"C4 E4 H9 G4"}}');

describe("reading what the studio writes", () => {
  it("cleans the design", () => {
    expect(design.title).toBe("Whisker Catch");
    expect(design.genre).toBe("catcher");
    expect(Object.keys(design.controls)).toEqual(["left", "right"]);
    expect(parseGameDesign('{"title":"X"}')).toBeNull();
    expect(parseGameDesign('{"title":"Ok","pitch":"A fine little game.","genre":"mmorpg"}')!.genre).toBe("dodger");
  });
  it("always has three levels with clean numbers and maps", () => {
    expect(levels).toHaveLength(3);
    expect(levels[0].params).toEqual({ speed: 1, badkey: 2 });
    expect(levels[0].map).toEqual(["....", "#..#", "####"]);
    expect(levels[2].params.speed).toBeCloseTo(2.4);
  });
  it("keeps only good palette keys and well-formed sprites, unknown pixels see-through", () => {
    expect(Object.keys(art.palette)).toEqual(["a", "b"]);
    expect(Object.keys(art.sprites)).toEqual(["player"]);
    expect(art.sprites.player[0]).toBe("aab...aa");
    expect(parseGameArt('{"palette":{"a":"#ffffff","b":"#000000"},"sprites":{"enemy":["aaaaaa","aaaaaa","aaaaaa","aaaaaa","aaaaaa","aaaaaa"]}}')).toBeNull();
  });
  it("clamps the sound and fills in the shell's own effects", () => {
    expect(sound.sfx.coin).toEqual({ wave: "square", from: 880, to: 4000, ms: 30, vol: 1 });
    expect(sound.sfx.hit.wave).toBe("square");
    expect(Object.keys(sound.sfx)).toEqual(expect.arrayContaining(["start", "lose", "win"]));
    expect(sound.music.tempo).toBe(200);
    expect(sound.music.notes.length).toBeGreaterThanOrEqual(8); // too few good notes: the default tune
  });
  it("takes the script only when it fills the contract and stays in its sandbox", () => {
    const ok = "window.__game = { start(){}, tick(){}, press(){}, state(){ return {}; }, draw(){} };\n" + "// padding\n".repeat(20);
    expect(parseGameCode("```js\n" + ok + "```")).toContain("window.__game");
    expect(parseGameCode("const x = 1;".repeat(30))).toBeNull();
    expect(parseGameCode(ok + "fetch('https://evil.example')")).toBeNull();
    expect(parseGameCode(ok + "</script><script>alert(1)")).toBeNull();
    expect(parseGameCode(ok + "eval('1')")).toBeNull();
  });
});

describe("the page", () => {
  const kit: GameKit = { design, levels, art, sound, code: "window.__game = {};", runs: [], remixes: 0 };
  it("puts the data in safely, and adds Lena's checks only for a playtest", () => {
    const evil = { ...kit, design: { ...design, pitch: "</script><script>alert(1)</script>" } };
    const html = gameHtml(evil);
    expect(html).not.toContain("</script><script>alert(1)");
    expect(html).toContain("\\u003c/script>");
    expect(html).not.toContain("window.__PLAYTEST=");
    const t = gameHtml(kit, { playtest: "n1" });
    expect(t).toContain('window.__PLAYTEST="n1"');
    expect(t).toContain("All 3 levels load");
  });
  it("writes the Markdown with the playtest", () => {
    const k = { ...kit, runs: [{ at: 0, after: "", checks: [{ name: "It loads", pass: true, detail: "" }, { name: "You can lose", pass: false, detail: "never lost" }] }] };
    expect(runScore(k.runs[0])).toEqual({ pass: 1, total: 2 });
    const md = gameMarkdown(k);
    expect(md).toContain("## Playtest (Lena) · 1 of 2 passed");
    expect(md).toContain("| You can lose | Fail | never lost |");
    expect(gameSlug("Whisker Catch!")).toBe("whisker-catch");
  });
});

describe("the level-up", () => {
  it("puts a hero of your own in, with its colours on free keys", () => {
    const base = { palette: { a: "#111111", b: "#222222" }, sprites: { player: ["ab", "ba"], enemy: ["aa", "bb"] } };
    const out = withHero(base, { palette: { a: "#FF0000", b: "#222222" }, rows: ["a.", ".b"] });
    expect(out.sprites.enemy).toEqual(["aa", "bb"]);
    // red got a new key, the shared grey reuses "b"
    const red = Object.entries(out.palette).find(([, c]) => c === "#FF0000")![0];
    expect(["a", "b"]).not.toContain(red);
    expect(out.sprites.player).toEqual([`${red}.`, ".b"]);
    expect(base.palette).toEqual({ a: "#111111", b: "#222222" });
  });
  it("names the next part", () => {
    expect(sequelTitle("Moon Hop 2: The Ice Caves", "Moon Hop", 2)).toBe("Moon Hop 2: The Ice Caves");
    expect(sequelTitle("Frosty Caves", "Moon Hop", 2)).toBe("Moon Hop 2");
    expect(sequelTitle("Moon Hop 3", "Moon Hop 2: The Ice Caves", 3)).toBe("Moon Hop 3");
    expect(sequelTitle("Something", "Moon Hop 2: The Ice Caves", 3)).toBe("Moon Hop 3");
  });
  it("tells the page around it the score, and records a trailer only when asked", () => {
    const kit = { design, levels, art, sound, code: "window.__game = {};" };
    expect(gameHtml(kit)).toContain("afScore");
    expect(gameHtml(kit)).not.toContain("window.__TRAILER=");
    expect(gameHtml(kit, { trailer: "t1" })).toContain('window.__TRAILER="t1"');
  });
});
