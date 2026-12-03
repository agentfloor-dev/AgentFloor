// Agent Studio level 2, in the result: the agent's own page (a share link anyone can chat on), answers
// from the visitor's docs, the real tools Kai wires in, versions (v1 → v2 with the prompt diff and the
// scores) and Agent vs Agent, where Sasha judges two versions side by side.
import { useEffect, useMemo, useState } from "react";
import {
  diffCount,
  LIVE_LABEL,
  LIVE_TOOLS,
  pageStamp,
  PLUS_LIMITS,
  promptDiff,
  versusScore,
  type AgentDoc,
  type LiveTool,
} from "../../shared/agentplus";
import { AGENT_LIMITS, runScore, type AgentKit } from "../../shared/agentstudio";
import { api, ApiFailure } from "../api";
import { documentText, readAttachment } from "../docs/attach";
import { services } from "../services";
import { approval } from "../trust/approval";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type AgentEx = Extract<ResultExtra, { kind: "agent" }>;
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");

/** Save a change to the kit in the result. */
function saveKit(r: Result, change: Partial<AgentKit>) {
  const cur = useStore.getState().results.find((x) => x.id === r.id)?.extra;
  if (cur?.kind !== "agent") return;
  actions.updateExtra(r.id, { ...cur, kit: { ...cur.kit, ...change } });
}

const docsChars = (docs: AgentDoc[]) => docs.reduce((n, d) => n + d.text.length, 0);

// ---- its own page ---------------------------------------------------------------------------------

function pageBody(kit: AgentKit) {
  const d = kit.design;
  const run = kit.runs[kit.runs.length - 1];
  return {
    name: d.name.slice(0, 40),
    tagline: d.tagline.slice(0, 90),
    description: d.description.slice(0, 600),
    color: d.color,
    skills: d.skills.slice(0, 6),
    starters: d.starters.slice(0, 4),
    prompt: kit.prompt.prompt,
    docs: kit.docs ?? [],
    live: kit.live ?? [],
    ...(run ? { score: runScore(run) } : {}),
  };
}

export function AgentPageBox({ r, ex }: { r: Result; ex: AgentEx }) {
  const kit = ex.kit;
  const page = kit.page;
  const [busy, setBusy] = useState(false);
  const [chats, setChats] = useState<number | null>(null);
  const stamp = pageStamp({ name: kit.design.name, prompt: kit.prompt.prompt, docs: kit.docs ?? [], live: kit.live ?? [] });
  const changed = !!page && page.stamp !== stamp;
  const online = !!page && page.expiresAt > Date.now() / 1000;
  useEffect(() => {
    if (!page || !online) return;
    let off = false;
    api.agentPageStats(page.slug, page.token).then((s) => !off && setChats(s.online ? s.chats : null)).catch(() => {});
    return () => {
      off = true;
    };
  }, [page?.slug, page?.token, online]); // eslint-disable-line react-hooks/exhaustive-deps

  const publish = async () => {
    setBusy(true);
    try {
      const res = await api.agentPagePublish({ visitorId: useStore.getState().visitorId, ...pageBody(kit) });
      saveKit(r, { page: { slug: res.slug, url: res.url, token: res.token, expiresAt: res.expiresAt, stamp } });
      actions.toast(`${kit.design.name} has its own page now.`);
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const update = async () => {
    if (!page) return;
    setBusy(true);
    try {
      const res = await api.agentPageUpdate(page.slug, { token: page.token, ...pageBody(kit) });
      saveKit(r, { page: { ...page, url: res.url, expiresAt: res.expiresAt, stamp } });
      actions.toast("The page has the latest version now.");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!page || !window.confirm(`Take ${kit.design.name}'s page offline? The link stops working.`)) return;
    setBusy(true);
    try {
      await api.agentPageDelete(page.slug, page.token);
      saveKit(r, { page: undefined });
      actions.toast("The page is offline.");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };

  if (page && online) {
    const days = Math.max(0, Math.ceil((page.expiresAt - Date.now() / 1000) / 86400));
    return (
      <section className="ax-page">
        <h4>Its own page</h4>
        <p className="small">
          <span className="live-dot" aria-hidden="true" /> <b>Online</b> at{" "}
          <a href={page.url} target="_blank" rel="noopener">
            {page.url.replace(/^https?:\/\//, "")}
          </a>{" "}
          · {days} days left{chats !== null ? ` · ${chats} answer${chats === 1 ? "" : "s"} so far` : ""}
        </p>
        <div className="result-actions">
          <button
            type="button"
            className="btn small"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(page.url);
                actions.toast("Link copied.");
              } catch {
                actions.toast(page.url);
              }
            }}
          >
            Copy link
          </button>
          {changed && (
            <button type="button" className="btn small primary" disabled={busy} onClick={() => void update()}>
              Update the page to v{kit.runs.length}
            </button>
          )}
          <button type="button" className="btn small danger" disabled={busy} onClick={() => void remove()}>
            Take it offline
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="ax-page">
      <h4>Its own page</h4>
      <p className="muted small">
        A link anyone can open to chat with {kit.design.name}, at agentfloor.works/a/… It answers with the latest version, your docs and its real tools. A safety check reads the agent first; the page stays up for {PLUS_LIMITS.pageDays} days and visitors can report it.
      </p>
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => approval.gate(r, "give the agent a public page", () => void publish())}>
          {busy ? "Checking…" : "Give it its own page"}
        </button>
      </div>
    </section>
  );
}

// ---- docs -----------------------------------------------------------------------------------------

async function readDoc(file: File): Promise<AgentDoc> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["txt", "md", "markdown", "csv", "json", "html", "htm"].includes(ext) || file.type.startsWith("text/")) {
    if (file.size > 2_000_000) throw new Error(`${file.name} is too big. Keep text files under 2 MB.`);
    let text = await file.text();
    if (ext === "html" || ext === "htm") text = text.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ");
    return { name: file.name, text };
  }
  const a = await readAttachment(file);
  if (a.kind === "doc") return { name: file.name, text: documentText(a).replace(/--- Page \d+(?: \(estimated\))? ---\n/g, "\n") };
  if (a.kind === "sheet") return { name: file.name, text: a.sheets.map((s) => s.rows.map((row) => row.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ""))).join(" | ")).join("\n")).join("\n\n") };
  throw new Error(`${file.name}: use a PDF, Word, text, Markdown or CSV file.`);
}

export function DocsBox({ r, ex }: { r: Result; ex: AgentEx }) {
  const docs = ex.kit.docs ?? [];
  const [busy, setBusy] = useState(false);
  const used = docsChars(docs);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let next = [...docs];
    try {
      for (const f of Array.from(files)) {
        if (next.length >= PLUS_LIMITS.docs) {
          actions.toast(`Up to ${PLUS_LIMITS.docs} docs per agent.`);
          break;
        }
        const d = await readDoc(f);
        const room = PLUS_LIMITS.docChars - docsChars(next);
        const text = d.text.replace(/\n{3,}/g, "\n\n").trim();
        if (text.length < 20) {
          actions.toast(`${f.name} has no text to read.`);
          continue;
        }
        if (room < 200) {
          actions.toast("The docs are full. Remove one to add another.");
          break;
        }
        if (text.length > room) actions.toast(`${f.name} was cut to fit (${PLUS_LIMITS.docChars.toLocaleString()} characters in all).`);
        next = [...next.filter((x) => x.name !== d.name), { name: d.name.slice(0, 120), text: text.slice(0, room) }];
      }
      saveKit(r, { docs: next });
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ax-docs">
      <h4>Answers from your docs</h4>
      <p className="muted small">
        Give {ex.kit.design.name} your FAQ, price list, menu or notes (PDF, Word, text, Markdown or CSV). They're read here in your browser; for each question the agent gets the passages that fit and names its source, like [1]. They go online only if you give it its own page.
      </p>
      {docs.length > 0 && (
        <ul className="ax-doclist">
          {docs.map((d) => (
            <li key={d.name}>
              <span className="ax-docname">{d.name}</span>
              <span className="muted small">{d.text.length.toLocaleString()} characters</span>
              <button type="button" className="btn small ghost" aria-label={`Remove ${d.name}`} onClick={() => saveKit(r, { docs: docs.filter((x) => x.name !== d.name) })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="result-actions">
        <label className={`btn small${busy || docs.length >= PLUS_LIMITS.docs ? " disabled" : ""}`}>
          {busy ? "Reading…" : docs.length ? "Add another doc" : "Add docs"}
          <input type="file" hidden multiple disabled={busy || docs.length >= PLUS_LIMITS.docs} accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json,.html,.htm,.xlsx" onChange={(e) => {
            void add(e.target.files);
            e.target.value = "";
          }} />
        </label>
        {docs.length > 0 && <span className="muted small">{Math.round((used / PLUS_LIMITS.docChars) * 100)}% of the room used · Sasha's next test run uses them</span>}
      </div>
    </section>
  );
}

// ---- real tools -----------------------------------------------------------------------------------

const LIVE_ABOUT: Record<LiveTool, string> = {
  search: "fresh facts from the web, with links",
  calc: "exact sums, totals and percentages",
  news: "verified Robinhood Chain and crypto news",
};

export function ToolsBox({ r, ex }: { r: Result; ex: AgentEx }) {
  const live = ex.kit.live ?? [];
  const picked = ex.kit.tools.live ?? [];
  const toggle = (t: LiveTool) => saveKit(r, { live: LIVE_TOOLS.filter((x) => (x === t ? !live.includes(t) : live.includes(x))) });
  return (
    <section className="ax-tools">
      <h4>Real tools</h4>
      <p className="muted small">Kai wires these in for real: in the chat, in the tests and on its own page the agent uses them before it answers and says what it used.</p>
      <div className="ax-toolgrid">
        {LIVE_TOOLS.map((t) => (
          <label key={t} className={`ax-tool${live.includes(t) ? " on" : ""}`}>
            <input type="checkbox" checked={live.includes(t)} onChange={() => toggle(t)} />
            <span>
              <b>{LIVE_LABEL[t]}</b>
              {picked.includes(t) && <em> Kai's pick</em>}
              <br />
              <span className="muted small">{LIVE_ABOUT[t]}</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}

// ---- versions and Agent vs Agent ------------------------------------------------------------------

export function VersionsBox({ r, ex }: { r: Result; ex: AgentEx }) {
  const kit = ex.kit;
  const running = useStore((s) => s.running);
  const live = !!ex.token && (ex.tokenExp ?? 0) > Date.now();
  const n = kit.runs.length;
  const last = kit.runs[n - 1];
  const failed = last ? last.results.filter((x) => !x.pass).length : 0;
  const left = AGENT_LIMITS.fixes - (n - 1);
  const [note, setNote] = useState("");
  const [a, setA] = useState(Math.max(0, n - 2));
  const [b, setB] = useState(n - 1);
  useEffect(() => {
    setA(Math.max(0, n - 2));
    setB(n - 1);
  }, [n]);
  const diff = useMemo(() => (n > 1 && kit.runs[a] && kit.runs[b] ? promptDiff(kit.runs[a].prompt, kit.runs[b].prompt) : []), [kit.runs, a, b, n]);
  const dc = diffCount(diff);
  const rounds = kit.versus ?? [];
  const roundsLeft = AGENT_LIMITS.versus - rounds.length;

  return (
    <section className="ax-versions">
      <h4>Versions</h4>
      <ol className="ax-vlist">
        {kit.runs.map((run, i) => {
          const sc = runScore(run);
          return (
            <li key={i} className={i === n - 1 ? "cur" : ""}>
              <b>v{i + 1}</b> <span className={`ax-score${sc.pass === sc.total ? " ok" : ""}`}>{sc.pass} of {sc.total}</span>
              {i === n - 1 && <span className="muted small"> current</span>}
              {run.note && <div className="small">You asked: {run.note}</div>}
              {run.changes?.length ? <div className="muted small">Elias: {run.changes.slice(0, 3).join(" · ")}</div> : null}
            </li>
          );
        })}
      </ol>

      {left > 0 ? (
        <form
          className="ax-next"
          onSubmit={(e) => {
            e.preventDefault();
            void services.docs?.agentFix(r.id, note).then(() => setNote(""));
          }}
        >
          <textarea
            rows={2}
            maxLength={600}
            value={note}
            placeholder={failed ? `Optional: what else should change in v${n + 1}?` : `What should change in v${n + 1}? e.g. "shorter answers, always offer to book"`}
            onChange={(e) => setNote(e.target.value)}
            aria-label={`What should change in v${n + 1}`}
          />
          <div className="result-actions">
            <button type="submit" className="btn small primary" disabled={running || !live || (!failed && !note.trim())}>
              {failed ? `Make v${n + 1}: send ${failed} failure${failed > 1 ? "s" : ""} to Elias` : `Make v${n + 1}`}
            </button>
            <span className="muted small">{!live ? "This session has ended." : `Elias rewrites the prompt, Sasha runs the same tests again (${left} version${left > 1 ? "s" : ""} left).`}</span>
          </div>
        </form>
      ) : (
        <p className="muted small">That's all {AGENT_LIMITS.fixes + 1} versions for this agent.</p>
      )}

      {n > 1 && (
        <div className="ax-compare">
          <div className="ax-pick">
            <select value={a} onChange={(e) => setA(Number(e.target.value))} aria-label="First version">
              {kit.runs.map((_, i) => (
                <option key={i} value={i}>
                  v{i + 1}
                </option>
              ))}
            </select>
            <span>vs</span>
            <select value={b} onChange={(e) => setB(Number(e.target.value))} aria-label="Second version">
              {kit.runs.map((_, i) => (
                <option key={i} value={i}>
                  v{i + 1}
                </option>
              ))}
            </select>
            <span className="muted small">
              {runScore(kit.runs[a]).pass} → {runScore(kit.runs[b]).pass} of {runScore(kit.runs[b]).total} passed
            </span>
          </div>
          {a !== b && (
            <details className="ax-diff">
              <summary>
                What changed in the prompt <span className="muted small">(+{dc.add} −{dc.del} lines)</span>
              </summary>
              <pre>
                {diff.map((d, i) => (
                  <span key={i} className={`d-${d.op}`}>
                    {d.op === "add" ? "+ " : d.op === "del" ? "− " : "  "}
                    {d.text}
                    {"\n"}
                  </span>
                ))}
              </pre>
            </details>
          )}
          <div className="result-actions">
            <button type="button" className="btn small" disabled={running || !live || a === b || roundsLeft <= 0} onClick={() => void services.docs?.agentVersus(r.id, a, b)}>
              Agent vs Agent: v{a + 1} vs v{b + 1}
            </button>
            <span className="muted small">{roundsLeft > 0 ? `Sasha reads both answers to every test and picks the better one (${roundsLeft} round${roundsLeft > 1 ? "s" : ""} left).` : "No rounds left."}</span>
          </div>
        </div>
      )}

      {rounds.map((v, k) => {
        const sc = versusScore(v);
        const la = `v${v.a + 1}`, lb = `v${v.b + 1}`;
        return (
          <div key={k} className="ax-versus">
            <p className="small">
              <b>Agent vs Agent:</b> {sc.a === sc.b ? `${la} and ${lb} tie ${sc.a}–${sc.b}` : sc.a > sc.b ? `${la} wins ${sc.a}–${sc.b}` : `${lb} wins ${sc.b}–${sc.a}`}
              {sc.tie ? `, ${sc.tie} tie${sc.tie > 1 ? "s" : ""}` : ""}. {v.verdict}
            </p>
            <ul>
              {kit.tests.map((t) => {
                const c = v.calls.find((x) => x.id === t.id);
                if (!c) return null;
                return (
                  <li key={t.id} className="small">
                    <span className={`ax-win w-${c.winner}`}>{c.winner === "tie" ? "Tie" : c.winner === "a" ? la : lb}</span> {t.input.slice(0, 90)}
                    {t.input.length > 90 ? "…" : ""} <span className="muted">· {c.reason}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
