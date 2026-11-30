import { scriptToSrt, tables } from "../../shared/creative";
import { TEAM_BY_ID } from "../../shared/team";
import { tablesToXlsx } from "../docs/workbook";
import { labeledPng } from "../images/pablo";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import type { Result, ResultExtra } from "../store";
import { LaunchItButton } from "./LaunchItButton";

type Creative = Extract<ResultExtra, { kind: "creative" }>;

/** A video kit: jump to a section, the thumbnail, captions (.srt) and the storyboard (.xlsx), and launch it. */
export function CreativeExtras({ r, kit }: { r: Result; kit: Creative }) {
  const base = slugify(r.title) || "content-kit";
  const script = kit.sections.find((s) => s.role === "script");
  const board = kit.sections.find((s) => s.role === "storyboard");
  const srt = script ? scriptToSrt(script.markdown) : null;
  const sheets = [
    script && tables(script.markdown)[0] ? { title: "Script", ...tables(script.markdown)[0] } : null,
    board && tables(board.markdown)[0] ? { title: "Storyboard", ...tables(board.markdown)[0] } : null,
  ].filter((s): s is { title: string; columns: string[]; rows: string[][] } => !!s);
  return (
    <div className="doc-extras launch-extras creative-extras">
      {kit.thumbnail && (
        <figure className="creative-thumb">
          <img src={kit.thumbnail.dataUrl} alt="The thumbnail Pablo painted from Valentina's brief" />
          <figcaption className="muted small">Thumbnail by Pablo, from Valentina's brief. Add the title text in your editor.</figcaption>
        </figure>
      )}
      {kit.thumbnailNote && <p className="muted small">{kit.thumbnailNote}</p>}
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
        {srt && (
          <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([srt], { type: "application/x-subrip" }), `${base}-captions.srt`)}>
            Captions (.srt)
          </button>
        )}
        {sheets.length > 0 && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx(sheets), `${base}-storyboard.xlsx`)}>
            Script and storyboard (.xlsx)
          </button>
        )}
        {kit.thumbnail && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await labeledPng(kit.thumbnail!), `${base}-thumbnail.png`)}>
            Thumbnail (.png)
          </button>
        )}
      </div>
      <LaunchItButton r={r} what={`the video: ${kit.idea}`} context={`<video>\n${r.markdown.slice(0, 6000)}\n</video>`} />
      <p className="muted small">Use PDF or Word above to download the whole kit. The captions open in CapCut, Premiere, DaVinci Resolve and YouTube. AI-generated: check facts and claims before you publish.</p>
    </div>
  );
}
