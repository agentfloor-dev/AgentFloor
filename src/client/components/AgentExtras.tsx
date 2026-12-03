import { useEffect, useMemo, useRef, useState } from "react";
import { AGENT_LIMITS, agentJson, ERC8004_REGISTRY, erc8004File, mcpConfig, runScore, slugOf, type AgentDesign } from "../../shared/agentstudio";
import { HIRE_LIMITS, hireNameOk } from "../../shared/hires";
import { WIDGET_LIMITS } from "../../shared/widget";
import { accountUi } from "../account/account";
import { api, ApiFailure } from "../api";
import { hiresUi } from "../hires/hires";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { draftWidget } from "./WidgetSetup";
import { LIVE_DONE, passages, pickSources, type AgentDoc, type LiveTool } from "../../shared/agentplus";
import { downloadAgentZip } from "../agent/exportZip";
import { AgentPageBox, DocsBox, ToolsBox, VersionsBox } from "./AgentLevelUp";

type AgentEx = Extract<ResultExtra, { kind: "agent" }>;

const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const jsonBlob = (v: unknown) => new Blob([JSON.stringify(v, null, 2)], { type: "application/json" });
const ORIGIN = typeof location !== "undefined" && /^https?:\/\/(localhost|127\.)/.test(location.origin) ? location.origin : "https://agentfloor.works";

async function copy(text: string, done = "Copied.") {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}

/** The agent card: a pastel card with a friendly round agent, its name, tagline and skills (1200×630). */
export function drawAgentCard(c: HTMLCanvasElement, d: AgentDesign, score?: { pass: number; total: number }) {
  const W = 1200, H = 630;
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#FBF8FF";
  g.fillRect(0, 0, W, H);
  // a soft pastel field on the right, with the agent in it
  const bg = g.createLinearGradient(700, 0, W, H);
  bg.addColorStop(0, d.color);
  bg.addColorStop(1, "#FFFFFF");
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(720, 40, 440, 550, 36);
  g.fill();
  const cx = 940, cy = 300;
  // antenna
  g.strokeStyle = "#1E1B33";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(cx, cy - 150);
  g.lineTo(cx, cy - 205);
  g.stroke();
  g.fillStyle = "#F9A8D4";
  g.beginPath();
  g.arc(cx, cy - 214, 16, 0, Math.PI * 2);
  g.fill();
  // head
  g.fillStyle = "#FFFFFF";
  g.strokeStyle = "#1E1B33";
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(cx - 160, cy - 150, 320, 260, 90);
  g.fill();
  g.stroke();
  // visor
  g.fillStyle = "#1E1B33";
  g.beginPath();
  g.roundRect(cx - 120, cy - 95, 240, 120, 60);
  g.fill();
  g.fillStyle = "#A7F3D0";
  for (const dx of [-50, 50]) {
    g.beginPath();
    g.ellipse(cx + dx, cy - 35, 18, 24, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "#FBCFB8";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cy + 62, 34, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  // body
  g.fillStyle = d.color;
  g.strokeStyle = "#1E1B33";
  g.beginPath();
  g.roundRect(cx - 110, cy + 125, 220, 150, 50);
  g.fill();
  g.stroke();
  // text on the left
  g.fillStyle = "#7C6BC4";
  g.font = "800 24px 'Space Grotesk', Inter, sans-serif";
  g.fillText("AGENT STUDIO · AGENTFLOOR", 64, 92);
  g.fillStyle = "#1E1B33";
  let size = 92;
  g.font = `800 ${size}px 'Space Grotesk', Inter, sans-serif`;
  while (g.measureText(d.name).width > 620 && size > 48) g.font = `800 ${(size -= 4)}px 'Space Grotesk', Inter, sans-serif`;
  g.fillText(d.name, 60, 100 + size);
  // tagline, wrapped
  g.fillStyle = "#3F3A5A";
  g.font = "500 30px Inter, sans-serif";
  const words = d.tagline.split(/\s+/);
  let line = "", y = 130 + size + 30;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > 600 && line) {
      g.fillText(line, 64, y);
      line = w;
      y += 40;
      if (y > 360) break;
    } else line = t;
  }
  if (line && y <= 360) g.fillText(line, 64, y);
  // skill chips
  let x = 64;
  y = Math.max(y + 50, 400);
  g.font = "700 22px Inter, sans-serif";
  for (const s of d.skills.slice(0, 5)) {
    const label = s.length > 40 ? `${s.slice(0, 39).trimEnd()}…` : s;
    const w = g.measureText(label).width + 36;
    if (x + w > 680 && x > 64) {
      x = 64;
      y += 56;
      if (y > 540) break;
    }
    g.fillStyle = "#EFEAFB";
    g.beginPath();
    g.roundRect(x, y - 32, w, 44, 22);
    g.fill();
    g.fillStyle = "#4C3F91";
    g.fillText(label, x + 18, y - 3);
    x += w + 12;
  }
  if (score && score.total) {
    g.fillStyle = score.pass === score.total ? "#047857" : "#7C6BC4";
    g.font = "700 22px Inter, sans-serif";
    g.fillText(`Tested: ${score.pass} of ${score.total} passed`, 64, 590);
  }
}

export function AgentExtras({ r, kit: ex }: { r: Result; kit: AgentEx }) {
  const kit = ex.kit;
  const d = kit.design;
  const run = kit.runs[kit.runs.length - 1];
  const score = runScore(run);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cardUrl, setCardUrl] = useState("");
  useEffect(() => {
    const c = document.createElement("canvas");
    drawAgentCard(c, d, score);
    setCardUrl(c.toDataURL("image/png"));
    canvas.current = c;
  }, [d, score.pass, score.total]); // eslint-disable-line react-hooks/exhaustive-deps
  const slug = slugOf(d.name);

  const files = useMemo(
    () => ({
      agent: agentJson(kit),
      mcp: mcpConfig(kit, ORIGIN),
      erc: erc8004File(kit),
    }),
    [kit],
  );

  const downloadCard = () => canvas.current?.toBlob((b) => b && downloadBlob(b, `${slug}-agent-card.png`), "image/png");
  const hire = () => {
    const name = d.name.split(/\s+/)[0].slice(0, HIRE_LIMITS.name);
    hiresUi.openWith({
      name: hireNameOk(name) ? name : "",
      role: d.tagline.slice(0, HIRE_LIMITS.role),
      skills: `${d.description} ${d.skills.join(", ")}`.slice(0, HIRE_LIMITS.skills),
    });
    if (!hireNameOk(name)) actions.toast(`"${name}" is taken in the office: pick another first name.`);
  };
  const bubble = () => {
    const about = [`${d.name}: ${d.description}`, d.skills.length ? `What ${d.name} helps with: ${d.skills.join("; ")}.` : "", d.boundaries.length ? `What ${d.name} won't do: ${d.boundaries.join("; ")}.` : "", kit.prompt.short].filter(Boolean).join("\n\n").slice(0, WIDGET_LIMITS.about);
    draftWidget({ name: d.name.slice(0, WIDGET_LIMITS.name), employee: "nora", about, greeting: (d.starters[0] ? `Hi! I'm ${d.name}. Try: "${d.starters[0]}"` : `Hi! I'm ${d.name}. ${d.tagline}`).slice(0, WIDGET_LIMITS.greeting), color: "#A855F7" });
    accountUi.open();
    window.setTimeout(() => document.querySelector(".widget-setup")?.scrollIntoView({ block: "start", behavior: "smooth" }), 400);
  };

  return (
    <div className="doc-extras agent-extras">
      <section className="ax-card">
        {cardUrl && <img src={cardUrl} alt={`${d.name}: ${d.tagline}`} />}
        <div className="result-actions">
          <button type="button" className="btn small primary" onClick={downloadCard}>Download the card (PNG)</button>
          <button type="button" className="btn small" onClick={hire}>Hire into your office</button>
          <button type="button" className="btn small" onClick={bubble}>Put it on your website</button>
        </div>
      </section>

      <section>
        <h4>System prompt</h4>
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => void copy(kit.prompt.prompt, "Prompt copied.")}>Copy the prompt</button>
          <button type="button" className="btn small" onClick={() => void copy(kit.prompt.short, "Short version copied.")}>Copy the short version</button>
        </div>
      </section>

      <section>
        <h4>
          Tests {run ? <span className={`ax-score${score.pass === score.total ? " ok" : ""}`}>{score.pass} of {score.total} passed</span> : null}
          {kit.runs.length > 1 && <span className="muted small"> · v{kit.runs.length}</span>}
        </h4>
        <ul className="ax-tests">
          {kit.tests.map((t) => {
            const res = run?.results.find((x) => x.id === t.id);
            return (
              <li key={t.id} className={res ? (res.pass ? "pass" : "fail") : ""}>
                <details>
                  <summary>
                    <span className="ax-badge">{res ? (res.pass ? "Pass" : "Fail") : "Not run"}</span>
                    <span className="ax-kind">{t.kind}</span> {t.input}
                  </summary>
                  <p className="small"><b>Passing means:</b> {t.expect}</p>
                  {res && (
                    <>
                      <p className="small"><b>{d.name} said:</b> {res.answer || "(no answer)"}</p>
                      <Meta used={res.used} cited={res.cited} />
                      {res.reason && <p className="small"><b>Sasha:</b> {res.reason}</p>}
                    </>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <VersionsBox r={r} ex={ex} />
      <DocsBox r={r} ex={ex} />
      <ToolsBox r={r} ex={ex} />

      <TryLive name={d.name} prompt={kit.prompt.prompt} starters={d.starters} docs={kit.docs} live={kit.live} />

      <AgentPageBox r={r} ex={ex} />

      <section>
        <h4>Export the code</h4>
        <p className="muted small">A ZIP with a ready-to-run Node project: a terminal chat, the prompt, its tools (the real ones work with your own keys), your docs and a test runner. It works with any OpenAI-compatible API.</p>
        <div className="result-actions">
          <button type="button" className="btn small primary" onClick={() => void downloadAgentZip(kit).catch((err) => actions.toast(errText(err)))}>Download the code (ZIP)</button>
        </div>
      </section>

      <section>
        <h4>Files for other tools</h4>
        <p className="muted small">The agent file (prompt, tools, tests) for any tool that runs agents, and an MCP config for Claude Desktop, Cursor and other MCP clients: it connects to the office with your own key from Account.</p>
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => downloadBlob(jsonBlob(files.agent), `${slug}.agent.json`)}>Agent JSON</button>
          <button type="button" className="btn small" onClick={() => downloadBlob(jsonBlob(files.mcp), `${slug}.mcp.json`)}>MCP config</button>
          <button type="button" className="btn small" onClick={() => void copy(JSON.stringify(files.mcp, null, 2), "MCP config copied.")}>Copy MCP config</button>
        </div>
      </section>

      <section>
        <h4>Register it onchain (ERC-8004)</h4>
        <p className="muted small">
          A registration file in the ERC-8004 format. Replace the placeholder links with where your agent lives, host the file (or pin it to IPFS), then register it yourself on the identity registry ({ERC8004_REGISTRY.slice(0, 6)}…{ERC8004_REGISTRY.slice(-4)}) from your own wallet, and add the agent id you get to "registrations". AgentFloor never asks for a signature and never registers anything for you.
        </p>
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => downloadBlob(jsonBlob(files.erc), `${slug}.erc8004.json`)}>Download the registration file</button>
          <button type="button" className="btn small" onClick={() => void copy(JSON.stringify(files.erc, null, 2), "Registration file copied.")}>Copy it</button>
        </div>
      </section>
    </div>
  );
}

/** Try it live: a small chat with the agent, running its own prompt (each answer uses one chat). */
function TryLive({ name, prompt, starters, docs, live }: { name: string; prompt: string; starters: string[]; docs?: AgentDoc[]; live?: LiveTool[] }) {
  const [msgs, setMsgs] = useState<{ role: "user" | "assistant"; content: string; used?: LiveTool[]; cited?: { n: number; doc: string }[] }[]>([]);
  const list0 = useMemo(() => (docs?.length ? passages(docs) : []), [docs]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [msgs, busy]);
  const send = async (q: string) => {
    const content = q.trim().slice(0, AGENT_LIMITS.chatChars);
    if (!content || busy) return;
    const next = [...msgs, { role: "user" as const, content }].slice(-(AGENT_LIMITS.chatTurns * 2 + 1));
    setMsgs(next);
    setText("");
    setBusy(true);
    try {
      const asked = next.filter((m) => m.role === "user").slice(-2).map((m) => m.content).join("\n");
      const sources = list0.length ? pickSources(list0, asked) : [];
      const res = await api.agentChat({
        visitorId: useStore.getState().visitorId,
        name,
        prompt,
        messages: next.map((m) => ({ role: m.role, content: m.content })),
        ...(sources.length ? { sources } : {}),
        ...(live?.length ? { live } : {}),
      });
      actions.noteMode(res.mode);
      useStore.setState({ quota: res.quota });
      setMsgs((m) => [...m, { role: "assistant", content: res.reply, used: res.used, cited: res.cited }]);
    } catch (err) {
      actions.toast(errText(err));
      setMsgs((m) => m.slice(0, -1));
      setText(content);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ax-chat">
      <h4>Try {name} live</h4>
      <div className="ax-msgs" ref={list}>
        {!msgs.length && (
          <p className="muted small">
            Talk to {name} here. It runs the latest prompt{docs?.length ? `, answers from your ${docs.length} doc${docs.length > 1 ? "s" : ""}` : ""}
            {live?.length ? ` and uses its real tools` : ""}; each answer uses one chat.
          </p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`ax-msg ${m.role}`}>
            {m.content}
            <Meta used={m.used} cited={m.cited} />
          </div>
        ))}
        {busy && <div className="ax-msg assistant muted">{name} is typing…</div>}
      </div>
      {!msgs.length && starters.length > 0 && (
        <div className="ax-starters">
          {starters.map((s) => (
            <button key={s} type="button" className="chip" disabled={busy} onClick={() => void send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="ax-input"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <input value={text} maxLength={AGENT_LIMITS.chatChars} placeholder={`Message ${name}…`} onChange={(e) => setText(e.target.value)} aria-label={`Message ${name}`} />
        <button type="submit" className="btn small primary" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}

/** What an answer used: its real tools and the docs it cited. */
function Meta({ used, cited }: { used?: LiveTool[]; cited?: { n: number; doc: string }[] }) {
  if (!used?.length && !cited?.length) return null;
  return (
    <span className="ax-meta">
      {used?.map((t) => <span key={t}>{LIVE_DONE[t]}</span>)}
      {cited?.map((c) => (
        <span key={c.n} className="src">
          [{c.n}] {c.doc}
        </span>
      ))}
    </span>
  );
}
