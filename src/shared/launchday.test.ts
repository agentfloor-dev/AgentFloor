import { describe, expect, it } from "vitest";
import {
  checkHN,
  checkPH,
  communitySchema,
  communityText,
  dayIcs,
  launchDayPlan,
  matchTarget,
  parseNumbers,
  pillarsOf,
  readNumber,
  waitlistCsv,
  waitlistJoinSchema,
  weekRows,
  weekTable,
  zonedTime,
  type CommunityKit,
} from "./launchday";

const kit = (ph: Partial<CommunityKit["ph"]> = {}, hn: Partial<CommunityKit["hn"]> = {}): CommunityKit => ({
  ph: { name: "Simmer", tagline: "Dinner from what's in your fridge", description: "Tell Simmer what's in your fridge and get three dinners you can make tonight, with step timers.", topics: ["Food & Drink", "Productivity"], firstComment: "Hi everyone! I made Simmer because I kept throwing food away. What would you want it to do next?", ...ph },
  hn: { title: "Show HN: Simmer, dinner ideas from what's in your fridge", text: "I built this over a few weekends. It runs in the browser.", ...hn },
});

describe("Product Hunt kit", () => {
  it("passes a kit inside Product Hunt's limits", () => {
    const c = checkPH(kit().ph);
    expect(c.problems).toBe(0);
    expect(c.tagline).toMatchObject({ max: 60, ok: true });
  });
  it("flags what's over, emoji, hype, the name repeated and asking for votes", () => {
    const c = checkPH(kit({ tagline: "Simmer is the best dinner app 🍝", description: "x".repeat(270), topics: ["a", "b", "c", "d"], firstComment: "Please upvote us today!" }).ph);
    expect(c.tagline.notes.join(" ")).toMatch(/emoji/);
    expect(c.tagline.notes.join(" ")).toMatch(/Repeats the name/);
    expect(c.tagline.notes.join(" ")).toMatch(/“best” is hype/);
    expect(c.description.notes[0]).toBe("10 over the limit");
    expect(c.topics.ok).toBe(false);
    expect(c.firstComment.notes.join(" ")).toMatch(/votes breaks/);
    expect(c.problems).toBe(4);
  });
  it("reads a model's answer leniently", () => {
    const k = communitySchema.parse({ ph: { name: "A".repeat(50), topics: "Food, Health", tagline: 3 }, hn: {} });
    expect(k.ph.name).toHaveLength(50);
    expect(k.ph.topics).toEqual(["Food", "Health"]);
    expect(k.ph.tagline).toBe("3");
    expect(k.hn.title).toBe("");
  });
});

describe("Show HN", () => {
  it("needs the prefix, no emphasis or hype, and something people can try", () => {
    expect(checkHN(kit().hn, { tryable: true, url: "https://simmer.example" }).ok).toBe(true);
    const bad = checkHN(kit({}, { title: "Simmer – the ULTIMATE dinner app!" }).hn, { tryable: false, url: "" });
    const notes = bad.title.notes.join(" ");
    expect(notes).toMatch(/Starts with “Show HN: ”/);
    expect(notes).toMatch(/exclamation/);
    expect(notes).toMatch(/hype/);
    expect(notes).toMatch(/capitals/);
    expect(bad.fit[0]).toMatch(/can't be one/);
    expect(checkHN(kit().hn, { tryable: true, url: "" }).fit[0]).toMatch(/Add the link/);
  });
  it("writes one text file with the counts", () => {
    const t = communityText(kit(), { tryable: false, url: "" });
    expect(t).toContain("Tagline (33/60)");
    expect(t).toContain("Show HN is for things people can try");
  });
});

describe("Sienna's pillars", () => {
  it("reads the list under the pillars heading", () => {
    const md = "## Brand\n\n### Messaging pillars\n1. **Less waste**: use what you already bought\n2. **Fast** — dinner in 20 minutes\n3. Calm cooking - timers that keep up\n\n**Tagline:** Dinner from your fridge\n**Colours:** #16A34A Fern";
    expect(pillarsOf(md)).toEqual([
      { title: "Less waste", line: "Use what you already bought" },
      { title: "Fast", line: "Dinner in 20 minutes" },
      { title: "Calm cooking", line: "Timers that keep up" },
    ]);
    expect(pillarsOf("## Brand\nNo pillars here.")).toEqual([]);
  });
  it("keeps nested proof points under their pillar", () => {
    const md = "**Messaging pillars**\n1. **Start from your fridge.** Tell us what's there.\n   - Proof point: Suggestions use only what you enter [confirm].\n2. **Cook with confidence.**\n   - Proof point: Every recipe has timers.\n3. **Less waste.** One weekly list.\n\n**Tagline:** *Dinner*";
    expect(pillarsOf(md)).toEqual([
      { title: "Start from your fridge", line: "Tell us what's there." },
      { title: "Cook with confidence", line: "Every recipe has timers." },
      { title: "Less waste", line: "One weekly list." },
    ]);
  });
  it("takes the bold part as the title and drops proof labels and notes in brackets", () => {
    const md = "**Messaging pillars:**\n1. **Start from what's in your fridge.** Proof point: you enter what you have. [Add a screenshot.]\n2. **One list, less waste.** Proof point: one weekly list.\n\n**Tagline:** *Dinner*";
    expect(pillarsOf(md)).toEqual([
      { title: "Start from what's in your fridge", line: "You enter what you have." },
      { title: "One list, less waste", line: "One weekly list." },
    ]);
  });
});

describe("launch-day board", () => {
  it("finds the instant a wall-clock time happens in a time zone", () => {
    // 00:01 in Los Angeles on 15 Dec (PST, UTC-8) is 08:01 UTC
    expect(new Date(zonedTime("2026-12-15", "00:01", "America/Los_Angeles")).toISOString()).toBe("2026-12-15T08:01:00.000Z");
    // and in July (PDT, UTC-7)
    expect(new Date(zonedTime("2026-07-15", "00:01", "America/Los_Angeles")).toISOString()).toBe("2026-07-15T07:01:00.000Z");
    expect(new Date(zonedTime("2026-12-15", "09:00", "Europe/Berlin")).toISOString()).toBe("2026-12-15T08:00:00.000Z");
  });
  it("puts Product Hunt at 00:01 Pacific, Show HN on a US morning, and the rest around your time, in order", () => {
    const items = launchDayPlan({ date: "2026-12-15", time: "09:00", tz: "Europe/London", ph: true, hn: true, waitlist: true, posts: [{ platform: "Instagram", hook: "Dinner is in your fridge" }], planned: [{ what: "Go live on the site", who: "Marcus" }], email: "Launch day", press: true, trailer: true });
    const at = (id: string) => new Date(items.find((i) => i.id === id)!.at).toISOString();
    expect(at("ph")).toBe("2026-12-15T08:01:00.000Z");
    expect(at("hn")).toBe("2026-12-15T13:00:00.000Z");
    expect(at("email")).toBe("2026-12-15T09:00:00.000Z");
    expect(at("trailer")).toBe("2026-12-15T08:30:00.000Z");
    expect(items.map((i) => i.at)).toEqual([...items.map((i) => i.at)].sort((a, b) => a - b));
    expect(items.find((i) => i.id === "email")!.what).toBe("Send “Launch day”");
    expect(launchDayPlan({ date: "nope", time: "09:00", tz: "UTC", ph: false, hn: false, waitlist: false, posts: [], planned: [], email: "", press: false, trailer: false })).toEqual([]);
  });
  it("writes timed events with a reminder", () => {
    const ics = dayIcs([{ id: "ph", at: Date.UTC(2026, 11, 15, 8, 1), what: "Product Hunt goes live", who: "Marcus", detail: "" }], "Simmer");
    expect(ics).toContain("DTSTART:20261215T080100Z");
    expect(ics).toContain("TRIGGER:-PT10M");
    expect(ics).toContain("SUMMARY:Simmer: Product Hunt goes live");
  });
});

describe("one-week report", () => {
  const targets = [
    { metric: "Waitlist sign-ups", why: "", target: "1,500", where: "" },
    { metric: "Email open rate", why: "", target: "40%", where: "" },
    { metric: "Instagram followers", why: "", target: "3k", where: "" },
  ];
  it("reads numbers as people write them", () => {
    expect(readNumber("1,200")).toBe(1200);
    expect(readNumber("41%")).toBe(41);
    expect(readNumber("$3.4k")).toBe(3400);
    expect(readNumber("none")).toBeNull();
    expect(parseNumbers("Waitlist sign-ups: 420\nOpen rate = 38%\nnotes without a number: soon")).toEqual([
      { metric: "Waitlist sign-ups", value: 420, raw: "420" },
      { metric: "Open rate", value: 38, raw: "38%" },
    ]);
    expect(parseNumbers("| Metric | Week 1 |\n| --- | --- |\n| Sign-ups | 300 |")).toEqual([{ metric: "Sign-ups", value: 300, raw: "300" }]);
  });
  it("matches each number to its target", () => {
    expect(matchTarget("Sign-ups", targets)?.metric).toBe("Waitlist sign-ups");
    expect(matchTarget("open rate", targets)?.metric).toBe("Email open rate");
    expect(matchTarget("Revenue", targets)).toBeNull();
  });
  it("never paces a count against a rate or a cost", () => {
    const t = [
      { metric: "Waitlist-to-activation rate", why: "", target: "[X]% (set after baseline)", where: "" },
      { metric: "Cost per waitlist signup (paid)", why: "", target: "Set after first 14 days", where: "" },
    ];
    expect(matchTarget("Waitlist sign-ups", t, "1")).toBeNull();
    expect(matchTarget("Activation rate", t, "12%")?.metric).toBe("Waitlist-to-activation rate");
    expect(matchTarget("Cost per signup", t, "$1.20")?.metric).toBe("Cost per waitlist signup (paid)");
  });
  it("paces totals over the month and holds rates", () => {
    const rows = weekRows(parseNumbers("Sign-ups: 420\nOpen rate: 30%\nFollowers on Instagram: 600\nRevenue: 90"), targets, 7);
    expect(rows[0]).toMatchObject({ target: 1500, expected: 350, status: "ahead" });
    expect(rows[1]).toMatchObject({ target: 40, expected: 40, status: "behind" });
    expect(rows[2]).toMatchObject({ target: 3000, expected: 700, status: "on track" });
    expect(rows[3].status).toBe("no target");
    expect(weekTable(rows, 7)).toContain("| Sign-ups | 420 | 1,500 | 350 | ahead |");
  });
});

describe("waitlist", () => {
  it("needs a real email and a yes", () => {
    expect(waitlistJoinSchema.safeParse({ email: "a@b.co", consent: true }).success).toBe(true);
    expect(waitlistJoinSchema.safeParse({ email: "a@b.co", consent: false }).success).toBe(false);
    expect(waitlistJoinSchema.safeParse({ email: "nope", consent: true }).success).toBe(false);
  });
  it("exports a CSV email tools import", () => {
    expect(waitlistCsv([{ email: "a@b.co", at: Date.UTC(2026, 11, 7, 9, 30) / 1000 }])).toBe("Email,Joined (UTC),Consent\na@b.co,2026-12-07 09:30,Asked to be emailed when it launches\n");
  });
});
