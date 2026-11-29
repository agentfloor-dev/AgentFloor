import { describe, expect, it } from "vitest";
import { keepsDemoStore } from "./studio";
describe("App Studio prototype guard", () => {
  it("a prototype works offline only with an empty API_BASE and an api() function", () => {
    expect(keepsDemoStore(`const API_BASE = "";\nasync function api(method, path, body) {}`)).toBe(true);
    expect(keepsDemoStore(`const API_BASE = '';\nconst api = async (m, p) => {}`)).toBe(true);
    expect(keepsDemoStore(`const API_BASE = '/api';\nasync function api(method, path) {}`)).toBe(false);
    expect(keepsDemoStore(`fetch("/api/menu")`)).toBe(false);
  });
});
