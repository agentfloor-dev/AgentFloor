import { useEffect, useState } from "react";
import type { SharedRecipe } from "../../shared/recipes";
import { api, ApiFailure } from "../api";
import { keepRecipe, markShared, type Recipe } from "../recipes";
import { actions, useStore } from "../store";

/** The public recipe gallery: the ones people use most, or the newest. */
export function SharedRecipes({ onUse, onKept }: { onUse: (task: string) => void; onKept: (list: Recipe[]) => void }) {
  const [sort, setSort] = useState<"top" | "new">("top");
  const [list, setList] = useState<SharedRecipe[] | null>(null);
  const [error, setError] = useState("");
  const [reported, setReported] = useState<Record<string, boolean>>({});
  const running = useStore((s) => s.running);
  useEffect(() => {
    let live = true;
    setList(null);
    setError("");
    api
      .recipes(sort)
      .then((r) => live && setList(r.recipes))
      .catch(() => live && setError("The gallery couldn't load just now."));
    return () => {
      live = false;
    };
  }, [sort]);
  return (
    <div className="shared-recipes">
      <div className="sr-head">
        <div className="seg" role="group" aria-label="Sort">
          <button type="button" aria-pressed={sort === "top"} onClick={() => setSort("top")}>Most used</button>
          <button type="button" aria-pressed={sort === "new"} onClick={() => setSort("new")}>Newest</button>
        </div>
        <span className="muted small">Shared by visitors. Check the result like any other.</span>
      </div>
      {error && <p className="notice small">{error}</p>}
      {!list && !error && <p className="muted small">Loading…</p>}
      {list && !list.length && <p className="muted small">No shared recipes yet. Save one of yours and press Share.</p>}
      {list && list.length > 0 && (
        <ul className="recipe-list">
          {list.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="recipe-run"
                disabled={running}
                onClick={() => {
                  void api.useRecipe(r.id).catch(() => undefined);
                  onUse(r.task);
                }}
              >
                <b>{r.name}</b>
                <span>{r.task}</span>
                <em className="small muted">{r.uses === 1 ? "used once" : `used ${r.uses} times`}</em>
              </button>
              <div className="sr-actions">
                <button type="button" className="icon-btn" title="Keep in my recipes" aria-label={`Keep ${r.name} in my recipes`} onClick={() => { onKept(keepRecipe(r.name, r.task)); actions.toast("Kept in your recipes."); }}>
                  +
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={reported[r.id] ? "Reported" : "Report"}
                  aria-label={`Report ${r.name}`}
                  disabled={reported[r.id]}
                  onClick={() => {
                    void api.reportRecipe(r.id).catch(() => undefined);
                    setReported({ ...reported, [r.id]: true });
                    actions.toast("Thanks. Recipes with several reports are hidden until they're checked.");
                  }}
                >
                  ⚑
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Share one of your recipes to the gallery, or take it back. */
export function ShareRecipeButton({ r, onChange }: { r: Recipe; onChange: (list: Recipe[]) => void }) {
  const [busy, setBusy] = useState(false);
  if (r.builtIn) return null;
  return (
    <button
      type="button"
      className="btn small ghost sr-share"
      disabled={busy}
      title={r.shared ? "Remove it from the public gallery" : "Share it in the public gallery (no links, checked first)"}
      onClick={async () => {
        setBusy(true);
        try {
          if (r.shared) {
            await api.deleteRecipe(r.shared.id, r.shared.token);
            onChange(markShared(r.id, null));
            actions.toast("Removed from the gallery.");
          } else {
            const res = await api.publishRecipe({ visitorId: useStore.getState().visitorId, name: r.name.length >= 3 ? r.name : `${r.name} recipe`, task: r.task });
            onChange(markShared(r.id, { id: res.id, token: res.deleteToken }));
            actions.toast("Shared. Anyone can use it from Recipes → Shared.");
          }
        } catch (err) {
          actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Try again in a moment.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "…" : r.shared ? "Unshare" : "Share"}
    </button>
  );
}
