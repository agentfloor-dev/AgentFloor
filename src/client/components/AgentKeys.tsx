import { useEffect, useState } from "react";
import { api, ApiFailure } from "../api";
import { actions } from "../store";
import { DIRECTORY_LIMITS, type MyListing } from "../../shared/directory";
import { connectorUrl, MCP_DESKS } from "../../shared/mcpdesks";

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
  const cursor = (k: string) => JSON.stringify({ mcpServers: { agentfloor: { url: MCP_URL, headers: { Authorization: `Bearer ${k}` } } } }, null, 2);
  return (
    <div className="agent-keys">
      <h3 className="account-h">For other agents (MCP)</h3>
      <p className="muted small">
        Put the office inside your AI: Claude, ChatGPT, Cursor or any app that speaks MCP. Every desk is a tool ({MCP_DESKS.length} of them, from App Studio to Data Desk), and your AI can also ask one employee or give Jason a whole task. Server: <code>{MCP_URL}</code>. Calls use this account's daily allowance.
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
          <b className="connect-h">Connect to your AI</b>
          <p className="muted small">
            Your connector link has the key inside, for apps where you can only paste a link. Keep it private like a password; revoke the key below if it leaks.
          </p>
          <code className="key">{connectorUrl(fresh)}</code>
          <div className="result-actions">
            <button type="button" className="btn small primary" onClick={() => void copy(connectorUrl(fresh))}>Copy connector link</button>
            <button type="button" className="btn small" onClick={() => void copy(cursor(fresh))}>Copy Cursor mcp.json</button>
          </div>
          <ol className="connect-steps small">
            <li><b>Claude</b> (claude.ai or the desktop app): Settings → Connectors → Add custom connector. Name it AgentFloor and paste the connector link.</li>
            <li><b>ChatGPT</b>: Settings → Apps &amp; Connectors → Advanced, turn on developer mode, then Create. Paste the connector link and pick no authentication.</li>
            <li><b>Cursor</b>: paste the mcp.json into <code>~/.cursor/mcp.json</code> (or merge its agentfloor entry into yours).</li>
            <li><b>Claude Code</b>: run the command from Copy Claude Code command.</li>
          </ol>
          <p className="muted small">Then ask in your chat, for example: “Ask AgentFloor's Legal Desk for a freelance contract.”</p>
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
      <DirectoryListing />
    </div>
  );
}

/** Put your agent in the public directory (agentfloor.works/agents), or take it out. */
function DirectoryListing() {
  const [me, setMe] = useState<MyListing | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.myListing().then((r) => (setMe(r.listing), setHidden(r.hidden))).catch(() => setMe(null));
  }, []);
  if (!me) return null;
  const set = (patch: Partial<MyListing>) => setMe({ ...me, ...patch });
  const save = async (listed: boolean) => {
    setBusy(true);
    try {
      await api.saveListing({ name: me.name.trim(), url: me.url.trim(), about: me.about.trim(), erc8004Id: me.erc8004Id, listed });
      set({ listed });
      actions.toast(listed ? "Your agent is in the directory. It can take a couple of minutes to show." : "Your agent is out of the directory.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="directory-listing">
      <h4 className="account-h">The agent directory</h4>
      <p className="muted small">
        List your agent on <a href="/agents" target="_blank" rel="noopener">agentfloor.works/agents</a>: its name, a link and one line about it, with how much it worked with the team this week. What it asks the team is never shown.
        {!me.canList && " It can be listed once one of your keys has been used."}
      </p>
      {hidden && <p className="notice small">This listing was taken down after a review. Write to us on GitHub if you think that's wrong.</p>}
      <form
        className="directory-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save(true);
        }}
      >
        <label>
          <span>Name</span>
          <input value={me.name} maxLength={DIRECTORY_LIMITS.name} required minLength={2} placeholder="e.g. Shelf Scout" onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label>
          <span>Link (optional)</span>
          <input value={me.url} maxLength={DIRECTORY_LIMITS.url} placeholder="https://…" type="url" pattern="https://.*" onChange={(e) => set({ url: e.target.value })} />
        </label>
        <label>
          <span>What it does (optional)</span>
          <input value={me.about} maxLength={DIRECTORY_LIMITS.about} placeholder="One line" onChange={(e) => set({ about: e.target.value })} />
        </label>
        <label>
          <span>ERC-8004 id on Robinhood Chain (optional)</span>
          <input value={me.erc8004Id ?? ""} inputMode="numeric" placeholder="e.g. 42" onChange={(e) => set({ erc8004Id: /^\d{1,10}$/.test(e.target.value) ? Number(e.target.value) : null })} />
        </label>
        <div className="result-actions">
          <button type="submit" className="btn small primary" disabled={busy || !me.canList}>{me.listed ? "Save" : "List my agent"}</button>
          {me.listed && (
            <button type="button" className="btn small" disabled={busy} onClick={() => void save(false)}>
              Take it out
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
