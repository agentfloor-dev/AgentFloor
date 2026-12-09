import { describe, expect, it } from "vitest";
import { DESK_SLOTS, deskSaveSchema, placeDesks, type DeskCard } from "./desks";

const d = (id: string, slot: number, mine = false): DeskCard => ({ id, name: id, thing: "plant", color: "#2549C8", slot, updatedAt: 0, ...(mine ? { mine: true } : {}) });

describe("placeDesks", () => {
  it("puts yours on your slot and others on theirs", () => {
    const out = placeDesks(d("me", 2, true), [d("a", 0), d("b", 5)]);
    expect(out.map((x) => x?.id ?? null)).toEqual(["a", null, "me", null, null, "b", null, null]);
  });
  it("moves others off a taken slot to the next free one", () => {
    const out = placeDesks(d("me", 0, true), [d("a", 0), d("b", 0)]);
    expect(out[0]?.id).toBe("me");
    expect(out[1]?.id).toBe("a");
    expect(out[2]?.id).toBe("b");
  });
  it("never shows more desks than slots, and skips your own desk among others", () => {
    const others = Array.from({ length: 12 }, (_, i) => d(`o${i}`, i % 3));
    const out = placeDesks(d("me", 7, true), [d("me", 7), ...others]);
    expect(out).toHaveLength(DESK_SLOTS.length);
    expect(out.filter((x) => x?.id === "me")).toHaveLength(1);
    expect(out.every(Boolean)).toBe(true);
  });
  it("works with no desks", () => {
    expect(placeDesks(null, []).every((x) => x === null)).toBe(true);
  });
});

describe("deskSaveSchema", () => {
  it("accepts a desk and rejects an unknown thing or colour", () => {
    const ok = { visitorId: "abcdefgh123", name: "Sam", thing: "plant", color: "#2549C8", slot: 3 };
    expect(deskSaveSchema.safeParse(ok).success).toBe(true);
    expect(deskSaveSchema.safeParse({ ...ok, thing: "sword" }).success).toBe(false);
    expect(deskSaveSchema.safeParse({ ...ok, color: "#000000" }).success).toBe(false);
    expect(deskSaveSchema.safeParse({ ...ok, slot: 8 }).success).toBe(false);
  });
});
