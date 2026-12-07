import { describe, expect, it } from "vitest";
import { applySchema, cvKind, HIRE, jobPublishSchema, panelDocSchema, panelSummary, scoreSubmitSchema, welcomeCheckSchema, welcomeFromKit, welcomeItems, welcomeProgress, type PanelSubmission } from "./peopleplus";

const enc = (s: string) => new TextEncoder().encode(s);

describe("cvKind", () => {
  it("knows a file by its first bytes, never its name", () => {
    expect(cvKind(enc("%PDF-1.7\n1 0 obj"))).toBe("pdf");
    expect(cvKind(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]))).toBe("docx");
    expect(cvKind(enc("Product designer with five years of work on mobile apps."))).toBe("txt");
  });
  it("turns away anything else", () => {
    expect(cvKind(new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4]))).toBeNull(); // an .exe
    expect(cvKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]))).toBeNull(); // a JPEG
    expect(cvKind(enc("abc"))).toBeNull();
  });
});

describe("schemas", () => {
  it("a job page takes the post and up to three questions", () => {
    const ok = jobPublishSchema.safeParse({ visitorId: "v_1234567890abcdef", business: "Northlight Studio", job: { title: "Junior product designer" }, questions: ["Tell us about your work."] });
    expect(ok.success).toBe(true);
    const many = jobPublishSchema.safeParse({ visitorId: "v_1234567890abcdef", business: "Northlight Studio", job: { title: "Designer" }, questions: ["a question 1", "a question 2", "a question 3", "a question 4"] });
    expect(many.success).toBe(false);
  });
  it("an application needs consent, a real email and a file", () => {
    const base = { name: "Ines Alvarez", email: "ines@example.com", consent: true, file: { name: "cv.pdf", data: "JVBERi0=" } };
    expect(applySchema.safeParse(base).success).toBe(true);
    expect(applySchema.safeParse({ ...base, consent: false }).success).toBe(false);
    expect(applySchema.safeParse({ ...base, email: "not an email" }).success).toBe(false);
    expect(applySchema.safeParse({ ...base, file: { name: "cv.pdf", data: "A".repeat(Math.ceil((HIRE.fileBytes * 4) / 3) + 100) } }).success).toBe(false);
  });
  it("a scorecard is 1 to 5 on each criterion with a call", () => {
    expect(scoreSubmitSchema.safeParse({ key: "a".repeat(24), scores: [3, 4], verdict: "yes" }).success).toBe(true);
    expect(scoreSubmitSchema.safeParse({ key: "a".repeat(24), scores: [0, 6], verdict: "yes" }).success).toBe(false);
    expect(scoreSubmitSchema.safeParse({ key: "a".repeat(24), scores: [3], verdict: "maybe" }).success).toBe(false);
  });
  it("a checklist item id is one the page makes", () => {
    expect(welcomeCheckSchema.safeParse({ key: "b".repeat(24), item: "d3-2", done: true }).success).toBe(true);
    expect(welcomeCheckSchema.safeParse({ key: "b".repeat(24), item: "b1", done: true }).success).toBe(false);
  });
});

describe("panelSummary", () => {
  const doc = panelDocSchema.parse({
    business: "Northlight Studio",
    role: "Junior product designer",
    candidate: "Candidate B",
    criteria: [
      { criterion: "Craft", weight: 3 },
      { criterion: "Feedback", weight: 2 },
      { criterion: "Teamwork", weight: 1 },
    ],
    interviewers: [{ name: "Maya" }, { name: "Daniel" }, { name: "Sam" }],
  });
  const sub = (idx: number, scores: number[] | null, verdict: PanelSubmission["verdict"]): PanelSubmission => ({ idx, name: doc.interviewers[idx].name, submittedAt: scores ? 1_800_000_000 : null, scores, notes: [], verdict });

  it("averages each criterion and flags scores two or more apart", () => {
    const s = panelSummary(doc, [sub(0, [4, 2, 4], "yes"), sub(1, [4, 5, 4], "yes"), sub(2, [5, 3, 4], "unsure")]);
    expect(s.submitted).toBe(3);
    expect(s.rows.map((r) => r.mean)).toEqual([4.3, 3.3, 4]);
    expect(s.rows.map((r) => r.flag)).toEqual([false, true, false]);
    expect(s.flags).toBe(1);
    expect(s.verdicts).toEqual({ yes: 2, no: 0, unsure: 1 });
    // ((4.3-1)*3 + (3.3-1)*2 + (4-1)*1) / (4*6) = (9.9 + 4.6 + 3) / 24 = 0.729
    expect(s.total).toBe(73);
  });
  it("counts only the scorecards that were sent, and never flags a single one", () => {
    const s = panelSummary(doc, [sub(0, [1, 5, 3], "no"), sub(1, null, null), sub(2, null, null)]);
    expect(s.submitted).toBe(1);
    expect(s.of).toBe(3);
    expect(s.flags).toBe(0);
    expect(panelSummary(doc, [sub(0, null, null)]).total).toBeNull();
  });
});

describe("the welcome page", () => {
  const o = { before: ["Laptop and accounts", "A welcome note"], week: [{ day: 1, title: "Welcome", items: ["Coffee with your buddy", "Read the handbook"] }, { day: 2, title: "", items: ["First design review"] }], plan: [{ phase: "30 days", goals: ["Ship one screen"] }], buddy: "" };
  const d = welcomeFromKit(o, "## Team handbook\n\n### Time off\n\n20 days a year.", { business: "Northlight Studio", role: "Junior product designer", name: "Ines", start: "2027-02-01", manager: "Maya", buddy: "Sam", note: "" });
  it("numbers every item the same way on the page and in the office", () => {
    expect(welcomeItems(d).map((x) => x.id)).toEqual(["d1-0", "d1-1", "d2-0"]);
    expect(welcomeItems(d)[0].group).toBe("Day 1: Welcome");
  });
  it("progress counts only real items, once each", () => {
    expect(welcomeProgress(d, ["b0", "d1-1", "d1-1", "d2-0", "zz"])).toEqual({ done: 2, of: 3, pct: 67 });
  });
});
