import { describe, expect, it } from "vitest";
import { detectOutput } from "./detect";

describe("routing", () => {
  it("sends agent requests to Agent Studio, but apps and sites stay where they were", () => {
    expect(detectOutput("Build me an AI agent that answers questions about my yoga studio")).toBe("agent");
    expect(detectOutput("Create a chatbot for my bakery")).toBe("agent");
    expect(detectOutput("Build an app with a chatbot")).toBe("app");
    expect(detectOutput("Make a landing page for my AI agent")).toBe("site");
  });
});
