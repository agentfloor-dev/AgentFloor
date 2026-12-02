import { describe, expect, it } from "vitest";
import { adPlatform, adsOf, addDays, brandOf, dayOffset, emailsOf, googleAdsRows, metricsOf, outletsOf, postsOf, seoMeta, subjectCheck, taglinesOf, timelineOf, utmLinks } from "./launch";

const BRAND = `## Brand

**Positioning:** For busy plant owners who forget to water, Fernway is a care app that learns each plant, unlike generic reminder apps.

Tagline options:
1. "Never guess when to water again"
2. "Your plants, finally on schedule"

**Tagline:** Never guess when to water again
**Colours:** #16A34A Fern, #0F172A Ink, #F97316 Sunrise, #F8FAFC Paper
**Fonts:** Space Grotesk / Inter
**Voice:** warm, calm, practical, playful`;

describe("brand kit", () => {
  it("reads the tagline, colours, fonts and voice", () => {
    const b = brandOf(BRAND, "Fernway");
    expect(b.tagline).toBe("Never guess when to water again");
    expect(b.colours.map((c) => c.hex)).toEqual(["#16A34A", "#0F172A", "#F97316", "#F8FAFC"]);
    expect(b.colours[0].name).toBe("Fern");
    expect(b.fonts).toEqual({ heading: "Space Grotesk", body: "Inter" });
    expect(b.voice).toEqual(["warm", "calm", "practical", "playful"]);
    expect(b.positioning).toMatch(/^For busy plant owners/);
  });
  it("lists the taglines, the recommended one first", () => {
    expect(taglinesOf(BRAND)).toEqual(["Never guess when to water again", "Your plants, finally on schedule"]);
  });
});

describe("plan, posts and dates", () => {
  it("reads launch-relative days", () => {
    expect(dayOffset("Day -14")).toBe(-14);
    expect(dayOffset("Launch day")).toBe(0);
    expect(dayOffset("Day +7")).toBe(7);
    expect(dayOffset("Week -2")).toBe(-14);
    expect(dayOffset("Week 2")).toBe(8);
    expect(dayOffset("3 days before")).toBe(-3);
    expect(dayOffset("T-5")).toBe(-5);
    expect(dayOffset("Whenever")).toBeNull();
  });
  it("reads Marcus's timeline and Freya's posts", () => {
    const t = timelineOf("| When | What | Who |\n| --- | --- | --- |\n| Day -14 | Waitlist page live | Sienna |\n| Launch day | Post the launch video | Freya |\n| Soon | Nothing | x |");
    expect(t.map((x) => x.offset)).toEqual([-14, 0]);
    const p = postsOf("| Day | Platform | Format | Hook | Post copy |\n| --- | --- | --- | --- | --- |\n| 1 | Instagram | Reel | Meet Fernway | Your plants, on schedule. |\n| Day 3 | X | Post | Watering myths | Most plants die of too much water. |");
    expect(p.map((x) => x.day)).toEqual([1, 3]);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
  it("reads Hugo's title and description", () => {
    expect(seoMeta("**Page title:** Fernway | Plant care reminders\n**Meta description:** Know when to water.")).toEqual({ title: "Fernway | Plant care reminders", description: "Know when to water." });
  });
});

describe("ads", () => {
  const md = "| Ad set | Platform | Headline | Text | CTA |\n| --- | --- | --- | --- | --- |\n| Search | Google | Plant Care Reminders | Know when every plant needs water. | Download |\n| Search | Google | Never Overwater Again | Free on iPhone and Android. | Download |\n| Feed | Meta | Your plants, on schedule | Fernway learns each plant. | Learn more |";
  it("reads the ads and their platforms", () => {
    const ads = adsOf(md);
    expect(ads).toHaveLength(3);
    expect(adPlatform(ads[0].platform)).toBe("google");
    expect(adPlatform("Instagram feed")).toBe("meta");
  });
  it("groups Google ads into Ads Editor rows", () => {
    const rows = googleAdsRows(adsOf(md), "Fernway launch", "https://fernway.app");
    expect(rows[0]).toContain("Headline 1");
    expect(rows[1]).toEqual(["Fernway launch", "Search", "Plant Care Reminders", "Never Overwater Again", "", "Know when every plant needs water.", "Free on iPhone and Android.", "https://fernway.app"]);
  });
});

describe("emails", () => {
  const md = `## Emails

### Welcome email
**Subject lines:**
- Welcome to Fernway
- Your plants just got a helper
- You're in
**Preview text:** Here's how to add your first plant
**Body:**
Hi [First name],

Thanks for joining. [Add your first plant](https://fernway.app/add).

### Launch-day email
**Subject lines:** It's here | Fernway is live | Meet Fernway
**Preview text:** Download it today
**Body:**
Today we launch.

**When to send:** welcome right away, launch on launch day.`;
  it("reads each email's subjects, preview and body", () => {
    const e = emailsOf(md);
    expect(e.map((x) => x.name)).toEqual(["Welcome email", "Launch-day email"]);
    expect(e[0].subjects).toEqual(["Welcome to Fernway", "Your plants just got a helper", "You're in"]);
    expect(e[0].preview).toBe("Here's how to add your first plant");
    expect(e[0].body).toMatch(/^Hi \[First name\],/);
    expect(e[1].subjects).toEqual(["It's here", "Fernway is live", "Meet Fernway"]);
    expect(e[1].body).toBe("Today we launch.");
  });
  it("checks subject lines", () => {
    expect(subjectCheck("Your plants just got a helper", "Add your first plant").score).toBe(100);
    const bad = subjectCheck("FREE!!! ACT NOW, LIMITED TIME OFFER FOR EVERY PLANT OWNER EVERYWHERE", "");
    expect(bad.score).toBeLessThan(40);
    expect(bad.notes.join(" ")).toMatch(/CAPS/);
  });
});

describe("press and tracking", () => {
  it("reads the outlets Camille lists", () => {
    expect(outletsOf("## Press\n\nRelease...\n\n**Outlets to approach:**\n- Houseplant blogs: care tips angle\n- App review sites: the learning feature\n")).toEqual(["Houseplant blogs: care tips angle", "App review sites: the learning feature"]);
    expect(outletsOf("**Outlets to approach:**\n- Crypto newsletters: the onchain angle\n\n**Recent coverage to reference:**\n- [A story](https://paparazzi.fun/news/x) (2026-12-01): same field\n")).toEqual(["Crypto newsletters: the onchain angle"]);
  });
  it("reads Jonas's metrics", () => {
    expect(metricsOf("| Metric | Why it matters | Target for day 30 | Where to see it |\n| --- | --- | --- | --- |\n| Sign-ups | Demand | 500 | Analytics |")[0]).toEqual({ metric: "Sign-ups", why: "Demand", target: "500", where: "Analytics" });
  });
  it("builds UTM links with one naming rule", () => {
    const l = utmLinks("fernway.app/join?ref=x", "Fernway Launch!", [{ source: "Instagram", medium: "social" }]);
    expect(l[0].url).toBe("https://fernway.app/join?ref=x&utm_source=instagram&utm_medium=social&utm_campaign=fernway_launch");
    expect(utmLinks("not a url at all", "x")).toEqual([]);
  });
});

describe("short names", () => {
  it("keeps the name before the description", async () => {
    const { shortName } = await import("./launch");
    expect(shortName("Fernway, a plant care app that learns each plant")).toBe("Fernway");
    expect(shortName("Tidepool is a budgeting app")).toBe("Tidepool");
    expect(shortName("Pebble Notes")).toBe("Pebble Notes");
  });
});
