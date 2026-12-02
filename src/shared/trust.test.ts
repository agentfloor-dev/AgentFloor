import { describe, expect, it } from "vitest";
import { boardMarkdown, fmtUsd, parseAdvisor, parseBoardVerdict, parseProspects, parseQa, parseTeamFile, prospectsCsv, qaScore, QA_CHECKS } from "./trust";

describe("Vera's QA", () => {
  it("keeps the checklist order and fails what she didn't answer", () => {
    const qa = parseQa(JSON.stringify({ checks: [{ check: "Answers the request", pass: true, note: "yes" }, { check: "Covers every part asked for", pass: "FAIL", note: "missing pricing" }], verdict: "Add the pricing" }));
    expect(qa.items.map((x) => x.check)).toEqual([...QA_CHECKS]);
    expect(qa.items[0].pass).toBe(true);
    expect(qa.items[1].pass).toBe(false);
    expect(qa.items[2]).toMatchObject({ pass: false, note: "Vera didn't get to this check." });
    expect(qaScore({ ...qa, at: 0 })).toEqual({ pass: 1, total: QA_CHECKS.length });
    expect(qa.verdict).toBe("Add the pricing");
  });
});

describe("the sales desk", () => {
  it("lists companies only: no personal emails or phone numbers", () => {
    const text = JSON.stringify({
      prospects: [
        { company: "Bean Co", website: "https://bean.example", why: "Sells coffee online", signal: "New shop", source: "https://dir.example/a", draft: { subject: "Packaging", body: "Hi Bean Co team, write to jane@bean.example or +1 555 123 4567." } },
        { company: "Leaky Ltd", website: "nope", why: "Call Bob at bob@leaky.example", signal: "", source: "", draft: { subject: "x", body: "y" } },
      ],
    });
    const list = parseProspects(text, ["https://dir.example/a"]);
    expect(list.map((p) => p.company)).toEqual(["Bean Co"]);
    expect(list[0].draft.body).not.toContain("jane@");
    expect(list[0].draft.body).not.toContain("555");
    expect(prospectsCsv(list).split("\n")[0]).toContain("Company,Website");
  });
});

describe("the Board of Advisors", () => {
  it("reads each seat and the verdict", () => {
    const v = parseAdvisor(JSON.stringify({ score: 14, verdict: "Strong demand, weak margins.", risks: ["Margins"], question: "Who pays?", wouldChange: "Ten pre-orders" }), 0)!;
    expect(v).toMatchObject({ seat: "The investor", who: "lukas", score: 10 });
    expect(parseAdvisor('{"verdict":"x"}', 0)).toBeNull();
    const b = parseBoardVerdict(JSON.stringify({ decision: "Go with conditions", summary: "Worth testing with ten customers.", conditions: ["Margins above 40%"], nextTests: ["A landing page"] }))!;
    expect(b.decision).toBe("go with conditions");
    expect(boardMarkdown([v], b)).toContain("Go, with conditions (10/10)");
  });
});

describe("teams from a file", () => {
  it("reads AgentFloor JSON, agent files and Markdown, three people at most", () => {
    const j = parseTeamFile(JSON.stringify({ team: "Bakery", hires: [{ name: "Ivy", role: "Baker", skills: "Recipes, ovens and costing", look: { shirt: "#FF0000", hair: "red" } }], recipes: [{ name: "Weekly menu", task: "Plan next week's menu" }] }))!;
    expect(j.team).toBe("Bakery");
    expect(j.hires[0]).toMatchObject({ name: "Ivy", role: "Baker", look: { shirt: "#FF0000" } });
    expect(j.hires[0].look?.hair).toBeUndefined();
    expect(j.recipes).toHaveLength(1);
    const a = parseTeamFile(JSON.stringify({ schema: "agentfloor.agent/v1", name: "Fern Buddy", tagline: "Plant helper", description: "Helps pick plants for any light.", skills: ["Care tips"] }))!;
    expect(a.hires[0].name).toBe("Fern");
    const md = parseTeamFile("# Studio\n\n## Ada: Editor\nEdits copy and fixes tone.\n\n## Bo — Researcher\nFinds sources and summarises them.\n\n## C: X\nshort\n\n## Dee: Designer\nLayouts and covers for every post.\n\n## Eve: Writer\nWrites long reads with care.")!;
    expect(md.team).toBe("Studio");
    expect(md.hires.map((h) => h.name)).toEqual(["Ada", "Bo", "Dee"]);
    expect(parseTeamFile("nothing here")).toBeNull();
  });
  it("formats costs", () => {
    expect(fmtUsd(0)).toBe("$0.00");
    expect(fmtUsd(0.00421)).toBe("$0.0042");
    expect(fmtUsd(0.25)).toBe("$0.250");
  });
});
