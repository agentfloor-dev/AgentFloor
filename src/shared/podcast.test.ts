import { describe, expect, it } from "vitest";
import { chaptersJson, clock, mp3Seconds, notesHtml, parsePlan, PODCAST_LIMITS, podcastMarkdown, rssXml, scriptMarkdown, timeline, type PodcastKit } from "./podcast";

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
