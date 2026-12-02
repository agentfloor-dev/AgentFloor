import { describe, expect, it } from "vitest";
import { bringMarkdown, changeSummary, pickCode, roadmapIssues, seedTables, stripRoot, tableLinks, withZoe, zoeChange, zoePlan } from "./appkit";
import type { AppSpec } from "./app";

const spec: AppSpec = {
  title: "Recipe Box",
  lang: "en",
  pitch: "Save recipes",
  audience: "cooks",
  features: [
    { id: "F1", name: "Save a recipe", story: "As a cook, I want to save a recipe so that I keep it.", priority: "must" },
    { id: "F2", name: "Share a list", story: "As a cook, I want to share a list.", priority: "could" },
  ],
  outOfScope: ["Accounts"],
};

describe("roadmapIssues", () => {
  it("turns features, scope and findings into issues", () => {
    const out = roadmapIssues({ spec, security: { findings: [{ severity: "low", area: "backend", issue: "No sign-in", fix: "Add sign-in next" }] } });
    expect(out.map((i) => i.title)).toEqual(["F1: Save a recipe", "F2: Share a list", "Accounts", "Security: No sign-in"]);
    expect(out[0].labels).toEqual(["feature", "must", "v1"]);
    expect(out[2].labels).toEqual(["later"]);
    expect(out[3].labels).toEqual(["security", "low"]);
  });
});

describe("seedTables", () => {
  it("reads multi-row inserts with quotes, NULL and functions", () => {
    const sql = `-- demo
INSERT OR IGNORE INTO users (id, name, note) VALUES (1, 'Ana', 'it''s, fine'), (2, 'Bo', NULL);
INSERT INTO recipes (id, user_id, title, created_at) VALUES (1, 1, 'Soup; hot', datetime('now'));
INSERT INTO users (name, id) VALUES ('Cy', 3);`;
    const t = seedTables(sql);
    expect(t.map((x) => x.table)).toEqual(["users", "recipes"]);
    expect(t[0].rows).toEqual([
      [1, "Ana", "it's, fine"],
      [2, "Bo", null],
      [3, "Cy", null],
    ]);
    expect(t[1].rows[0]).toEqual([1, 1, "Soup; hot", "datetime('now')"]);
  });
});

describe("tableLinks", () => {
  it("finds foreign keys by name", () => {
    const ents = [
      { name: "users", fields: [{ name: "id", type: "INTEGER", note: "" }] },
      { name: "categories", fields: [{ name: "id", type: "INTEGER", note: "" }] },
      { name: "recipes", fields: [{ name: "id", type: "INTEGER", note: "" }, { name: "user_id", type: "INTEGER", note: "" }, { name: "categoryId", type: "INTEGER", note: "" }, { name: "paid", type: "INTEGER", note: "" }] },
    ];
    expect(tableLinks(ents)).toEqual([
      { from: "recipes", field: "user_id", to: "users" },
      { from: "recipes", field: "categoryId", to: "categories" },
    ]);
  });
});

describe("changeSummary", () => {
  it("counts lines added and removed per file", () => {
    const a = [{ path: "a.ts", content: "one\ntwo\nthree\n" }, { path: "gone.ts", content: "x\n" }];
    const b = [{ path: "a.ts", content: "one\nTWO\nthree\nfour\n" }, { path: "new.ts", content: "y\nz\n" }];
    expect(changeSummary(a, b)).toEqual([
      { path: "a.ts", plus: 2, minus: 1, status: "changed" },
      { path: "gone.ts", plus: 0, minus: 1, status: "removed" },
      { path: "new.ts", plus: 2, minus: 0, status: "added" },
    ]);
  });
});

describe("zoePlan", () => {
  const arch = {
    api: [
      { method: "DELETE", path: "/api/recipes/:id", summary: "", request: "", response: "" },
      { method: "GET", path: "/api/recipes/:id", summary: "", request: "", response: "" },
      { method: "POST", path: "/api/recipes", summary: "", request: '{"title":"Soup"}', response: "" },
      { method: "GET", path: "/api/recipes", summary: "", request: "", response: "" },
      { method: "GET", path: "/api/health", summary: "", request: "", response: "" },
    ],
  };
  it("orders reads first, then writes, then the empty-form check", () => {
    const p = zoePlan(arch, { screens: [{ id: "home", name: "Home", purpose: "", elements: [], navigatesTo: [] }, { id: "bad id!", name: "x", purpose: "", elements: [], navigatesTo: [] }] });
    expect(p.api.map((e) => `${e.method} ${e.path}${e.empty ? " (empty)" : ""}`)).toEqual(["GET /api/recipes", "GET /api/recipes/:id", "POST /api/recipes", "DELETE /api/recipes/:id", "POST /api/recipes (empty)"]);
    expect(p.api[2].body).toEqual({ title: "Soup" });
    expect(p.screens).toEqual([{ id: "home", name: "Home" }]);
  });
  it("puts the checks around the prototype", () => {
    const html = withZoe("<!doctype html><html><head><title>x</title></head><body><script>const API_BASE='';</script></body></html>", zoePlan(arch, { screens: [] }), "n1");
    expect(html.indexOf("__zoeErr=[]")).toBeLessThan(html.indexOf("<title>"));
    expect(html.indexOf('"n1"')).toBeGreaterThan(html.indexOf("API_BASE"));
    expect(html.endsWith("</body></html>")).toBe(true);
  });
  it("lists only the failures for Mateo", () => {
    expect(zoeChange([{ name: "A", pass: true, detail: "" }, { name: "B", pass: false, detail: "broke" }])).toContain("- B: broke");
  });
});

describe("pickCode", () => {
  it("drops secrets, dependencies and binaries, strips the top folder, README first", () => {
    const r = pickCode([
      { path: "app/src/index.ts", text: "export {}" },
      { path: "app/README.md", text: "# App" },
      { path: "app/.env", text: "KEY=1" },
      { path: "app/.env.example", text: "KEY=" },
      { path: "app/node_modules/x/index.js", text: "x" },
      { path: "app/logo.png", text: "\u0000PNG" },
      { path: "app/package-lock.json", text: "{}" },
    ]);
    expect(r.files.map((f) => f.path)).toEqual(["README.md", ".env.example", "src/index.ts"]);
    expect(r.secrets).toEqual([".env"]);
    expect(r.skipped.sort()).toEqual(["logo.png", "node_modules/x/index.js", "package-lock.json"]);
  });
  it("only strips a shared root", () => {
    expect(stripRoot(["a/x", "a/y"])).toBe("a/");
    expect(stripRoot(["a/x", "b/y"])).toBe("");
    expect(stripRoot(["x", "y"])).toBe("");
  });
});

describe("bringMarkdown", () => {
  it("writes the review with a findings table and the secret warning", () => {
    const md = bringMarkdown(
      "shop",
      { summary: "A small shop.", stack: "Node + Express", verdict: "risky", strengths: ["Clear routes"], findings: [{ severity: "high", area: "security", file: "src/db.js", issue: "SQL | built from strings", fix: "Use parameters" }], plan: [{ step: "Use prepared statements", who: "Felix", why: "SQL injection" }] },
      [{ path: ".github/workflows/ci.yml", content: "x" }],
      12,
      3,
      [".env"],
    );
    expect(md).toContain("**Risky** · Node + Express · 12 files read, 3 skipped");
    expect(md).toContain("| High | security | `src/db.js` | SQL \\| built from strings | Use parameters |");
    expect(md).toContain("1. **Use prepared statements** (Felix): SQL injection");
    expect(md).toContain("`.env`");
    expect(md).toContain("`.github/workflows/ci.yml`");
  });
});

describe("zoePlan request examples", () => {
  it("reads JSON with words around it, and sends {} when it can't", () => {
    const p = zoePlan(
      { api: [{ method: "POST", path: "/api/items", summary: "", request: 'Body: {"name":"Milk"} (required)', response: "" }, { method: "PATCH", path: "/api/items/:id", summary: "", request: "name and qty", response: "" }] },
      { screens: [] },
    );
    expect(p.api[0].body).toEqual({ name: "Milk" });
    expect(p.api[1].body).toEqual({});
  });
});
