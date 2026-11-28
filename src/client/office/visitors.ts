// Visitors on the floor: your own avatar ("You") and, when presence is on, other people looking at the
// office right now. Purely cosmetic: they never touch the employees' logic. Your avatar walks where
// you click (2D) or where you walk (3D walk mode); other visitors move to the positions they send.
import type { Employee, EmployeeId, HairStyle } from "../../shared/team";
import type { Look } from "./personas";
import { drawCharacter, iso, type Pt } from "./draw";
import { canStep, isWalkable, type Facing, type Tile } from "./layout";
import { findPath } from "./path";

export const AV_STYLES: HairStyle[] = ["short", "bob", "long", "bun", "spiky", "curly", "ponytail", "bald"];
export const AV_HAIRS = ["#1F2937", "#6B4423", "#B45309", "#E5C07B", "#9CA3AF", "#7C2D12", "#DB2777", "#2563EB"];
export const AV_SKINS = ["#F5DCC4", "#F2D3B3", "#E0B48C", "#C68B5E", "#8D5A3B", "#5C3A24"];
export const AV_OUTFITS = ["tee", "hoodie", "cardigan"] as const;
export const AV_COLORS = ["#2F5BEA", "#14B8A6", "#F97316", "#EC4899", "#8B5CF6", "#22C55E", "#EAB308", "#475569"];
export const AV_GLASSES = ["none", "round", "square"] as const;

export interface AvatarSpec {
  name: string;
  hairStyle: HairStyle;
  hair: string;
  skin: string;
  outfit: (typeof AV_OUTFITS)[number];
  color: string;
  glasses: (typeof AV_GLASSES)[number];
}

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export function randomAvatar(): AvatarSpec {
  return { name: "", hairStyle: pick(AV_STYLES), hair: pick(AV_HAIRS), skin: pick(AV_SKINS), outfit: pick(AV_OUTFITS), color: pick(AV_COLORS), glasses: Math.random() < 0.25 ? pick(["round", "square"] as const) : "none" };
}

/** Names are shown to other visitors: short, plain letters, digits and spaces only. */
export function cleanName(s: unknown): string {
  return typeof s === "string" ? s.replace(/[^\p{L}\p{N} _.-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16) : "";
}

/** Accept only known values (avatars also arrive from other visitors over the network). */
export function sanitizeAvatar(x: unknown): AvatarSpec | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const one = <T,>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : null);
  const hairStyle = one(AV_STYLES, o.hairStyle);
  const hair = one(AV_HAIRS, o.hair);
  const skin = one(AV_SKINS, o.skin);
  const outfit = one(AV_OUTFITS, o.outfit);
  const color = one(AV_COLORS, o.color);
  const glasses = one(AV_GLASSES, o.glasses) ?? "none";
  if (!hairStyle || !hair || !skin || !outfit || !color) return null;
  return { name: cleanName(o.name), hairStyle, hair, skin, outfit, color, glasses };
}

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, "0")).join("")}`;
};

/** An office character for an avatar: casual clothes (formal wear is for the holder guests). */
export function avatarEmployee(id: string, a: AvatarSpec): Employee & { look: Look } {
  const look: Look = { pants: "#334155", shoes: "#1F2937", build: "regular" };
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
    shirt: a.outfit === "cardigan" ? "#F8FAFC" : a.outfit === "hoodie" ? shade(a.color, 0.92) : a.color,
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
}

const ENTRANCE: Tile = { x: 5, y: 14 };
const LOBBY: Tile[] = [{ x: 4, y: 12 }, { x: 6, y: 13 }, { x: 7, y: 12 }, { x: 4, y: 11 }, { x: 8, y: 13 }];
const SPEED = 2.4;
const ROT_FACING = (dx: number, dy: number): Facing => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "+x" : "-x") : dy > 0 ? "+y" : "-y");

export class Visitors {
  private meW: Walker | null = null;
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
      this.meW.e = avatarEmployee("me", spec);
      return;
    }
    const w = this.walker("me", true, spec, now);
    const goal = LOBBY[Math.floor(Math.random() * LOBBY.length)];
    w.path = findPath(ENTRANCE, goal, canStep) ?? [];
    this.meW = w;
  }

  private walker(id: string, me: boolean, spec: AvatarSpec, now: number, at: Tile = ENTRANCE): Walker {
    return { id, me, spec, e: avatarEmployee(id, spec), x: at.x + 0.5, y: at.y + 0.5, path: [], facing: "-y", walkPhase: 0, born: now, goal: null, moving: false, driven: false, wave: 0 };
  }

  /** Walk your avatar to a floor tile. Returns false when there is no way there. */
  goTo(tile: Tile): boolean {
    const w = this.meW;
    if (!w) return false;
    // a click on furniture: the nearest free tile next to it
    let goal: Tile | null = isWalkable(tile.x, tile.y) ? tile : null;
    for (let r = 1; !goal && r <= 2; r++) {
      for (let dy = -r; dy <= r && !goal; dy++) for (let dx = -r; dx <= r && !goal; dx++) if (isWalkable(tile.x + dx, tile.y + dy)) goal = { x: tile.x + dx, y: tile.y + dy };
    }
    if (!goal) return false;
    const path = findPath({ x: Math.floor(w.x), y: Math.floor(w.y) }, goal, canStep);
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
  upsertOther(id: string, spec: AvatarSpec, pos: { x: number; y: number; facing: Facing; moving: boolean } | null, now: number) {
    let w = this.others.get(id);
    if (!w) {
      const at = pos && isWalkable(Math.floor(pos.x), Math.floor(pos.y)) ? { x: Math.floor(pos.x), y: Math.floor(pos.y) } : ENTRANCE;
      w = this.walker(id, false, spec, now, at);
      this.others.set(id, w);
    } else if (JSON.stringify(w.spec) !== JSON.stringify(spec)) {
      w.spec = spec;
      w.e = avatarEmployee(id, spec);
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
    if (w && !w.driven && w.path.length) {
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
  items(ctx: CanvasRenderingContext2D, t: number, now: number) {
    return this.all().map((w) => ({
      k: w.x + w.y + 0.02,
      draw: () => {
        const p = iso(w.x, w.y);
        ctx.globalAlpha = Math.min(1, (now - w.born) / 0.6);
        if (w.me) {
          ctx.strokeStyle = "rgba(47,91,234,0.75)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, 14, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const waving = now < w.wave;
        drawCharacter(ctx, p.x, p.y, w.e, { facing: w.facing, sitting: false, walkPhase: w.walkPhase, working: false, t, jump: waving ? Math.abs(Math.sin(t * 9)) * 5 : 0, mug: false });
        label(ctx, p, w.me ? "You" : w.spec.name || "Visitor", w.me ? { bg: "#2F5BEA", fg: "#FFFFFF" } : { bg: "#FFFFFF", fg: "#0F172A" });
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
function label(ctx: CanvasRenderingContext2D, p: Pt, text: string, c: { bg: string; fg: string }) {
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
  ctx.stroke();
  ctx.fillStyle = c.fg;
  ctx.fillText(text, p.x, y + 0.5);
  ctx.textAlign = "start";
}
