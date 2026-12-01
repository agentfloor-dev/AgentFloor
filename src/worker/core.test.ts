import { describe, expect, it } from "vitest";
import { IMAGE_STYLES, withStyle } from "../shared/images";
import { reviseTextReqSchema } from "../shared/docs";
import { queriesFrom } from "./research";

describe("core team upgrades", () => {
  it("adds the chosen style to Pablo's prompt, and nothing for any style", () => {
    expect(withStyle("a cosy bakery at dawn", "auto")).toBe("a cosy bakery at dawn");
    expect(withStyle("a cosy bakery at dawn.", "watercolour")).toBe(`a cosy bakery at dawn. Style: ${IMAGE_STYLES.watercolour.words}.`);
    expect(withStyle("x".repeat(1600), "photo").length).toBeLessThanOrEqual(1500);
  });

  it("reads Hana's search plan and ignores junk", () => {
    expect(queriesFrom('```json\n{"queries": ["coffee prices 2026", "coffee prices 2026", "x", 3]}\n```', 4)).toEqual(["coffee prices 2026"]);
    expect(queriesFrom("no json here", 4)).toEqual([]);
    expect(queriesFrom('{"queries": ["a1b", "c2d", "e3f", "g4h", "i5j"]}', 4)).toHaveLength(4);
  });

  it("takes a revise request in plain words, within limits", () => {
    const token = "t".repeat(20);
    expect(reviseTextReqSchema.safeParse({ token, markdown: "# Hi", change: "shorter" }).success).toBe(true);
    expect(reviseTextReqSchema.safeParse({ token, markdown: "# Hi", change: "no" }).success).toBe(false);
    expect(reviseTextReqSchema.safeParse({ token, markdown: "# Hi", change: "x".repeat(801) }).success).toBe(false);
  });
});
