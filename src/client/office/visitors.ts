// Visitors on the floor: your own avatar ("You") and, when presence is on, other people looking at the
// office right now. Purely cosmetic: they never touch the employees' logic. Your avatar walks where
// you click (2D) or where you walk (3D walk mode); other visitors move to the positions they send.
import type { Employee, EmployeeId } from "../../shared/team";
import type { Look } from "./personas";
import { drawCharacter, iso, type Pt } from "./draw";
import { canStep, isWalkable, LOUNGE_SPOTS, type Facing, type Tile } from "./layout";
import { LOUNGE_SEAT_LEVEL, STREAK_TAG, type StreakLevel } from "../../shared/holder";
import { findPath } from "./path";
import { floorOf } from "../../shared/grid";

export { AV_COLORS, AV_GLASSES, AV_HAIRS, AV_OUTFITS, AV_SKINS, AV_STYLES, HOLDER_OUTFITS, cleanName, randomAvatar, sanitizeAvatar, type AvatarSpec } from "../../shared/avatar";
import { forTier, type AvatarSpec } from "../../shared/avatar";
import { inLounge } from "../../shared/grid";

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, "0")).join("")}`;
};

/** An office character for an avatar: casual clothes (formal wear is for the holder guests). */
/** Formal wear for verified holders, the same cuts the top 3 holder guests arrive in. */
const FORMAL: Record<string, Look> = {
  tux: { jacket: "#0B0B10", tie: "#D4AF37", pants: "#0B0B10", shoes: "#0B0B10" },
  suit: { jacket: "#1C2A4D", tie: "#C9CED6", pants: "#1C2A4D", shoes: "#4A2A16" },
  velvet: { jacket: "#5B1A2B", tie: "#D4AF37", pants: "#1A1A20", shoes: "#0B0B10" },
};

export function avatarEmployee(id: string, spec: AvatarSpec, tier = 0): Employee & { look: Look } {
  const a = forTier(spec, tier);
  const look: Look = { pants: "#334155", shoes: "#1F2937", build: "regular", ...(FORMAL[a.outfit] ?? {}) };
  if (a.glasses !== "none") look.glasses = a.glasses;
  if (a.outfit === "hoodie") look.hoodie = true;
  if (a.outfit === "cardigan") look.jacket = a.color;
  return {
    id: `visitor-${id}` as EmployeeId,
    name: a.name || "Visitor",
    role: "Visitor",
    bio: "",
    room: "open" as Employee["room"],
    tier: "staff" as Employee["tier"],
    delegatable: false,
    chattable: false,
    skills: "",
    workingStatus: "",
    shirt: a.outfit === "cardigan" || FORMAL[a.outfit] ? "#F8FAFC" : a.outfit === "hoodie" ? shade(a.color, 0.92) : a.color,
    hair: a.hair,
    hairStyle: a.hairStyle,
    skin: a.skin,
    look,
  };
}

export interface Walker {
  id: string;
  me: boolean;
  spec: AvatarSpec;
  e: Employee & { look: Look };
  x: number;
  y: number;
  path: Tile[];
  facing: Facing;
  walkPhase: number;
  born: number;
  /** where a remote visitor said they are; they glide there */
  goal: { x: number; y: number } | null;
  /** remote: moving right now (walk animation) */
  moving: boolean;
  /** driven by the 3D walk camera (yours only): position set directly, figure hidden in 3D */
  driven: boolean;
  wave: number;
  /** verified $AGFL holder tier: a gold name tag, formal wear, the lounge */
  tier: number;
  /** hold-streak level 0–3: the name tag colour; 2+ sits on the Holder Lounge sofa */
  streak: number;
}

const ENTRANCE: Tile = { x: 1, y: 15 };
const LOBBY: Tile[] = [{ x: 4, y: 12 }, { x: 6, y: 13 }, { x: 7, y: 12 }, { x: 4, y: 11 }, { x: 8, y: 13 }];
const SPEED = 2.4;
const ROT_FACING = (dx: number, dy: number): Facing => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "+x" : "-x") : dy > 0 ? "+y" : "-y");

export class Visitors {
  private meW: Walker | null = null;
  private myTier = 0;
  private myStreak = 0;
  /** your avatar is in the lift */
  private riding: { until: number; to: { x: number; y: number } } | null = null;
  /** you tried to walk into the Holder Lounge without holder status */
  onLocked: (() => void) | null = null;

  /** Your verified holder tier (unlocks formal wear and the lounge). */
  setMyTier(tier: number, streak = 0) {
    this.myTier = tier;
    this.myStreak = tier ? streak : 0;
    const w = this.meW;
    if (!w) return;
    w.tier = tier;
    w.streak = this.myStreak;
    w.e = avatarEmployee("me", w.spec, tier);
    // lost the status inside the lounge: step out
    if (!tier && inLounge(Math.floor(w.x), Math.floor(w.y))) this.goTo({ x: 27, y: 7 });
  }

  /** May your avatar stand on this tile? */
  canEnter(x: number, y: number) {
    return this.myTier > 0 || !inLounge(x, y);
  }

  private stepMe = (a: Tile, b: Tile) => canStep(a, b) && this.canEnter(b.x, b.y);
  private others = new Map<string, Walker>();

  me(): Readonly<Walker> | null {
    return this.meW;
  }

  all(): readonly Readonly<Walker>[] {
    return this.meW ? [this.meW, ...this.others.values()] : [...this.others.values()];
  }

  /** Show (or update, or remove) your own avatar. */
  setMe(spec: AvatarSpec | null, now: number) {
    if (!spec) {
      this.meW = null;
      return;
    }
    if (this.meW) {
      this.meW.spec = spec;
      this.meW.e = avatarEmployee("me", spec, this.myTier);
      return;
    }
    const w = this.walker("me", true, spec, now);
    const goal = LOBBY[Math.floor(Math.random() * LOBBY.length)];
    w.path = findPath(ENTRANCE, goal, canStep) ?? [];
    this.meW = w;
  }

  private walker(id: string, me: boolean, spec: AvatarSpec, now: number, at: Tile = ENTRANCE): Walker {
    return { id, me, spec, e: avatarEmployee(id, spec, me ? this.myTier : 0), x: at.x + 0.5, y: at.y + 0.5, path: [], facing: "-y", walkPhase: 0, born: now, goal: null, moving: false, driven: false, wave: 0, tier: me ? this.myTier : 0, streak: me ? this.myStreak : 0 };
  }

  /** Walk your avatar to a floor tile. Returns false when there is no way there. */
  goTo(tile: Tile): boolean {
    const w = this.meW;
    if (!w) return false;
    if (!this.canEnter(tile.x, tile.y)) {
      this.onLocked?.();
      return false;
    }
    // a click on furniture: the nearest free tile next to it
    let goal: Tile | null = isWalkable(tile.x, tile.y) ? tile : null;
    for (let r = 1; !goal && r <= 2; r++) {
      for (let dy = -r; dy <= r && !goal; dy++) for (let dx = -r; dx <= r && !goal; dx++) if (isWalkable(tile.x + dx, tile.y + dy)) goal = { x: tile.x + dx, y: tile.y + dy };
    }
    if (!goal) return false;
    const path = findPath({ x: Math.floor(w.x), y: Math.floor(w.y) }, goal, this.stepMe);
    if (!path) return false;
    w.path = path;
    w.driven = false;
    return true;
  }

  /** The 3D walk camera is you: set the position directly (null hands control back). */
  drive(pos: { x: number; y: number; facing: Facing; moving: boolean } | null) {
    const w = this.meW;
    if (!w) return;
    if (!pos) {
      w.driven = false;
      w.moving = false;
      return;
    }
    w.driven = true;
    w.path = [];
    w.x = pos.x;
    w.y = pos.y;
    w.facing = pos.facing;
    w.moving = pos.moving;
  }

  wave(id: string, now: number) {
    const w = id === "me" ? this.meW : this.others.get(id);
    if (w) w.wave = now + 2.2;
  }

  /** Another visitor: appear (at their position), change look, or move. */
  upsertOther(id: string, spec: AvatarSpec, pos: { x: number; y: number; facing: Facing; moving: boolean } | null, now: number, tier?: number, streak?: number) {
    let w = this.others.get(id);
    if (streak !== undefined && w) w.streak = tier ? streak : 0;
    if (!w) {
      const at = pos && isWalkable(Math.floor(pos.x), Math.floor(pos.y)) ? { x: Math.floor(pos.x), y: Math.floor(pos.y) } : ENTRANCE;
      w = this.walker(id, false, spec, now, at);
      w.tier = tier ?? 0;
      w.streak = w.tier ? streak ?? 0 : 0;
      w.e = avatarEmployee(id, spec, w.tier);
      this.others.set(id, w);
    } else if (JSON.stringify(w.spec) !== JSON.stringify(spec) || (tier !== undefined && tier !== w.tier)) {
      w.spec = spec;
      if (tier !== undefined) w.tier = tier;
      w.e = avatarEmployee(id, spec, w.tier);
    }
    if (pos) {
      w.goal = { x: pos.x, y: pos.y };
      w.facing = pos.facing;
      w.moving = pos.moving;
    }
  }

  removeOther(id: string) {
    this.others.delete(id);
  }

  clearOthers() {
    this.others.clear();
  }

  update(dt: number) {
    const w = this.meW;
    if (w && this.riding) {
      // in the lift: step out on the other floor
      if (performance.now() / 1000 >= this.riding.until) {
        w.x = this.riding.to.x + 0.5;
        w.y = this.riding.to.y + 0.5;
        w.facing = "+x";
        this.riding = null;
        w.path.shift();
      }
    } else if (w && !w.driven && w.path.length && floorOf(Math.floor(w.y)) !== floorOf(w.path[0].y)) {
      this.riding = { until: performance.now() / 1000 + 1.5, to: w.path[0] };
    } else if (w && !w.driven && w.path.length) {
      const next = w.path[0];
      const tx = next.x + 0.5, ty = next.y + 0.5;
      const dx = tx - w.x, dy = ty - w.y;
      const dist = Math.hypot(dx, dy);
      const step = SPEED * dt;
      if (dist > 0.001) w.facing = ROT_FACING(dx, dy);
      if (dist <= step) {
        w.x = tx;
        w.y = ty;
        w.path.shift();
      } else {
        w.x += (dx / dist) * step;
        w.y += (dy / dist) * step;
      }
      w.walkPhase += dt * 11;
      w.moving = w.path.length > 0;
      if (!w.moving) w.walkPhase = 0;
    } else if (w?.driven && w.moving) {
      w.walkPhase += dt * 11;
    }
    for (const o of this.others.values()) {
      if (!o.goal) continue;
      const dx = o.goal.x - o.x, dy = o.goal.y - o.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        o.x = o.goal.x; // too far behind (a lost update): jump
        o.y = o.goal.y;
      } else if (dist > 0.01) {
        const k = Math.min(1, dt * 6);
        o.x += dx * k;
        o.y += dy * k;
      }
      if (o.moving || dist > 0.05) o.walkPhase += dt * 11;
      else o.walkPhase = 0;
    }
  }

  /** Where you are, for other visitors. */
  myPos(): { x: number; y: number; facing: Facing; moving: boolean } | null {
    const w = this.meW;
    return w ? { x: Math.round(w.x * 100) / 100, y: Math.round(w.y * 100) / 100, facing: w.facing, moving: w.moving || w.path.length > 0 } : null;
  }

  /** depth-sorted draw items, merged with the furniture, the staff and the guests */
  items(ctx: CanvasRenderingContext2D, t: number, now: number, shown: (y: number, x?: number) => boolean = () => true) {
    return this.all().filter((w) => shown(w.y, w.x) && !(w.me && this.riding)).map((w) => ({
      k: w.x + w.y + 0.02,
      draw: () => {
        const p = iso(w.x, w.y);
        ctx.globalAlpha = Math.min(1, (now - w.born) / 0.6);
        // 90+ day holders take a seat on the Holder Lounge sofa when they stop there
        const seat = w.tier > 0 && w.streak >= LOUNGE_SEAT_LEVEL && !w.moving && !w.path.length ? loungeSeat(w.x, w.y) : null;
        const at = seat ? iso(Math.floor(w.x) + 0.5 + (seat.sitOffset?.x ?? 0), Math.floor(w.y) + 0.5 + (seat.sitOffset?.y ?? 0)) : p;
        if (w.me && !seat) {
          ctx.strokeStyle = "rgba(47,91,234,0.75)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, 14, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const waving = now < w.wave;
        drawCharacter(ctx, at.x, at.y, w.e, { facing: seat ? seat.facing : w.facing, sitting: !!seat, walkPhase: seat ? 0 : w.walkPhase, working: false, t, jump: waving ? Math.abs(Math.sin(t * 9)) * 5 : 0, mug: false });
        const tag = STREAK_TAG[(w.tier > 0 ? Math.min(3, Math.max(0, w.streak)) : 0) as StreakLevel];
        label(ctx, at, w.me ? "You" : w.spec.name || "Visitor", w.me ? { bg: "#2F5BEA", fg: "#FFFFFF", ring: w.tier > 0 ? tag.bg : undefined } : w.tier > 0 ? tag : { bg: "#FFFFFF", fg: "#0F172A" });
        ctx.globalAlpha = 1;
      },
    }));
  }

  /** the visitor under a canvas point (world coordinates of the feet are passed in) */
  hit(test: (x: number, y: number) => boolean): Readonly<Walker> | null {
    let best: Walker | null = null;
    for (const w of this.all() as Walker[]) if (test(w.x, w.y) && (!best || w.x + w.y > best.x + best.y)) best = w;
    return best;
  }
}

/** a small name tag above the head (blue for you, white for other visitors) */
/** A Holder Lounge sofa or bean-bag spot under this position, if any. */
function loungeSeat(x: number, y: number) {
  const tx = Math.floor(x), ty = Math.floor(y);
  return inLounge(tx, ty) ? LOUNGE_SPOTS.find((s) => s.x === tx && s.y === ty) ?? null : null;
}

function label(ctx: CanvasRenderingContext2D, p: Pt, text: string, c: { bg: string; fg: string; ring?: string }) {
  ctx.font = "700 7.5px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + 9;
  const y = p.y - 70;
  ctx.fillStyle = c.bg;
  ctx.strokeStyle = "rgba(15,23,42,0.18)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, y - 6, w, 12, 6);
  ctx.fill();
  if (c.ring) {
    ctx.strokeStyle = c.ring;
    ctx.lineWidth = 1.6;
  }
  ctx.stroke();
  ctx.fillStyle = c.fg;
  ctx.fillText(text, p.x, y + 0.5);
  ctx.textAlign = "start";
}
