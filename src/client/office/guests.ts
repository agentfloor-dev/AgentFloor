// Holder guests: the top $AGFL wallets (contracts excluded) visit the office and stroll around the lobby
// and lounges. Purely cosmetic: they take no tasks and never touch the employees' logic.
import type { Employee, EmployeeId, HairStyle } from "../../shared/team";
import type { Look } from "./personas";
import { drawCharacter, iso, type Pt } from "./draw";
import { canStep, isWalkable, type Facing, type Tile } from "./layout";
import { findPath } from "./path";

export interface HolderGuest {
  address: string;
  share: number;
  rank: number;
}

export interface Guest extends HolderGuest {
  e: Employee;
  x: number;
  y: number;
  path: Tile[];
  facing: Facing;
  walkPhase: number;
  nextMoveAt: number;
  born: number;
  leaving: boolean;
}

const SPEED = 1.7; // a stroll, slower than the staff
// where guests like to stand: the lobby, the ping-pong table, the coffee corner and the wing lounge
const SPOTS: Tile[] = [
  { x: 4, y: 13 }, { x: 5, y: 12 }, { x: 6, y: 12 }, { x: 8, y: 12 }, { x: 9, y: 12 }, { x: 9, y: 14 },
  { x: 4, y: 10 }, { x: 5, y: 10 }, { x: 6, y: 10 }, { x: 7, y: 10 }, { x: 2, y: 11 }, { x: 3, y: 11 },
  { x: 25, y: 8 }, { x: 27, y: 9 }, { x: 28, y: 10 }, { x: 25, y: 12 }, { x: 29, y: 12 }, { x: 27, y: 14 },
];
const ENTRANCE: Tile = { x: 5, y: 14 };
const HAIRS = ["#1F2937", "#6B4423", "#B45309", "#111827", "#9CA3AF", "#7C2D12"];
const SKINS = ["#F2D3B3", "#E0B48C", "#C68B5E", "#8D5A3B", "#F5DCC4"];
const STYLES: HairStyle[] = ["short", "bob", "long", "bun", "spiky", "curly", "ponytail", "bald"];

/** dressed for the occasion: the top holders arrive in formal wear, the VIP in a black tuxedo */
const OUTFITS: Look[] = [
  { jacket: "#0B0B10", tie: "#D4AF37", pants: "#0B0B10", shoes: "#0B0B10", glasses: "square", build: "broad" }, // VIP: tuxedo, gold tie
  { jacket: "#1C2A4D", tie: "#C9CED6", pants: "#1C2A4D", shoes: "#4A2A16", build: "regular" }, // navy suit, silver tie
  { jacket: "#5B1A2B", tie: "#D4AF37", pants: "#1A1A20", shoes: "#0B0B10", build: "regular" }, // burgundy velvet, gold tie
];

/** a stable look from the wallet address (hair, skin) plus the outfit for their rank */
function lookFor(address: string, rank = 3): Employee & { look: Look } {
  const n = (i: number) => parseInt(address.slice(2 + i * 2, 4 + i * 2), 16) || 0;
  return {
    id: `guest-${address}` as EmployeeId,
    name: short(address),
    role: "Holder",
    bio: "",
    room: "open" as Employee["room"],
    tier: "staff" as Employee["tier"],
    delegatable: false,
    chattable: false,
    skills: "",
    workingStatus: "",
    shirt: "#F8FAFC", // crisp white shirt under the jacket
    hair: HAIRS[n(1) % HAIRS.length],
    hairStyle: STYLES[n(2) % STYLES.length],
    skin: SKINS[n(3) % SKINS.length],
    look: { ...OUTFITS[Math.min(rank, 3) - 1], earrings: n(4) % 2 ? "#D4AF37" : undefined },
  };
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** office titles by rank: recognition only, never a claim of ownership */
export const TITLES = ["VIP Guest", "Office Regular", "Frequent Visitor"];
export const titleFor = (rank: number) => TITLES[rank - 1] ?? "Guest";
const TAG = [
  { bg: "#FFB020", fg: "#0F172A" }, // gold
  { bg: "#CBD5E1", fg: "#0F172A" }, // silver
  { bg: "#D9925B", fg: "#2A1606" }, // bronze
];
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Guests {
  private list = new Map<string, Guest>();
  /** guests who just walked in, so Rosa can greet them */
  private arrivals: HolderGuest[] = [];

  /** read-only list, for other views */
  all(): readonly Readonly<Guest>[] {
    return [...this.list.values()];
  }

  takeArrivals() {
    const a = this.arrivals;
    this.arrivals = [];
    return a;
  }

  set(holders: HolderGuest[], now: number) {
    const want = new Map(holders.map((h) => [h.address.toLowerCase(), h]));
    for (const [k, g] of this.list) {
      const h = want.get(k);
      if (h) {
        g.share = h.share;
        if (g.rank !== h.rank) g.e = lookFor(k, h.rank); // a new rank, a new outfit
        g.rank = h.rank;
        g.leaving = false;
      } else if (!g.leaving) {
        // walk back out, then disappear
        g.leaving = true;
        g.path = findPath({ x: Math.floor(g.x), y: Math.floor(g.y) }, ENTRANCE, canStep) ?? [];
      }
    }
    for (const [k, h] of want) {
      if (this.list.has(k)) continue;
      this.arrivals.push({ ...h, address: k });
      this.list.set(k, { ...h, address: k, e: lookFor(k, h.rank), x: ENTRANCE.x + 0.5, y: ENTRANCE.y + 0.5, path: [], facing: "-y", walkPhase: 0, nextMoveAt: now + rand(0.3, 2), born: now, leaving: false });
    }
  }

  update(dt: number, now: number) {
    const taken = new Set([...this.list.values()].map((g) => `${g.path.at(-1)?.x ?? Math.floor(g.x)},${g.path.at(-1)?.y ?? Math.floor(g.y)}`));
    for (const [k, g] of this.list) {
      if (g.path.length) {
        const next = g.path[0];
        const tx = next.x + 0.5, ty = next.y + 0.5;
        const dx = tx - g.x, dy = ty - g.y;
        const dist = Math.hypot(dx, dy);
        const step = SPEED * dt;
        if (Math.abs(dx) > Math.abs(dy)) g.facing = dx > 0 ? "+x" : "-x";
        else if (dist > 0.001) g.facing = dy > 0 ? "+y" : "-y";
        if (dist <= step) {
          g.x = tx;
          g.y = ty;
          g.path.shift();
        } else {
          g.x += (dx / dist) * step;
          g.y += (dy / dist) * step;
        }
        g.walkPhase += dt * 11;
        if (!g.path.length) {
          g.walkPhase = 0;
          g.facing = g.facing === "-y" || g.facing === "-x" ? "+y" : g.facing; // turn to face the room
          g.nextMoveAt = now + rand(5, 11);
        }
        continue;
      }
      if (g.leaving) {
        this.list.delete(k);
        continue;
      }
      if (now < g.nextMoveAt) continue;
      // wander to a free spot that is walkable at the current office level
      const free = SPOTS.filter((s) => isWalkable(s.x, s.y) && !taken.has(`${s.x},${s.y}`));
      const goal = free[Math.floor(Math.random() * free.length)];
      g.nextMoveAt = now + rand(4, 8);
      if (!goal) continue;
      const path = findPath({ x: Math.floor(g.x), y: Math.floor(g.y) }, goal, canStep);
      if (path?.length) {
        g.path = path;
        taken.add(`${goal.x},${goal.y}`);
      }
    }
  }

  /** depth-sorted draw items, merged with the furniture and the staff */
  items(ctx: CanvasRenderingContext2D, t: number, now: number, selected: string | null) {
    return [...this.list.values()].map((g) => ({
      k: g.x + g.y + 0.01,
      draw: () => {
        const p = iso(g.x, g.y);
        const fade = Math.min(1, (now - g.born) / 0.6);
        ctx.globalAlpha = fade;
        if (selected === g.address) {
          ctx.strokeStyle = "#FFB020";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, 16, 8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        drawCharacter(ctx, p.x, p.y, g.e, { facing: g.facing, sitting: false, walkPhase: g.walkPhase, working: false, t: t + g.rank * 1.7, jump: 0, mug: g.rank === 1 });
        label(ctx, p, titleFor(g.rank), TAG[g.rank - 1] ?? TAG[2]);
        ctx.globalAlpha = 1;
      },
    }));
  }

  /** the guest under a canvas point (world coordinates of the feet are passed in) */
  hit(test: (x: number, y: number) => boolean): HolderGuest | null {
    let best: Guest | null = null;
    for (const g of this.list.values()) if (test(g.x, g.y) && (!best || g.x + g.y > best.x + best.y)) best = g;
    return best ? { address: best.address, share: best.share, rank: best.rank } : null;
  }
}

/** a small gold, silver or bronze tag above the head, so guests never look like staff */
function label(ctx: CanvasRenderingContext2D, p: Pt, text: string, c: { bg: string; fg: string }) {
  ctx.font = "700 7.5px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + 9;
  const y = p.y - 70;
  ctx.fillStyle = c.bg;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, y - 6, w, 12, 6);
  ctx.fill();
  ctx.fillStyle = c.fg;
  ctx.fillText(text, p.x, y + 0.5);
  ctx.textAlign = "start";
}
