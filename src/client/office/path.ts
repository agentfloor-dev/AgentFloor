// 4-directional A* on the office grid, respecting furniture and glass partitions.
import { canStep, type Tile, tileKey } from "./layout";
import { floorOf, FLOORS, LIFT, liftOn } from "../../shared/grid";

/** A ride in the lift, as path steps per floor travelled (the lift serves every floor). */
export const LIFT_COST = 4;
const isLift = (t: Tile) => t.x === LIFT.x && FLOORS.some((f) => liftOn(f).y === t.y);
/** From a lift tile, the lift on every other floor (cost grows with the floors travelled). */
const otherLifts = (t: Tile) => FLOORS.filter((f) => f !== floorOf(t.y)).map((f) => ({ t: { ...liftOn(f) } as Tile, cost: LIFT_COST * Math.abs(f - floorOf(t.y)) }));
/** Is going from a to b a lift ride (between floors)? */
export const isRide = (a: Tile, b: Tile) => floorOf(a.y) !== floorOf(b.y);

const DIRS: Tile[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function findPath(start: Tile, goal: Tile, step = canStep): Tile[] | null {
  if (start.x === goal.x && start.y === goal.y) return [];
  const open: { t: Tile; f: number }[] = [{ t: start, f: 0 }];
  const came = new Map<string, Tile>();
  const g = new Map<string, number>([[tileKey(start.x, start.y), 0]]);
  const md = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  // on another floor, the way there goes through the lift
  const h = (t: Tile) => (floorOf(t.y) === floorOf(goal.y) ? md(t, goal) : md(t, liftOn(floorOf(t.y))) + LIFT_COST * Math.abs(floorOf(t.y) - floorOf(goal.y)) + md(liftOn(floorOf(goal.y)), goal));
  let guard = 0;

  while (open.length && guard++ < 5000) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { t: cur } = open.splice(bi, 1)[0];
    if (cur.x === goal.x && cur.y === goal.y) {
      const path: Tile[] = [];
      let k = tileKey(cur.x, cur.y);
      let node: Tile | undefined = cur;
      while (node && !(node.x === start.x && node.y === start.y)) {
        path.unshift(node);
        node = came.get(k);
        if (node) k = tileKey(node.x, node.y);
      }
      return path;
    }
    const gc = g.get(tileKey(cur.x, cur.y))!;
    const next = DIRS.map((d) => ({ t: { x: cur.x + d.x, y: cur.y + d.y }, cost: 1 }));
    if (isLift(cur)) next.push(...otherLifts(cur));
    for (const { t: nb, cost } of next) {
      // The goal may be a seat inside furniture-adjacent space; allow stepping onto it if reachable.
      if (cost === 1 ? !step(cur, nb) : !step(nb, nb)) continue;
      const nk = tileKey(nb.x, nb.y);
      const ng = gc + cost;
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng);
        came.set(nk, cur);
        open.push({ t: nb, f: ng + h(nb) });
      }
    }
  }
  return null;
}
