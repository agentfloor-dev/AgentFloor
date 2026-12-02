// Send an App Studio project to the visitor's own GitHub: a new repository with every file in one
// commit. Runs in the browser with the visitor's token, which goes only to api.github.com (never
// to AgentFloor's server). Kept for this tab by default, or in this browser if they ask.
import type { AppFile } from "../../shared/app";

const API = "https://api.github.com";
const KEY = "agentfloor.github";

export const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo&description=AgentFloor%20App%20Studio";

export function savedToken(): string {
  try {
    return localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

export function keepToken(token: string, remember: boolean) {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    (remember ? localStorage : sessionStorage).setItem(KEY, token);
  } catch {
    /* storage blocked */
  }
}

export function forgetToken() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}

/** A name GitHub accepts: letters, digits, dot, dash, underscore. */
export const repoName = (s: string) =>
  s
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 90) || "my-app";

class GitHubError extends Error {}

async function gh<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new GitHubError("Can't reach GitHub right now. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; errors?: { message?: string }[] };
  if (!res.ok) {
    if (res.status === 401) throw new GitHubError("GitHub didn't accept that token. Check it and try again.");
    if (res.status === 403) throw new GitHubError("That token can't create repositories. Make one with the “repo” scope.");
    if (res.status === 422 && /name already exists/i.test(JSON.stringify(data))) throw new GitHubError("You already have a repository with that name. Pick another name.");
    throw new GitHubError(data.message ? `GitHub: ${data.message}` : `GitHub said no (${res.status}).`);
  }
  return data;
}

export async function pushToGitHub(o: { token: string; name: string; private: boolean; description: string; files: AppFile[] }): Promise<string> {
  const token = o.token.trim();
  if (!token) throw new GitHubError("Paste a GitHub token first.");
  const repo = await gh<{ name: string; html_url: string; default_branch: string; owner: { login: string } }>(token, "POST", "/user/repos", {
    name: repoName(o.name),
    private: o.private,
    description: o.description.slice(0, 300),
    auto_init: true,
  });
  const base = `/repos/${repo.owner.login}/${repo.name}`;
  const branch = repo.default_branch || "main";
  // the first commit (auto_init) can take a moment to appear
  let head = "";
  for (let i = 0; i < 8 && !head; i++) {
    try {
      head = (await gh<{ object: { sha: string } }>(token, "GET", `${base}/git/ref/heads/${branch}`)).object.sha;
    } catch {
      await new Promise((r) => setTimeout(r, 600 + i * 300));
    }
  }
  if (!head) throw new GitHubError("The repository was created, but GitHub wasn't ready for the files. Try again in a minute.");
  const tree = await gh<{ sha: string }>(token, "POST", `${base}/git/trees`, {
    tree: o.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content })),
  });
  const commit = await gh<{ sha: string }>(token, "POST", `${base}/git/commits`, {
    message: "Built by App Studio at AgentFloor",
    tree: tree.sha,
    parents: [head],
  });
  await gh(token, "PATCH", `${base}/git/refs/heads/${branch}`, { sha: commit.sha });
  return repo.html_url;
}

export { GitHubError };

/** "owner/name" from what the visitor typed (a repo URL works too), or null. */
export function repoPath(s: string): string | null {
  const m = /(?:github\.com\/)?([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(s.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

/** Clara's roadmap as issues in one of the visitor's repositories. Returns the issues page. */
export async function createIssues(o: { token: string; repo: string; issues: { title: string; body: string; labels: string[] }[]; onProgress?: (done: number) => void }): Promise<string> {
  const token = o.token.trim();
  if (!token) throw new GitHubError("Connect GitHub first (the “Send to GitHub” box above), then try again.");
  const repo = repoPath(o.repo);
  if (!repo) throw new GitHubError("Type the repository as owner/name, e.g. octocat/recipe-box.");
  await gh(token, "GET", `/repos/${repo}`);
  let done = 0;
  for (const i of o.issues) {
    await gh(token, "POST", `/repos/${repo}/issues`, { title: i.title, body: i.body, labels: i.labels });
    o.onProgress?.(++done);
    // GitHub asks for a little room between writes
    await new Promise((r) => setTimeout(r, 350));
  }
  return `https://github.com/${repo}/issues`;
}
