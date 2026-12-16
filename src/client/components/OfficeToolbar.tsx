import { cityCam } from "../office/citycam";
import { useLayoutEffect, useRef, useState } from "react";
import type React from "react";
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
import { pagesUi } from "../pages/pages";
import { officeUi } from "../office/theme";
import { roomUi } from "../presence";
import { voiceMeetUi } from "../voicemeet";
import { hiresUi } from "../hires/hires";
import { pingPongUi } from "../breakroom/PingPong";
import { handoffs, useHandoffs } from "../handoffs";
import { wrappedUi } from "../wrapped/wrapped";
import { businessUi, useBusiness } from "../business/business";
import { useYearEnd, yearEndUi } from "../yearend/yearend";
import { monthlyUi, todayStr, useMonthly } from "../monthly/monthly";
import { monthLabel, monthWaiting } from "../../shared/monthly";
import { wrappedOpen } from "../../shared/wrapped";
import { myWork } from "../mywork/mywork";
import { callUi } from "../call/call";
import { desks, useDesks } from "../desks/desks";

const MOVABLE = TEAM.filter((e) => e.id !== "rosa");

export function OfficeToolbar({ scene }: { scene: OfficeScene }) {
  const held = useStore((s) => s.held);
  const hasAvatar = useAvatar((s) => !!s.spec);
  const statuses = useStore((s) => s.statuses); // re-render when someone becomes busy/free
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  // how many buttons have moved under "More", least used first (tier 3, then 2, then 1; within a tier the
  // last in the row goes first). Measured, not guessed from the window width: the row keeps growing and the
  // side panel takes its share, so the honest test is whether the row's left edge still sits inside the office.
  const bar = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState(0);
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

  const invite = async () => {
    const link = roomUi.create();
    try {
      await navigator.clipboard.writeText(link);
      actions.toast("Invite link copied. Whoever opens it joins your office.");
    } catch {
      actions.toast(`Invite link: ${link}`);
    }
  };
  // tier 0 always stays in the row; when the office is too narrow for the whole row, tier 3 moves under
  // "More" first, then tier 2, then tier 1 (on a phone, everything but tier 0 lives under "More")
  const waiting = useHandoffs((s) => s.list.filter((h) => h.status === "waiting").length);
  const hasDesk = useDesks((s) => !!s.mine);
  const bizRun = useBusiness((s) => (s.active ? s.runs.find((r) => r.id === s.active) : null));
  const yeRun = useYearEnd((s) => (s.active ? s.runs.find((r) => r.id === s.active) : null));
  const moWaiting = useMonthly((s) => s.plans.map((p) => monthWaiting(p.done[0]?.month, todayStr())).find(Boolean) ?? null);
  const moBusy = useMonthly((s) => s.busy === "make");
  const yeDone = yeRun?.steps.filter((p) => p.state === "done" || p.state === "skipped").length ?? 0;
  // close the year: up front in December and January
  const yeSeason = [11, 0].includes(new Date().getMonth());
  const bizActive = !!bizRun, bizTotal = bizRun?.parts.length ?? 0, bizDone = bizRun?.parts.filter((p) => p.state === "done" || p.state === "skipped").length ?? 0;
  const items: { key: string; label: React.ReactNode; onClick: () => void; cls?: string; title?: string; tier: 0 | 1 | 2 | 3; expanded?: boolean }[] = [
    ...(wrappedOpen() ? [{ key: "wrapped", label: <>🎁 2026 Wrapped</>, onClick: () => void wrappedUi.open(), title: "Your year in the office, played back by the team", cls: "wrapped-btn", tier: 1 as const }] : []),
    { key: "rec", label: <><span className="rec-icon" aria-hidden="true" /> Record meeting</>, onClick: () => services.meeting?.open(), cls: "rec", tier: 1 },
    { key: "meet", label: "Call a meeting", onClick: () => setOpen((v) => !v), tier: 1, expanded: open },
    { key: "call", label: "📞 Call the office", onClick: () => void callUi.open(), title: "Hold to talk: say a name and they pick up, answer in their own voice, and call you back when work is done", tier: 1 },
    { key: "talk", label: "🎙 Talk to the team", onClick: () => voiceMeetUi.open(), title: "A voice meeting: say what you need and the team answers out loud", tier: 1 },
    { key: "board", label: "Task board", onClick: () => useBoard.setState({ open: true }), tier: 2 },
    { key: "mywork", label: "🗂 My work", onClick: () => myWork.open(), title: "Everything you made, kept in this browser: open it again", tier: 1 },
    { key: "files", label: "Files", onClick: () => filesUi.open(), tier: 2 },
    { key: "business", label: bizActive ? `🏢 Business ${bizDone}/${bizTotal}` : "🏢 Start a business", onClick: () => (useBusiness.getState().active || useBusiness.getState().runs.length ? businessUi.open() : (useStore.setState({ outputKind: "business" }), document.getElementById("task")?.focus())), title: "One sentence, and every desk builds its part of a new business", tier: (bizActive ? 1 : 2) as 1 | 2 },
    { key: "yearend", label: yeRun ? `🎆 Closing ${yeRun.year} ${yeDone}/${yeRun.steps.length}` : `🎆 Close ${new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear()}`, onClick: () => yearEndUi.open(), title: "Each desk does its part of the year-end: the money, the months, next year's renewals, an episode and a night to close it", tier: (yeRun || yeSeason ? 1 : 3) as 1 | 3 },
    { key: "monthly", label: moBusy ? "📅 Closing the month…" : moWaiting ? `📅 Close ${monthLabel(moWaiting).split(" ")[0]}` : "📅 Your month", onClick: () => monthlyUi.open(), title: "Once a month ends, add its bank file and sales file: Evelyn closes the month and Oona makes the monthly report again", tier: (moBusy || moWaiting ? 1 : 2) as 1 | 2 },
    { key: "handoffs", label: <>Handoffs{waiting > 0 && <span className="hof-badge">{waiting}</span>}</>, onClick: () => handoffs.open(), title: "Work one desk passed to another, waiting for your OK", tier: 2 },
    { key: "avatar", label: hasAvatar ? "Your avatar" : "Step in", onClick: () => avatarUi.open(), tier: 0 },
    { key: "desk", label: hasDesk ? "🪑 Your desk" : "🪑 Claim a desk", onClick: () => desks.edit(), title: "Claim a desk in App Studio: name it, decorate it and pin your best work. Visitors walk past and see it.", tier: 2 },
    { key: "hire", label: "＋ Hire", onClick: () => hiresUi.open(null), title: "Hire your own: design an AI employee who gets a desk and joins the team", tier: 2 },
    { key: "projects", label: "Projects", onClick: () => projectsUi.open(), tier: 2 },
    { key: "gallery", label: "Gallery", onClick: () => pagesUi.open(), title: "Websites and apps visitors built and shared. Remix one.", tier: 3 },
    { key: "invite", label: "Invite", onClick: () => void invite(), title: "Get a link that brings a colleague into this office with you", tier: 0 },
    { key: "pong", label: "🏓 Ping pong", onClick: () => pingPongUi.open(), title: "Play one of the team at ping pong in the break room. Wins count on the leaderboard.", tier: 3 },
    { key: "cam", label: "📹 City Cam", onClick: () => cityCam.start(), title: "Security-camera view: it drifts from room to room and shows who's working on what", tier: 3 },
    { key: "office", label: "🎨 Office", onClick: () => officeUi.open(), title: "Name your office, add your logo, pick the floor", tier: 3 },
    { key: "holders", label: "Holders", onClick: () => holderUi.open(), cls: "holder-btn", tier: 0 },
  ];

  const order = items
    .map((it, k) => ({ key: it.key, tier: it.tier, k }))
    .filter((it) => it.tier > 0)
    .sort((a, b) => b.tier - a.tier || b.k - a.k)
    .map((it) => it.key);
  const out = new Set(order.slice(0, drop));
  useLayoutEffect(() => {
    const el = bar.current, host = el?.parentElement;
    if (!el || !host) return;
    const fit = () => {
      if (matchMedia("(max-width: 860px)").matches) return setDrop(order.length); // phones: everything but tier 0 under More
      const room = host.getBoundingClientRect().left + 10;
      const btn = (key: string) => el.querySelector<HTMLElement>(`[data-k="${key}"]`);
      const more = el.querySelector<HTMLElement>(".tb-more");
      let d = 0;
      for (; d <= order.length; d++) {
        order.forEach((key, k) => { const b = btn(key); if (b) b.style.display = k < d ? "none" : "block"; }); // flex items: any shown value measures the same
        if (more) more.style.display = d ? "inline-flex" : "none";
        if (el.getBoundingClientRect().left >= room) break;
      }
      order.forEach((key) => { const b = btn(key); if (b) b.style.display = ""; });
      if (more) more.style.display = "";
      setDrop(Math.min(d, order.length));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    return () => ro.disconnect();
  });

  return (
    <div className="office-toolbar" ref={bar}>
      {items.map((it) => (
        <button key={it.key} data-k={it.key} type="button" className={`btn small tool ${it.cls ?? ""} ${it.tier ? `tb-extra tb-t${it.tier}` : ""} ${out.has(it.key) ? "tb-out" : ""}`} title={it.title} aria-expanded={it.expanded} onClick={it.onClick}>
          {it.label}
        </button>
      ))}
      <button type="button" className={`btn small tool tb-more ${drop ? "on" : ""}`} aria-expanded={more} aria-haspopup="menu" onClick={() => setMore((v) => !v)}>
        More
      </button>
      {more && (
        <div className="card tb-more-menu" role="menu" onClick={() => setMore(false)}>
          {items
            .filter((it) => out.has(it.key))
            .map((it) => (
              <button key={it.key} type="button" role="menuitem" className={`${it.cls ?? ""} tb-mi-t${it.tier}`} onClick={it.onClick}>
                {it.label}
              </button>
            ))}
        </div>
      )}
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
