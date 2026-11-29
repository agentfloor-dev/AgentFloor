import { useState } from "react";
import type { AppFile } from "../../shared/app";
import { forgetToken, keepToken, pushToGitHub, repoName, savedToken, TOKEN_URL } from "../studio/github";
import { actions } from "../store";

/** Send an App Studio project to a new repository on the visitor's GitHub (all in the browser). */
export function GitHubBox({ name, description, files }: { name: string; description: string; files: () => AppFile[] }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState(savedToken);
  const [repo, setRepo] = useState(repoName(name));
  const [priv, setPriv] = useState(true);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  if (!open)
    return (
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => setOpen(true)} title="Put the whole project in a new repository on your GitHub">
          Send to GitHub
        </button>
        {done && (
          <a className="btn small ghost" href={done} target="_blank" rel="noopener">
            Open on GitHub
          </a>
        )}
      </div>
    );

  return (
    <form
      className="publish-box"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const url = await pushToGitHub({ token, name: repo, private: priv, description, files: files() });
          keepToken(token.trim(), remember);
          setDone(url);
          setOpen(false);
          actions.toast("The project is on your GitHub.");
        } catch (err) {
          actions.toast((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="small">
        GitHub token{" "}
        <a href={TOKEN_URL} target="_blank" rel="noopener">
          (create one with the “repo” scope)
        </a>
        <input type="password" value={token} autoComplete="off" spellCheck={false} placeholder="ghp_…" onChange={(e) => setToken(e.target.value)} required />
      </label>
      <label className="small">
        Repository name
        <input value={repo} maxLength={90} onChange={(e) => setRepo(e.target.value)} required />
      </label>
      <label className="check small">
        <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Private repository
      </label>
      <label className="check small">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember the token in this browser
      </label>
      <p className="muted small">
        Your token is sent only to GitHub, never to AgentFloor. Without “remember”, it's forgotten when you close this tab.
      </p>
      <div className="result-actions">
        <button type="submit" className="btn small primary" disabled={busy || !token.trim() || !repo.trim()}>
          {busy ? "Sending…" : "Create repository"}
        </button>
        <button type="button" className="btn small" onClick={() => setOpen(false)}>
          Cancel
        </button>
        {savedToken() && (
          <button
            type="button"
            className="btn small ghost"
            onClick={() => {
              forgetToken();
              setToken("");
              actions.toast("Token forgotten.");
            }}
          >
            Forget token
          </button>
        )}
      </div>
    </form>
  );
}
