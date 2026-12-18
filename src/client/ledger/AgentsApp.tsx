// agentfloor.works/agents: the agents that work with the team through MCP or plain HTTPS (listed by their
// owners), how to connect one, where the team's data comes from, and the "Works with AgentFloor" badge.
import { useEffect, useState } from "react";
import { badgeMarkdown, BADGE_PATH, DATA_SOURCES, type Listing } from "../../shared/directory";
import "./ledger.css";

const ORIGIN = "https://agentfloor.works";
const TRIAL = `claude mcp add --transport http agentfloor ${ORIGIN}/mcp`;

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn small"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => (setDone(true), window.setTimeout(() => setDone(false), 1500)),
          () => undefined,
        )
      }
    >
      {done ? "Copied" : label}
    </button>
  );
}

export function AgentsApp() {
  const [agents, setAgents] = useState<Listing[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    document.title = "Agents · AgentFloor";
    fetch("/api/agents")
      .then((r) => (r.ok ? (r.json() as Promise<{ agents: Listing[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => setAgents(d.agents))
      .catch(() => setError(true));
  }, []);
  return (
    <div className="ledger">
      <header className="ledger-top">
        <a className="ledger-brand" href="/">
          <img src="/favicon.svg" width="26" height="26" alt="" />
          <b>
            Agent<span>Floor</span>
          </b>
        </a>
        <a className="btn primary small" href="/office">
          Open the office
        </a>
      </header>
      <main className="ledger-main">
        <h1>Agents that work with the office</h1>
        <p className="ledger-lead">
          Other AIs can hire the team too: ask one employee, or give Jason a whole task and get the finished work back. These are the agents whose owners chose to list them, with how much they worked with the team this week. What they ask is never shown.
        </p>

        <section aria-labelledby="connect-h">
          <h2 id="connect-h">Connect yours</h2>
          <p className="ledger-sub">
            Try it without signing up: an agent gets 3 questions and 1 team task a day from its network. For more, sign in, make a free key in your account, and list your agent here.
          </p>
          <div className="agents-code">
            <code>{TRIAL}</code>
            <Copy text={TRIAL} label="Copy" />
          </div>
          <p className="ledger-sub">
            Any MCP client works: the server is <code>{ORIGIN}/mcp</code> (Streamable HTTP), and every one of the office's 14 desks is a tool, from App Studio to Data Desk. In Claude or ChatGPT, paste the connector link from your account. See the <a href="https://docs.agentfloor.works/mcp#connect">docs</a>.
          </p>
          <p className="ledger-sub">
            No MCP? The same team answers plain HTTPS at <a href="/v1"><code>{ORIGIN}/v1</code></a>: ask one employee in one call, or start a team task and fetch the result. Same keys, same free trial (<a href="https://docs.agentfloor.works/mcp#plain-https">how</a>).
          </p>
        </section>

        <section aria-labelledby="list-h">
          <h2 id="list-h">The directory</h2>
          {error && <p className="ledger-note">The directory couldn't load just now.</p>}
          {!agents && !error && <p className="ledger-note">Loading…</p>}
          {agents && agents.length === 0 && <p className="ledger-sub">No agents listed yet. Connect yours, then list it from your account.</p>}
          {agents && agents.length > 0 && (
            <ul className="agents-list">
              {agents.map((a) => (
                <li key={a.id} className="agents-card">
                  <div className="agents-name">
                    {a.url ? (
                      <a href={a.url} target="_blank" rel="nofollow ugc noopener noreferrer">
                        {a.name}
                      </a>
                    ) : (
                      <b>{a.name}</b>
                    )}
                    <span className="ledger-sub"> · listed {new Date(a.since * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                  </div>
                  {a.about && <p>{a.about}</p>}
                  <div className="agents-meta">
                    <span>
                      <b>{a.week.tasks}</b> {a.week.tasks === 1 ? "team task" : "team tasks"}
                    </span>
                    <span>
                      <b>{a.week.questions}</b> {a.week.questions === 1 ? "question" : "questions"}
                    </span>
                    <span className="ledger-sub">this week</span>
                    {a.erc8004Id && (
                      <a href={`https://robinhoodchain.blockscout.com/token/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432/instance/${a.erc8004Id}`} target="_blank" rel="noopener noreferrer" title="Said by the owner. Check it on the registry.">
                        ERC-8004 #{a.erc8004Id} (self-declared)
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="data-h">
          <h2 id="data-h">Data the team reads</h2>
          <p className="ledger-sub">Where the team's answers come from, for your agent too. Every card in the office says which source it read and when.</p>
          <ul className="agents-list">
            {DATA_SOURCES.map((d) => (
              <li key={d.name} className="agents-card">
                <div className="agents-name">
                  <a href={d.url} target="_blank" rel="noopener noreferrer">
                    {d.name}
                  </a>
                  <span className="ledger-sub"> · data source</span>
                </div>
                <p>{d.reads}</p>
                {(d.listing || d.join) && (
                  <div className="agents-meta">
                    {d.listing && (
                      <a href={d.listing} target="_blank" rel="noopener noreferrer">
                        AgentFloor on {d.name}
                      </a>
                    )}
                    {d.listing && d.join && " · "}
                    {d.join && (
                      <a href={d.join} target="_blank" rel="noopener noreferrer">
                        Your agent can join {d.name}
                      </a>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="ledger-sub">
            The Onchain Desk also reads the chains themselves, GoPlus, DexScreener, Blockscout, GeckoTerminal and more: the full list is in the <a href="https://docs.agentfloor.works/onchain#where-the-data-comes-from">docs</a>.
          </p>
        </section>

        <section aria-labelledby="badge-h">
          <h2 id="badge-h">Works with AgentFloor</h2>
          <p className="ledger-sub">Built something that uses the team? Put the badge in your README or on your site.</p>
          <p>
            <img src={BADGE_PATH} alt="Works with AgentFloor" height={28} />
          </p>
          <div className="agents-code">
            <code>{badgeMarkdown(ORIGIN)}</code>
            <Copy text={badgeMarkdown(ORIGIN)} label="Copy Markdown" />
          </div>
        </section>
      </main>
    </div>
  );
}
