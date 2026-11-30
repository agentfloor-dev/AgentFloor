import { firstTable } from "../../shared/launch";
import { TEAM_BY_ID } from "../../shared/team";
import { tablesToXlsx } from "../docs/workbook";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import type { Result, ResultExtra } from "../store";

type Onchain = Extract<ResultExtra, { kind: "onchain" }>;

/** The raw chain data the desk worked from, as JSON (what's between the <chain_data> tags). */
export function chainDataJson(facts: string): string | null {
  const m = /<chain_data([^>]*)>\s*([\s\S]*?)\s*<\/chain_data>/.exec(facts);
  if (!m) return null;
  const attrs = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
  let data: unknown = m[2];
  try {
    data = JSON.parse(m[2]);
  } catch {
    /* cut short: keep the text */
  }
  return JSON.stringify({ ...attrs, data }, null, 2);
}

/** A chain kit: jump to a section, the tables as a spreadsheet, and the chain data itself. */
export function OnchainExtras({ r, kit }: { r: Result; kit: Onchain }) {
  const sheets = kit.sections
    .map((s) => ({ s, t: firstTable(s.markdown) }))
    .filter((x) => x.t)
    .map(({ s, t }) => ({ title: s.title.slice(0, 31), ...t! }));
  const json = kit.facts ? chainDataJson(kit.facts) : null;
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
      <div className="result-actions">
        {sheets.length > 0 && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx(sheets), `${slugify(r.title) || "chain-kit"}.xlsx`)}>
            Tables and tokenomics (.xlsx)
          </button>
        )}
        {json && (
          <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([json], { type: "application/json" }), `${slugify(r.title) || "chain-kit"}-chain-data.json`)} title="Exactly what the desk read from the chain">
            Chain data (.json)
          </button>
        )}
      </div>
      <p className="muted small">
        {kit.chains.length ? `Read from ${kit.chains.join(", ")}. ` : ""}Read-only: Onchain Desk never signs or sends anything, and never asks for a seed phrase. This is a review of public data, not an audit and not financial advice. Use PDF or Word above for the whole kit.
      </p>
    </div>
  );
}
