import { describe, expect, it } from "vitest";
import { isWork, namedIn } from "./route";

describe("call routing", () => {
  it("finds the first team name said", () => {
    expect(namedIn("Jason, make me a website")).toBe("jason");
    expect(namedIn("hi pablo, and jason too")).toBe("pablo");
    expect(namedIn("make me a website")).toBeNull();
  });
  it("tells work from questions", () => {
    expect(isWork("Can you write a short welcome email for my shop?")).toBe(true);
    expect(isWork("Jason, make me a landing page for my bike shop")).toBe(true);
    expect(isWork("What colors suit a candle shop?")).toBe(false);
    expect(isWork("Pablo, how do I pick a logo?")).toBe(false);
    expect(isWork("Thanks, that's all")).toBe(false);
  });
});
