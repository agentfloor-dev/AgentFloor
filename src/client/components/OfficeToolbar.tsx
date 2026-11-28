import { useState } from "react";
import { TEAM, type EmployeeId } from "../../shared/team";
import { sendTo } from "../commands";
import type { OfficeScene } from "../office/scene";
import { services } from "../services";
import { actions, useStore } from "../store";
import { Avatar } from "./bits";
import { useBoard } from "../board/board";
import { filesUi } from "../files/ui";
import { avatarUi, useAvatar } from "../avatar/avatar";
import { holderUi } from "../holder/holder";
import { projectsUi } from "../projects/projects";
import { officeUi } from "../office/theme";
import { roomUi } from "../presence";

const MOVABLE = TEAM.filter((e) => e.id !== "rosa");

export function OfficeToolbar({ scene }: { scene: OfficeScene }) {
  const held = useStore((s) => s.held);
  const hasAvatar = useAvatar((s) => !!s.spec);
  const statuses = useStore((s) => s.statuses); // re-render when someone becomes busy/free
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<EmployeeId>>(new Set());
  void statuses;

  const available = MOVABLE.filter((e) => !scene.isBusy(e.id));
  const allPicked = available.length > 0 && available.every((e) => picked.has(e.id));

  const toggle = (id: EmployeeId) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const gather = () => {
    sendTo(scene, [...picked], "meeting");
    setOpen(false);
    setPicked(new Set());
  };

  return (
    <div className="office-toolbar">
      <button type="button" className="btn small tool rec" onClick={() => services.meeting?.open()}>
        <span className="rec-icon" aria-hidden="true" /> Record meeting
      </button>
      <button type="button" className="btn small tool" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Call a meeting
      </button>
      <button type="button" className="btn small tool" onClick={() => useBoard.setState({ open: true })}>
        Task board
      </button>
      <button type="button" className="btn small tool" onClick={() => filesUi.open()}>
        Files
      </button>
      <button type="button" className="btn small tool" onClick={() => avatarUi.open()}>
        {hasAvatar ? "Your avatar" : "Step in"}
      </button>
      <button type="button" className="btn small tool" onClick={() => projectsUi.open()}>
        Projects
      </button>
      <button
        type="button"
        className="btn small tool"
        title="Get a link that brings a colleague into this office with you"
        onClick={async () => {
          const link = roomUi.create();
          try {
            await navigator.clipboard.writeText(link);
            actions.toast("Invite link copied. Whoever opens it joins your office.");
          } catch {
            actions.toast(`Invite link: ${link}`);
          }
        }}
      >
        Invite
      </button>
      <button type="button" className="btn small tool" onClick={() => officeUi.open()} title="Name your office, add your logo, pick the floor">
        🎨 Office
      </button>
      <button type="button" className="btn small tool holder-btn" onClick={() => holderUi.open()}>
        Holders
      </button>
      {held.length > 0 && (
        <button type="button" className="btn small tool" onClick={() => sendTo(scene, held, "home")}>
          Back to desks ({held.length})
        </button>
      )}
      {open && (
        <div className="card meeting-picker" role="dialog" aria-label="Choose who joins the meeting">
          <div className="picker-head">
            <b>Who should come?</b>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setPicked(allPicked ? new Set() : new Set(available.map((e) => e.id)))}
            >
              {allPicked ? "Clear" : "Everyone"}
            </button>
          </div>
          <ul>
            {MOVABLE.map((e) => {
              const busy = scene.isBusy(e.id);
              return (
                <li key={e.id}>
                  <label className={busy ? "disabled" : ""}>
                    <input type="checkbox" disabled={busy} checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                    <Avatar id={e.id} size={28} />
                    <span>
                      <b>{e.name}</b>
                      <span className="muted small">{busy ? "Busy with a task" : e.role}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="picker-actions">
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn primary small" disabled={picked.size === 0} onClick={gather}>
              Gather {picked.size > 0 ? `(${picked.size})` : ""}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
