// "Your own office": decor the visitor places on the floors (plants, lamps, shelves, rugs, bean bags).
// Saved in this browser; a read-only copy can be shared with a link. Desks stay where they are, since
// the team's paths depend on them, and nothing may cut anyone off from their desk.
import { create } from "zustand";
import { FLOOR2_Y, floorOf, LIFT, LIFT_3, LIFT_4, LIFT_5, LIFT_UP, liftOn } from "../../shared/grid";
import { DOORS, HOME_SEATS, isWalkable, MEETING_SEATS, MEETING_STANDS, BREAK_SPOTS, COFFEE_SPOTS, LOUNGE_SPOTS, setDecorBlocked, type Tile } from "./layout";
import { findPath } from "./path";

export type DecorKind = "plant" | "bigPlant" | "lamp" | "shelf" | "beanbag" | "rug" | "armchair" | "brassLamp" | "trophy" | "podium" | "goldTree";
export interface DecorItem {
  kind: DecorKind;
  x: number;
  /** floor-1 rows, or floor-2 rows (FLOOR2_Y + n), like everything else */
  y: number;
}

export const DECOR: Record<DecorKind, { label: string; icon: string; blocks: boolean; size: 1 | 2; holder?: boolean; prize?: boolean }> = {
  plant: { label: "Plant", icon: "🪴", blocks: true, size: 1 },
  bigPlant: { label: "Big plant", icon: "🌳", blocks: true, size: 1 },
  lamp: { label: "Floor lamp", icon: "💡", blocks: true, size: 1 },
  shelf: { label: "Bookshelf", icon: "📚", blocks: true, size: 1 },
  beanbag: { label: "Bean bag", icon: "🟠", blocks: false, size: 1 },
  rug: { label: "Rug", icon: "🟫", blocks: false, size: 2 },
  // only verified $AGFL holders can place these (anyone can see them in a shared office)
  armchair: { label: "Velvet armchair", icon: "🛋️", blocks: true, size: 1, holder: true },
  brassLamp: { label: "Brass lamp", icon: "🏮", blocks: true, size: 1, holder: true },
  trophy: { label: "Holder trophy", icon: "🏆", blocks: true, size: 1, holder: true },
  // only people who finished a week in the leaderboard's top three can place these
  podium: { label: "Winner's podium", icon: "🥇", blocks: true, size: 1, prize: true },
  goldTree: { label: "Gold tree", icon: "✨", blocks: true, size: 1, prize: true },
};
/** The holder tier of this browser, set by the holder panel (holder-only decor checks it). */
let decorTier = 0;
export const setDecorTier = (t: number) => (decorTier = t);
/** Has this browser finished a week in the leaderboard's top three? (prize decor checks it) */
let decorPrize = false;
export const setDecorPrize = (on: boolean) => (decorPrize = on);
export const ARRANGE_LIMITS = { items: 40 } as const;
const KEY = "agentfloor.decor";

const tileKey = (x: number, y: number) => `${x},${y}`;
export const tilesOf = (it: DecorItem): Tile[] => (DECOR[it.kind].size === 2 ? [{ x: it.x, y: it.y }, { x: it.x + 1, y: it.y }, { x: it.x, y: it.y + 1 }, { x: it.x + 1, y: it.y + 1 }] : [{ x: it.x, y: it.y }]);

/** Tiles nothing may cover: seats, meeting and break spots, doorways and the lift. */
const RESERVED = (() => {
  const s = new Set<string>();
  for (const t of [...Object.values(HOME_SEATS), ...MEETING_SEATS, ...MEETING_STANDS, ...BREAK_SPOTS, ...COFFEE_SPOTS, ...LOUNGE_SPOTS, LIFT, LIFT_UP, LIFT_3, LIFT_4, LIFT_5]) s.add(tileKey(t.x, t.y));
  for (const d of DOORS) {
    const x = Math.floor(d.cx), y = Math.floor(d.cy);
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) s.add(tileKey(x + dx, y + dy));
  }
  return s;
})();

export function sanitize(list: unknown): DecorItem[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((i): i is DecorItem => !!i && typeof i === "object" && (i as DecorItem).kind in DECOR && Number.isInteger((i as DecorItem).x) && Number.isInteger((i as DecorItem).y))
    .map((i) => ({ kind: i.kind, x: i.x, y: i.y }))
    .slice(0, ARRANGE_LIMITS.items);
}

function load(): DecorItem[] {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return [];
  }
}

export const useArrange = create<{
  items: DecorItem[];
  editing: boolean;
  tool: DecorKind;
  /** a shared office being looked at (read-only), or null */
  viewing: { id: string; items: DecorItem[] } | null;
}>(() => ({ items: load(), editing: false, tool: "plant", viewing: null }));

/** What the office shows right now: a shared office, or yours. */
export const shownItems = () => useArrange.getState().viewing?.items ?? useArrange.getState().items;

let baseBlocked: Tile[] = [];
/** The scene tells us which tiles its own decorations take (level upgrades, the winter tree). */
export function setBaseBlocked(tiles: Tile[]) {
  baseBlocked = tiles;
  applyBlocked();
}
export function applyBlocked(items = shownItems()) {
  setDecorBlocked([...baseBlocked, ...items.filter((i) => DECOR[i.kind].blocks).flatMap(tilesOf)]);
}

/** Can this go here? Free floor, nothing reserved, and everyone can still reach their desk. */
export function canPlace(items: DecorItem[], it: DecorItem): string | null {
  const tiles = tilesOf(it);
  const fl = floorOf(it.y);
  for (const t of tiles) {
    if (floorOf(t.y) !== fl || !isWalkable(t.x, t.y)) return "That spot isn't free.";
    if (RESERVED.has(tileKey(t.x, t.y))) return "Someone sits or walks there.";
    if (items.some((o) => tilesOf(o).some((u) => u.x === t.x && u.y === t.y))) return "Something is already there.";
  }
  if (!DECOR[it.kind].blocks) return null;
  // try it: every desk on this floor must still be reachable from the lift
  applyBlocked([...items, it]);
  try {
    const from = liftOn(fl);
    for (const s of Object.values(HOME_SEATS)) {
      if (floorOf(s.y) !== fl) continue;
      if (!findPath(from, { x: s.x, y: s.y })) return "That would block someone's way to their desk.";
    }
    return null;
  } finally {
    applyBlocked();
  }
}

function save(items: DecorItem[]) {
  useArrange.setState({ items });
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full */
  }
  applyBlocked();
}

export const arrangeUi = {
  edit: (on: boolean) => useArrange.setState({ editing: on, viewing: on ? null : useArrange.getState().viewing }),
  tool: (tool: DecorKind) => useArrange.setState({ tool }),
  /** A click on a floor tile while editing: remove what's there, or place the current tool. */
  click(x: number, y: number): string | null {
    const st = useArrange.getState();
    const hit = st.items.findIndex((o) => tilesOf(o).some((t) => t.x === x && t.y === y));
    if (hit >= 0) {
      save(st.items.filter((_, i) => i !== hit));
      return null;
    }
    if (st.items.length >= ARRANGE_LIMITS.items) return `You can place up to ${ARRANGE_LIMITS.items} things.`;
    if (DECOR[st.tool].holder && !decorTier) return `The ${DECOR[st.tool].label.toLowerCase()} is for verified $AGFL holders. Open Holders to verify your wallet.`;
    if (DECOR[st.tool].prize && !decorPrize) return `The ${DECOR[st.tool].label.toLowerCase()} is for the leaderboard's weekly top three. Finish a week in the top three to place it.`;
    const it: DecorItem = { kind: st.tool, x, y };
    const why = canPlace(st.items, it);
    if (why) return why;
    save([...st.items, it]);
    return null;
  },
  clear: () => save([]),
  view(id: string, items: DecorItem[]) {
    useArrange.setState({ viewing: { id, items: sanitize(items) }, editing: false });
    applyBlocked();
  },
  /** Back to your own office (or keep a copy of the shared one as yours). */
  leave(keep = false) {
    const v = useArrange.getState().viewing;
    useArrange.setState({ viewing: null });
    if (keep && v) save(v.items);
    else applyBlocked();
  },
};

export { FLOOR2_Y };

if (import.meta.env.DEV && typeof window !== "undefined") Object.assign(window, { __arrange: { useArrange, arrangeUi, applyBlocked, canPlace } }); // for local tests and films
