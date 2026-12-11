import { describe, expect, it } from "vitest";
import { looksPersonal, TODAY_TASKS, todayPick } from "../shared/frontdesk";
import { LEADERS } from "../shared/leaders";

describe("today's task", () => {
  it("has three tasks for every leader", () => {
    for (const L of LEADERS) expect(TODAY_TASKS[L.id]?.length).toBe(3);
  });
  it("picks a new leader each day and comes round to every leader", () => {
    const seen = new Set<string>();
    let prev = "";
    for (let d = 0; d < LEADERS.length; d++) {
      const day = new Date(Date.UTC(2026, 11, 10 + d)).toISOString().slice(0, 10);
      const p = todayPick(day);
      expect(p.leader).not.toBe(prev);
      expect(TODAY_TASKS[p.leader]).toContain(p.task);
      prev = p.leader;
      seen.add(p.leader);
    }
    expect(seen.size).toBe(LEADERS.length);
  });
  it("gives the same leader a different task on their next turn", () => {
    const a = todayPick("2026-12-10");
    const b = todayPick(new Date(Date.UTC(2026, 11, 10 + LEADERS.length)).toISOString().slice(0, 10));
    expect(b.leader).toBe(a.leader);
    expect(b.task).not.toBe(a.task);
  });
});

describe("questions that are never shown", () => {
  it("catches links, emails, handles and phone numbers", () => {
    expect(looksPersonal("see https://example.com")).toBe(true);
    expect(looksPersonal("mail me at bob@example.com")).toBe(true);
    expect(looksPersonal("ask @someone about it")).toBe(true);
    expect(looksPersonal("call +1 (555) 123-4567")).toBe(true);
  });
  it("lets ordinary questions through", () => {
    expect(looksPersonal("How do you pick colours for a poster?")).toBe(false);
    expect(looksPersonal("What should I do in the 2 weeks before a launch?")).toBe(false);
  });
});

describe("the lobby's talk", () => {
  it("keeps neighbours' short lines and drops the rest", async () => {
    const { parseBanter } = await import("../shared/frontdesk");
    const text = `Here you go: [
      {"a":"jason","b":"ada","lines":[{"who":"jason","text":"Ada, is the listing ready?"},{"who":"ada","text":"Nearly. Five more minutes."}]},
      {"a":"jason","b":"milo","lines":[{"who":"jason","text":"Not neighbours."},{"who":"milo","text":"So this goes."}]},
      {"a":"marcus","b":"owen","lines":[{"who":"marcus","text":"Owen?"},{"who":"viktor","text":"Not one of the pair."}]},
      {"a":"quinn","b":"jason","lines":[{"who":"quinn","text":"The episode's recorded."},{"who":"jason","text":"Mail me at boss@example.com"},{"who":"jason","text":"Great work."}]}
    ]`;
    const talks = parseBanter(text);
    expect(talks.map((t) => `${t.a}-${t.b}`)).toEqual(["jason-ada", "quinn-jason"]);
    expect(talks[1].lines.map((l) => l.text)).toEqual(["The episode's recorded.", "Great work."]);
  });
  it("returns nothing for text that isn't the list", async () => {
    const { parseBanter } = await import("../shared/frontdesk");
    expect(parseBanter("no json here")).toEqual([]);
    expect(parseBanter("[{broken")).toEqual([]);
  });
});
