// The visitor's office progress, kept in this browser's localStorage (no account, no sync).
import { create } from "zustand";
import { TEAM, type EmployeeId } from "../../shared/team";
import { applyEvent, localDay, normalizeProgress, type AwardOpts, type BadgeDef, type Progress, type XpEvent } from "./xp";

const KEY = "agentfloor.progress";
/** Employees the visitor can work with (Rosa only greets visitors). */
const WORKABLE = new Set<EmployeeId>(TEAM.filter((e) => e.chattable || e.delegatable).map((e) => e.id));
export const TEAM_SIZE = WORKABLE.size;
const ART_KEY = "agentfloor.wallArt";

function load(): Progress {
  try {
    return normalizeProgress(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return normalizeProgress(null);
  }
}

interface ProgressState {
  p: Progress;
  /** Small JPEG of one of Pablo's images, framed on the lounge wall (level 5+). */
  wallArt: string | null;
  /** Bumped on every level-up so the confetti can replay. */
  celebrate: number;
  open: boolean;
}

export const useProgress = create<ProgressState>(() => ({
  p: load(),
  wallArt: localStorage.getItem(ART_KEY),
  celebrate: 0,
  open: false,
}));

export interface ProgressEvent {
  gained: number;
  levelUp: number | null;
  badges: BadgeDef[];
}
const listeners: ((e: ProgressEvent) => void)[] = [];
export function onProgress(cb: (e: ProgressEvent) => void) {
  listeners.push(cb);
  return () => {
    const i = listeners.indexOf(cb);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** Record something the visitor did. Safe to call anywhere; never throws. */
export function award(ev: XpEvent, opts: AwardOpts = {}) {
  try {
    const employees = opts.employees?.filter((id) => WORKABLE.has(id));
    const r = applyEvent(useProgress.getState().p, ev, { ...opts, employees }, localDay(), WORKABLE.size);
    if (r.p === useProgress.getState().p) return;
    localStorage.setItem(KEY, JSON.stringify(r.p));
    useProgress.setState((s) => ({ p: r.p, celebrate: r.levelUp ? s.celebrate + 1 : s.celebrate }));
    const e = { gained: r.gained, levelUp: r.levelUp, badges: r.newBadges };
    for (const l of listeners) l(e);
  } catch (err) {
    console.warn("progress not saved:", err);
  }
}

export const awardEmployees = (ids: EmployeeId[]) => award("employee", { employees: ids });

/** Frame an image on the office wall: stored as a small JPEG so localStorage stays light. */
export async function setWallArt(dataUrl: string | null) {
  if (!dataUrl) {
    localStorage.removeItem(ART_KEY);
    useProgress.setState({ wallArt: null });
    return;
  }
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const k = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement("canvas");
  cv.width = Math.round(img.naturalWidth * k);
  cv.height = Math.round(img.naturalHeight * k);
  cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
  const small = cv.toDataURL("image/jpeg", 0.82);
  try {
    localStorage.setItem(ART_KEY, small);
  } catch {
    /* storage full: still show it this session */
  }
  useProgress.setState({ wallArt: small });
}

/** Erase all progress in this browser. */
export function resetProgress() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(ART_KEY);
  useProgress.setState({ p: normalizeProgress(null), wallArt: null });
}
