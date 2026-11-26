import { useState } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { board, useBoard } from "../board/board";
import { COLUMNS, MAX_CARDS, NOTE_COLORS, type Card, type Column } from "../board/cards";
import { actions, useStore } from "../store";
import { Avatar } from "./bits";

const SOURCE_LABEL: Record<Card["source"], string> = { team: "Team task", meeting: "Meeting", doc: "Document job", manual: "Your note" };

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ms).toLocaleDateString();
}

export function BoardPanel() {
  const open = useBoard((s) => s.open);
  const cards = useBoard((s) => s.cards);
  const results = useStore((s) => s.results);
  const [note, setNote] = useState("");
  const [color, setColor] = useState<string>(NOTE_COLORS[0]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<Column | null>(null);
  if (!open) return null;
  const close = () => useBoard.setState({ open: false });

  const openResult = (c: Card) => {
    if (!c.resultId) return;
    if (!results.some((r) => r.id === c.resultId)) {
      actions.toast("That result is no longer open. Results stay only until you close or reload the tab.");
      return;
    }
    useStore.setState({ currentResultId: c.resultId, tab: "result", sheetOpen: true });
    close();
  };

  const addNote = (e: React.FormEvent) => {
    e.preventDefault();
    const t = note.trim();
    if (!t) return;
    board.add(t, "manual", { color });
    setNote("");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal board-modal" role="dialog" aria-modal="true" aria-label="Task board">
        <header className="modal-head">
          <div>
            <h2>Task board</h2>
            <p className="muted small">Cards move by themselves as the team works. Drag cards or add your own sticky notes.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>×</button>
        </header>
        <div className="modal-body">
          <div className="board-cols">
            {COLUMNS.map((col, ci) => {
              const list = cards.filter((c) => c.col === col.id).sort((a, b) => b.updatedAt - a.updatedAt);
              return (
                <section
                  key={col.id}
                  className={`board-col col-${col.id} ${over === col.id ? "over" : ""}`}
                  aria-label={col.label}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(col.id);
                  }}
                  onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData("text/plain") || dragging;
                    if (id) board.move(id, col.id);
                    setOver(null);
                    setDragging(null);
                  }}
                >
                  <h3>
                    {col.label} <span className="muted">{list.length}</span>
                    {col.id === "done" && list.length > 0 && (
                      <button type="button" className="link-btn small" onClick={() => board.clearDone()}>
                        Clear
                      </button>
                    )}
                  </h3>
                  {col.id === "todo" && (
                    <form className="note-form" onSubmit={addNote}>
                      <label htmlFor="board-note" className="sr-only">New sticky note</label>
                      <input id="board-note" value={note} maxLength={100} placeholder="Add a to-do…" onChange={(e) => setNote(e.target.value)} />
                      <div className="note-colors" role="radiogroup" aria-label="Note color">
                        {NOTE_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            role="radio"
                            aria-checked={color === c}
                            aria-label={`Color ${c}`}
                            className={`swatch ${color === c ? "on" : ""}`}
                            style={{ background: c }}
                            onClick={() => setColor(c)}
                          />
                        ))}
                        <button type="submit" className="btn small primary" disabled={!note.trim()}>Add</button>
                      </div>
                    </form>
                  )}
                  <ul>
                    {list.map((c) => (
                      <li
                        key={c.id}
                        className={`board-card ${dragging === c.id ? "dragging" : ""} ${c.resultId && c.col === "done" ? "linked" : ""}`}
                        style={c.source === "manual" ? { background: c.color } : undefined}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", c.id);
                          e.dataTransfer.effectAllowed = "move";
                          setDragging(c.id);
                        }}
                        onDragEnd={() => {
                          setDragging(null);
                          setOver(null);
                        }}
                      >
                        <div className="board-card-main">
                          {c.who && <Avatar id={c.who} size={26} />}
                          <div>
                            {c.col === "done" && c.resultId ? (
                              <button type="button" className="card-title link" onClick={() => openResult(c)} title="Open the result">
                                {c.title}
                              </button>
                            ) : (
                              <span className="card-title">{c.title}</span>
                            )}
                            <span className="muted small">
                              {c.who ? `${TEAM_BY_ID[c.who].name} · ` : ""}
                              {SOURCE_LABEL[c.source]} · {ago(c.updatedAt)}
                            </span>
                          </div>
                        </div>
                        <div className="board-card-actions">
                          {ci > 0 && (
                            <button type="button" className="icon-btn tiny" aria-label={`Move to ${COLUMNS[ci - 1].label}`} title={`Move to ${COLUMNS[ci - 1].label}`} onClick={() => board.move(c.id, COLUMNS[ci - 1].id)}>
                              ←
                            </button>
                          )}
                          {ci < COLUMNS.length - 1 && (
                            <button type="button" className="icon-btn tiny" aria-label={`Move to ${COLUMNS[ci + 1].label}`} title={`Move to ${COLUMNS[ci + 1].label}`} onClick={() => board.move(c.id, COLUMNS[ci + 1].id)}>
                              →
                            </button>
                          )}
                          <button type="button" className="icon-btn tiny" aria-label="Remove card" title="Remove card" onClick={() => board.remove(c.id)}>
                            ×
                          </button>
                        </div>
                      </li>
                    ))}
                    {!list.length && <li className="board-empty muted small">{col.id === "todo" ? "Nothing waiting." : col.id === "doing" ? "Nobody is busy right now." : "Finished work lands here."}</li>}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="muted small board-foot">Saved in this browser. The board keeps the latest {MAX_CARDS} cards; the oldest finished ones are removed first.</p>
        </div>
      </section>
    </div>
  );
}
