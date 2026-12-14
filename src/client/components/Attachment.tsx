import { useMemo, useRef } from "react";
import { LANGUAGES } from "../../shared/docs";
import type { EmployeeId } from "../../shared/team";
import { AttachError, describe, IMAGE_EXTS, readAttachment, readImageAttachment } from "../docs/attach";
import { ALL_SHEETS, stackSheets } from "../docs/sheet";
import { services } from "../services";
import { actions, useStore, type DocAction } from "../store";

const ACCEPT = ".xlsx,.csv,.pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp";

/** Read a file and put it on the composer. If it was dropped on someone, route it to them. */
export async function attachFile(file: File, droppedOn?: EmployeeId | null) {
  try {
    if (IMAGE_EXTS.includes(file.name.split(".").pop()?.toLowerCase() ?? "") || file.type.startsWith("image/")) {
      const img = await readImageAttachment(file);
      useStore.setState({ attachment: img, docAction: "auto", docSheet: 0, sheetOpen: true });
      const who: EmployeeId = droppedOn && !["rosa"].includes(droppedOn) ? droppedOn : "kenji";
      services.scene?.setStatus(who, "Got your picture!", "work", 2500);
      actions.toast(`${img.name} is ready. Tell Jason what you need: a design review, reading an error, the numbers in a chart…`);
      return;
    }
    const att = await readAttachment(file);
    let action: DocAction = "auto";
    if (droppedOn === "elena" || att.kind === "slides") action = "translate";
    else if (droppedOn === "hana" && att.kind === "doc") action = "read";
    else if (droppedOn === "sofia" && att.kind === "sheet") action = "analyze";
    else if (droppedOn && !["jason", "rosa"].includes(droppedOn)) {
      actions.toast(
        att.kind === "sheet"
          ? "Spreadsheets go to Sofia (analysis) or Elena (translation)."
          : att.kind === "doc"
            ? "Documents go to Hana (reading) or Elena (translation)."
            : "Slides go to Elena for translation.",
      );
    }
    useStore.setState({ attachment: att, docAction: action, docSheet: 0, sheetOpen: true });
    const who: EmployeeId = action === "translate" ? "elena" : att.kind === "sheet" ? "sofia" : "hana";
    services.scene?.setStatus(who, "Got your file!", "work", 2500);
    actions.toast(`${att.name} is ready. Tell Jason what you need, or just press “Give to Jason”.`);
  } catch (err) {
    actions.toast(err instanceof AttachError ? err.message : "That file couldn't be read.");
  }
}

export function AttachButton() {
  const ref = useRef<HTMLInputElement>(null);
  const running = useStore((s) => s.running);
  return (
    <>
      <button type="button" className="btn ghost small" disabled={running} onClick={() => ref.current?.click()} title="Attach an image, Excel, CSV, PDF, Word or PowerPoint">
        📎 Attach
      </button>
      <input
        ref={ref}
        type="file"
        hidden
        accept={ACCEPT}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void attachFile(f);
        }}
      />
    </>
  );
}

export function AttachmentChip() {
  const att = useStore((s) => s.attachment);
  const action = useStore((s) => s.docAction);
  const outputKind = useStore((s) => s.outputKind);
  const langs = useStore((s) => s.docLangs);
  const sheet = useStore((s) => s.docSheet);
  const stacked = useMemo(() => (att?.kind === "sheet" && att.sheets.length > 1 ? stackSheets(att.sheets) : null), [att]);
  if (!att) return null;
  if (att.kind === "image") {
    return (
      <div className="attachment">
        <div className="att-head">
          <img className="att-thumb" src={att.dataUrl} alt="" />
          <span className="att-name">
            <b>{att.name}</b>
            <span className="muted small">The team looks at it first, then works on your task.</span>
          </span>
          <button type="button" className="icon-btn" aria-label="Remove image" onClick={() => useStore.setState({ attachment: null, docAction: "auto", docLangs: [] })}>
            ×
          </button>
        </div>
      </div>
    );
  }
  const icon = att.kind === "sheet" ? "📊" : att.kind === "doc" ? (att.format === "pdf" ? "📕" : "📄") : "📽️";
  const actionsFor: { value: DocAction; label: string }[] =
    att.kind === "sheet"
      ? [
          { value: "analyze", label: "Sofia analyses it" },
          { value: "translate", label: "Elena translates it" },
        ]
      : att.kind === "doc"
        ? [
            { value: "read", label: "Hana reads & answers" },
            { value: "translate", label: "Elena translates it" },
          ]
        : [{ value: "translate", label: "Elena translates it" }];
  // a desk that takes the file itself (route.ts sends it there before Hana or Elena)
  const desk =
    att.kind === "doc"
      ? ({ podcast: "Podcast Studio makes the episode from it", people: "People Desk reads it", legal: "Legal Desk reads it" } as Record<string, string>)[outputKind]
      : att.kind === "sheet"
        ? ({ datadesk: "Data Desk reads it, in your browser", commerce: "Commerce Desk reads it", finance: "Finance Desk reads it, in your browser" } as Record<string, string>)[outputKind]
        : undefined;
  const current = desk ? actionsFor[0].value : action === "auto" ? actionsFor[0].value : action;
  return (
    <div className="attachment">
      <div className="att-head">
        <span className="att-icon" aria-hidden="true">{icon}</span>
        <span className="att-name">
          <b>{att.name}</b>
          <span className="muted small">{describe(att)}</span>
        </span>
        <button type="button" className="icon-btn" aria-label="Remove file" onClick={() => useStore.setState({ attachment: null, docAction: "auto", docLangs: [] })}>
          ×
        </button>
      </div>
      <div className="att-options">
        {desk ? (
          <span className="small muted att-desk">{desk}</span>
        ) : (
          <label>
            <span className="sr-only">What to do</span>
            <select value={current} onChange={(e) => useStore.setState({ docAction: e.target.value as DocAction })}>
              {actionsFor.map((a) => (
                <option key={a.value} value={a.value}>{a.label}</option>
              ))}
            </select>
          </label>
        )}
        {att.kind === "sheet" && att.sheets.length > 1 && current === "analyze" && (
          <label>
            <span className="sr-only">Sheet</span>
            <select
              value={sheet}
              title={stacked && !stacked.ok ? `All sheets together is off. ${stacked.reason}` : undefined}
              onChange={(e) => useStore.setState({ docSheet: Number(e.target.value) })}
            >
              {att.sheets.map((s, i) => (
                <option key={s.name} value={i}>Sheet: {s.name}</option>
              ))}
              <option
                value={ALL_SHEETS}
                disabled={!stacked?.ok}
                title={stacked?.ok ? `Stacks ${stacked.used.join(", ")} into one table` : stacked?.reason}
              >
                {stacked?.ok && stacked.skipped.length ? `All sheets together (${stacked.used.length} of ${att.sheets.length})` : "All sheets together"}
              </option>
            </select>
          </label>
        )}
        {current === "translate" && (
          <div className="lang-picker compact">
            {LANGUAGES.map((l) => (
              <label key={l.code} className={`chip ${langs.includes(l.name) ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={langs.includes(l.name)}
                  onChange={() =>
                    useStore.setState({ docLangs: langs.includes(l.name) ? langs.filter((x) => x !== l.name) : langs.length >= 2 ? langs : [...langs, l.name] })
                  }
                />
                {l.name}
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
