import { describe, expect, it } from "vitest";
import { askSchema, newTaskId, TASK_ID, taskSchema } from "./agentapi";
import { DATA_SOURCES } from "./directory";

describe("the team over plain HTTPS", () => {
  it("makes task ids that are long, random and match the pattern", () => {
    const a = newTaskId();
    const b = newTaskId();
    expect(a).toMatch(TASK_ID);
    expect(a).not.toBe(b);
    expect(TASK_ID.test("tsk_123")).toBe(false);
    expect(TASK_ID.test(`tsk_${"g".repeat(32)}`)).toBe(false);
  });

  it("takes an ask with an id and a request, context optional", () => {
    const r = askSchema.safeParse({ employee_id: "hana", request: "  what is TVL?  " });
    expect(r.success && r.data.request).toBe("what is TVL?");
    expect(r.success && r.data.context).toBe("");
    expect(askSchema.safeParse({ employee_id: "hana", request: "hi" }).success).toBe(false);
    expect(askSchema.safeParse({ request: "what is TVL?" }).success).toBe(false);
    expect(askSchema.safeParse({ employee_id: "hana", request: "x".repeat(4001) }).success).toBe(false);
  });

  it("takes a task, and refuses one that's empty or too long", () => {
    expect(taskSchema.safeParse({ task: "Write a launch plan", context: "notes" }).success).toBe(true);
    expect(taskSchema.safeParse({ task: "  " }).success).toBe(false);
    expect(taskSchema.safeParse({ task: "ok then", context: "x".repeat(12001) }).success).toBe(false);
    expect(taskSchema.safeParse(null).success).toBe(false);
  });

  it("lists the data sources with https links", () => {
    expect(DATA_SOURCES.map((d) => d.name)).toContain("Octio");
    for (const d of DATA_SOURCES) {
      expect(d.url).toMatch(/^https:\/\//);
      if (d.listing) expect(d.listing).toMatch(/^https:\/\//);
      if (d.join) expect(d.join).toMatch(/^https:\/\//);
    }
  });
});
