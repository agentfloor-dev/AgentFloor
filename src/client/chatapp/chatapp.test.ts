import { describe, expect, it } from "vitest";
import { CHATTABLE_IDS, TEAM } from "../../shared/team";
import { historyFor, sanitizeConversations, titleFrom } from "./conversations";
import { matches, peopleGroups, suggestionsFor } from "./people";

describe("chat page", () => {
  it("lists everyone you can chat with, once, by division", () => {
    const ids = peopleGroups().flatMap((g) => g.people.map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of TEAM.filter((t) => !t.custom)) expect(ids).toContain(e.id);
    for (const id of ids) expect(CHATTABLE_IDS).toContain(id);
    expect(peopleGroups(["hire1"]).at(-1)?.title).toBe("Your hires");
  });

  it("searches by name, role and skills", () => {
    const lukas = TEAM.find((e) => e.id === "lukas")!;
    expect(matches(lukas, "luk")).toBe(true);
    expect(matches(lukas, "finance")).toBe(true);
    expect(matches(lukas, "poetry")).toBe(false);
  });

  it("has four things to ask everyone", () => {
    for (const e of TEAM.filter((t) => !t.custom)) expect(suggestionsFor(e.id)).toHaveLength(4);
  });

  it("titles a thread from its first message", () => {
    expect(titleFrom("  Candle   margins ")).toBe("Candle margins");
    const t = titleFrom("I sell hand-poured candles at $18 each and they cost me $7 to make, what is my margin?");
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t.endsWith("…")).toBe(true);
  });

  it("sends the model the last turns, starting with the visitor, without notes", () => {
    const m = [
      { role: "assistant" as const, content: "hello", at: 1 },
      { role: "user" as const, content: "hi", at: 2 },
      { role: "assistant" as const, content: "Something went wrong", at: 3, note: true },
      { role: "user" as const, content: "again", at: 4 },
    ];
    expect(historyFor(m)).toEqual([{ role: "user", content: "hi" }, { role: "user", content: "again" }]);
  });

  it("drops damaged threads from storage or the account", () => {
    const ok = { id: "a", who: "leo", title: "x", messages: [{ role: "user", content: "hi", at: 1 }, { role: "bot", content: "?", at: 2 }], createdAt: 1, updatedAt: 2 };
    const out = sanitizeConversations([ok, null, { id: 3 }, "x"]);
    expect(out).toHaveLength(1);
    expect(out[0].messages).toHaveLength(1);
  });
});
