import { useEffect, useState } from "react";
import { api, ApiFailure } from "../api";
import { actions } from "../store";

type Key = { id: string; name: string; hint: string; createdAt: number; lastUsed: number | null };
const MCP_URL = "https://agentfloor.works/mcp";

/** Keys that let another AI (Claude, an agent you built) work with the team through MCP. */
export function AgentKeys() {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api.apiKeys().then((r) => setKeys(r.keys)).catch(() => setKeys([]));
  useEffect(() => {
    void load();
  }, []);
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      actions.toast("Copied.");
    } catch {
      actions.toast("Select the text and copy it.");
    }
  };
  const cmd = (k: string) => `claude mcp add --transport http agentfloor ${MCP_URL} --header "Authorization: Bearer ${k}"`;
  return (
    <div className="agent-keys">
      <h3 className="account-h">For other agents (MCP)</h3>
      <p className="muted small">
        Let another AI work with the team: it can list the team, ask one employee, or give Jason a whole task. Server: <code>{MCP_URL}</code>. Calls use this account's daily allowance.
      </p>
      {fresh && (
        <div className="notice small key-fresh">
          <b>Your new key (shown once):</b>
          <code className="key">{fresh}</code>
          <div className="result-actions">
            <button type="button" className="btn small primary" onClick={() => void copy(fresh)}>Copy key</button>
            <button type="button" className="btn small" onClick={() => void copy(cmd(fresh))}>Copy Claude Code command</button>
            <button type="button" className="btn small ghost" onClick={() => setFresh(null)}>Done</button>
          </div>
        </div>
      )}
      {keys && keys.length > 0 && (
        <ul className="my-pages">
          {keys.map((k) => (
            <li key={k.id}>
              <div>
                <b>{k.name}</b> <span className="muted small">· {k.hint} · {k.lastUsed ? `last used ${new Date(k.lastUsed * 1000).toLocaleDateString([], { day: "numeric", month: "short" })}` : "not used yet"}</span>
              </div>
              <button
                type="button"
                className="btn small danger"
                onClick={async () => {
                  await api.revokeApiKey(k.id).catch(() => undefined);
                  void load();
                  actions.toast("Key revoked. Agents using it lose access straight away.");
                }}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      {keys && keys.length < 3 && (
        <form
          className="account-email"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const r = await api.createApiKey(name.trim() || "My agent");
              setFresh(r.key);
              setName("");
              void load();
            } catch (err) {
              actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <input value={name} maxLength={40} placeholder="Name it, e.g. Claude on my laptop" onChange={(e) => setName(e.target.value)} aria-label="Key name" />
          <button type="submit" className="btn" disabled={busy}>Make a key</button>
        </form>
      )}
    </div>
  );
}
