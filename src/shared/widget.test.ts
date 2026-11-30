import { describe, expect, it } from "vitest";
import { embedCode, defaultGreeting, widgetAskSchema, widgetPrompt, widgetSchema, WIDGET_LIMITS, WIDGET_PEOPLE } from "./widget";
import { TEAM_BY_ID } from "./team";

describe("chat bubble on your site", () => {
  const about = "Northside Bakery, 14 Elm Street. Open Tuesday to Sunday, 7am to 3pm. Sourdough $8.";

  it("only lets real employees sit behind the bubble", () => {
    for (const id of WIDGET_PEOPLE) expect(TEAM_BY_ID[id]).toBeTruthy();
    expect(widgetSchema.safeParse({ name: "Bakery", employee: "rosa", about }).success).toBe(true);
    expect(widgetSchema.safeParse({ name: "Bakery", employee: "theo", about }).success).toBe(false);
    expect(widgetSchema.safeParse({ name: "Bakery", employee: "rosa", about: "too short" }).success).toBe(false);
    expect(widgetSchema.safeParse({ name: "Bakery", employee: "rosa", about, color: "red" }).success).toBe(false);
  });

  it("checks questions and history", () => {
    const id = "0123456789ab";
    expect(widgetAskSchema.safeParse({ id, question: "Open on Monday?" }).success).toBe(true);
    expect(widgetAskSchema.safeParse({ id: "../x", question: "hi" }).success).toBe(false);
    expect(widgetAskSchema.safeParse({ id, question: "x".repeat(WIDGET_LIMITS.question + 1) }).success).toBe(false);
    const long = Array.from({ length: WIDGET_LIMITS.history + 1 }, () => ({ from: "visitor", text: "hi" }));
    expect(widgetAskSchema.safeParse({ id, question: "hi", history: long }).success).toBe(false);
  });

  it("grounds answers in the owner's text and says it's an AI", () => {
    const p = widgetPrompt({ name: "Northside Bakery", employee: "rosa", about });
    expect(p).toContain("Rosa");
    expect(p).toContain("<business>");
    expect(p).toMatch(/only from that text/i);
    expect(p).toMatch(/you are an AI assistant/i);
    expect(p).not.toContain(about); // the text goes in its own message, as data
  });

  it("makes the embed code and a default greeting", () => {
    expect(embedCode("https://agentfloor.works", "0123456789ab")).toBe('<script src="https://agentfloor.works/widget.js" data-office="0123456789ab" async></script>');
    expect(defaultGreeting("Northside Bakery", "Rosa")).toContain("Northside Bakery");
  });
});
