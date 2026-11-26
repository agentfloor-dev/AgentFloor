// Visitor commands for moving the team around (no AI involved, no quota used).
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";
import type { OfficeScene } from "./office/scene";
import { actions } from "./store";

export type PlaceAction = "meeting" | "lounge" | "coffee" | "home" | "break";

const PLACE: Record<PlaceAction, string> = {
  meeting: "the meeting room",
  lounge: "the sofa",
  coffee: "the coffee bar",
  home: "their desks",
  break: "the lounge",
};

function list(ids: EmployeeId[]): string {
  const names = ids.map((id) => TEAM_BY_ID[id].name);
  if (names.length <= 1) return names[0] ?? "";
  if (names.length > 4) return `${names.length} people`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function sendTo(scene: OfficeScene, ids: EmployeeId[], action: PlaceAction) {
  const moved: EmployeeId[] = [];
  const busy: EmployeeId[] = [];
  const full: EmployeeId[] = [];
  for (const id of ids) {
    const r = scene.command(id, action);
    if (r === "ok") moved.push(id);
    else if (r === "busy") busy.push(id);
    else full.push(id);
  }
  if (moved.length) {
    actions.log(
      action === "home"
        ? `You sent ${list(moved)} back to ${moved.length > 1 ? "their desks" : "their desk"}.`
        : action === "break"
          ? `${list(moved)} ${moved.length > 1 ? "are" : "is"} taking a break.`
          : `You sent ${list(moved)} to ${PLACE[action]}.`,
    );
  }
  const problems: string[] = [];
  if (busy.length) problems.push(`${list(busy)} ${busy.length > 1 ? "are" : "is"} busy with a task`);
  if (full.length) problems.push(`${PLACE[action]} is full`.replace(/^the lounge is full$/, "there's no room left in the lounge"));
  if (problems.length) actions.toast(`${problems.join("; ")}.`.replace(/^./, (c) => c.toUpperCase()));
  return { moved, busy, full };
}
