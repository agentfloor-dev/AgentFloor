import { describe, expect, it } from "vitest";
import {
  charCount,
  checkListing,
  checkRefs,
  crc32,
  demoOrder,
  demoTiming,
  ICON_SET,
  inlineRefs,
  installableHtml,
  listingSchema,
  matchCaptions,
  pickFiles,
  pngInfo,
  pngsToIco,
  projectServiceWorker,
  rgbPng,
  shortName,
  tidyKeywords,
  webManifest,
  xcodeContents,
  type StoreListing,
} from "./appstore";
import { previewHtml } from "./site";

const listing = (over: Partial<StoreListing["apple"]> = {}, play: Partial<StoreListing["play"]> = {}): StoreListing => ({
  apple: { name: "FridgeFirst", subtitle: "Dinner from what you have", promo: "Three dinners tonight.", keywords: "recipes,meal,planner,pantry", description: "Tell it what's in your fridge.", whatsNew: "First version.", ...over },
  play: { title: "FridgeFirst", short: "Dinner ideas from what's in your fridge, with timers and a list.", full: "Tell it what's in your fridge.", ...play },
  category: "Food & Drink",
  captions: [{ screen: "fridge", text: "Dinner ideas from your fridge" }],
});

describe("store listing checks", () => {
  it("passes a listing inside every limit", () => {
    const c = checkListing(listing());
    expect(c.problems).toBe(0);
    expect(c.apple.name).toMatchObject({ len: 11, max: 30, ok: true });
  });

  it("counts an emoji as one character, as the stores do", () => {
    expect(charCount("Cook 🍳")).toBe(6);
  });

  it("flags what's over, and by how much", () => {
    const c = checkListing(listing({ subtitle: "x".repeat(34) }));
    expect(c.apple.subtitle.ok).toBe(false);
    expect(c.apple.subtitle.notes[0]).toBe("4 over the limit");
  });

  it("finds wasted keyword characters: spaces, words already in the name, repeats", () => {
    const c = checkListing(listing({ keywords: "recipes, fridgefirst, dinner,recipes" }));
    expect(c.apple.keywords.notes.join(" ")).toMatch(/spaces after commas/);
    expect(c.apple.keywords.notes.join(" ")).toMatch(/already in the name or subtitle: fridgefirst, dinner/);
    expect(c.apple.keywords.notes.join(" ")).toMatch(/repeated: recipes/);
  });

  it("tidies keywords to whole words within 100 characters", () => {
    const t = tidyKeywords("Recipes, fridgefirst, dinner,recipes, meal plan, " + "a".repeat(95), "FridgeFirst", "Dinner from what you have");
    expect(t).toBe("recipes,meal plan");
    expect(charCount(tidyKeywords(Array.from({ length: 40 }, (_, i) => `word${i}`).join(","), "X"))).toBeLessThanOrEqual(100);
  });

  it("applies Google Play's name rules", () => {
    const c = checkListing(listing({}, { title: "BEST RECIPE APP", short: "Free dinners 🍝" }));
    expect(c.play.title.notes.join(" ")).toMatch(/“BEST”/);
    expect(c.play.title.notes.join(" ")).toMatch(/all capitals/);
    expect(c.play.short.notes.join(" ")).toMatch(/emoji/);
    expect(c.play.short.notes.join(" ")).toMatch(/“Free”/);
  });

  it("reads a model's answer leniently: long fields stay so the checker can show them", () => {
    const l = listingSchema.parse({ apple: { name: "A".repeat(40) }, play: {}, category: "Food & Drink", captions: [{ screen: "a", text: "Hi" }, { text: "" }, "x"] });
    expect(l.apple.name).toHaveLength(40);
    expect(l.apple.subtitle).toBe("");
    expect(l.captions).toEqual([{ screen: "a", text: "Hi" }]);
  });
});

describe("captions", () => {
  const screens = [{ id: "fridge", name: "My Fridge" }, { id: "tonight", name: "Tonight's Dinners" }];
  it("matches by id, by name, by number, else by order", () => {
    expect(matchCaptions(screens, [{ screen: "tonight", text: "B" }, { screen: "fridge", text: "A" }]).map((c) => c.text)).toEqual(["A", "B"]);
    expect(matchCaptions(screens, [{ screen: "My Fridge", text: "A" }, { screen: "2", text: "B" }]).map((c) => c.text)).toEqual(["A", "B"]);
    expect(matchCaptions(screens, [{ screen: "x", text: "A" }, { screen: "y", text: "B" }]).map((c) => c.text)).toEqual(["A", "B"]);
    expect(matchCaptions(screens, [{ screen: "x", text: "A" }])).toEqual([{ screen: "fridge", text: "My Fridge" }, { screen: "tonight", text: "Tonight's Dinners" }]);
  });
});

describe("icons", () => {
  it("covers the stores and the web, Apple's without alpha", () => {
    const paths = ICON_SET.map((i) => i.path);
    expect(paths).toContain("ios/AppIcon.appiconset/Icon-1024.png");
    expect(paths).toContain("android/playstore-icon.png");
    expect(paths).toContain("web/icon-maskable-512.png");
    expect(ICON_SET.filter((i) => i.path.startsWith("ios/")).every((i) => i.kind === "rgb")).toBe(true);
    const contents = JSON.parse(xcodeContents()) as { images: { filename: string }[] };
    const ios = new Set(paths.filter((p) => p.startsWith("ios/")).map((p) => p.split("/").pop()));
    expect(contents.images.every((i) => ios.has(i.filename))).toBe(true);
  });

  it("writes a PNG with no alpha channel, with valid chunk CRCs", async () => {
    const w = 3, h = 2;
    const rgba = new Uint8Array(w * h * 4).map((_, i) => (i % 4 === 3 ? 128 : 200));
    const png = await rgbPng(rgba, w, h, async (raw) => new Uint8Array(await new Response(new Blob([raw as unknown as ArrayBuffer]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()));
    expect(pngInfo(png)).toEqual({ w: 3, h: 2, colorType: 2 });
    // IHDR's CRC covers its type and data
    const v = new DataView(png.buffer);
    expect(v.getUint32(8 + 8 + 13)).toBe(crc32(png.subarray(12, 12 + 4 + 13)));
  });

  it("packs PNGs into an .ico", () => {
    const a = new Uint8Array([137, 80, 78, 71, 1, 2]);
    const ico = pngsToIco([{ size: 16, png: a }, { size: 32, png: a }]);
    const v = new DataView(ico.buffer);
    expect(v.getUint16(2, true)).toBe(1);
    expect(v.getUint16(4, true)).toBe(2);
    expect(ico[6]).toBe(16);
    expect(v.getUint32(6 + 12, true)).toBe(6 + 32);
    expect(ico.length).toBe(6 + 32 + 12);
  });
});

describe("installable", () => {
  const m = { name: "FridgeFirst", shortName: "FridgeFirst", description: "Dinner", theme: "#2F6B4F", background: "#FBF8F2" };
  it("names it for a home screen in 12 characters, cut at a word", () => {
    expect(shortName("FridgeFirst")).toBe("FridgeFirst");
    expect(shortName("Habit Garden Daily")).toBe("Habit Garden");
    expect(shortName("Supercalifragilistic")).toBe("Supercalifra");
    expect(shortName("FridgeFirst: Dinner Planner")).toBe("FridgeFirst");
  });
  it("writes a manifest browsers install from", () => {
    const j = JSON.parse(webManifest(m, "/p/x/", [{ src: "/p/x/icon-192.png", size: 192 }, { src: "/p/x/icon-512.png", size: 512 }]));
    expect(j).toMatchObject({ start_url: "/p/x/", scope: "/p/x/", display: "standalone", theme_color: "#2F6B4F" });
    expect(j.icons.map((i: { sizes: string }) => i.sizes)).toEqual(["192x192", "512x512"]);
  });
  it("adds the manifest, icons and worker to the prototype once", () => {
    const html = installableHtml("<html><head><title>x</title></head><body><p>hi</p></body></html>", m);
    expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
    expect(html).toContain('register("sw.js")');
    expect(installableHtml(html, m)).toBe(html);
    expect(projectServiceWorker("2")).toContain('const CACHE = "app-2"');
  });
});

describe("demo video", () => {
  it("follows the screens the way a new user meets them", () => {
    const screens = [
      { id: "home", navigatesTo: ["detail", "settings"] },
      { id: "settings", navigatesTo: [] },
      { id: "detail", navigatesTo: ["edit"] },
      { id: "edit", navigatesTo: ["home"] },
      { id: "about", navigatesTo: [] },
    ];
    expect(demoOrder(screens)).toEqual(["home", "detail", "edit", "settings", "about"]);
    expect(demoOrder(screens, 2)).toEqual(["home", "detail"]);
  });
  it("stays within App Store's 15 to 30 seconds", () => {
    for (const n of [1, 3, 6, 7]) {
      const t = demoTiming(n);
      expect(t.total).toBeGreaterThanOrEqual(15);
      expect(t.total).toBeLessThanOrEqual(30);
    }
  });
});

describe("ask the code", () => {
  const files = [
    { path: "backend/src/app.ts", content: "import x\napp.post('/api/shopping', save)\nfunction save() {}\n" },
    { path: "frontend/index.html", content: "<html>\n<button>Add</button>\n</html>" },
    { path: "docs/SPEC.md", content: "# Spec\nshopping list" },
  ];
  it("sends the files that match the question first", () => {
    expect(pickFiles(files, "where is the shopping list saved?")[0].path).toBe("backend/src/app.ts");
    expect(pickFiles(files, "x", 60).reduce((n, f) => n + f.content.length, 0)).toBeLessThanOrEqual(60);
  });
  it("keeps only places that exist, with the lines around them", () => {
    const refs = checkRefs(
      [
        { path: "backend/src/app.ts", line: 2, why: "the route" },
        { path: "backend/src/nope.ts", line: 1, why: "" },
        { path: "frontend/index.html", line: 99, why: "" },
        { path: "src/app.ts", line: 3, why: "short path" },
      ],
      files,
    );
    expect(refs.map((r) => `${r.path}:${r.line}`)).toEqual(["backend/src/app.ts:2", "backend/src/app.ts:3"]);
    expect(refs[0].snippet.map((s) => s.n)).toEqual([1, 2, 3, 4]);
  });
  it("reads file:line references written in the answer", () => {
    expect(inlineRefs("See `backend/src/app.ts:12-20` and frontend/index.html line 4.")).toEqual([
      { path: "backend/src/app.ts", line: 12, end: 20, why: "" },
      { path: "frontend/index.html", line: 4, why: "" },
    ]);
  });
});

describe("preview links", () => {
  it("keeps a link to part of the page inside the page", () => {
    expect(previewHtml("<html><head></head><body><a href='#x'>x</a></body></html>")).toContain("closest('a[href^=\"#\"]')");
  });
});
