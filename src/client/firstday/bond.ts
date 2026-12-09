// How well each employee knows you, from the cost meter's tasks per employee. When a task takes someone up a
// level, they say so in the office and there's a word about it.
import { bondOf, levelUps } from "../../shared/bond";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { services } from "../services";
import { actions } from "../store";
import { useCost } from "../trust/cost";

const counts = (t: Partial<Record<EmployeeId, { tasks: number }>>) => Object.fromEntries(Object.entries(t).map(([id, v]) => [id, v?.tasks ?? 0]));

/** One employee's level with you. */
export const bondFor = (id: EmployeeId) => bondOf(useCost.getState().totals[id]?.tasks ?? 0);

const LINES = ["I'm getting to know how you like things.", "I know your style by now.", "You can count on me.", "Anything you need, I'm on it.", "We go way back now."];

export function bindBonds() {
  let before = counts(useCost.getState().totals);
  useCost.subscribe((s) => {
    const after = counts(s.totals);
    const ups = levelUps(before, after);
    before = after;
    for (const { id, bond } of ups.slice(0, 2)) {
      const e = TEAM_BY_ID[id as EmployeeId];
      if (!e) continue;
      services.scene?.say(id as EmployeeId, LINES[Math.min(LINES.length - 1, bond.level - 2)], 3.5);
      actions.toast(`${e.name} is now level ${bond.level} with you: ${bond.name.toLowerCase()}.`);
    }
  });
}
