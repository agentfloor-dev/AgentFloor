// Today's task on the front page: one leader, one sample task a day, already done by their desk. A small glass card
// in the lobby; "See how it came out" opens the result, "Try your own version" takes the task to that leader's stage.
import { useEffect, useState } from "react";
import { create } from "zustand";
import type { TodayRes } from "../../shared/frontdesk";
import { TEAM_BY_ID } from "../../shared/team";
import { api } from "../api";
import { hit } from "../hits";
import { renderMarkdown } from "../markdown";
import { portrait } from "../chatapp/portrait";

export const useToday = create<{ today: TodayRes | null }>(() => ({ today: null }));

let started = false;
/** Load today's task once (and look again in a minute while it's being written). */
export function loadToday() {
  if (started) return;
  started = true;
  const get = (left: number) =>
    api
      .today()
      .then((t) => {
        useToday.setState({ today: t });
        if (t.writing && left > 0) window.setTimeout(() => get(left - 1), 45_000);
      })
      .catch(() => {});
  get(4);
}

/** a task to start the stage with, set by "Try your own version" and taken by the stage's form */
export const useDraft = create<{ leader: string | null; text: string }>(() => ({ leader: null, text: "" }));

export function TodayCard({ onOpen, onTry }: { onOpen: () => void; onTry: () => void }) {
  const t = useToday((s) => s.today);
  if (!t) return null;
  const name = TEAM_BY_ID[t.leader]?.name ?? "";
  return (
    <aside className="mt-today" aria-label="Today's task">
      <p className="mt-no">
        <b>TODAY</b> · {name.toUpperCase()}
      </p>
      <div className="mt-today-row">
        <img src={portrait(t.leader, 64)} alt="" width={40} height={40} />
        <p className="mt-today-task">{t.task}</p>
      </div>
      <div className="mt-today-actions">
        {t.markdown ? (
          <button type="button" className="mt-ghost mt-small" onClick={onOpen}>
            See how it came out
          </button>
        ) : (
          <span className="mt-sub">{t.writing ? `${name} is on it…` : "Being made"}</span>
        )}
        <button type="button" className="mt-btn mt-small" onClick={onTry}>
          Try your own
        </button>
      </div>
    </aside>
  );
}

export function TodayModal({ onClose, onTry }: { onClose: () => void; onTry: () => void }) {
  const t = useToday((s) => s.today);
  const [html] = useState(() => (t?.markdown ? renderMarkdown(t.markdown) : ""));
  useEffect(() => {
    hit("today_open", true);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!t) return null;
  const name = TEAM_BY_ID[t.leader]?.name ?? "";
  return (
    <div className="mt-modal" role="dialog" aria-modal="true" aria-label={`Today's task: ${t.task}`} onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="mt-share mt-today-modal">
        <button type="button" className="mt-x" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <p className="mt-no">
          <b>TODAY</b> · MADE BY {name.toUpperCase()}'S DESK
        </p>
        <h2 className="mt-share-title">{t.task}</h2>
        <div className="mt-result mt-scroll" dangerouslySetInnerHTML={{ __html: html }} />
        <div className="mt-cta">
          <button type="button" className="mt-btn" onClick={onTry}>
            Try your own version
          </button>
          <span className="mt-sub">A new leader and a new task every day.</span>
        </div>
      </div>
    </div>
  );
}
