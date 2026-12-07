import { describe, expect, it } from "vitest";
import {
  candidateId,
  fallbackScorecard,
  fillPlaceholders,
  jobPageHtml,
  parseInterview,
  parseJob,
  parseOffer,
  parseOnboarding,
  parseReviews,
  parseScreen,
  placeholdersOf,
  rankCandidates,
  redactCv,
  weekDates,
  weekEvents,
  weightedScore,
} from "./people";

const CV = `--- Page 1 ---
Jordan Avery Blake
Product Designer
jordan.blake@example.com · +1 (303) 555-0142 · linkedin.com/in/jordanblake · www.jordanblake.design
Address: 12 Pine Street, Denver
Date of birth: 4 May 1994
Nationality: American

Experience
Senior Designer, Northwind (2019 - 2023)
Led the redesign of the checkout; Jordan cut drop-off by 18%.
Designer, Fabrikam (2016–2019)

Skills
Figma, user research, design systems`;

describe("CVs: personal details come out in the browser", () => {
  const r = redactCv(CV);
  it("takes out the name everywhere, contacts, links, address, date of birth and nationality", () => {
    expect(r.text).not.toMatch(/Jordan|Blake|Avery/);
    expect(r.text).not.toMatch(/@|555|linkedin|jordanblake|Pine Street|1994|American/);
    expect(r.text).toContain("[name]");
    expect(r.text).toContain("[email]");
    expect(r.text).toContain("[phone]");
    expect(r.text).toContain("[link]");
    expect(r.removed).toBeGreaterThanOrEqual(7);
  });
  it("keeps the work: roles, employers, years and results", () => {
    expect(r.text).toContain("Senior Designer, Northwind (2019 - 2023)");
    expect(r.text).toContain("Fabrikam (2016–2019)");
    expect(r.text).toContain("cut drop-off by 18%");
    expect(r.text).toContain("Figma, user research, design systems");
    expect(r.text).not.toContain("--- Page");
  });
  it("doesn't mistake a heading for a name", () => {
    const t = redactCv("Curriculum Vitae\nSam Lee\nsam@x.io\nWork\nBarista, 2020-2022").text;
    expect(t).not.toMatch(/Sam|Lee|sam@/);
    expect(t).toContain("Curriculum Vitae");
  });
  it("takes out a personal site written without https, but not tools or skills", () => {
    const t = redactCv("Jo Park\njo@park.me · park.studio · portfolio at jopark.design/work\nSkills\nFigma, Next.js, Node.js, Webflow, 3.5 years").text;
    expect(t).not.toMatch(/park\.studio|jopark\.design/);
    expect(t).toContain("Next.js");
    expect(t).toContain("Node.js");
    expect(t).toContain("3.5 years");
  });
  it("labels candidates A, B, … AA", () => {
    expect([0, 1, 25, 26, 27].map(candidateId)).toEqual(["A", "B", "Z", "AA", "AB"]);
  });
});

describe("scores are worked out in code", () => {
  const card = [{ criterion: "Design craft", weight: 3 }, { criterion: "Research", weight: 1 }];
  it("weights each criterion and scales to 100", () => {
    expect(weightedScore({ "Design craft": 5, Research: 5 }, card)).toBe(100);
    expect(weightedScore({ "Design craft": 1, Research: 1 }, card)).toBe(0);
    expect(weightedScore({ "Design craft": 5, Research: 1 }, card)).toBe(75);
    expect(weightedScore({ Research: 5 }, card)).toBe(25); // a missing criterion counts as the lowest
  });
  it("reads the team's scores, matching criteria loosely and clamping to 1–5", () => {
    const got = parseScreen('```json\n{"candidates":[{"id":"a","scores":{"design craft":7,"Research":"3"},"summary":"Strong.","strengths":["Checkout redesign"],"gaps":[],"ask":["Walk me through it"]},{"id":"??","scores":{}}]}\n```', ["Design craft", "Research"]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ id: "A", scores: { "Design craft": 5, Research: 3 }, strengths: ["Checkout redesign"] });
  });
  it("ranks by total, unscored last", () => {
    const r = rankCandidates([{ id: "A", file: "a", text: "", removed: 0 }, { id: "B", file: "b", text: "", removed: 0, total: 40 }, { id: "C", file: "c", text: "", removed: 0, total: 80 }]);
    expect(r.map((c) => c.id)).toEqual(["C", "B", "A"]);
  });
  it("falls back to the job's must-haves for a scorecard", () => {
    expect(fallbackScorecard(null)).toHaveLength(4);
    const j = parseJob(JSON.stringify({ title: "Designer", mustHave: ["Figma", "3 years in product design"] }))!;
    expect(fallbackScorecard(j).map((c) => c.criterion)).toEqual(["Figma", "3 years in product design"]);
  });
});

describe("the team's replies", () => {
  it("job post, with a pay placeholder when none is given, and a safe job page", () => {
    const j = parseJob(JSON.stringify({ title: "Junior <Designer>", summary: "Design with us.", doing: ["Ship"], mustHave: ["Figma"], channels: [{ name: "Dribbble", why: "designers" }] }))!;
    expect(j.pay).toBe("[pay range]");
    const html = jobPageHtml(j, "Brick & Co");
    expect(html).toContain("Junior &lt;Designer&gt;");
    expect(html).toContain("Brick &amp; Co");
    expect(html).not.toContain("<Designer>");
    expect(parseJob("no json")).toBeNull();
  });
  it("interview kit: stages with questions and a scorecard with weights 1–3", () => {
    const k = parseInterview(JSON.stringify({ stages: [{ name: "Intro call", minutes: 500, questions: [{ q: "Why us?", lookFor: "Read the site" }] }, { name: "Empty", questions: [] }], scorecard: [{ criterion: "Craft", weight: 9 }] }))!;
    expect(k.stages).toHaveLength(1);
    expect(k.stages[0].minutes).toBe(180);
    expect(k.scorecard[0].weight).toBe(3);
  });
  it("offer, onboarding and reviews", () => {
    expect(parseOffer(JSON.stringify({ subject: "Offer", body: "Dear [candidate name], …", lawyerNotes: ["At-will wording"] }))?.lawyerNotes).toHaveLength(1);
    const o = parseOnboarding(JSON.stringify({ before: ["Laptop"], week: [{ day: 1, title: "Welcome", items: ["Coffee with the team"] }, { day: 2, items: ["First task"] }], plan: [{ phase: "30 days", goals: ["Ship one thing"] }] }))!;
    expect(o.week.map((d) => d.day)).toEqual([1, 2]);
    const r = parseReviews(JSON.stringify({ scale: ["a", "b"], selfReview: ["What went well?"] }))!;
    expect(r.scale).toHaveLength(5);
  });
});

describe("week one in a calendar, and the offer form", () => {
  it("skips weekends from the start date", () => {
    expect(weekDates("2027-01-08", 3)).toEqual(["2027-01-08", "2027-01-11", "2027-01-12"]); // a Friday
  });
  it("one event a day plus the 30/60/90 check-ins", () => {
    const o = { before: [], week: [{ day: 1, title: "Welcome", items: ["Tour"] }, { day: 2, title: "", items: ["Task"] }], plan: [{ phase: "30 days", goals: ["A"] }, { phase: "60 days", goals: ["B"] }], buddy: "" };
    const ev = weekEvents(o, "2027-01-04", "Designer");
    expect(ev.map((e) => e.date)).toEqual(["2027-01-04", "2027-01-05", "2027-02-03", "2027-03-05"]);
    expect(ev[0].title).toBe("Day 1: Welcome (Designer)");
  });
  it("fills placeholders it knows and leaves the rest", () => {
    const t = "Dear [Candidate name], you start on [start date] at [pay].";
    expect(placeholdersOf(t)).toEqual(["candidate name", "start date", "pay"]);
    expect(fillPlaceholders(t, { "candidate name": "Sam", pay: " " })).toBe("Dear Sam, you start on [start date] at [pay].");
  });
});
