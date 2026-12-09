import { useEffect } from "react";
import { api, ApiFailure } from "../api";
import { ARRANGE_LIMITS, arrangeUi, DECOR, useArrange, type DecorKind } from "../office/arrange";
import { actions, useStore } from "../store";

/** Arranging your own office: pick a thing, click the floor to place it, click it again to take it away. */
export function ArrangeBar() {
  const { editing, tool, items, viewing } = useArrange();
  useEffect(() => {
    if (!editing) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && arrangeUi.edit(false);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [editing]);
  const share = async () => {
    if (!items.length) return actions.toast("Place a few things first, then share your office.");
    try {
      const { id } = await api.shareOffice({ visitorId: useStore.getState().visitorId, items });
      const link = `${location.origin}/office?office=${id}`;
      try {
        await navigator.clipboard.writeText(link);
        actions.toast("Link copied. Anyone who opens it sees your office (for 90 days).");
      } catch {
        actions.toast(`Your office: ${link}`);
      }
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Try again in a moment.");
    }
  };
  if (viewing) {
    return (
      <div className="arrange-bar viewing">
        <span><b>A shared office.</b> This is how someone else arranged their AgentFloor.</span>
        <div className="result-actions">
          <button type="button" className="btn small primary" onClick={() => { arrangeUi.leave(true); actions.toast("It's yours now. Press 🎨 Office → Arrange to change it."); }}>Keep a copy</button>
          <button type="button" className="btn small" onClick={() => arrangeUi.leave(false)}>Back to mine</button>
        </div>
      </div>
    );
  }
  if (!editing) return null;
  return (
    <div className="arrange-bar" role="toolbar" aria-label="Arrange your office">
      <div className="arrange-tools">
        {(Object.keys(DECOR) as DecorKind[]).map((k) => (
          <button key={k} type="button" className={`arrange-tool${tool === k ? " on" : ""}${DECOR[k].holder ? " holder" : ""}${DECOR[k].prize ? " prize" : ""}`} aria-pressed={tool === k} onClick={() => arrangeUi.tool(k)} title={DECOR[k].holder ? `${DECOR[k].label}: for verified $AGFL holders` : DECOR[k].prize ? `${DECOR[k].label}: for the leaderboard's weekly top three` : DECOR[k].label}>
            <span aria-hidden="true">{DECOR[k].icon}</span>
            {DECOR[k].label}
            {DECOR[k].holder && <em className="arrange-holder">Holders</em>}
            {DECOR[k].prize && <em className="arrange-holder prize">Top 3</em>}
          </button>
        ))}
      </div>
      <span className="muted small">Click the floor to place it, click a thing to take it away · {items.length}/{ARRANGE_LIMITS.items}</span>
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => void share()}>Share my office</button>
        <button type="button" className="btn small ghost" disabled={!items.length} onClick={arrangeUi.clear}>Clear</button>
        <button type="button" className="btn small primary" onClick={() => arrangeUi.edit(false)}>Done</button>
      </div>
    </div>
  );
}
