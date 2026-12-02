import { useState } from "react";
import { fmtUsd, qaScore } from "../../shared/trust";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { approval, useApproval } from "../trust/approval";
import { useStore, type Result } from "../store";

/** On top of every result: your review (approve, edit, reject), what it cost, and Vera's QA. */
export function ReviewBar({ r, editing, onEdit, onSendBack }: { r: Result; editing: boolean; onEdit: () => void; onSendBack: (why: string) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [why, setWhy] = useState("");
  const busy = useStore((s) => s.running);
  const state = r.review?.state;
  const qa = r.qa;
  const sc = qaScore(qa);
  const by = Object.entries(r.cost?.by ?? {}).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)) as [EmployeeId, number][];

  return (
    <div className={`review-bar ${state ?? "waiting"}`}>
      <div className="rb-row">
        <span className="rb-state">
          {state === "approved" ? `✓ Approved${r.review?.edited ? " (with your edits)" : ""}` : state === "rejected" ? "✕ Rejected" : "Waiting for your OK"}
        </span>
        {state !== "approved" && (
          <button type="button" className="btn small primary" onClick={() => approval.approve(r)}>
            Approve
          </button>
        )}
        <button type="button" className={`btn small ${editing ? "primary" : ""}`} onClick={onEdit}>
          {editing ? "Done editing" : "Edit"}
        </button>
        {state !== "rejected" && (
          <button type="button" className={`btn small ${rejecting ? "primary" : ""}`} onClick={() => setRejecting((v) => !v)}>
            Reject
          </button>
        )}
      </div>
      {state === "rejected" && r.review?.note && <p className="small muted">Your reason: {r.review.note}</p>}
      {rejecting && (
        <div className="rb-reject">
          <input value={why} maxLength={300} placeholder="What's wrong? (the team will remember it)" onChange={(e) => setWhy(e.target.value)} aria-label="Why you reject it" />
          <button
            type="button"
            className="btn small"
            onClick={() => {
              approval.reject(r, why);
              setRejecting(false);
            }}
          >
            Reject
          </button>
          <button
            type="button"
            className="btn small primary"
            disabled={busy || why.trim().length < 3}
            onClick={() => {
              approval.reject(r, why);
              onSendBack(why.trim());
              setRejecting(false);
              setWhy("");
            }}
          >
            Reject and send back
          </button>
        </div>
      )}
      {(r.cost || qa) && (
        <div className="rb-meta">
          {r.cost && (
            <details>
              <summary>
                AI cost <b>{fmtUsd(r.cost.usd)}</b>
              </summary>
              <ul>
                {by.map(([id, usd]) => (
                  <li key={id}>
                    {TEAM_BY_ID[id]?.name ?? id} <b>{fmtUsd(usd)}</b>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {qa && (
            <details>
              <summary>
                Vera's QA <b className={sc.pass === sc.total ? "ok" : "warn"}>{sc.pass} of {sc.total}</b>
              </summary>
              <p className="small muted">{qa.verdict}</p>
              <ul className="zoe-results">
                {qa.items.map((x) => (
                  <li key={x.check} className={x.pass ? "pass" : "fail"}>
                    <b>{x.pass ? "PASS" : "FAIL"}</b> {x.check}
                    {x.note && <span className="muted small"> · {x.note}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

/** "Approve before it goes out?" for an action that sends a result out of the office. */
export function ApprovalDialog() {
  const ask = useApproval((s) => s.ask);
  const r = useStore((s) => (ask ? s.results.find((x) => x.id === ask.resultId) : undefined));
  if (!ask || !r) return null;
  const close = () => useApproval.setState({ ask: null });
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal approval-modal" role="dialog" aria-modal="true" aria-label="Approve first">
        <h3>Approve it first?</h3>
        <p className="small">
          “{r.title}” hasn't been approved yet. Approve it to {ask.action}, or have another look first.
        </p>
        <div className="result-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              approval.approve(r);
              const go = ask.go;
              close();
              go();
            }}
          >
            Approve and {ask.action}
          </button>
          <button type="button" className="btn" onClick={close}>
            Not yet
          </button>
        </div>
        <p className="muted small">You can stop this question in Office → Approvals.</p>
      </section>
    </div>
  );
}
