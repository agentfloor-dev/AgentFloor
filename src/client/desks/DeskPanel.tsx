import { useEffect, useState } from "react";
import { DESK_COLORS, DESK_SLOTS, DESK_THING_LABEL, DESK_THINGS, type DeskThing, type PinKind } from "../../shared/desks";
import { NICK } from "../../shared/community";
import { useMyWork, type WorkItem } from "../mywork/mywork";
import { services } from "../services";
import { actions } from "../store";
import { desks, useDesks } from "./desks";

const PIN_OF: Record<string, PinKind> = { Website: "website", App: "app", Game: "game", Picture: "poster" };
const pinKind = (it: WorkItem): PinKind => PIN_OF[it.kind] ?? (/kit$/i.test(it.kind) ? "kit" : "doc");
const KIND_WORD: Record<PinKind, string> = { website: "Website", app: "App", game: "Game", poster: "Poster", doc: "Document", kit: "Kit" };

function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, close]);
}

/** Claim a desk, or change yours. */
export function DeskPanel() {
  const { editing, mine, saving } = useDesks();
  const items = useMyWork((s) => s.items);
  const [name, setName] = useState("");
  const [slot, setSlot] = useState(0);
  const [thing, setThing] = useState<DeskThing>("plant");
  const [color, setColor] = useState<string>(DESK_COLORS[0]);
  const [pinId, setPinId] = useState("");
  useEscape(editing, desks.closeEdit);
  useEffect(() => {
    if (!editing) return;
    setName(mine?.name ?? "");
    setSlot(mine?.slot ?? 0);
    setThing(mine?.thing ?? "plant");
    setColor(mine?.color ?? DESK_COLORS[0]);
    // the pinned work, when it's still in My work
    setPinId(mine?.pin ? (items.find((it) => it.title === mine.pin!.title)?.id ?? "keep") : "");
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!editing) return null;

  const picked = items.find((it) => it.id === pinId);
  const save = async () => {
    const pin = picked ? { title: picked.title, kind: pinKind(picked), ...(picked.slug ? { slug: picked.slug } : {}) } : pinId === "keep" && mine?.pin ? { title: mine.pin.title, kind: mine.pin.kind } : null;
    const ok = await desks.save({ name, slot, thing, color: color as (typeof DESK_COLORS)[number], pin });
    if (!ok) return;
    desks.closeEdit();
    services.scene?.setFloor(1);
    actions.toast(mine ? "Your desk is updated." : "Your desk is ready: App Studio, floor 1. Visitors walking past see it.");
  };
  const nameOk = name.trim().length >= NICK.min && name.trim().length <= NICK.max;

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && desks.closeEdit()}>
      <section className="card modal desk-modal" role="dialog" aria-modal="true" aria-label={mine ? "Your desk" : "Claim a desk"}>
        <header className="modal-head">
          <div>
            <h2>{mine ? "Your desk" : "Claim a desk"}</h2>
            <p className="muted small">A desk end in App Studio on floor 1, with your name on it, one thing on top and your best work pinned. Everyone who visits sees desks there: yours, and other visitors' when they look.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={desks.closeEdit}>×</button>
        </header>
        <div className="modal-body desk-form">
          <label className="desk-field">
            <span>Name on the tag</span>
            <input value={name} maxLength={NICK.max} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sam's corner" />
            <small className="muted">{NICK.min} to {NICK.max} letters. Everyone can see it, so don't use your full real name.</small>
          </label>

          <div className="desk-field">
            <span>Which desk</span>
            <div className="desk-map" role="radiogroup" aria-label="Which desk">
              {(["Product desk", "Build desk"] as const).map((table, ti) => (
                <div key={table} className="desk-table">
                  <b>{table}</b>
                  <div className="desk-ends">
                    {/* the same layout as the 2D view: top end over bottom end, left side and right side */}
                    {[0, 2, 1, 3].map((k) => {
                      const i = ti * 4 + k;
                      const d = DESK_SLOTS[i];
                      return (
                        <button key={i} type="button" role="radio" aria-checked={slot === i} className={slot === i ? "on" : ""} onClick={() => setSlot(i)} title={d.label}>
                          {d.label.replace(/^(Product|Build) desk, /, "").replace(/, /, " · ")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="desk-field">
            <span>On your desk</span>
            <div className="desk-chips" role="radiogroup" aria-label="On your desk">
              {DESK_THINGS.map((t) => (
                <button key={t} type="button" role="radio" aria-checked={thing === t} className={thing === t ? "on" : ""} onClick={() => setThing(t)}>
                  {DESK_THING_LABEL[t]}
                </button>
              ))}
            </div>
          </div>

          <div className="desk-field">
            <span>Tag colour</span>
            <div className="desk-colors" role="radiogroup" aria-label="Tag colour">
              {DESK_COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={color === c ? "on" : ""} style={{ background: c }} onClick={() => setColor(c)} />
              ))}
              <span className="desk-tag-preview" style={{ background: color }}>{name.trim() || "Your name"}</span>
            </div>
          </div>

          <label className="desk-field">
            <span>Pinned work</span>
            <select value={pinId} onChange={(e) => setPinId(e.target.value)}>
              <option value="">Nothing pinned</option>
              {pinId === "keep" && mine?.pin && <option value="keep">{mine.pin.title} (pinned now)</option>}
              {items.slice(0, 60).map((it) => (
                <option key={it.id} value={it.id}>{it.kind}: {it.title}{it.slug ? " (has a live page)" : ""}</option>
              ))}
            </select>
            <small className="muted">
              {picked?.slug ? "Its live page opens from your desk." : picked ? "Its title shows on your desk. Publish a website, app or game first if you want visitors to open it." : items.length ? "Pick something from My work." : "Make something first: it shows up here from My work."}
            </small>
          </label>

          <div className="desk-actions">
            {mine && (
              <button type="button" className="link-btn small" onClick={() => confirm("Give your desk up? It goes back to the team's shared table.") && void desks.release().then(desks.closeEdit)}>
                Give the desk up
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={desks.closeEdit}>Cancel</button>
            <button type="button" className="btn primary" disabled={!nameOk || saving} onClick={() => void save()}>
              {saving ? "Saving…" : mine ? "Save my desk" : "Claim this desk"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Someone else's desk, clicked in the office. */
export function DeskCardPop() {
  const { card, placed, mine } = useDesks();
  const d = card != null ? placed[card] : null;
  useEscape(card != null, desks.closeCard);
  if (card == null || !d) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && desks.closeCard()}>
      <section className="card modal desk-card" role="dialog" aria-modal="true" aria-label={`${d.name}'s desk`}>
        <header className="modal-head">
          <div>
            <p className="desk-card-k" style={{ color: d.color }}>A VISITOR'S DESK · APP STUDIO</p>
            <h2>{d.name}</h2>
            <p className="muted small">{DESK_THING_LABEL[d.thing]} on the desk · since {new Date(d.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={desks.closeCard}>×</button>
        </header>
        <div className="modal-body">
          {d.pin ? (
            <div className="desk-pin" style={{ borderColor: d.color }}>
              <span className="desk-pin-k">PINNED · {KIND_WORD[d.pin.kind].toUpperCase()}</span>
              <b>{d.pin.title}</b>
              {d.pin.url ? (
                <a className="btn small primary" href={d.pin.url} target="_blank" rel="noopener nofollow">Open it</a>
              ) : (
                <span className="muted small">Not published, so it can't be opened.</span>
              )}
            </div>
          ) : (
            <p className="muted">Nothing pinned yet.</p>
          )}
          <div className="desk-actions">
            <button type="button" className="link-btn small" onClick={() => confirm(`Report ${d.name}'s desk? Desks that get reported are hidden.`) && void desks.report(d.id)}>Report</button>
            <span className="spacer" />
            <button type="button" className="btn primary small" onClick={desks.edit}>{mine ? "Your desk" : "Claim your own desk"}</button>
          </div>
        </div>
      </section>
    </div>
  );
}
