// 4-directional A* on the office grid, respecting furniture and glass partitions.
import { canStep, type Tile, tileKey } from "./layout";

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
  const h = (t: Tile) => Math.abs(t.x - goal.x) + Math.abs(t.y - goal.y);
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
    for (const d of DIRS) {
      const nb = { x: cur.x + d.x, y: cur.y + d.y };
      // The goal may be a seat inside furniture-adjacent space; allow stepping onto it if reachable.
      if (!step(cur, nb)) continue;
      const nk = tileKey(nb.x, nb.y);
      const ng = gc + 1;
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng);
        came.set(nk, cur);
        open.push({ t: nb, f: ng + h(nb) });
      }
    }
  }
  return null;
}
