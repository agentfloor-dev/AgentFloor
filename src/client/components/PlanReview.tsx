// Jason's plan, waiting for the visitor's OK: who does what, each instruction editable, anyone removable.
import { useEffect, useState } from "react";
import type { Delegation } from "../../shared/api";
import { TEAM_BY_ID } from "../../shared/team";
import { planUi, usePlan } from "../plan";
import { Avatar } from "./bits";

export function PlanReview() {
  const pending = usePlan((s) => s.pending);
  const [draft, setDraft] = useState<Delegation[]>([]);
  useEffect(() => setDraft(pending?.delegations ?? []), [pending]);
  if (!pending) return null;
  const set = (i: number, patch: Partial<Delegation>) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <section className="card plan-review" role="dialog" aria-label="Jason's plan">
      <header>
        <Avatar id="jason" size={34} />
        <div>
          <b>Jason's plan</b>
          <p className="muted small">{pending.note}</p>
        </div>
      </header>
      <ol>
        {draft.map((d, i) => {
          const e = TEAM_BY_ID[d.employeeId];
          return (
            <li key={`${d.employeeId}-${i}`}>
              <div className="plan-who">
                <Avatar id={d.employeeId} size={26} />
                <b>{e?.name ?? d.employeeId}</b>
                <span className="muted small">{e?.role}</span>
                {draft.length > 1 && (
                  <button type="button" className="link-btn small" onClick={() => setDraft((x) => x.filter((_, j) => j !== i))} aria-label={`Leave ${e?.name ?? "them"} out`}>
                    Leave out
                  </button>
                )}
              </div>
              <textarea value={d.instruction} maxLength={2000} rows={3} aria-label={`What ${e?.name ?? "they"} will do`} onChange={(ev) => set(i, { instruction: ev.target.value })} />
            </li>
          );
        })}
      </ol>
      <div className="result-actions">
        <button type="button" className="btn primary small" disabled={!draft.some((d) => d.instruction.trim())} onClick={() => planUi.answer(draft)}>
          Go ahead
        </button>
        <button type="button" className="btn small" onClick={() => planUi.answer(null)}>
          Cancel the task
        </button>
        <span className="muted small">A cancelled task still counts as one of today's tasks.</span>
      </div>
    </section>
  );
}
