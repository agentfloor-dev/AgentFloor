import { describe, expect, it } from "vitest";
import { camShots, nextShot } from "./citycam";
import { lastDays } from "../../shared/ledger";

describe("City Cam", () => {
  const shots = camShots();
  it("has a camera on every room with desks, on both floors", () => {
    const labels = shots.map((s) => s.label);
    for (const room of ["Front desk", "Meeting room", "Open floor", "Glass room", "Jason's office", "App Studio", "Launch Studio", "Commerce Desk", "Creative Studio", "Onchain Desk", "Roof terrace"]) expect(labels).toContain(room);
    expect(new Set(shots.map((s) => s.id)).size).toBe(shots.length);
    expect(shots.some((s) => s.floor === 1) && shots.some((s) => s.floor === 2)).toBe(true);
  });
  it("cuts to the busiest room it hasn't just shown", () => {
    const busy = shots.find((s) => s.label === "Onchain Desk")!;
    expect(nextShot(shots, [], (s) => (s === busy ? 100 : 0)).id).toBe(busy.id);
    expect(nextShot(shots, [busy.id], (s) => (s === busy ? 100 : 0)).id).not.toBe(busy.id);
  });
});

describe("the ledger", () => {
  it("covers the last seven UTC days, oldest first, ending today", () => {
    const now = Date.UTC(2026, 11, 1, 10);
    expect(lastDays(7, now)).toEqual(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
  });
});
