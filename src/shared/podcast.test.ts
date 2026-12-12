import { describe, expect, it } from "vitest";
import { articleText, chaptersJson, clock, countsAsPlay, embedCode, guestMp3Ok, linkIn, mp3Format, mp3Seconds, notesHtml, parsePlan, parseQuestions, parseSeason, playSource, PODCAST_LIMITS, podcastMarkdown, rssXml, scriptMarkdown, timeline, youtubeDescription, type PodcastKit } from "./podcast";

const plan = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    show: { title: "First Ten", about: "A show for new shop owners.", category: "business" },
    episode: { title: "Your first ten regulars", idea: "Regulars come from people, not ads.", description: "Nina and Max on the first ten regulars." },
    segments: [{ title: "Cold open", from: 0 }, { title: "Why ads don't help yet", from: 2 }, { title: "Recap", from: 5 }],
    lines: [
      { who: "nina", text: "Welcome back. Today: your first ten regulars." },
      { who: "max", text: "And why none of them will come from an ad." },
      { who: "nina", text: "Bold. Go on." },
      { who: "max", text: "For example, a small bakery: the first regulars were the neighbours." },
      { who: "nina", text: "So you start with the street." },
      { who: "max", text: "You start with the street. That's the whole episode." },
      { who: "someone", text: "Dropped: not a host." },
    ],
    clips: [{ title: "Start with the street", from: 3, to: 5 }, { title: "Out of range", from: 40, to: 44 }],
    notes: "Two sentences.\n\n- The street\n- The neighbours",
    cover: { prompt: 'A bold cover with "FIRST TEN"' },
    ...over,
  });

describe("parsePlan", () => {
  it("keeps the hosts' lines, the parts and the clips inside the script", () => {
    const p = parsePlan(plan())!;
    expect(p.lines).toHaveLength(6);
    expect(p.show.category).toBe("Business");
    expect(p.segments.map((s) => s.from)).toEqual([0, 2, 5]);
    expect(p.clips).toEqual([{ title: "Start with the street", from: 3, to: 5 }]);
    expect(p.cover.prompt).toContain("FIRST TEN");
  });
  it("adds a first part at the start, and drops parts past the end or out of order", () => {
    const p = parsePlan(plan({ segments: [{ title: "Later", from: 3 }, { title: "Way past", from: 99 }, { title: "Same", from: 3 }] }))!;
    expect(p.segments).toEqual([{ title: "Intro", from: 0 }, { title: "Later", from: 3 }]);
  });
  it("stops at the script's character limit, and refuses a script with too few lines", () => {
    const long = Array.from({ length: 80 }, (_, i) => ({ who: i % 2 ? "max" : "nina", text: "x".repeat(400) }));
    const p = parsePlan(plan({ lines: long }))!;
    expect(p.lines.reduce((n, l) => n + l.text.length, 0)).toBeLessThanOrEqual(PODCAST_LIMITS.totalChars);
    expect(p.lines.length).toBeLessThanOrEqual(PODCAST_LIMITS.lines);
    expect(parsePlan(plan({ lines: [{ who: "nina", text: "Hi" }] }))).toBeNull();
    expect(parsePlan("no json here")).toBeNull();
  });
  it("cuts a clip down to the length of a social post", () => {
    const lines = Array.from({ length: 10 }, (_, i) => ({ who: i % 2 ? "max" : "nina", text: "y".repeat(300) }));
    const p = parsePlan(plan({ lines, clips: [{ title: "Long", from: 0, to: 9 }] }))!;
    expect(p.clips[0].to).toBeLessThan(9);
    expect(scriptMarkdown(p)).toContain("**Nina:**");
  });
});

/** A run of MPEG-2 Layer III frames at 22.05 kHz, 32 kb/s (no padding: 104 bytes, 576 samples each). */
const frames = (n: number) => {
  const f = new Uint8Array(104);
  f.set([0xff, 0xf3, 0x40, 0xc4]);
  const out = new Uint8Array(104 * n);
  for (let i = 0; i < n; i++) out.set(f, i * 104);
  return out;
};

describe("mp3Seconds", () => {
  it("adds up the frames", () => {
    expect(mp3Seconds(frames(100))).toBeCloseTo((100 * 576) / 22050, 4);
  });
  it("skips an ID3 tag in front, and says 0 for something that isn't an MP3", () => {
    const tag = new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 10, ...new Array(10).fill(0)]);
    const b = new Uint8Array(tag.length + 104 * 10);
    b.set(tag);
    b.set(frames(10), tag.length);
    expect(mp3Seconds(b)).toBeCloseTo((10 * 576) / 22050, 4);
    expect(mp3Seconds(new TextEncoder().encode("not audio at all"))).toBe(0);
  });
});

describe("timeline", () => {
  it("places each line after the intro with a gap between, and each part a moment before its first line", () => {
    const t = timeline(6, 0.3, [2, 3, 4], [{ title: "Intro", from: 0 }, { title: "Middle", from: 2 }]);
    expect(t.starts).toEqual([6, 8.3, 11.6]);
    expect(t.end).toBeCloseTo(15.6, 5);
    expect(t.chapters).toEqual([{ t: 0, title: "Intro" }, { t: 11.4, title: "Middle" }]);
    expect(JSON.parse(chaptersJson(t.chapters)).chapters[1]).toEqual({ startTime: 11.4, title: "Middle" });
  });
  it("formats a clock", () => {
    expect(clock(754)).toBe("12:34");
    expect(clock(3754)).toBe("1:02:34");
  });
});

describe("the feed", () => {
  const show = { id: "abc123def0", title: "Tea & <Toast>", about: "", author: "", email: "", category: "Business", hasCover: true, updatedAt: 1765400000 };
  const eps = [
    { n: 1, title: "One", description: "First", notes: "", seconds: 301.4, bytes: 1200000, createdAt: 1765000000 },
    { n: 2, title: "Two", description: "Second", notes: "- a\n- **b**", seconds: 280, bytes: 1100000, createdAt: 1765300000 },
  ];
  it("is RSS with the iTunes tags, newest episode first, the text escaped", () => {
    const x = rssXml("https://agentfloor.works", show, eps);
    expect(x).toContain('<rss version="2.0"');
    expect(x).toContain("<title>Tea &amp; &lt;Toast&gt;</title>");
    expect(x).toContain('<itunes:image href="https://agentfloor.works/pod/abc123def0/cover.jpg"/>');
    expect(x).toContain('<enclosure url="https://agentfloor.works/pod/abc123def0/2.mp3" length="1100000" type="audio/mpeg"/>');
    expect(x.indexOf("<itunes:episode>2</itunes:episode>")).toBeLessThan(x.indexOf("<itunes:episode>1</itunes:episode>"));
    expect(x).toContain("<itunes:duration>301</itunes:duration>");
    expect(x).not.toContain("<itunes:owner>");
  });
  it("names an owner only when the show has an email", () => {
    expect(rssXml("https://agentfloor.works", { ...show, email: "me@example.com", author: "Sam" }, eps)).toContain("<itunes:owner><itunes:name>Sam</itunes:name><itunes:email>me@example.com</itunes:email></itunes:owner>");
  });
  it("turns show notes into plain, safe HTML", () => {
    expect(notesHtml("Hi <script>x</script>\n\n- **bold** [link](https://example.com)\n- [bad](javascript:alert(1))")).toBe(
      '<p>Hi &lt;script&gt;x&lt;/script&gt;</p><ul><li><b>bold</b> <a href="https://example.com">link</a></li><li>[bad](javascript:alert(1))</li></ul>',
    );
  });
});

describe("the result", () => {
  it("links the episode, the show and the feed, with the chapters and the script", () => {
    const p = parsePlan(plan())!;
    const kit: PodcastKit = {
      plan: p,
      show: { id: "abc123def0", title: p.show.title, about: p.show.about, category: p.show.category, isNew: true },
      secs: p.lines.map(() => 3),
      published: { showId: "abc123def0", n: 1, page: "https://x/pod/abc123def0/1", audio: "https://x/pod/abc123def0/1.mp3", show: "https://x/pod/abc123def0", feed: "https://x/pod/abc123def0/feed.xml", seconds: 95, bytes: 380000, chapters: [{ t: 0, title: "Cold open" }], starts: [], cover: true },
    };
    const md = podcastMarkdown(kit);
    expect(md).toContain("https://x/pod/abc123def0/feed.xml");
    expect(md).toContain("- 0:00 Cold open");
    expect(md).toContain("AI voices");
  });
});

describe("level 2: the guest", () => {
  const guestPlan = (lines: unknown[]) =>
    JSON.stringify({ show: { title: "First Ten", about: "", category: "Business" }, episode: { title: "With a guest", idea: "", description: "" }, segments: [], lines, clips: [], notes: "", cover: { prompt: "" } });
  const host = (who: string, text: string) => ({ who, text });
  it("puts each answer in once, as what the guest really said, never what the model wrote for them", () => {
    const p = parsePlan(
      guestPlan([host("nina", "Welcome, Sam."), host("max", "First question."), { who: "guest", k: 0, text: "Model-written words" }, host("nina", "So it was the street."), host("max", "Next one."), { who: "guest", k: 1 }, { who: "guest", k: 1 }, host("nina", "Thanks, Sam.")]),
      "",
      { name: "Sam", answers: ["We gave the first coffee away to the neighbours.", "Prices went up twice."] },
    )!;
    expect(p.guest).toEqual({ name: "Sam" });
    const g = p.lines.filter((l) => l.who === "guest");
    expect(g).toEqual([{ who: "guest", text: "We gave the first coffee away to the neighbours.", k: 0 }, { who: "guest", text: "Prices went up twice.", k: 1 }]);
    expect(scriptMarkdown(p)).toContain("**Sam:** Prices went up twice.");
  });
  it("adds an answer the script left out before the last two lines, and needs four host lines", () => {
    const p = parsePlan(guestPlan([host("nina", "a"), host("max", "b"), { who: "guest", k: 0 }, host("nina", "c"), host("max", "d"), host("nina", "e")]), "", { name: "Sam", answers: ["one", "two"] })!;
    expect(p.lines.map((l) => l.who)).toEqual(["nina", "max", "guest", "nina", "guest", "max", "nina"]);
    expect(parsePlan(guestPlan([host("nina", "a"), { who: "guest", k: 0 }, host("max", "b")]), "", { name: "Sam", answers: ["one"] })).toBeNull();
  });
  it("drops guest lines when there's no guest", () => {
    const p = parsePlan(guestPlan([host("nina", "a"), { who: "guest", k: 0 }, host("max", "b"), host("nina", "c"), host("max", "d")]))!;
    expect(p.lines.some((l) => l.who === "guest")).toBe(false);
  });
  it("reads three or four questions", () => {
    expect(parseQuestions('{"questions": ["What got you started?", "ok?", "What surprised you most in year one?", {"text": "What would you tell someone starting?"}, "One more question here?", "And a fifth one here?"]}')).toEqual([
      "What got you started?",
      "What surprised you most in year one?",
      "What would you tell someone starting?",
      "One more question here?",
    ]);
    expect(parseQuestions("no json")).toEqual([]);
  });
  it("takes only an MP3 in the voices' format (MPEG-2 Layer III, 22.05 kHz, mono)", () => {
    expect(mp3Format(frames(3))).toEqual({ mpeg: 2, rate: 22050, mono: true, kbps: 32 });
    expect(guestMp3Ok(frames(3))).toBe(true);
    const stereo = frames(3);
    for (let i = 0; i < 3; i++) stereo[i * 104 + 3] = 0x04;
    expect(guestMp3Ok(stereo)).toBe(false);
    const mpeg1 = frames(3);
    for (let i = 0; i < 3; i++) mpeg1[i * 104 + 1] = 0xfb;
    expect(mp3Format(mpeg1)?.mpeg).toBe(1);
    expect(guestMp3Ok(mpeg1)).toBe(false);
    expect(guestMp3Ok(new TextEncoder().encode("RIFF....WAVEfmt "))).toBe(false);
  });
});

describe("level 2: season, source, plays, video, player", () => {
  it("keeps a season of up to eight with titles", () => {
    const s = parseSeason([...Array.from({ length: 10 }, (_, i) => ({ title: `Episode ${i + 1}`, idea: "x" })), { idea: "no title" }]);
    expect(s).toHaveLength(8);
    expect(s[0]).toEqual({ title: "Episode 1", idea: "x" });
    expect(parsePlan(plan({ season: [{ title: "One" }, { title: "Two" }, { title: "Three" }] }))!.season?.map((x) => x.title)).toEqual(["One", "Two", "Three"]);
    expect(parsePlan(plan({ season: [{ title: "Only one" }] }))!.season).toBeUndefined();
  });
  it("reads an article without its menus and footer", () => {
    const body = "<p>" + "The real article text. ".repeat(100) + "</p>";
    const a = articleText(`<html><head><title>How we price &amp; why</title><script>var x=1</script></head><body><nav>Home Shop Blog</nav><article><h1>Pricing</h1>${body}</article><footer>Copyright</footer></body></html>`);
    expect(a.title).toBe("How we price & why");
    expect(a.text).toContain("The real article text.");
    expect(a.text).not.toMatch(/Home Shop Blog|Copyright|var x/);
    expect(a.text.length).toBeLessThanOrEqual(PODCAST_LIMITS.sourceChars);
  });
  it("finds the one link in a request", () => {
    expect(linkIn("Make an episode from https://example.com/blog/pricing-101. Keep it short")).toBe("https://example.com/blog/pricing-101");
    expect(linkIn("A show about pricing")).toBeNull();
  });
  it("counts a listen when the MP3 is asked for from the start, and says where it came from", () => {
    expect(countsAsPlay(undefined)).toBe(true);
    expect(countsAsPlay("bytes=0-")).toBe(true);
    expect(countsAsPlay("bytes=0-1")).toBe(false);
    expect(countsAsPlay("bytes=50000-")).toBe(false);
    expect([playSource("e"), playSource("p"), playSource(undefined), playSource("x")]).toEqual(["embed", "page", "app", "app"]);
  });
  it("writes a YouTube description with chapters from 0:00 and the player code", () => {
    const p = parsePlan(plan())!;
    const kit: PodcastKit = {
      plan: { ...p, guest: { name: "Sam" } },
      show: { id: "abc123def0", title: p.show.title, about: "", category: p.show.category, isNew: true },
      secs: [],
      published: { showId: "abc123def0", n: 2, page: "https://x/pod/abc123def0/2", audio: "", show: "https://x/pod/abc123def0", feed: "https://x/pod/abc123def0/feed.xml", seconds: 300, bytes: 1, chapters: [{ t: 0, title: "Cold open" }, { t: 4, title: "Too close" }, { t: 41.2, title: "Why ads don't help yet" }, { t: 200, title: "Recap" }], starts: [], cover: true },
    };
    const d = youtubeDescription(kit);
    expect(d).toContain("Chapters\n0:00 Cold open\n0:41 Why ads don't help yet\n3:20 Recap");
    expect(d).not.toContain("Too close");
    expect(d).toContain("with Sam");
    expect(embedCode("https://x/pod/abc123def0", 2)).toContain('src="https://x/pod/abc123def0/2/embed"');
    expect(embedCode("https://x/pod/abc123def0")).toContain('src="https://x/pod/abc123def0/embed"');
  });
});
