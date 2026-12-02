import { describe, expect, it } from "vitest";
import { hasLink } from "../shared/recipes";
import { hireNameOk, hireSchema } from "../shared/hires";
import { HIRE_IDS, TEAM, TEAM_BY_ID, isHireId } from "../shared/team";
import { isWinterSeason, nightLevel } from "./office/ambience";
import { nextSpeakers } from "./voicemeet";

describe("office life", () => {
  const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m);
  it("gets dark in the evening and light in the morning, on the local clock", () => {
    expect(nightLevel(at(12))).toBe(0);
    expect(nightLevel(at(17, 59))).toBe(0);
    expect(nightLevel(at(18, 45))).toBeGreaterThan(0.3);
    expect(nightLevel(at(18, 45))).toBeLessThan(0.7);
    expect(nightLevel(at(22))).toBe(1);
    expect(nightLevel(at(3))).toBe(1);
    expect(nightLevel(at(6, 45))).toBeGreaterThan(0.3);
    expect(nightLevel(at(8))).toBe(0);
  });
  it("puts up winter decor from 1 December to 6 January", () => {
    expect(isWinterSeason(new Date(2026, 10, 30))).toBe(false);
    expect(isWinterSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isWinterSeason(new Date(2027, 0, 6))).toBe(true);
    expect(isWinterSeason(new Date(2027, 0, 7))).toBe(false);
  });
});

describe("shared recipes", () => {
  it("keeps links out", () => {
    expect(hasLink("Visit https://x.co for more")).toBe(true);
    expect(hasLink("go to www.example.com")).toBe(true);
    expect(hasLink("see example.io")).toBe(true);
    expect(hasLink("Turn my notes into an action plan with owners and dates.")).toBe(false);
  });
});

describe("hire your own", () => {
  it("has three slots that aren't part of the team list", () => {
    expect(HIRE_IDS).toHaveLength(3);
    for (const id of HIRE_IDS) {
      expect(isHireId(id)).toBe(true);
      expect(TEAM_BY_ID[id].custom).toBe(true);
      expect(TEAM.some((e) => e.id === id)).toBe(false);
    }
    expect(isHireId("hana")).toBe(false);
  });
  it("takes a first name that isn't already on the team", () => {
    expect(hireNameOk("Juniper")).toBe(true);
    expect(hireNameOk("José")).toBe(true);
    expect(hireNameOk("Mary-Jane")).toBe(true);
    expect(hireNameOk("Hana")).toBe(false);
    expect(hireNameOk("jason")).toBe(false);
    expect(hireNameOk("R2D2")).toBe(false);
    expect(hireNameOk("A")).toBe(false);
  });
  it("checks the whole hire", () => {
    expect(hireSchema.safeParse({ id: "hire1", name: "Juniper", role: "Copy Editor", skills: "Tightening drafts and fixing tone." }).success).toBe(true);
    expect(hireSchema.safeParse({ id: "hire4", name: "Juniper", role: "Copy Editor", skills: "Tightening drafts and fixing tone." }).success).toBe(false);
    expect(hireSchema.safeParse({ id: "hire1", name: "Juniper", role: "Copy Editor", skills: "short" }).success).toBe(false);
  });
});

describe("voice meetings", () => {
  const people = [
    { id: "diego" as const, name: "Diego" },
    { id: "lukas" as const, name: "Lukas" },
    { id: "sienna" as const, name: "Sienna" },
  ];
  it("lets the people you name answer first", () => {
    expect(nextSpeakers("Lukas, what margin should we give?", people, 0)).toEqual({ ids: ["lukas"], rr: 0 });
    expect(nextSpeakers("sienna and diego, thoughts?", people, 1).ids.sort()).toEqual(["diego", "sienna"]);
  });
  it("otherwise takes turns, two at a time", () => {
    const a = nextSpeakers("What about pricing?", people, 0);
    expect(a.ids).toEqual(["diego", "lukas"]);
    const b = nextSpeakers("And the packaging?", people, a.rr);
    expect(b.ids).toEqual(["sienna", "diego"]);
  });
});

import { buildSlides, creditedPeople } from "./present-slides";

describe("presentation mode", () => {
  it("finds who made it, in the order they're credited", () => {
    expect(creditedPeople("*Made by Creative Studio: Dante (concept), Hazel (script) and Valentina (thumbnail, painted by Pablo).*")).toEqual(["dante", "hazel", "valentina", "pablo"]);
    expect(creditedPeople("*Prepared by Hana (research) and Leo (writing).*")).toEqual(["hana", "leo"]);
  });
  it("makes a title slide and one per section, presented by the people credited", () => {
    const md = "# Plan\n\nA short plan.\n\n## Research\n\n- one\n- two\n\n## Writing\n\nIt reads well. It is short.\n\n*Prepared by Hana (research) and Leo (writing).*";
    const s = buildSlides({ title: "Plan", markdown: md, extra: undefined });
    expect(s.map((x) => x.title)).toEqual(["Plan", "Research", "Writing"]);
    expect(s.map((x) => x.speaker)).toEqual(["jason", "hana", "leo"]);
    expect(s[1].bullets).toEqual(["one", "two"]);
  });
});

import { challengeFor, CHALLENGES, streakOf } from "./challenges";

describe("daily challenge", () => {
  it("is the same for everyone on the same day and changes every day", () => {
    expect(challengeFor("2026-12-01")).toBe(challengeFor("2026-12-01"));
    expect(challengeFor("2026-12-01")).not.toBe(challengeFor("2026-12-02"));
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(30);
  });
  it("counts days in a row", () => {
    expect(streakOf(["2026-11-28", "2026-11-29", "2026-11-30"], "2026-11-30")).toBe(3);
    expect(streakOf(["2026-11-28", "2026-11-29"], "2026-11-30")).toBe(2);
    expect(streakOf(["2026-11-27", "2026-11-29"], "2026-11-30")).toBe(1);
    expect(streakOf(["2026-11-25"], "2026-11-30")).toBe(0);
  });
});

import { canPlace, sanitize, tilesOf } from "./office/arrange";

describe("your own office", () => {
  it("never covers a seat and never cuts anyone off", () => {
    expect(canPlace([], { kind: "plant", x: 10, y: 3 })).toMatch(/sits or walks/);
    expect(canPlace([], { kind: "lamp", x: 4, y: 6 })).toBeNull();
    expect(canPlace([{ kind: "lamp", x: 4, y: 6 }], { kind: "plant", x: 4, y: 6 })).toMatch(/isn't free|already/);
  });
  it("keeps only known things on the grid", () => {
    expect(sanitize([{ kind: "plant", x: 1, y: 2 }, { kind: "throne", x: 1, y: 2 }, { kind: "rug", x: 1.5, y: 2 }])).toEqual([{ kind: "plant", x: 1, y: 2 }]);
    expect(tilesOf({ kind: "rug", x: 3, y: 4 })).toHaveLength(4);
  });
});

import { slidesToDeck } from "./present-slides";
import { deckSchema } from "../shared/docs";
describe("slides for Google Slides and Canva", () => {
  it("turns any result into a valid deck with the presenter in the notes", () => {
    const md = "# Bakery plan\n\nA short plan.\n\n## Market\n- Busy street\n- Few bakeries\n\n## Prices\nSourdough at $8 sells well.\n\n*Prepared by Hana (research) and Lukas (finance).*";
    const deck = slidesToDeck("Bakery plan", buildSlides({ title: "Bakery plan", markdown: md }));
    expect(deckSchema.safeParse(deck).success).toBe(true);
    expect(deck.slides[0].layout).toBe("title");
    expect(deck.slides[1].bullets).toContain("Busy street");
    expect(deck.slides[1].notes).toMatch(/^Hana: /);
    const long = slidesToDeck("x".repeat(300), [{ title: "y".repeat(300), bullets: [], speaker: "jason", say: "z ".repeat(900) }]);
    expect(deckSchema.safeParse(long).success).toBe(true);
  });
});
