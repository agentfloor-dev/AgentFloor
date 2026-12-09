import { bondOf } from "../../shared/bond";
import { useState } from "react";
import { fmtUsd } from "../../shared/trust";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { costMeter, useCost } from "../trust/cost";
import { approval, useApproval } from "../trust/approval";
import { memory, MEMORY_TEXT, useMemory, type MemoryNote } from "../trust/memory";

/** Office → Approvals and Cost cap. */
export function TrustSettings() {
  const on = useApproval((s) => s.on);
  const cap = useCost((s) => s.cap);
  const totals = useCost((s) => s.totals);
  const [v, setV] = useState(cap ? String(cap) : "");
  const top = (Object.entries(totals) as [EmployeeId, { usd: number; tasks: number }][]).sort((a, b) => b[1].usd - a[1].usd).slice(0, 5);
  const all = Object.values(totals).reduce((a, t) => a + (t?.usd ?? 0), 0);
  return (
    <>
      <div className="av-row">
        <span className="av-label">Approvals</span>
        <div className="office-life">
          <label className="check small">
            <input type="checkbox" checked={on} onChange={(e) => approval.setOn(e.target.checked)} /> Ask me to approve a result before it leaves the office (email, share link, Drive, Notion, Canva, publish)
          </label>
        </div>
      </div>
      <div className="av-row">
        <span className="av-label">Cost cap</span>
        <div className="office-life">
          <label className="small">
            Stop a task when its AI cost reaches $
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={v}
              placeholder="no cap"
              style={{ width: 90, marginLeft: 4 }}
              onChange={(e) => {
                setV(e.target.value);
                costMeter.setCap(Number(e.target.value) || null);
              }}
            />
          </label>
          <span className="muted small">
            Spent through this browser so far: {fmtUsd(all)}
            {top.length > 0 && ` · most: ${top.map(([id, t]) => `${TEAM_BY_ID[id]?.name ?? id} ${fmtUsd(t.usd)}`).join(", ")}`}
          </span>
        </div>
      </div>
    </>
  );
}

// one shared empty list: a selector that returns a new [] on every call makes React re-render forever
const NO_NOTES: MemoryNote[] = [];

/** On an employee's profile: what they remember about you, and what their work has cost. */
export function EmployeeMemory({ id }: { id: EmployeeId }) {
  const notes = useMemory((s) => s.notes[id] ?? NO_NOTES);
  const total = useCost((s) => s.totals[id]);
  const [text, setText] = useState("");
  const name = TEAM_BY_ID[id]?.name ?? id;
  const add = () => {
    if (text.trim().length < 3) return;
    memory.add(id, text, "you");
    setText("");
  };
  const bond = bondOf(total?.tasks ?? 0);
  return (
    <>
    <div className="bond-row" title={`${total?.tasks ?? 0} task${total?.tasks === 1 ? "" : "s"} together`}>
      <span className="bond-lvl">{bond.level ? `Level ${bond.level} with you` : "Not worked together yet"}</span>
      {bond.level > 0 && <b>{bond.name}</b>}
      <span className="bond-bar"><i style={{ width: `${Math.round(bond.progress * 100)}%` }} /></span>
      <span className="muted small">{bond.next === null ? "Top level" : `${bond.next - bond.tasks} more task${bond.next - bond.tasks === 1 ? "" : "s"} to level ${bond.level + 1}`}</span>
    </div>
    <details className="profile-memory">
      <summary className="small">
        What {name} remembers ({notes.length}){total ? ` · AI cost so far ${fmtUsd(total.usd)} over ${total.tasks} task${total.tasks === 1 ? "" : "s"}` : ""}
      </summary>
      {notes.length > 0 ? (
        <ul className="mem-list">
          {notes.map((n) => (
            <li key={n.id}>
              <span>
                <i>{n.source === "you" ? "You told me" : n.source === "feedback" ? "Your feedback" : "Earlier work"}:</i> {n.text}
              </span>
              <button type="button" className="icon-btn" aria-label="Forget this" title="Forget this" onClick={() => memory.forget(id, n.id)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nothing yet. Tell {name} something to remember, or say “remember …” in a chat.</p>
      )}
      <div className="mem-add">
        <input value={text} maxLength={MEMORY_TEXT} placeholder={`Something ${name} should remember`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} aria-label={`Something ${name} should remember`} />
        <button type="button" className="btn small" onClick={add} disabled={text.trim().length < 3}>
          Remember
        </button>
      </div>
      {notes.length > 0 && (
        <button type="button" className="link-btn small" onClick={() => memory.forget(id)}>
          Forget everything
        </button>
      )}
      <p className="muted small">Kept in this browser only. It goes with {name}'s work and chats as reference.</p>
    </details>
    </>
  );
}
