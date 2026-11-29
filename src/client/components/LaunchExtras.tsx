import { firstTable } from "../../shared/launch";
import { TEAM_BY_ID } from "../../shared/team";
import { tablesToXlsx } from "../docs/workbook";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import type { Result, ResultExtra } from "../store";

type Launch = Extract<ResultExtra, { kind: "launch" }>;

/** A launch kit: jump to a section, and the social calendar as a spreadsheet. */
export function LaunchExtras({ r, kit }: { r: Result; kit: Launch }) {
  const social = kit.sections.find((s) => s.role === "social");
  const table = social ? firstTable(social.markdown) : null;
  return (
    <div className="doc-extras launch-extras">
      <div className="launch-chips">
        {kit.sections.map((s) => (
          <button
            key={s.role}
            type="button"
            className="btn small ghost"
            onClick={() => {
              const first = /^##\s+(.+)$/m.exec(s.markdown)?.[1]?.trim() ?? s.title;
              const h = [...document.querySelectorAll("article.markdown h2")].find((x) => (x.textContent || "").trim() === first.replace(/[*_`]/g, ""));
              h?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            title={`By ${TEAM_BY_ID[s.who].name}`}
          >
            {s.title}
          </button>
        ))}
      </div>
      {table && (
        <div className="result-actions">
          <button
            type="button"
            className="btn small"
            onClick={async () => downloadBlob(await tablesToXlsx([{ title: "Social calendar", columns: table.columns, rows: table.rows }]), `${slugify(r.title) || "launch-kit"}-calendar.xlsx`)}
          >
            Social calendar (.xlsx)
          </button>
        </div>
      )}
      <p className="muted small">Use PDF or Word above to download the whole kit. AI-generated: check names, dates and any claims before you publish.</p>
    </div>
  );
}
