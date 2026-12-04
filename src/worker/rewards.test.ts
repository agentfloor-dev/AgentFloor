import { describe, expect, it } from "vitest";
import { cardShareText, liveStreak, prevDay, REWARDS, streakStep, toNextBonus, viewPoints, xIntent } from "../shared/rewards";
import { countsAsOpen } from "./rewards";
import { prizeLimits } from "./streak";

describe("streak", () => {
  it("starts at one, goes on day after day, and starts over after a missed day", () => {
    let s = streakStep(null, "2026-12-01");
    expect(s.row).toEqual({ lastDay: "2026-12-01", days: 1, best: 1 });
    s = streakStep(s.row, "2026-12-02");
    expect(s.row.days).toBe(2);
    expect(streakStep(s.row, "2026-12-02").changed).toBe(false);
    const broken = streakStep(s.row, "2026-12-04");
    expect(broken.row).toEqual({ lastDay: "2026-12-04", days: 1, best: 2 });
  });
  it("gives the bonus on day 7 and 14, not in between", () => {
    let row = null as ReturnType<typeof streakStep>["row"] | null;
    const bonusDays: number[] = [];
    for (let i = 1; i <= 15; i++) {
      const day = new Date(Date.UTC(2026, 11, i)).toISOString().slice(0, 10);
      const s = streakStep(row, day);
      if (s.bonus) bonusDays.push(s.row.days);
      row = s.row;
    }
    expect(bonusDays).toEqual([7, 14]);
  });
  it("is alive until a whole day is missed", () => {
    const row = { lastDay: "2026-12-03", days: 5, best: 5 };
    expect(liveStreak(row, "2026-12-03")).toBe(5);
    expect(liveStreak(row, "2026-12-04")).toBe(5);
    expect(liveStreak(row, "2026-12-05")).toBe(0);
    expect(prevDay("2027-01-01")).toBe("2026-12-31");
    expect(toNextBonus(0)).toBe(7);
    expect(toNextBonus(6)).toBe(1);
    expect(toNextBonus(7)).toBe(7);
  });
});

describe("points for shares", () => {
  it("counts up to the daily cap each day", () => {
    expect(viewPoints([3])).toBe(3 * REWARDS.viewPoints);
    expect(viewPoints([50, 2])).toBe((REWARDS.viewsPerDay + 2) * REWARDS.viewPoints);
  });
  it("only counts a browser loading the card's image, never bots or the maker's network", () => {
    const ua = "Mozilla/5.0 (Macintosh) AppleWebKit/605 Safari/605";
    expect(countsAsOpen({ ua, dest: "image", sameNet: false })).toBe(true);
    expect(countsAsOpen({ ua, dest: "image", sameNet: true })).toBe(false);
    expect(countsAsOpen({ ua, dest: "document", sameNet: false })).toBe(false);
    expect(countsAsOpen({ ua, dest: undefined, sameNet: false })).toBe(false);
    expect(countsAsOpen({ ua: "Twitterbot/1.0", dest: "image", sameNet: false })).toBe(false);
    expect(countsAsOpen({ ua: "TelegramBot (like TwitterBot)", dest: "image", sameNet: false })).toBe(false);
    expect(countsAsOpen({ ua: "", dest: "image", sameNet: false })).toBe(false);
  });
  it("writes a post with the link", () => {
    expect(cardShareText("game", "Snowball dodge")).toContain('game with the AI team at AgentFloor: "Snowball dodge"');
    expect(cardShareText("kit", "Bakery", "launch kit")).toContain("launch kit");
    expect(xIntent("a b", "https://agentfloor.works/r/abc")).toBe("https://x.com/intent/post?text=a%20b&url=https%3A%2F%2Fagentfloor.works%2Fr%2Fabc");
  });
});

describe("weekly prizes", () => {
  it("doubles the boosted limits for the top three only", () => {
    const base = () => ({ task: 3, image: 2, chat: 15, site: 1 });
    expect(prizeLimits(base(), 1)).toEqual({ task: 6, image: 4, chat: 15, site: 2 });
    expect(prizeLimits(base(), 3).task).toBe(6);
    expect(prizeLimits(base(), 0)).toEqual(base());
    expect(prizeLimits(base(), 4)).toEqual(base());
  });
});
