import { describe, expect, it } from "vitest";
import { applyEvent, DAILY_XP_CAP, emptyProgress, levelFor, LEVEL_XP, normalizeProgress } from "./xp";
import { prune, shortTitle, type Card } from "../board/cards";
import { decorTiles } from "../office/decor";
import { BOSS_VISITOR_SPOTS, COFFEE_SPOTS, HOME_SEATS, LOUNGE_SPOTS, MEETING_SEATS, STRETCH_SPOTS, isWalkable, setDecorBlocked, visitSpotFor } from "../office/layout";
import { findPath } from "../office/path";
import { TEAM } from "../../shared/team";

describe("office level-up", () => {
  it("levels follow the XP table", () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(LEVEL_XP[1])).toBe(2);
    expect(levelFor(LEVEL_XP[1] - 1)).toBe(1);
    expect(levelFor(999999)).toBe(10);
  });

  it("caps XP per day but keeps counting for badges", () => {
    let p = emptyProgress();
    for (let i = 0; i < 20; i++) p = applyEvent(p, "task", {}, "2026-11-26", 10).p;
    expect(p.xp).toBe(DAILY_XP_CAP);
    expect(p.counts.tasks).toBe(20);
    expect(p.badges["first-task"]).toBeTruthy();
    const next = applyEvent(p, "task", {}, "2026-11-27", 10);
    expect(next.gained).toBe(40);
  });

  it("reports a level-up and grants first-use XP once per employee", () => {
    const a = applyEvent(emptyProgress(), "task", { employees: ["jason", "hana"] }, "2026-11-26", 10);
    expect(a.gained).toBe(40 + 15 * 2);
    expect(a.levelUp).toBe(2);
    const b = applyEvent(a.p, "employee", { employees: ["hana"] }, "2026-11-26", 10);
    expect(b.gained).toBe(0);
  });

  it("tracks daily visit streaks", () => {
    let p = emptyProgress();
    for (const d of ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"]) p = applyEvent(p, "visit", {}, d, 10).p;
    expect(p.streak).toBe(7);
    expect(p.badges["streak-7"]).toBeTruthy();
    expect(applyEvent(p, "visit", {}, "2026-11-26", 10).gained).toBe(0); // once per day
    expect(applyEvent(p, "visit", {}, "2026-11-28", 10).p.streak).toBe(1); // missed a day
  });

  it("polyglot counts distinct languages", () => {
    let p = emptyProgress();
    p = applyEvent(p, "translation", { languages: ["French", "french", "German"] }, "2026-11-26", 10).p;
    expect(p.languages).toEqual(["french", "german"]);
    p = applyEvent(p, "translation", { languages: ["Japanese"] }, "2026-11-26", 10).p;
    expect(p.badges.polyglot).toBeTruthy();
  });

  it("survives junk in storage", () => {
    expect(normalizeProgress({ xp: "lots", counts: null, badges: 5 }).xp).toBe(0);
    expect(normalizeProgress("nope").streak).toBe(0);
  });
});

describe("task board", () => {
  const card = (id: string, col: Card["col"], t: number): Card => ({ id, title: id, col, source: "team", createdAt: t, updatedAt: t });
  it("prunes the oldest Done cards first", () => {
    const cards = [card("a", "todo", 1), card("b", "done", 2), card("c", "done", 3), card("d", "doing", 4)];
    expect(prune(cards, 3).map((c) => c.id)).toEqual(["a", "c", "d"]);
    expect(prune(cards, 1).map((c) => c.id)).toEqual(["d"]);
  });
  it("shortens long instructions", () => {
    expect(shortTitle("Research the market. Then write it up.")).toBe("Research the market.");
    expect(shortTitle("x".repeat(200), 20)).toHaveLength(20);
  });
});

describe("office upgrades keep the office walkable", () => {
  it("at level 10 everyone still reaches every spot", () => {
    setDecorBlocked(decorTiles(10));
    try {
      const spots = [...Object.values(HOME_SEATS), ...MEETING_SEATS, ...LOUNGE_SPOTS, ...COFFEE_SPOTS, ...BOSS_VISITOR_SPOTS, ...STRETCH_SPOTS];
      for (const s of spots) expect(isWalkable(s.x, s.y), `${s.x},${s.y}`).toBe(true);
      for (const e of TEAM) {
        const from = HOME_SEATS[e.id];
        for (const to of [...spots, ...TEAM.map((x) => visitSpotFor(x.id))]) {
          expect(findPath(from, to), `${e.id} → ${to.x},${to.y}`).not.toBeNull();
        }
      }
    } finally {
      setDecorBlocked([]);
    }
  }, 20_000);
});

import { BREAK_SPOTS } from "../office/layout";
describe("break spots", () => {
  it("are walkable and reachable at every level", () => {
    for (const lvl of [1, 10]) {
      setDecorBlocked(decorTiles(lvl));
      for (const s of BREAK_SPOTS) {
        expect(isWalkable(s.x, s.y), `${lvl}: ${s.x},${s.y}`).toBe(true);
        expect(findPath(HOME_SEATS.omar, s), `${lvl}: ${s.x},${s.y}`).not.toBeNull();
      }
    }
    setDecorBlocked([]);
  });
});

import { detectOutput } from "../docs/detect";
describe("website requests", () => {
  it("are routed to Ravi only when someone wants a site built", () => {
    expect(detectOutput("Buatin website untuk kedai kopi saya")).toBe("site");
    expect(detectOutput("Build a landing page for my yoga studio")).toBe("site");
    expect(detectOutput("Write an SEO plan for my website")).toBe("text");
  });
});

import { fileRole, suggestMode } from "../../shared/folder";
import { parentOf, parseLocal, safeName } from "../files/fs";

describe("Files and folder checks", () => {
  it("knows which files the team can read", () => {
    expect(fileRole("src/app.ts", 1000)).toBe("text");
    expect(fileRole("node_modules/x/index.js")).toBe("skip");
    expect(fileRole("package-lock.json")).toBe("skip");
    expect(fileRole("docs/brief.pdf", 1000)).toBe("doc");
    expect(fileRole("data/sales.xlsx", 1000)).toBe("sheet");
    expect(fileRole("photo.jpg", 1000)).toBe("skip");
  });
  it("suggests a mode from the file types", () => {
    expect(suggestMode(["index.html", "style.css", "app.js"])).toBe("review");
    expect(suggestMode(["a.pdf", "b.docx"])).toBe("summarize");
    expect(suggestMode(["q1.xlsx", "q2.xlsx", "notes.md"])).toBe("data");
  });
  it("paths and names stay safe", () => {
    expect(safeName('a/b:c*?"<>|.md')).toBe("a b c .md");
    expect(safeName("..hidden")).toBe("hidden");
    expect(parentOf("/Results/Reports/x.md")).toBe("/Results/Reports");
    expect(parentOf("/x.md")).toBe("/");
    expect(parseLocal("local:ab12:/src/app.js")).toEqual({ id: "ab12", rel: "/src/app.js" });
    expect(parentOf("local:ab12:/src/app.js")).toBe("local:ab12:/src");
    expect(parentOf("local:ab12:/app.js")).toBe("local:ab12:/");
  });
});

import { MEETING_STANDS, LOUNGE_SPOTS as LOUNGE } from "../office/layout";
describe("the bigger office", () => {
  const movable = TEAM.filter((e) => e.id !== "rosa").length;
  it("everyone fits in the meeting room and on a break", () => {
    expect(MEETING_SEATS.length + MEETING_STANDS.length).toBeGreaterThanOrEqual(movable);
    expect(LOUNGE.length + COFFEE_SPOTS.length + BREAK_SPOTS.length).toBeGreaterThanOrEqual(movable);
  });
  it("every new spot is reachable from every desk, at every level", () => {
    for (const lvl of [1, 10]) {
      setDecorBlocked(decorTiles(lvl));
      for (const s of [...MEETING_STANDS, ...LOUNGE, ...BREAK_SPOTS]) {
        expect(isWalkable(s.x, s.y), `${lvl}: ${s.x},${s.y}`).toBe(true);
        for (const e of TEAM) expect(findPath(HOME_SEATS[e.id], s), `${e.id} → ${s.x},${s.y}`).not.toBeNull();
      }
    }
    setDecorBlocked([]);
  }, 20_000);
  it("home seats are all different tiles", () => {
    const keys = Object.values(HOME_SEATS).map((s) => `${s.x},${s.y}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
