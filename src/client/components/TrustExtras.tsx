import { prospectsCsv } from "../../shared/trust";
import { TEAM_BY_ID } from "../../shared/team";
import { downloadBlob } from "../meeting/docx";
import { approval } from "../trust/approval";
import { actions, type Result, type ResultExtra } from "../store";

type Prospects = Extract<ResultExtra, { kind: "prospects" }>;
type Board = Extract<ResultExtra, { kind: "board" }>;

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}

/** The sales desk's list: a CSV, and each outreach draft to copy (after your OK). */
export function ProspectsExtras({ r, ex }: { r: Result; ex: Prospects }) {
  return (
    <div className="doc-extras">
      <section>
        <h4>Outreach drafts</h4>
        <p className="muted small">Each draft is written to the company's team. Find the right person and channel on their website, and send it yourself.</p>
        <ul className="prospect-list">
          {ex.list.map((p) => (
            <li key={p.company}>
              <div>
                <b>{p.website ? <a href={p.website} target="_blank" rel="noopener noreferrer">{p.company}</a> : p.company}</b>
                <span className="muted small"> · {p.why}</span>
              </div>
              <button type="button" className="btn small" onClick={() => approval.gate(r, "copy the draft", () => void copy(`Subject: ${p.draft.subject}\n\n${p.draft.body}`, `Draft for ${p.company} copied.`))}>
                Copy draft
              </button>
            </li>
          ))}
        </ul>
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => approval.gate(r, "download the list", () => downloadBlob(new Blob([prospectsCsv(ex.list)], { type: "text/csv;charset=utf-8" }), "target-companies.csv"))}>
            Download the list (CSV)
          </button>
        </div>
      </section>
    </div>
  );
}

/** The board's scorecard: each seat's score and the verdict. */
export function BoardExtras({ ex }: { ex: Board }) {
  const avg = ex.views.length ? ex.views.reduce((a, v) => a + v.score, 0) / ex.views.length : 0;
  return (
    <div className="doc-extras">
      <section className="board-card">
        <div className={`board-verdict ${ex.verdict.decision.replace(/\s+/g, "-")}`}>
          <span>The board says</span>
          <b>{ex.verdict.decision === "go" ? "Go" : ex.verdict.decision === "go with conditions" ? "Go, with conditions" : "Not yet"}</b>
          <i>{Math.round(avg * 10) / 10}/10</i>
        </div>
        <ul className="board-seats">
          {ex.views.map((v) => (
            <li key={v.seat}>
              <span className="bs-seat">{v.seat}</span>
              <span className="bs-who muted small">{TEAM_BY_ID[v.who]?.name}</span>
              <span className="bs-bar">
                <s style={{ width: `${v.score * 10}%` }} />
              </span>
              <b>{v.score}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
