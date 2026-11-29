import { afterEach, describe, expect, it, vi } from "vitest";
import { pushToGitHub, repoName } from "./github";

afterEach(() => vi.unstubAllGlobals());

describe("Send to GitHub", () => {
  it("creates the repo and puts every file in one commit", async () => {
    const calls: { method: string; url: string; body?: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ method: init.method ?? "GET", url, body });
      const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
      if (url.endsWith("/user/repos")) return ok({ name: body.name, html_url: `https://github.com/me/${body.name}`, default_branch: "main", owner: { login: "me" } });
      if (url.includes("/git/ref/heads/main")) return ok({ object: { sha: "head1" } });
      if (url.endsWith("/git/trees")) return ok({ sha: "tree1" });
      if (url.endsWith("/git/commits")) return ok({ sha: "commit1" });
      if (url.includes("/git/refs/heads/main")) return ok({});
      return new Response("{}", { status: 404 });
    });
    const url = await pushToGitHub({ token: " t0k ", name: "Recipe Box!", private: true, description: "x", files: [{ path: "README.md", content: "# hi" }, { path: "backend/src/app.ts", content: "a" }] });
    expect(url).toBe("https://github.com/me/Recipe-Box");
    expect(calls.map((c) => `${c.method} ${c.url.replace("https://api.github.com", "")}`)).toEqual([
      "POST /user/repos",
      "GET /repos/me/Recipe-Box/git/ref/heads/main",
      "POST /repos/me/Recipe-Box/git/trees",
      "POST /repos/me/Recipe-Box/git/commits",
      "PATCH /repos/me/Recipe-Box/git/refs/heads/main",
    ]);
    expect((calls[2].body as { tree: unknown[] }).tree).toHaveLength(2);
    expect(calls[3].body).toMatchObject({ tree: "tree1", parents: ["head1"] });
    expect(calls[4].body).toEqual({ sha: "commit1" });
  });

  it("explains a bad token and a taken name", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 }));
    await expect(pushToGitHub({ token: "x", name: "a", private: true, description: "", files: [] })).rejects.toThrow(/didn't accept that token/);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ message: "Repository creation failed.", errors: [{ message: "name already exists on this account" }] }), { status: 422 }));
    await expect(pushToGitHub({ token: "x", name: "a", private: true, description: "", files: [] })).rejects.toThrow(/already have a repository/);
  });

  it("makes names GitHub accepts", () => {
    expect(repoName("  My Café App!! ")).toBe("My-Caf-App");
    expect(repoName("...")).toBe("my-app");
  });
});
