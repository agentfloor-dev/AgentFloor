import { describe, expect, it } from "vitest";
import { authorOf } from "./conversations";

describe("Continue in chat", () => {
  it("talks to the person who made the result", () => {
    expect(authorOf("site", false)).toBe("ravi");
    expect(authorOf("onchain", false)).toBe("viktor");
    expect(authorOf(undefined, true)).toBe("grace");
    expect(authorOf(undefined, false)).toBe("team");
  });
});
