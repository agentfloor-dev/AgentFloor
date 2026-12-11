// The AgentFloor office in 3D, built from the same layout data as the 2D office.
// 1 tile = 1 metre. Tile (x, y) → world (X = x, Z = y), Y is up.
import * as THREE from "three";
import { COMMERCE_SCREEN, CREATIVE_SCREEN, DOORS, FURNITURE, GRID_H, GRID_W, HOME_SEATS, LAUNCH_SCREEN, LIFT_DOOR, MEETING_SEATS, NORTH_WINDOWS, PARTITIONS, SPARE_CHAIRS, TERRACE_X, UP_NORTH_WINDOWS, UP_WEST_WINDOWS, WEST_WINDOWS, zoneAt, type Door, type Furniture } from "../office/layout";
import { FLOOR2_Y, FLOOR3_W, FLOOR3_Y, FLOOR4_W, FLOOR4_Y, FLOOR5_W, FLOOR5_Y, floorOf, floorY } from "../../shared/grid";
import { F4_FIN_X, F4_LEGAL_X, F4_PPL_Y, E5_X, EVENTS_SCREEN, F5_NORTH_WINDOWS, FINANCE_SCREEN, LEGAL_SCREEN, P5_X0, P5_X1, PEOPLE_SCREEN, PODCAST_SCREEN } from "../office/layout";
import { drawFinanceScreen, drawLegalScreen, drawPeopleScreen, drawEventsScreen, drawPodcastScreen, type EventsScreenState, type FinanceScreenState, type LegalScreenState, type PeopleScreenState, type PodcastScreenState } from "../office/upstairs";
import { TERRACE_WALL_WIN_Z, TERRACE_WALL_WINDOWS } from "../office/layout";
/** The 2D storey height (the 2D window heights are in it). */
const UP_H_2D = 2.3;
import { AGENT_SCREEN, SUPPORT_SCREEN, F3_NORTH_WINDOWS, F4_NORTH_WINDOWS, F3_WEST_WINDOWS, GAME_TV, POLAROIDS, WAVY_MIRROR } from "../office/layout";
import { drawArenaScreen, drawGameTv, type ArenaState } from "../office/agentboard";
import { COMMERCE_BOARD, CREATIVE_BOARD, LAUNCH_BOARD } from "../office/studioboard";

/** The first or last desk of a joined row (it gets the legs). */
const joinedEnd = (f: Furniture) => [-1, 1].some((d) => !FURNITURE.some((o) => o.joined && o.y === f.y && o.x === f.x + d));
import { PERSONAS } from "../office/personas";
import type { EmployeeId } from "../../shared/team";
import { drawStatsScreen, type DayStats, type LobbyExtra } from "../office/statsboard";
import type { LobbyNews } from "../../shared/news";
import { drawStudioScreen, STUDIO_IDLE, type StudioState } from "../office/studioboard";
import { STUDIO_SCREEN } from "../office/layout";
import { BANNER, BANNER_BOX, drawPartyBanner } from "../office/party";
import { drawLoungeSign } from "../office/loungeSign";
import { drawOfficeScreen, F3_BEANBAGS, FLOORS, type OfficeTheme } from "../office/theme";

export interface Quality { shadows: boolean; low: boolean }
export type Hotspot3D = "board" | "trophies" | "files";

const H_WALL = 4.0, H_PART = 2.6, DESK_H = 0.74;
/** Floor 2 stands this high, on top of floor 1. */
export const UP_Y = H_WALL;
const C = (hex: string) => new THREE.Color(hex);
const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, o: { r?: number; m?: number; e?: string; ei?: number; op?: number; ds?: boolean } = {}) {
  const k = color + JSON.stringify(o);
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: C(color), roughness: o.r ?? 0.8, metalness: o.m ?? 0, emissive: o.e ? C(o.e) : C("#000000"), emissiveIntensity: o.ei ?? 1, transparent: o.op !== undefined, opacity: o.op ?? 1, side: o.ds ? THREE.DoubleSide : THREE.FrontSide, depthWrite: o.op === undefined });
    mats.set(k, m);
  }
  return m;
}
let SHADOWS = true;
function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, o: { cast?: boolean; ry?: number } = {}) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  g.position.set(x, y, z);
  g.rotation.y = o.ry ?? 0;
  g.castShadow = SHADOWS && (o.cast ?? true);
  g.receiveShadow = SHADOWS;
  parent.add(g);
  return g;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, seg = 14) {
  const g = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  g.position.set(x, y, z);
  g.castShadow = g.receiveShadow = SHADOWS;
  parent.add(g);
  return g;
}
function ball(r: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
  g.position.set(x, y, z);
  g.scale.set(sx, sy, sz);
  g.castShadow = g.receiveShadow = SHADOWS;
  parent.add(g);
  return g;
}
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface Office3D {
  root: THREE.Group;
  ceiling: THREE.Object3D[];
  walls: { north: THREE.Group; west: THREE.Group; south: THREE.Group; east: THREE.Group };
  levels: THREE.Group[]; // index = level; shown when the office reaches it
  ball: THREE.Mesh;
  hotspots: THREE.Object3D[];
  cabinetAtTrophy: THREE.Object3D | null;
  /** Redraw the lobby stats screen. */
  drawStats: (stats: DayStats | null, t: number, news?: LobbyNews | null, extra?: LobbyExtra | null) => void;
  drawStudio: (s: StudioState, t: number) => void;
  /** Floor 2 (built on top of floor 1, in floor-2 rows); shown when the view is on floor 2. */
  up: THREE.Group;
  upKeep: THREE.Object3D[];
  /** Floor 3 (on top of floor 2's interior, in floor-3 rows); shown when the view is on floor 3. */
  up3: THREE.Group;
  up3Keep: THREE.Object3D[];
  walls3: { south: THREE.Group; east: THREE.Group };
  /** Floor 4 (Finance Desk, on top of floor 3, in floor-4 rows); shown when the view is on floor 4. */
  up4: THREE.Group;
  up4Keep: THREE.Object3D[];
  walls4: { south: THREE.Group; east: THREE.Group };
  /** Floor 5 (Podcast Studio, on top of floor 4, in floor-5 rows); shown when the view is on floor 5. */
  up5: THREE.Group;
  up5Keep: THREE.Object3D[];
  walls5: { south: THREE.Group; east: THREE.Group };
  /** Podcast Studio's on-air screen (null: a sample episode). */
  drawPodcast: (s: PodcastScreenState | null, t: number) => void;
  /** Events Desk's board (null: a sample meetup). */
  drawEvents: (s: EventsScreenState | null, t: number) => void;
  /** Finance Desk's screen (null: a sample month). */
  drawFinance: (s: FinanceScreenState | null, t: number) => void;
  drawPeople: (s: PeopleScreenState | null, t: number) => void;
  drawLegal: (s: LegalScreenState | null, t: number) => void;
  drawArena: (s: ArenaState | null, t: number) => void;
  /** Game Studio's playtest TV (null: its pong demo). */
  drawPlaytest: (s: ArenaState | null, t: number) => void;
  /** Support Desk's queue screen (null: all caught up). */
  drawQueue: (s: ArenaState | null, t: number) => void;
  setLift: (open: readonly number[]) => void;
  /** the glass lift shaft between the floors (stretched to the gap in the overview) */
  shaft: THREE.Object3D;
  drawLaunch: (s: StudioState, t: number) => void;
  drawCommerce: (s: StudioState, t: number) => void;
  drawCreative: (s: StudioState, t: number) => void;
  /** The sliding door panels (kept out of the static merge) and how to move them. */
  doorPanels: THREE.Object3D[];
  setDoors: (open: ReadonlyMap<string, number>) => void;
  /** The holder milestone banner on the back wall (kept out of the static merge). */
  banner: THREE.Mesh;
  drawBanner: (n: number | null) => void;
  floor: THREE.Mesh;
  paintFloor: (theme: OfficeTheme) => void;
  drawTv: (name: string, logo: HTMLImageElement | null) => void;
}

export function buildOffice3D(scene: THREE.Scene, q: Quality): Office3D {
  SHADOWS = q.shadows;
  const W = GRID_W, D = GRID_H;
  let root = new THREE.Group();
  const base = root;
  scene.add(root);
  // floor 2: its rows (y >= FLOOR2_Y) are moved back over floor 1 and up one storey
  const up = new THREE.Group();
  up.position.set(0, UP_Y, -FLOOR2_Y);
  up.visible = false;
  root.add(up);
  const upKeep: THREE.Object3D[] = [];
  // floor 3: its rows (y >= FLOOR3_Y) go back over floor 2's interior, two storeys up
  const up3 = new THREE.Group();
  up3.position.set(0, 2 * UP_Y, -FLOOR3_Y);
  up3.visible = false;
  root.add(up3);
  const up3Keep: THREE.Object3D[] = [];
  // floor 4: its rows (y >= FLOOR4_Y) go on top of floor 3, three storeys up
  const up4 = new THREE.Group();
  up4.position.set(0, 3 * UP_Y, -FLOOR4_Y);
  up4.visible = false;
  root.add(up4);
  const up4Keep: THREE.Object3D[] = [];
  // floor 5: its rows (y >= FLOOR5_Y) go on top of floor 4, four storeys up
  const up5 = new THREE.Group();
  up5.position.set(0, 4 * UP_Y, -FLOOR5_Y);
  up5.visible = false;
  root.add(up5);
  const up5Keep: THREE.Object3D[] = [];
  /** the group a thing in these rows belongs to */
  const groupFor = (y: number) => { const f = floorOf(y); return f === 5 ? up5 : f === 4 ? up4 : f === 3 ? up3 : f === 2 ? up : base; };
  const levels = Array.from({ length: 11 }, () => { const g = new THREE.Group(); root.add(g); return g; });
  const hotspots: THREE.Object3D[] = [];

  // ---- floor, coloured by zone like the 2D office ---------------------------------------------
  const ZONE = FLOORS.classic;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const c = C(ZONE[zoneAt(x, y)][(x + y) % 2]);
    const i = pos.length / 3;
    pos.push(x, 0, y, x + 1, 0, y, x + 1, 0, y + 1, x, 0, y + 1);
    for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
    idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  fg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  fg.setIndex(idx);
  fg.computeVertexNormals();
  const floor = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  floor.receiveShadow = q.shadows;
  root.add(floor);
  /** repaint the floor in another theme (the floor stays out of the static merge) */
  /** floor 2's tiles (set when floor 2 is built below) */
  let upFloor: THREE.BufferGeometry | null = null;
  let up3Floor: THREE.BufferGeometry | null = null;
  let up4Floor: THREE.BufferGeometry | null = null;
  let up5Floor: THREE.BufferGeometry | null = null;
  const paintFloor = (theme: OfficeTheme) => {
    const paint = (g: THREE.BufferGeometry, rowOffset: number, width = W) => {
      const attr = g.getAttribute("color") as THREE.BufferAttribute;
      let i = 0;
      for (let y = 0; y < D; y++) for (let x = 0; x < width; x++) {
        const c = C(FLOORS[theme][zoneAt(x, y + rowOffset)][(x + y) % 2]);
        for (let k = 0; k < 4; k++) attr.setXYZ(i++, c.r, c.g, c.b);
      }
      attr.needsUpdate = true;
    };
    paint(fg, 0);
    if (upFloor) paint(upFloor, FLOOR2_Y);
    if (up3Floor) paint(up3Floor, FLOOR3_Y, FLOOR3_W);
    if (up4Floor) paint(up4Floor, FLOOR4_Y, FLOOR4_W);
    if (up5Floor) paint(up5Floor, FLOOR5_Y, FLOOR5_W);
  };
  // rugs
  box(4.4, 0.012, 3.2, mat("#C8643A", { r: 1 }), 2.2, 0.008, 9.8, root, { cast: false });
  box(3.8, 0.014, 2.6, mat("#E9A061", { r: 1 }), 2.2, 0.012, 9.8, root, { cast: false });
  box(5.0, 0.012, 3.6, mat("#1F6F5C", { r: 1 }), 27.3, 0.008, 12.4, root, { cast: false });
  box(4.4, 0.014, 3.0, mat("#D9C9A8", { r: 1 }), 27.3, 0.012, 12.4, root, { cast: false });

  // ---- outer walls (one group per side, so the side facing the camera can be hidden) ----------
  const plasterM = mat("#F4EFE6", { r: 0.95 });
  const glass = mat("#BFD9FF", { op: 0.22, r: 0.05, m: 0.1, ds: true });
  const frameM0 = mat("#2B3343", { r: 0.5, m: 0.3 });
  const frame = frameM0;
  const walls = { north: new THREE.Group(), west: new THREE.Group(), south: new THREE.Group(), east: new THREE.Group() };
  Object.values(walls).forEach((g) => root.add(g));
  const windowWall = (side: THREE.Group, axis: "x" | "z", at: number, from: number, to: number, windows: [number, number][], plaster = plasterM) => {
    let cur = from;
    const seg = (a: number, b: number, solid: boolean) => {
      const len = b - a, mid = (a + b) / 2;
      const B = (w: number, h: number, d: number, m: THREE.Material, y: number, cast = true) => (axis === "x" ? box(w, h, d, m, mid, y, at, side, { cast }) : box(d, h, w, m, at, y, mid, side, { cast }));
      if (solid) B(len, H_WALL, 0.2, plaster, H_WALL / 2);
      else { B(len, 0.9, 0.2, plaster, 0.45); B(len, 0.5, 0.2, plaster, H_WALL - 0.25); B(len, 1.6, 0.04, glass, 1.7, false); B(len, 0.06, 0.24, frame, 0.9); }
    };
    for (const [a, b] of windows) { if (a > cur) seg(cur, a, true); seg(a, b, false); cur = b; }
    if (cur < to) seg(cur, to, true);
  };
  windowWall(walls.north, "x", -0.1, -0.2, W + 0.2, NORTH_WINDOWS);
  windowWall(walls.west, "z", -0.1, 0, D, WEST_WINDOWS);
  const store = (side: THREE.Group, axis: "x" | "z", at: number, from: number, to: number, gaps: [number, number][], frame = frameM0) => {
    for (let a = from; a < to - 0.01; a += 1) {
      const b = Math.min(to, a + 1);
      if (gaps.some(([g0, g1]) => a >= g0 && b <= g1)) continue;
      const mid = (a + b) / 2, w = b - a;
      if (axis === "x") { box(w, 0.35, 0.2, frame, mid, 0.175, at, side); box(w, H_WALL - 0.35, 0.03, glass, mid, 0.35 + (H_WALL - 0.35) / 2, at, side, { cast: false }); box(0.06, H_WALL, 0.12, frame, a, H_WALL / 2, at, side); }
      else { box(0.2, 0.35, w, frame, at, 0.175, mid, side); box(0.03, H_WALL - 0.35, w, glass, at, 0.35 + (H_WALL - 0.35) / 2, mid, side, { cast: false }); box(0.12, H_WALL, 0.06, frame, at, H_WALL / 2, a, side); }
    }
    if (axis === "x") box(to - from, 0.25, 0.22, frame, (from + to) / 2, H_WALL - 0.12, at, side);
  };
  store(walls.south, "x", D + 0.1, -0.2, W + 0.2, [[-0.3, 1.85]]);
  store(walls.east, "z", W + 0.1, 0, D, []);
  box(1.4, 0.008, 1.2, mat("#334155"), 5.5, 0.006, D - 0.4, root, { cast: false });

  // ---- sliding glass doors (they part when someone comes near; see setDoors) -------------------------
  const doorParts: { d: Door; panels: THREE.Group[]; base: number[]; travel: number }[] = [];
  const doorPanels: THREE.Object3D[] = [];
  const panelFrame = mat("#2B3343", { r: 0.5, m: 0.4 }), handleM = mat("#CBD5E1", { r: 0.3, m: 0.8 });
  const slidingDoor = (d: Door, parent: THREE.Object3D, height: number, line: number) => {
    const glassM = new THREE.MeshStandardMaterial({ color: C(d.tint), transparent: true, opacity: 0.3, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
    const w = d.span / 2 - 0.03;
    const panels: THREE.Group[] = [], base: number[] = [];
    for (const k of [0, 1]) {
      const g = new THREE.Group();
      const along = (len: number, hh: number, th: number, m: THREE.Material, u: number, y: number, cast = true) =>
        d.axis === "x" ? box(th, hh, len, m, 0, y, u, g, { cast }) : box(len, hh, th, m, u, y, 0, g, { cast });
      along(w, height - 0.06, 0.03, glassM, 0, height / 2, false);
      along(w, 0.05, 0.05, panelFrame, 0, height - 0.025);
      along(w, 0.05, 0.05, panelFrame, 0, 0.025);
      along(0.04, height, 0.05, panelFrame, -w / 2, height / 2);
      along(0.04, height, 0.05, panelFrame, w / 2, height / 2);
      along(0.03, 0.4, 0.09, handleM, k === 0 ? w / 2 - 0.08 : -w / 2 + 0.08, 1.05);
      const c = d.i + (k === 0 ? d.span / 4 : (3 * d.span) / 4);
      if (d.axis === "x") g.position.set(line, 0, c); else g.position.set(c, 0, line);
      parent.add(g);
      panels.push(g);
      base.push(c);
      doorPanels.push(g);
    }
    doorParts.push({ d, panels, base, travel: d.span * 0.42 });
  };
  for (const d of DOORS) {
    if (d.outer) slidingDoor(d, walls.south, H_WALL - 0.3, D + 0.02);
    else slidingDoor(d, groupFor(d.cy), H_PART - 0.15, d.at);
  }
  const setDoors = (open: ReadonlyMap<string, number>) => {
    for (const { d, panels, base, travel } of doorParts) {
      const o = (open.get(d.key) ?? 0) * travel;
      panels.forEach((g, k) => {
        const u = base[k] + (k === 0 ? -o : o);
        if (d.axis === "x") g.position.z = u; else g.position.x = u;
      });
    }
  };

  // ---- ceiling (shown in walk mode only) --------------------------------------------------------
  const ceiling: THREE.Object3D[] = [];
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.4, D + 0.4), mat("#FBF8F2", { ds: true, r: 1 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(W / 2, H_WALL, D / 2);
  root.add(ceil);
  ceiling.push(ceil);
  for (let x = 2; x < W; x += 4) for (let y = 2; y < D; y += 4) ceiling.push(box(1.2, 0.03, 1.2, mat("#FFFFFF", { e: "#FFF6E5", ei: 1.4 }), x, H_WALL - 0.02, y, root, { cast: false }));

  // ---- partitions ----------------------------------------------------------------------------------
  for (const p of PARTITIONS) {
    root = groupFor(p.axis === "x" ? p.from : p.at);
    const glassM = new THREE.MeshStandardMaterial({ color: C(p.tint), transparent: true, opacity: 0.2, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
    const frameM = mat("#3A4458", { r: 0.5, m: 0.4 }), wallM = mat("#F1ECE3", { r: 0.95 });
    if (p.material === "facade") {
      // a storey-high outside wall (floor 2 onto the terrace): lavender plaster, windows, and the door's opening
      const plasterL = mat("#EEE8F6", { r: 0.95 }), glassL = mat("#BFD9FF", { op: 0.22, r: 0.05, m: 0.1, ds: true });
      const off = floorY(floorOf(p.from));
      const cuts = new Set<number>([p.from, p.to]);
      const wins = p.windows ?? TERRACE_WALL_WINDOWS;
      for (const [a, b] of wins) cuts.add(a + off).add(b + off);
      for (const d of p.doors) cuts.add(d).add(d + 1);
      const us = [...cuts].filter((u) => u >= p.from && u <= p.to).sort((x, y) => x - y);
      const [wz0, wz1] = TERRACE_WALL_WIN_Z.map((z) => (z / UP_H_2D) * H_WALL);
      const B = (h: number, d: number, m: THREE.Material, y: number, mid: number, len: number, cast = true) => box(d, h, len, m, p.at, y, mid, root, { cast });
      for (let k = 0; k < us.length - 1; k++) {
        const a = us[k], b = us[k + 1], mid = (a + b) / 2, len = b - a;
        if (len < 0.01) continue;
        if (p.doors.some((d) => a >= d && b <= d + 1)) {
          // over the door: plaster from the door's top to the ceiling, posts on both sides
          B(H_WALL - H_PART, 0.2, plasterL, H_PART + (H_WALL - H_PART) / 2, mid, len);
          B(0.15, 0.22, frameM, H_PART - 0.075, mid, len);
          continue;
        }
        const win = wins.some(([wa, wb]) => a >= wa + off - 0.001 && b <= wb + off + 0.001);
        if (!win) {
          B(H_WALL, 0.2, plasterL, H_WALL / 2, mid, len);
          continue;
        }
        B(wz0, 0.2, plasterL, wz0 / 2, mid, len);
        B(H_WALL - wz1, 0.2, plasterL, wz1 + (H_WALL - wz1) / 2, mid, len);
        B(wz1 - wz0, 0.04, glassL, (wz0 + wz1) / 2, mid, len, false);
        B(0.06, 0.24, frameM, wz0, mid, len);
      }
      continue;
    }
    for (let i = p.from; i < p.to; i++) {
      const a = i + 0.5;
      if (p.doors.includes(i)) {
        // lintel and both posts; the sliding panels are added below
        if (p.axis === "x") { box(0.1, 0.15, 1, frameM, p.at, H_PART - 0.075, a, root); box(0.1, H_PART, 0.06, frameM, p.at, H_PART / 2, i, root); box(0.1, H_PART, 0.06, frameM, p.at, H_PART / 2, i + 1, root); }
        else { box(1, 0.15, 0.1, frameM, a, H_PART - 0.075, p.at, root); box(0.06, H_PART, 0.1, frameM, i, H_PART / 2, p.at, root); box(0.06, H_PART, 0.1, frameM, i + 1, H_PART / 2, p.at, root); }
        continue;
      }
      if (p.material === "wall") { if (p.axis === "x") box(0.14, H_PART, 1, wallM, p.at, H_PART / 2, a, root); else box(1, H_PART, 0.14, wallM, a, H_PART / 2, p.at, root); continue; }
      if (p.axis === "x") { box(0.03, H_PART - 0.1, 1, glassM, p.at, H_PART / 2, a, root, { cast: false }); box(0.08, H_PART, 0.05, frameM, p.at, H_PART / 2, i, root); box(0.08, 0.06, 1, frameM, p.at, H_PART, a, root); }
      else { box(1, H_PART - 0.1, 0.03, glassM, a, H_PART / 2, p.at, root, { cast: false }); box(0.05, H_PART, 0.08, frameM, i, H_PART / 2, p.at, root); box(1, 0.06, 0.08, frameM, a, H_PART, p.at, root); }
    }
  }

  root = base;

  // ---- furniture -------------------------------------------------------------------------------------
  const wood = mat("#C9A57A", { r: 0.6 }), darkWood = mat("#6B4A33", { r: 0.5 }), leg = mat("#9AA3B2", { m: 0.6, r: 0.35 }), white = mat("#F7F7F5", { r: 0.5 });
  const SCREEN_OF: Partial<Record<EmployeeId, string>> = { theo: "chart", omar: "code", ravi: "code", viktor: "code", sofia: "chart", lukas: "chart", kenji: "canvas", pablo: "canvas", henrik: "chart", aiko: "canvas", mateo: "code", felix: "code", priya: "chart", zoe: "code", kofi: "code", bruno: "code", ada: "code", marcus: "chart", sienna: "canvas", hugo: "text", freya: "canvas", rafael: "chart", oscar: "text", camille: "text", jonas: "chart", owen: "chart", margot: "text", arjun: "chart", elif: "text", sven: "chart", beatriz: "text", dante: "canvas", hazel: "text", soren: "canvas", valentina: "canvas", kwame: "chart" };
  const screenTex = (kind: string) => canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = ({ code: "#0F172A", chart: "#064E3B", canvas: "#4C1D95" } as Record<string, string>)[kind] ?? "#1E3A8A";
    g.fillRect(0, 0, w, h);
    if (kind === "code") { const cs = ["#F472B6", "#60A5FA", "#34D399", "#FBBF24", "#A78BFA"]; for (let i = 0; i < 9; i++) { g.fillStyle = cs[i % 5]; g.fillRect(16 + (i % 3) * 14, 14 + i * 15, 60 + ((i * 37) % 120), 7); } }
    else if (kind === "chart") for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? "#34D399" : "#6EE7B7"; const bh = 30 + ((i * 53) % 90); g.fillRect(24 + i * 30, h - 20 - bh, 18, bh); }
    else if (kind === "canvas") { g.fillStyle = "#F9A8D4"; g.beginPath(); g.arc(90, 80, 40, 0, 7); g.fill(); g.fillStyle = "#FDE68A"; g.fillRect(140, 40, 70, 70); }
    else { g.fillStyle = "#F8FAFC"; for (let i = 0; i < 8; i++) g.fillRect(20, 18 + i * 16, 140 + ((i * 41) % 80), 6); }
  });
  const screens = new Map<string, THREE.MeshStandardMaterial>();
  const screenMat = (kind: string) => { let m = screens.get(kind); if (!m) { const t = screenTex(kind); m = new THREE.MeshStandardMaterial({ map: t, emissive: C("#ffffff"), emissiveMap: t, emissiveIntensity: 0.85, roughness: 0.4 }); screens.set(kind, m); } return m; };
  const monitor = (x: number, z: number, rotY: number, kind: string) => {
    const m = new THREE.Group();
    box(0.06, 0.18, 0.06, mat("#1F2937", { r: 0.4, m: 0.5 }), 0, DESK_H + 0.09, 0, m);
    box(0.6, 0.36, 0.03, mat("#111827", { r: 0.3, m: 0.4 }), 0, DESK_H + 0.36, 0, m);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), screenMat(kind));
    scr.position.set(0, DESK_H + 0.36, 0.017);
    m.add(scr);
    m.position.set(x, 0, z);
    m.rotation.y = rotY;
    root.add(m);
  };
  const chair = (x: number, z: number, rotY: number, color = "#334155") => {
    const c = new THREE.Group();
    cyl(0.03, 0.03, 0.42, mat("#1F2937", { m: 0.6, r: 0.3 }), 0, 0.23, 0, c, 8);
    if (!q.low) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(0.3, 0.03, 0.04, mat("#1F2937", { m: 0.6, r: 0.3 }), Math.cos(a) * 0.14, 0.03, Math.sin(a) * 0.14, c, { ry: -a }); }
    box(0.5, 0.08, 0.48, mat(color, { r: 0.7 }), 0, 0.47, 0, c);
    box(0.48, 0.55, 0.07, mat(color, { r: 0.7 }), 0, 0.8, -0.23, c);
    c.position.set(x, 0, z);
    c.rotation.y = rotY;
    root.add(c);
  };
  const plant = (parent: THREE.Object3D, x: number, z: number, big = false) => {
    const p = new THREE.Group();
    cyl(big ? 0.26 : 0.18, big ? 0.2 : 0.14, big ? 0.5 : 0.34, mat("#E8E1D5", { r: 0.9 }), 0, big ? 0.25 : 0.17, 0, p);
    const leaf = mat(big ? "#2F8F4E" : "#3FA35B", { r: 0.8 });
    const n = q.low ? 3 : big ? 7 : 5;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ball(big ? 0.28 : 0.18, leaf, Math.cos(a) * (big ? 0.22 : 0.12), (big ? 1.0 : 0.55) + (i % 2) * 0.15, Math.sin(a) * (big ? 0.22 : 0.12), p, 1, 1.2, 1); }
    ball(big ? 0.3 : 0.2, leaf, 0, big ? 1.35 : 0.72, 0, p);
    p.position.set(x, 0, z);
    parent.add(p);
  };
  let cabinetAtTrophy: THREE.Object3D | null = null;
  for (const f of FURNITURE) {
    root = groupFor(f.y);
    const cx = f.x + f.w / 2, cz = f.y + f.d / 2;
    const style = f.owner ? PERSONAS[f.owner]?.desk : undefined;
    switch (f.kind) {
      case "desk": {
        box(f.w - (f.joined ? 0 : 0.04), 0.05, f.d - 0.04, style?.top ? mat(style.top, { r: 0.55 }) : f.joined ? wood : white, cx, DESK_H, cz, root);
        if (!f.joined || joinedEnd(f)) for (const [lx, lz] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) box(0.05, DESK_H, 0.05, leg, cx + lx * f.w, DESK_H / 2, cz + lz * f.d, root);
        const far = ({ "+y": [0, -0.28, 0], "-y": [0, 0.28, Math.PI], "-x": [0.28, 0, -Math.PI / 2], "+x": [-0.28, 0, Math.PI / 2] } as Record<string, number[]>)[f.seatSide ?? "+y"];
        const kind = (f.owner && SCREEN_OF[f.owner]) || "text";
        if (f.owner) {
          if ((style?.monitors ?? 1) >= 2 && (f.seatSide === "+y" || f.seatSide === "-y")) { monitor(cx - 0.22, cz + far[1], far[2], kind); monitor(cx + 0.22, cz + far[1], far[2], kind); }
          else monitor(cx + far[0], cz + far[1], far[2], kind);
          const side = f.seatSide === "-x" || f.seatSide === "+x";
          box(side ? 0.14 : 0.42, 0.02, side ? 0.42 : 0.14, mat("#E5E7EB"), cx - far[0] * 0.3, DESK_H + 0.035, cz - far[1] * 0.3, root);
        }
        break;
      }
      case "bossDesk":
        box(f.w, 0.06, f.d + 0.2, darkWood, cx, DESK_H + 0.02, cz, root);
        box(f.w - 0.1, DESK_H, 0.06, darkWood, cx, DESK_H / 2, cz - 0.5, root);
        box(0.06, DESK_H, f.d + 0.1, darkWood, f.x + 0.05, DESK_H / 2, cz, root);
        box(0.06, DESK_H, f.d + 0.1, darkWood, f.x + f.w - 0.05, DESK_H / 2, cz, root);
        monitor(cx - 0.3, cz - 0.3, 0, "text");
        break;
      case "meetingTable":
        box(f.w, 0.06, f.d, mat("#E6DCCB", { r: 0.45 }), cx, DESK_H, cz, root);
        box(0.12, DESK_H, f.d * 0.6, leg, f.x + 0.4, DESK_H / 2, cz, root);
        box(0.12, DESK_H, f.d * 0.6, leg, f.x + f.w - 0.4, DESK_H / 2, cz, root);
        break;
      case "sofa": {
        const blue = mat(f.y >= FLOOR5_Y ? "#9A4A2E" : f.y >= FLOOR4_Y ? "#3E5687" : f.y >= FLOOR3_Y ? "#B9A7F0" : "#3559D8", { r: 0.85 });
        const open = f.arms === "left";
        // turned round ("-y"): mirrored front to back, the back on the south side
        const s = f.faces === "-y" ? -1 : 1;
        box(f.w, 0.42, f.d * 0.9, blue, cx, 0.21, cz + 0.05 * s, root);
        box(f.w, 0.5, 0.22, blue, cx, 0.6, s > 0 ? f.y + 0.12 : f.y + f.d - 0.12, root);
        box(0.22, 0.6, f.d * 0.9, blue, f.x + 0.11, 0.3, cz + 0.05 * s, root);
        if (!open) box(0.22, 0.6, f.d * 0.9, blue, f.x + f.w - 0.11, 0.3, cz + 0.05 * s, root);
        for (let i = 0; i < f.w; i++) box(0.9, 0.12, 0.6, mat(f.y >= FLOOR5_Y ? "#B8603F" : f.y >= FLOOR3_Y ? "#D8CCFA" : "#4A6CF0", { r: 0.9 }), f.x + i + 0.5, 0.48, cz + 0.12 * s, root);
        break;
      }
      case "sofaCorner": {
        const blue = mat("#3559D8", { r: 0.85 });
        box(1, 0.42, 0.9, blue, cx, 0.21, cz + 0.05, root);
        box(1, 0.5, 0.22, blue, cx, 0.6, f.y + 0.12, root);
        box(0.22, 0.5, 1, blue, f.x + 0.89, 0.6, cz, root);
        box(0.6, 0.12, 0.6, mat("#4A6CF0", { r: 0.9 }), cx - 0.1, 0.48, cz + 0.1, root);
        break;
      }
      case "sofaSide": {
        const blue = mat("#3559D8", { r: 0.85 });
        box(0.9, 0.42, f.d, blue, cx - 0.05, 0.21, cz, root);
        box(0.22, 0.5, f.d, blue, f.x + 0.89, 0.6, cz, root);
        box(0.9, 0.6, 0.22, blue, cx - 0.05, 0.3, f.y + f.d - 0.11, root);
        for (let i = 0; i < f.d; i++) box(0.6, 0.12, 0.9, mat("#4A6CF0", { r: 0.9 }), cx - 0.12, 0.48, f.y + i + 0.5, root);
        break;
      }
      case "coffeeTable": box(f.w - 0.2, 0.05, f.d - 0.3, wood, cx, 0.4, cz, root); box(f.w - 0.4, 0.4, 0.06, wood, cx, 0.2, cz, root); break;
      case "coffeeBar":
        box(f.w, 1.0, f.d, mat("#F2F2F0", { r: 0.5 }), cx, 0.5, cz, root);
        box(f.w + 0.06, 0.05, f.d + 0.06, mat("#2B2B2B", { r: 0.3 }), cx, 1.02, cz, root);
        for (let i = 0; i < 3; i++) cyl(0.045, 0.04, 0.1, mat(["#FFFFFF", "#F59E0B", "#2F5BEA"][i]), cx + 0.25 + i * 0.12, 1.1, cz, root, 10);
        break;
      case "reception":
        box(f.w + 0.4, 1.05, 0.5, mat("#2F5BEA", { r: 0.5 }), cx, 0.525, f.y + 0.75, root);
        box(f.w + 0.5, 0.05, 0.6, white, cx, 1.07, f.y + 0.75, root);
        monitor(cx, f.y + 0.6, Math.PI, "text");
        break;
      case "cabinet": {
        const cab = box(0.7, 1.2, 0.55, mat("#CBD2DC", { m: 0.3, r: 0.5 }), cx, 0.6, cz, root);
        box(0.18, 0.18, 0.18, mat("#FFB020"), cx, 1.29, cz, root);
        cab.userData.hotspot = "files";
        hotspots.push(cab);
        if (f.x === 23 && f.y === 14) cabinetAtTrophy = cab;
        break;
      }
      case "printer": box(0.6, 0.8, 0.5, mat("#E5E7EB", { r: 0.5 }), cx, 0.4, cz, root); break;
      case "podcastBooth": {
        const soft = f.y >= FLOOR3_Y; // floor 3's booth is lavender, with peach foam
        const wall = mat(soft ? "#C4B5FD" : "#334155", { r: 0.95 }), foam = mat(soft ? "#FBCFB8" : "#526174", { r: 1 });
        box(f.w - 0.1, 0.04, f.d - 0.1, mat(soft ? "#DCD3EA" : "#1E293B", { r: 0.9 }), cx, 0.02, cz, root);
        box(f.w - 0.1, 1.85, 0.12, wall, cx, 0.95, f.y + 0.11, root);
        box(0.12, 1.85, f.d - 0.1, wall, f.x + 0.11, 0.95, cz, root);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { box(0.3, 0.3, 0.04, foam, f.x + 0.4 + i * 0.42, 0.5 + j * 0.45, f.y + 0.19, root); box(0.04, 0.3, 0.3, foam, f.x + 0.19, 0.5 + j * 0.45, f.y + 0.4 + i * 0.42, root); }
        box(0.5, 0.16, 0.04, new THREE.MeshStandardMaterial({ color: "#EF4444", emissive: "#EF4444", emissiveIntensity: 0.9 }), cx, 1.98, f.y + 0.2, root);
        box(1.1, 0.06, 0.7, wood, cx + 0.1, 0.62, cz, root);
        box(0.06, 0.6, 0.5, wood, f.x + 0.6, 0.3, cz, root);
        box(0.06, 0.6, 0.5, wood, f.x + 1.6, 0.3, cz, root);
        for (const mx of [0.8, 1.4]) { cyl(0.012, 0.012, 0.3, mat("#111827"), f.x + mx, 0.8, cz - 0.1, root, 8); cyl(0.05, 0.05, 0.16, mat("#1F2937", { r: 0.4 }), f.x + mx, 1.02, cz - 0.1, root, 12); }
        break;
      }
      case "greenScreen": {
        const pole = mat("#94A3B8", { m: 0.5, r: 0.4 });
        box(0.05, 2.3, 0.05, pole, f.x + 0.1, 1.15, f.y + 0.1, root);
        box(0.05, 2.3, 0.05, pole, f.x + 0.1, 1.15, f.y + f.d - 0.1, root);
        box(0.04, 2.1, f.d - 0.2, mat("#22C55E", { r: 0.9 }), f.x + 0.14, 1.12, cz, root);
        box(0.08, 0.06, f.d - 0.1, mat("#1F2937"), f.x + 0.1, 2.27, cz, root);
        const rz = f.y + f.d * 0.55;
        box(0.03, 1.6, 0.03, pole, f.x + 0.75, 0.8, rz, root);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 10, 32), new THREE.MeshStandardMaterial({ color: "#FFF7E0", emissive: "#FFF1C2", emissiveIntensity: 1.2 }));
        ring.position.set(f.x + 0.75, 1.8, rz);
        ring.rotation.y = Math.PI / 2;
        root.add(ring);
        break;
      }
      case "plant": plant(root, cx, cz, false); break;
      case "bigPlant": plant(root, cx, cz, true); break;
      case "beanbag": ball(0.38, mat(f.y >= FLOOR3_Y ? F3_BEANBAGS[(f.x + f.y) % 4] : f.x < 27 ? "#14B8A6" : "#F59E0B", { r: 0.95 }), cx, 0.22, cz, root, 1, 0.6, 1); break;
      case "podDesk": {
        // a round pastel pod: pedestal, round top, one monitor facing the seat
        const top = mat(style?.top ?? "#E9E3FA", { r: 0.5 });
        cyl(0.48, 0.48, 0.05, top, cx, DESK_H, cz, root, 28);
        cyl(0.12, 0.2, DESK_H, mat("#E5E7EB", { r: 0.4, m: 0.2 }), cx, DESK_H / 2, cz, root, 14);
        monitor(cx, cz - 0.18, 0, (f.owner && SCREEN_OF[f.owner]) || "code");
        box(0.4, 0.02, 0.13, mat("#F8FAFC"), cx, DESK_H + 0.035, cz + 0.16, root);
        break;
      }
      case "micTable": {
        // the hosts' table: a walnut top, a felt mat, a mic on an arm at each end turned to its host, headphones, a mug
        const walnut = mat("#6B3F2A", { r: 0.5 }), black = mat("#1F2937", { r: 0.45, m: 0.3 });
        box(f.w - 0.12, 0.06, f.d - 0.2, walnut, cx, DESK_H, cz, root);
        for (const k of [-1, 1]) box(0.08, DESK_H, f.d * 0.5, leg, cx + k * (f.w / 2 - 0.3), DESK_H / 2, cz, root);
        box(f.w - 1, 0.01, f.d - 0.56, mat("#3F2A22", { r: 1 }), cx, DESK_H + 0.035, cz, root, { cast: false });
        for (const k of [-1, 1]) {
          const mx = cx + k * (f.w / 2 - 0.32);
          cyl(0.06, 0.07, 0.03, black, mx, DESK_H + 0.045, cz, root, 12);
          cyl(0.012, 0.012, 0.26, black, mx, DESK_H + 0.19, cz, root, 6);
          const mic = cyl(0.045, 0.045, 0.17, mat("#4B5563", { r: 0.35, m: 0.5 }), mx + k * 0.06, DESK_H + 0.36, cz, root, 12);
          mic.rotation.z = k * 0.5;
        }
        box(0.12, 0.05, 0.14, mat("#DC2626", { r: 0.5 }), cx - 0.12, DESK_H + 0.06, cz - 0.03, root);
        box(0.12, 0.05, 0.14, mat("#DC2626", { r: 0.5 }), cx + 0.12, DESK_H + 0.06, cz - 0.03, root);
        cyl(0.045, 0.04, 0.1, mat("#FFF7ED"), cx + 0.3, DESK_H + 0.08, cz + 0.15, root, 10);
        break;
      }
      case "ringLight": {
        const pole = mat("#CBD5E1", { m: 0.5, r: 0.4 });
        cyl(0.16, 0.18, 0.03, pole, cx, 0.015, cz, root, 12);
        cyl(0.015, 0.015, 1.55, pole, cx, 0.8, cz, root, 8);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 10, 32), new THREE.MeshStandardMaterial({ color: "#FFF7E0", emissive: "#FFF1C2", emissiveIntensity: 1.2 }));
        ring.position.set(cx, 1.65, cz);
        root.add(ring);
        break;
      }
      case "bobaBar": {
        box(f.w, 1.0, f.d - 0.1, mat("#FBD9C6", { r: 0.6 }), cx, 0.5, cz, root);
        box(f.w + 0.06, 0.05, f.d, mat("#FFFFFF", { r: 0.3 }), cx, 1.02, cz, root);
        for (let i = 0; i < 4; i++) {
          cyl(0.05, 0.045, 0.16, mat(["#C4B5FD", "#A7F3D0", "#FDE68A", "#FBCFB8"][i], { r: 0.4 }), f.x + 0.35 + i * 0.42, 1.13, cz, root, 10);
          cyl(0.006, 0.006, 0.14, mat("#F472B6"), f.x + 0.37 + i * 0.42, 1.25, cz, root, 6);
        }
        break;
      }
      case "swingChair": {
        // a hanging egg chair: a ceiling rope and a rattan shell, open to the front, with a pastel cushion
        cyl(0.012, 0.012, H_WALL - 1.45, mat("#B08A5A"), cx, 1.45 + (H_WALL - 1.45) / 2, cz, root, 6);
        const rattan = new THREE.MeshStandardMaterial({ color: "#D9B98C", roughness: 0.9, side: THREE.DoubleSide });
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.46, 22, 16, Math.PI * 0.85, Math.PI * 1.3), rattan);
        shell.scale.set(1, 1.3, 1);
        shell.position.set(cx, 0.85, cz);
        shell.castShadow = SHADOWS;
        root.add(shell);
        ball(0.36, mat(f.x % 2 ? "#C4B5FD" : "#FBCFB8", { r: 1 }), cx, 0.55, cz, root, 1, 0.38, 1);
        ball(0.2, mat("#FFF7EC", { r: 1 }), cx, 0.78, cz - 0.22, root, 1.3, 0.9, 0.6);
        break;
      }
      case "mushroomLamp": {
        cyl(0.05, 0.08, 0.9, mat("#FFF7EC", { r: 0.6 }), cx, 0.45, cz, root, 12);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat("#FBCFB8", { e: "#FDE2D3", ei: 0.6, r: 0.6 }));
        cap.position.set(cx, 0.9, cz);
        root.add(cap);
        if (!q.low) { const l = new THREE.PointLight("#FFD9C7", 0.9, 3.5, 2); l.position.set(cx, 0.8, cz); root.add(l); }
        break;
      }
      case "vinylStand": {
        box(f.w - 0.1, 0.7, f.d - 0.3, mat("#E9D5B5", { r: 0.6 }), cx, 0.35, cz, root);
        const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 24), mat("#111827", { r: 0.3 }));
        deck.position.set(cx - 0.35, 0.72, cz);
        root.add(deck);
        cyl(0.05, 0.05, 0.025, mat("#F472B6"), cx - 0.35, 0.735, cz, root, 12);
        for (let i = 0; i < 6; i++) box(0.03, 0.3, 0.3, mat(["#C4B5FD", "#FDE68A", "#A7F3D0", "#FBCFB8", "#BAE6FD", "#1F2937"][i]), cx + 0.15 + i * 0.07, 0.85, cz, root);
        break;
      }
      case "consoleTable": {
        box(f.w - 0.2, 0.45, f.d - 0.45, mat("#F7F3FC", { r: 0.5 }), cx, 0.225, f.y + 0.3, root);
        box(0.4, 0.07, 0.25, mat("#F8FAFC", { r: 0.3 }), cx - 0.4, 0.49, f.y + 0.3, root);
        box(0.12, 0.04, 0.08, mat("#C4B5FD"), cx + 0.3, 0.47, f.y + 0.35, root);
        box(0.12, 0.04, 0.08, mat("#A7F3D0"), cx + 0.5, 0.47, f.y + 0.35, root);
        break;
      }
      case "arcade": {
        box(0.75, 1.75, 0.7, mat("#C4B5FD", { r: 0.6 }), cx, 0.875, f.y + 0.4, root);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.42), mat("#1E1B33", { e: "#A7F3D0", ei: 0.35 }));
        scr.position.set(cx, 1.3, f.y + 0.76);
        root.add(scr);
        box(0.7, 0.08, 0.25, mat("#FBCFB8"), cx, 0.95, f.y + 0.82, root);
        box(0.76, 0.18, 0.72, mat("#F472B6", { e: "#F9A8D4", ei: 0.5 }), cx, 1.66, f.y + 0.4, root);
        break;
      }
    }
  }
  root = base;
  const facingRot: Record<string, number> = { "+y": Math.PI, "-y": 0, "+x": -Math.PI / 2, "-x": Math.PI / 2 };
  for (const [id, s] of Object.entries(HOME_SEATS)) {
    if (id === "jason" || id === "rosa") continue;
    root = groupFor(s.y);
    chair(s.x + 0.5, s.y + 0.5, facingRot[s.facing] + Math.PI);
  }
  for (const s of SPARE_CHAIRS) {
    root = groupFor(s.y);
    chair(s.x + 0.5, s.y + 0.5, facingRot[s.facing] + Math.PI, "#C4B5FD");
  }
  root = base;
  chair(21.5, 13.4, 0, "#1F2937");
  chair(1.5, 12.4, Math.PI);
  for (const s of MEETING_SEATS.slice(0, 10)) chair(s.x + 0.5, s.y + 0.5, facingRot[s.facing] + Math.PI, "#475569");

  // the task board on the back wall (opens the board) and the meeting room TV
  const board = canvasTex(1024, 512, (c, w, h) => { c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, w, h); ([["TO DO", "#2F5BEA"], ["IN PROGRESS", "#F59E0B"], ["DONE", "#16A34A"]] as const).forEach(([t, col], i) => { c.fillStyle = col; c.font = "700 36px Inter, sans-serif"; c.fillText(t, 30 + i * 340, 60); for (let k = 0; k < 3 - (i % 2); k++) { c.fillStyle = ["#FEF3C7", "#DBEAFE", "#DCFCE7", "#FCE7F3"][(i + k) % 4]; c.fillRect(30 + i * 340, 100 + k * 120, 280, 95); } }); });
  const boardM = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), new THREE.MeshStandardMaterial({ map: board, roughness: 0.5 }));
  boardM.position.set(20.5, 1.7, 0.03);
  boardM.userData.hotspot = "board";
  root.add(boardM);
  hotspots.push(boardM);
  box(3.3, 1.7, 0.03, mat("#9AA3B2", { m: 0.5 }), 20.5, 1.7, 0.0, root);
  // the meeting room TV: its own canvas, so it can show your office's logo and name
  const tvCanvas = document.createElement("canvas");
  tvCanvas.width = 760; tvCanvas.height = 420;
  const tvT = new THREE.CanvasTexture(tvCanvas);
  tvT.colorSpace = THREE.SRGBColorSpace;
  const drawTv = (name: string, logo: HTMLImageElement | null) => {
    const c = tvCanvas.getContext("2d")!;
    if (name || logo) drawOfficeScreen(c, tvCanvas.width, tvCanvas.height, name, logo);
    else {
      const g = c.createLinearGradient(0, 0, 0, tvCanvas.height);
      g.addColorStop(0, "#2F5BEA");
      g.addColorStop(1, "#1E3FAE");
      c.fillStyle = g;
      c.fillRect(0, 0, tvCanvas.width, tvCanvas.height);
    }
    tvT.needsUpdate = true;
  };
  drawTv("", null);
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.05), new THREE.MeshStandardMaterial({ map: tvT, emissive: C("#ffffff"), emissiveMap: tvT, emissiveIntensity: 0.8 }));
  tv.position.set(3.5, 1.7, 0.03);
  root.add(tv);
  box(2.0, 1.15, 0.04, mat("#111827"), 3.5, 1.7, 0.0, root);

  // ---- floor 2: slab, floors, walls, terrace railing, lift and the Launch Studio screen --------------
  {
    const Y = FLOOR2_Y;
    box(W + 0.4, 0.24, D + 0.4, mat("#D8CDBB", { r: 0.9 }), W / 2, -0.12, Y + D / 2, up);
    const up_pos: number[] = [], up_col: number[] = [], up_idx: number[] = [];
    for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
      const c = C(ZONE[zoneAt(x, y + Y)][(x + y) % 2]);
      const i = up_pos.length / 3;
      up_pos.push(x, 0.005, y + Y, x + 1, 0.005, y + Y, x + 1, 0.005, y + Y + 1, x, 0.005, y + Y + 1);
      for (let k = 0; k < 4; k++) up_col.push(c.r, c.g, c.b);
      up_idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
    const ug = new THREE.BufferGeometry();
    upFloor = ug;
    ug.setAttribute("position", new THREE.Float32BufferAttribute(up_pos, 3));
    ug.setAttribute("color", new THREE.Float32BufferAttribute(up_col, 3));
    ug.setIndex(up_idx);
    ug.computeVertexNormals();
    const uf = new THREE.Mesh(ug, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    uf.receiveShadow = q.shadows;
    up.add(uf);
    upKeep.push(uf);
    // rugs
    box(3.8, 0.012, 3.0, mat("#C2693A", { r: 1 }), 16.5, 0.012, Y + 1.6, up, { cast: false });
    box(4.6, 0.012, 3.9, mat("#2F6F62", { r: 1 }), 35.4, 0.012, Y + 2.25, up, { cast: false });
    // walls: north (the interior only; the terrace has a railing) and west, with the lift's wall
    windowWall(up as unknown as THREE.Group, "x", Y - 0.1, -0.2, TERRACE_X, UP_NORTH_WINDOWS);
    windowWall(up as unknown as THREE.Group, "z", -0.1, Y, Y + D, UP_WEST_WINDOWS.map(([a, b]) => [a + Y, b + Y] as [number, number]));
    // the interior's front is glass, like floor 1's
    store(up as unknown as THREE.Group, "x", Y + D + 0.1, -0.2, TERRACE_X, []);
    // the terrace railing
    const rail = mat("#475569", { m: 0.5, r: 0.4 }), railGlass = mat("#BFE3FF", { op: 0.25, r: 0.05, ds: true });
    const railX = (x0: number, x1: number, z: number) => { box(x1 - x0, 0.06, 0.06, rail, (x0 + x1) / 2, 1.05, z, up); box(x1 - x0, 0.9, 0.02, railGlass, (x0 + x1) / 2, 0.55, z, up, { cast: false }); for (let x = x0; x <= x1 + 0.01; x += 1) box(0.06, 1.05, 0.06, rail, x, 0.52, z, up); };
    const railZ = (z0: number, z1: number, x: number) => { box(0.06, 0.06, z1 - z0, rail, x, 1.05, (z0 + z1) / 2, up); box(0.02, 0.9, z1 - z0, railGlass, x, 0.55, (z0 + z1) / 2, up, { cast: false }); for (let z = z0; z <= z1 + 0.01; z += 1) box(0.06, 1.05, 0.06, rail, x, 0.52, z, up); };
    railX(TERRACE_X, W, Y - 0.05);
    railX(TERRACE_X, W, Y + D + 0.05);
    railZ(Y, Y + D, W + 0.05);
    // the ceiling (walk mode)
    const uc = new THREE.Mesh(new THREE.PlaneGeometry(TERRACE_X + 0.2, D + 0.2), mat("#FBF8F2", { ds: true, r: 1 }));
    uc.rotation.x = Math.PI / 2;
    uc.position.set(TERRACE_X / 2, H_WALL, Y + D / 2);
    up.add(uc);
    ceiling.push(uc);
  }
  // ---- floor 3: slab, pastel floors, rugs, walls, glass front, screens, mirror and polaroids ------------
  /** floor 3's glass front (south) and side (east): hidden in the overview when they face the camera */
  const walls3 = { south: new THREE.Group(), east: new THREE.Group() };
  let drawTv3: (st: ArenaState | null, t: number) => void = () => {};
  let drawQueue3: (st: ArenaState | null, t: number) => void = () => {};
  const drawArena = (() => {
    const Y = FLOOR3_Y, FW = FLOOR3_W;
    box(FW + 0.4, 0.24, D + 0.4, mat("#DCD3EA", { r: 0.9 }), FW / 2, -0.12, Y + D / 2, up3);
    const p3: number[] = [], c3: number[] = [], i3: number[] = [];
    for (let y = 0; y < D; y++) for (let x = 0; x < FW; x++) {
      const c = C(ZONE[zoneAt(x, y + Y)][(x + y) % 2]);
      const i = p3.length / 3;
      p3.push(x, 0.005, y + Y, x + 1, 0.005, y + Y, x + 1, 0.005, y + Y + 1, x, 0.005, y + Y + 1);
      for (let k = 0; k < 4; k++) c3.push(c.r, c.g, c.b);
      i3.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
    const g3 = new THREE.BufferGeometry();
    up3Floor = g3;
    g3.setAttribute("position", new THREE.Float32BufferAttribute(p3, 3));
    g3.setAttribute("color", new THREE.Float32BufferAttribute(c3, 3));
    g3.setIndex(i3);
    g3.computeVertexNormals();
    const f3 = new THREE.Mesh(g3, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    f3.receiveShadow = q.shadows;
    up3.add(f3);
    up3Keep.push(f3);
    // The Loft's checkerboard rug, and the vinyl, gaming and creator rugs
    const lav = mat("#DCCFFB", { r: 1 }), cream = mat("#FFF7EC", { r: 1 });
    box(8.04, 0.01, 5.24, mat("#B9A7F0", { r: 1 }), 10.2 + 3.9, 0.01, Y + 10.3 + 2.5, up3, { cast: false });
    for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) box(0.65, 0.012, 0.625, (i + j) % 2 ? cream : lav, 10.2 + i * 0.65 + 0.325, 0.014, Y + 10.3 + j * 0.625 + 0.3125, up3, { cast: false });
    box(5.6, 0.012, 4.4, mat("#FFF1C2", { r: 1 }), 27.3, 0.012, Y + 10.6, up3, { cast: false });
    box(4.2, 0.012, 2.4, mat("#BFEBD8", { r: 1 }), 26.5, 0.012, Y + 3.6, up3, { cast: false });
    box(3.4, 0.012, 2.2, mat("#FBD9C6", { r: 1 }), 4.1, 0.012, Y + 4.4, up3, { cast: false });
    // walls: lavender plaster, north and west, with windows; the front is glass
    const lavWall = mat("#F3EEFA", { r: 0.95 });
    windowWall(up3 as unknown as THREE.Group, "x", Y - 0.1, -0.2, FW + 0.2, F3_NORTH_WINDOWS, lavWall);
    windowWall(up3 as unknown as THREE.Group, "z", -0.1, Y, Y + D, F3_WEST_WINDOWS.map(([a, b]) => [a + Y, b + Y] as [number, number]), lavWall);
    const chrome = mat("#B8BCD0", { m: 0.6, r: 0.3 });
    up3.add(walls3.south, walls3.east);
    store(walls3.south, "x", Y + D + 0.1, -0.2, FW + 0.2, [], chrome);
    // pastel paint along the bottom of the back walls, room by room
    for (const [a, b, col] of [[0, 8, "#FBD9C6"], [8, 23, "#E4DBFB"], [23, FW, "#CDEFE0"]] as const) box(b - a, 0.55, 0.02, mat(col, { r: 0.9 }), (a + b) / 2, 0.38, Y + 0.01, up3, { cast: false });
    for (const [a, b, col] of [[0, 6, "#FBD9C6"], [6, D, "#FBEFC4"]] as const) box(0.02, 0.55, b - a, mat(col, { r: 0.9 }), 0.01, 0.38, Y + (a + b) / 2, up3, { cast: false });
    // the ceiling (walk mode)
    const uc = new THREE.Mesh(new THREE.PlaneGeometry(FW + 0.2, D + 0.2), mat("#FBF8FF", { ds: true, r: 1 }));
    uc.rotation.x = Math.PI / 2;
    uc.position.set(FW / 2, H_WALL, Y + D / 2);
    up3.add(uc);
    ceiling.push(uc);
    // the wavy mirror and the polaroid wall on the west wall
    const mirror = canvasTex(160, 320, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.beginPath();
      for (let k = 0; k <= 20; k++) c.lineTo(14 + 8 * Math.sin(k * 1.1), (h * k) / 20);
      for (let k = 20; k >= 0; k--) c.lineTo(w - 14 + 8 * Math.sin(k * 1.1 + 1.6), (h * k) / 20);
      c.closePath();
      c.fillStyle = "#C4B5FD";
      c.fill();
      c.save();
      c.scale(0.86, 0.93);
      c.translate(w * 0.08, h * 0.035);
      c.fillStyle = "#E8EEF6";
      c.fill();
      c.restore();
      c.fillStyle = "rgba(255,255,255,0.7)";
      c.fillRect(40, 60, 14, 160);
    });
    const mirrorM = new THREE.Mesh(new THREE.PlaneGeometry(WAVY_MIRROR.y1 - WAVY_MIRROR.y0, 2.0), new THREE.MeshStandardMaterial({ map: mirror, transparent: true, roughness: 0.15, metalness: 0.3 }));
    mirrorM.position.set(0.03, 1.4, Y + (WAVY_MIRROR.y0 + WAVY_MIRROR.y1) / 2);
    mirrorM.rotation.y = Math.PI / 2;
    up3.add(mirrorM);
    const pol = canvasTex(360, 260, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      const ph = ["#FBCFB8", "#C4B5FD", "#A7F3D0", "#FDE68A", "#BAE6FD", "#F9A8D4"];
      c.strokeStyle = "rgba(124,107,196,0.6)"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 8); c.lineTo(w, 8); c.stroke();
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = 8 + i * 88, y = 18 + j * 80 + ((i + j) % 2) * 6; c.fillStyle = "#FFFFFF"; c.fillRect(x, y, 76, 70); c.fillStyle = ph[(i * 3 + j) % 6]; c.fillRect(x + 6, y + 6, 64, 46); }
    });
    const polM = new THREE.Mesh(new THREE.PlaneGeometry(POLAROIDS.y1 - POLAROIDS.y0, 1.3), new THREE.MeshStandardMaterial({ map: pol, transparent: true, roughness: 0.6 }));
    polM.position.set(0.03, 1.75, Y + (POLAROIDS.y0 + POLAROIDS.y1) / 2);
    polM.rotation.y = Math.PI / 2;
    up3.add(polM);
    // Support Desk's queue screen on the back wall
    {
      const QS = SUPPORT_SCREEN;
      const qc = document.createElement("canvas");
      qc.width = 680; qc.height = Math.round((680 * (QS.z1 - QS.z0) * 40) / ((QS.x1 - QS.x0) * 32));
      const qt = new THREE.CanvasTexture(qc);
      qt.colorSpace = THREE.SRGBColorSpace;
      const qh = (QS.z1 - QS.z0) * 1.2;
      const qm = new THREE.Mesh(new THREE.PlaneGeometry(QS.x1 - QS.x0, qh), new THREE.MeshBasicMaterial({ map: qt, toneMapped: false }));
      qm.position.set((QS.x0 + QS.x1) / 2, QS.z0 * 1.2 + qh / 2, Y + 0.04);
      up3.add(qm);
      up3Keep.push(qm);
      const qk = qc.width / ((QS.x1 - QS.x0) * 32);
      drawQueue3 = (st: ArenaState | null, t: number) => {
        const c = qc.getContext("2d")!;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, qc.width, qc.height);
        c.setTransform(qk, 0, 0, qk, 0, 0);
        drawArenaScreen(c, qc.width / qk, qc.height / qk, st, t, "SUPPORT QUEUE", "all caught up");
        qt.needsUpdate = true;
      };
      drawQueue3(null, 0);
    }
    // the Gaming nook TV
    const GT = GAME_TV;
    const tvC = document.createElement("canvas");
    tvC.width = 680; tvC.height = Math.round((680 * (GT.z1 - GT.z0) * 40) / ((GT.x1 - GT.x0) * 32));
    const gtv = new THREE.CanvasTexture(tvC);
    gtv.colorSpace = THREE.SRGBColorSpace;
    const gh = (GT.z1 - GT.z0) * 1.2;
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(GT.x1 - GT.x0, gh), new THREE.MeshBasicMaterial({ map: gtv, toneMapped: false }));
    gm.position.set((GT.x0 + GT.x1) / 2, GT.z0 * 1.2 + gh / 2 + 0.3, Y + 0.05);
    up3.add(gm);
    up3Keep.push(gm);
    const tk = tvC.width / ((GT.x1 - GT.x0) * 32);
    drawTv3 = (st: ArenaState | null, t: number) => {
      const c = tvC.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, tvC.width, tvC.height);
      c.setTransform(tk, 0, 0, tk, 0, 0);
      drawGameTv(c, tvC.width / tk, tvC.height / tk, t, st);
      gtv.needsUpdate = true;
    };
    drawTv3(null, 0.6);
    // the Agent Studio test arena screen, redrawn while an agent is built
    const AS = AGENT_SCREEN;
    const ac = document.createElement("canvas");
    ac.width = 960; ac.height = Math.round((960 * (AS.z1 - AS.z0) * 40) / ((AS.x1 - AS.x0) * 32));
    const at = new THREE.CanvasTexture(ac);
    at.colorSpace = THREE.SRGBColorSpace;
    const ah = (AS.z1 - AS.z0) * 1.2;
    const am = new THREE.Mesh(new THREE.PlaneGeometry(AS.x1 - AS.x0, ah), new THREE.MeshBasicMaterial({ map: at, toneMapped: false }));
    am.position.set((AS.x0 + AS.x1) / 2, AS.z0 * 1.2 + ah / 2, Y + 0.04);
    up3.add(am);
    up3Keep.push(am);
    const k = ac.width / ((AS.x1 - AS.x0) * 32);
    return (st: ArenaState | null, t: number) => {
      const c = ac.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, ac.width, ac.height);
      c.setTransform(k, 0, 0, k, 0, 0);
      drawArenaScreen(c, ac.width / k, ac.height / k, st, t);
      at.needsUpdate = true;
    };
  })();
  drawArena(null, 0);

  // ---- floor 4: slab, floors, rugs, walls, glass front, and the Finance, People and Legal Desk screens ----------
  const walls4 = { south: new THREE.Group(), east: new THREE.Group() };
  let drawPeople3: (st: PeopleScreenState | null, t: number) => void = () => {};
  let drawLegal3: (st: LegalScreenState | null, t: number) => void = () => {};
  const drawFinance = (() => {
    const Y = FLOOR4_Y, FW = FLOOR4_W;
    box(FW + 0.4, 0.24, D + 0.4, mat("#D3DBE7", { r: 0.9 }), FW / 2, -0.12, Y + D / 2, up4);
    const p4: number[] = [], c4: number[] = [], i4: number[] = [];
    for (let y = 0; y < D; y++) for (let x = 0; x < FW; x++) {
      const c = C(ZONE[zoneAt(x, y + Y)][(x + y) % 2]);
      const i = p4.length / 3;
      p4.push(x, 0.005, y + Y, x + 1, 0.005, y + Y, x + 1, 0.005, y + Y + 1, x, 0.005, y + Y + 1);
      for (let k = 0; k < 4; k++) c4.push(c.r, c.g, c.b);
      i4.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
    const g4 = new THREE.BufferGeometry();
    up4Floor = g4;
    g4.setAttribute("position", new THREE.Float32BufferAttribute(p4, 3));
    g4.setAttribute("color", new THREE.Float32BufferAttribute(c4, 3));
    g4.setIndex(i4);
    g4.computeVertexNormals();
    const f4 = new THREE.Mesh(g4, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    f4.receiveShadow = q.shadows;
    up4.add(f4);
    up4Keep.push(f4);
    // rugs: the sofa corner's, the reading corner's, Finance Desk's runner, Legal Desk's carpet, People Desk's runner
    for (const [x0, y0, w, d] of [[0.5, 0.2, 4.0, 4.6]] as const) {
      box(w, 0.01, d, mat("#C9D6EA", { r: 1 }), x0 + w / 2, 0.01, Y + y0 + d / 2, up4, { cast: false });
      box(w - 0.4, 0.012, d - 0.4, mat("#EEF3FA", { r: 1 }), x0 + w / 2, 0.012, Y + y0 + d / 2, up4, { cast: false });
    }
    box(1.7, 0.01, 4.5, mat("#F8D5DC", { r: 1 }), 4.15 + 0.85, 0.01, Y + 11.3 + 2.25, up4, { cast: false });
    box(4.6, 0.01, 4.0, mat("#E7D9B8", { r: 1 }), 23.2 + 2.3, 0.01, Y + 11.4 + 2.0, up4, { cast: false });
    box(12.6, 0.01, 1.6, mat("#D7E5F6", { r: 1 }), 17.2 + 6.3, 0.01, Y + 4.2 + 0.8, up4, { cast: false });
    box(6.2, 0.01, 4.2, mat("#B9CDBD", { r: 1 }), 7.4 + 3.1, 0.01, Y + 0.6 + 2.1, up4, { cast: false });
    box(5.8, 0.012, 3.8, mat("#DCE7DB", { r: 1 }), 7.4 + 3.1, 0.012, Y + 0.6 + 2.1, up4, { cast: false });
    // walls: cool white plaster, north and west, with the same windows as floor 3; the front is glass
    const wallM = mat("#F2F5FA", { r: 0.95 });
    windowWall(up4 as unknown as THREE.Group, "x", Y - 0.1, -0.2, FW + 0.2, F4_NORTH_WINDOWS, wallM);
    windowWall(up4 as unknown as THREE.Group, "z", -0.1, Y, Y + D, F3_WEST_WINDOWS.map(([a, b]) => [a + Y, b + Y] as [number, number]), wallM);
    const chrome = mat("#B8BCD0", { m: 0.6, r: 0.3 });
    up4.add(walls4.south, walls4.east);
    store(walls4.south, "x", Y + D + 0.1, -0.2, FW + 0.2, [], chrome);
    // a muted paint band along the bottom of the back walls, room by room
    for (const [a, b, col] of [[0, F4_LEGAL_X, "#DCE3EE"], [F4_LEGAL_X, F4_FIN_X, "#B9CDBD"], [F4_FIN_X, FW, "#C9D9F0"]] as const) box(b - a, 0.55, 0.02, mat(col, { r: 0.9 }), (a + b) / 2, 0.38, Y + 0.01, up4, { cast: false });
    for (const [a, b, col] of [[0, F4_PPL_Y, "#DCE3EE"], [F4_PPL_Y, D, "#F5C6CF"]] as const) box(0.02, 0.55, b - a, mat(col, { r: 0.9 }), 0.01, 0.38, Y + (a + b) / 2, up4, { cast: false });
    // the ceiling (walk mode)
    const uc = new THREE.Mesh(new THREE.PlaneGeometry(FW + 0.2, D + 0.2), mat("#FAFBFE", { ds: true, r: 1 }));
    uc.rotation.x = Math.PI / 2;
    uc.position.set(FW / 2, H_WALL, Y + D / 2);
    up4.add(uc);
    ceiling.push(uc);
    // Legal Desk's contract screen on the back wall, redrawn when a legal kit moves on, with its sign
    {
      const LS = LEGAL_SCREEN;
      const lc = document.createElement("canvas");
      lc.width = 960; lc.height = Math.round((960 * (LS.z1 - LS.z0) * 40) / ((LS.x1 - LS.x0) * 32));
      const lt = new THREE.CanvasTexture(lc);
      lt.colorSpace = THREE.SRGBColorSpace;
      const lh = (LS.z1 - LS.z0) * 1.2;
      const lm = new THREE.Mesh(new THREE.PlaneGeometry(LS.x1 - LS.x0, lh), new THREE.MeshBasicMaterial({ map: lt, toneMapped: false }));
      lm.position.set((LS.x0 + LS.x1) / 2, LS.z0 * 1.2 + lh / 2, Y + 0.04);
      up4.add(lm);
      up4Keep.push(lm);
      const sign = canvasTex(512, 64, (c) => { c.fillStyle = "#14532D"; c.font = "800 44px 'Space Grotesk', Inter, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("LEGAL DESK", 256, 34); });
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.3), new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
      sm.position.set((LS.x0 + LS.x1) / 2, LS.z1 * 1.2 + 0.22, Y + 0.04);
      up4.add(sm);
      const lk = lc.width / ((LS.x1 - LS.x0) * 32);
      drawLegal3 = (st, t) => {
        const c = lc.getContext("2d")!;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, lc.width, lc.height);
        c.setTransform(lk, 0, 0, lk, 0, 0);
        drawLegalScreen(c, lc.width / lk, lc.height / lk, st, t);
        lt.needsUpdate = true;
      };
    }
    // People Desk's pipeline screen on the west wall, facing the room, redrawn when a people kit moves on
    {
      const PS = PEOPLE_SCREEN;
      const pc = document.createElement("canvas");
      pc.width = 720; pc.height = Math.round((720 * (PS.z1 - PS.z0) * 40) / ((PS.y1 - PS.y0) * 32));
      const pt = new THREE.CanvasTexture(pc);
      pt.colorSpace = THREE.SRGBColorSpace;
      const ph = (PS.z1 - PS.z0) * 1.2;
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(PS.y1 - PS.y0, ph), new THREE.MeshBasicMaterial({ map: pt, toneMapped: false }));
      pm.rotation.y = Math.PI / 2;
      pm.position.set(0.04, PS.z0 * 1.2 + ph / 2, Y + (PS.y0 + PS.y1) / 2);
      up4.add(pm);
      up4Keep.push(pm);
      const pk = pc.width / ((PS.y1 - PS.y0) * 32);
      drawPeople3 = (st, t) => {
        const c = pc.getContext("2d")!;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, pc.width, pc.height);
        c.setTransform(pk, 0, 0, pk, 0, 0);
        drawPeopleScreen(c, pc.width / pk, pc.height / pk, st, t);
        pt.needsUpdate = true;
      };
    }
    // Finance Desk's numbers screen, redrawn when a finance kit is ready
    const FS = FINANCE_SCREEN;
    const fc = document.createElement("canvas");
    fc.width = 960; fc.height = Math.round((960 * (FS.z1 - FS.z0) * 40) / ((FS.x1 - FS.x0) * 32));
    const ft = new THREE.CanvasTexture(fc);
    ft.colorSpace = THREE.SRGBColorSpace;
    const fh = (FS.z1 - FS.z0) * 1.2;
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(FS.x1 - FS.x0, fh), new THREE.MeshBasicMaterial({ map: ft, toneMapped: false }));
    fm.position.set((FS.x0 + FS.x1) / 2, FS.z0 * 1.2 + fh / 2, Y + 0.04);
    up4.add(fm);
    up4Keep.push(fm);
    const fk = fc.width / ((FS.x1 - FS.x0) * 32);
    return (st: FinanceScreenState | null, t: number) => {
      const c = fc.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, fc.width, fc.height);
      c.setTransform(fk, 0, 0, fk, 0, 0);
      drawFinanceScreen(c, fc.width / fk, fc.height / fk, st, t);
      ft.needsUpdate = true;
    };
  })();
  drawFinance(null, 4);
  drawPeople3(null, 4);
  drawLegal3(null, 4);

  // ---- floor 5: slab, floors, rugs, walls, glass front, and Podcast Studio's foam wall and on-air screen ------------
  const walls5 = { south: new THREE.Group(), east: new THREE.Group() };
  let drawEvents3: (st: EventsScreenState | null, t: number) => void = () => {};
  const drawPodcast = (() => {
    const Y = FLOOR5_Y, FW = FLOOR5_W;
    box(FW + 0.4, 0.24, D + 0.4, mat("#DDD5CC", { r: 0.9 }), FW / 2, -0.12, Y + D / 2, up5);
    const p5: number[] = [], c5: number[] = [], i5: number[] = [];
    for (let y = 0; y < D; y++) for (let x = 0; x < FW; x++) {
      const c = C(ZONE[zoneAt(x, y + Y)][(x + y) % 2]);
      const i = p5.length / 3;
      p5.push(x, 0.005, y + Y, x + 1, 0.005, y + Y, x + 1, 0.005, y + Y + 1, x, 0.005, y + Y + 1);
      for (let k = 0; k < 4; k++) c5.push(c.r, c.g, c.b);
      i5.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
    const g5 = new THREE.BufferGeometry();
    up5Floor = g5;
    g5.setAttribute("position", new THREE.Float32BufferAttribute(p5, 3));
    g5.setAttribute("color", new THREE.Float32BufferAttribute(c5, 3));
    g5.setIndex(i5);
    g5.computeVertexNormals();
    const f5 = new THREE.Mesh(g5, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    f5.receiveShadow = q.shadows;
    up5.add(f5);
    up5Keep.push(f5);
    // rugs: the deep one under the hosts' table, the runner under the control console
    box(5.4, 0.01, 3.9, mat("#B4533A", { r: 1 }), 10.3 + 2.7, 0.01, Y + 1.5 + 1.95, up5, { cast: false });
    box(5.0, 0.012, 3.5, mat("#D97757", { r: 1 }), 10.3 + 2.7, 0.012, Y + 1.5 + 1.95, up5, { cast: false });
    box(5.8, 0.01, 2.9, mat("#EBCFC2", { r: 1 }), 15.6 + 2.9, 0.01, Y + 4.6 + 1.45, up5, { cast: false });
    // walls: warm white plaster, north and west; no windows in the studio's stretch of the back wall
    const wallM = mat("#F6F1EA", { r: 0.95 });
    windowWall(up5 as unknown as THREE.Group, "x", Y - 0.1, -0.2, FW + 0.2, F5_NORTH_WINDOWS, wallM);
    windowWall(up5 as unknown as THREE.Group, "z", -0.1, Y, Y + D, F3_WEST_WINDOWS.map(([a, b]) => [a + Y, b + Y] as [number, number]), wallM);
    const chrome = mat("#B8BCD0", { m: 0.6, r: 0.3 });
    up5.add(walls5.south, walls5.east);
    store(walls5.south, "x", Y + D + 0.1, -0.2, FW + 0.2, [], chrome);
    // the studio's stretch of back wall in clay, with two-tone foam squares either side of the screen
    box(P5_X1 - P5_X0, H_WALL - 0.02, 0.02, mat("#E9CDBF", { r: 1 }), (P5_X0 + P5_X1) / 2, H_WALL / 2, Y + 0.01, up5, { cast: false });
    for (const [a, b] of [[P5_X0 + 0.2, PODCAST_SCREEN.x0 - 0.15], [PODCAST_SCREEN.x1 + 0.15, P5_X1 - 0.2]] as const) {
      const n = Math.max(1, Math.floor((b - a) / 0.46));
      for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) box(0.4, 0.4, 0.05, mat((i + j) % 2 ? "#7C2D12" : "#9A3412", { r: 1 }), a + i * 0.46 + 0.2, 0.45 * 1.2 + j * 0.46 * 1.2, Y + 0.045, up5, { cast: false });
    }
    // a muted paint band along the bottom of the back walls outside the studio
    box(P5_X0, 0.55, 0.02, mat("#E7DFD5", { r: 0.9 }), P5_X0 / 2, 0.38, Y + 0.01, up5, { cast: false });
    box(FW - E5_X, 0.55, 0.02, mat("#DDD3F5", { r: 0.9 }), (E5_X + FW) / 2, 0.38, Y + 0.01, up5, { cast: false });
    // Events Desk's lilac runner down its aisle
    box(6.6, 0.01, 1.6, mat("#E4DAFB", { r: 1 }), 23.2 + 3.3, 0.01, Y + 4.2 + 0.8, up5, { cast: false });
    // Events Desk's board on the back wall, with its sign
    {
      const ES = EVENTS_SCREEN;
      const ec = document.createElement("canvas");
      ec.width = 960; ec.height = Math.round((960 * (ES.z1 - ES.z0) * 40) / ((ES.x1 - ES.x0) * 32));
      const et = new THREE.CanvasTexture(ec);
      et.colorSpace = THREE.SRGBColorSpace;
      const eh = (ES.z1 - ES.z0) * 1.2;
      const em = new THREE.Mesh(new THREE.PlaneGeometry(ES.x1 - ES.x0, eh), new THREE.MeshBasicMaterial({ map: et, toneMapped: false }));
      em.position.set((ES.x0 + ES.x1) / 2, ES.z0 * 1.2 + eh / 2, Y + 0.06);
      up5.add(em);
      up5Keep.push(em);
      const esign = canvasTex(512, 64, (c) => { c.fillStyle = "#5B21B6"; c.font = "800 40px 'Space Grotesk', Inter, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("EVENTS DESK", 256, 34); });
      const esm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.3), new THREE.MeshBasicMaterial({ map: esign, transparent: true }));
      esm.position.set((ES.x0 + ES.x1) / 2, ES.z1 * 1.2 + 0.22, Y + 0.06);
      up5.add(esm);
      const ek = ec.width / ((ES.x1 - ES.x0) * 32);
      drawEvents3 = (st, t) => {
        const c = ec.getContext("2d")!;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, ec.width, ec.height);
        c.setTransform(ek, 0, 0, ek, 0, 0);
        drawEventsScreen(c, ec.width / ek, ec.height / ek, st, t);
        et.needsUpdate = true;
      };
    }
    box(0.02, 0.55, D, mat("#E7DFD5", { r: 0.9 }), 0.01, 0.38, Y + D / 2, up5, { cast: false });
    // the ceiling (walk mode)
    const uc = new THREE.Mesh(new THREE.PlaneGeometry(FW + 0.2, D + 0.2), mat("#FBF9F6", { ds: true, r: 1 }));
    uc.rotation.x = Math.PI / 2;
    uc.position.set(FW / 2, H_WALL, Y + D / 2);
    up5.add(uc);
    ceiling.push(uc);
    // the on-air screen behind the hosts, with its sign
    const PS = PODCAST_SCREEN;
    const pc = document.createElement("canvas");
    pc.width = 960; pc.height = Math.round((960 * (PS.z1 - PS.z0) * 40) / ((PS.x1 - PS.x0) * 32));
    const pt = new THREE.CanvasTexture(pc);
    pt.colorSpace = THREE.SRGBColorSpace;
    const ph = (PS.z1 - PS.z0) * 1.2;
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(PS.x1 - PS.x0, ph), new THREE.MeshBasicMaterial({ map: pt, toneMapped: false }));
    pm.position.set((PS.x0 + PS.x1) / 2, PS.z0 * 1.2 + ph / 2, Y + 0.06);
    up5.add(pm);
    up5Keep.push(pm);
    const sign = canvasTex(512, 64, (c) => { c.fillStyle = "#7C2D12"; c.font = "800 40px 'Space Grotesk', Inter, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("PODCAST STUDIO", 256, 34); });
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.32), new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
    sm.position.set((PS.x0 + PS.x1) / 2, PS.z1 * 1.2 + 0.22, Y + 0.06);
    up5.add(sm);
    const pk = pc.width / ((PS.x1 - PS.x0) * 32);
    return (st: PodcastScreenState | null, t: number) => {
      const c = pc.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, pc.width, pc.height);
      c.setTransform(pk, 0, 0, pk, 0, 0);
      drawPodcastScreen(c, pc.width / pk, pc.height / pk, st, t);
      pt.needsUpdate = true;
    };
  })();
  drawPodcast(null, 4);
  drawEvents3(null, 4);

  // the lift on every floor: a steel frame and two doors on the west wall, a floor number above
  const liftDoors: THREE.Mesh[][] = [[], [], [], [], []];
  {
    const steel = mat("#CBD5E1", { m: 0.7, r: 0.3 }), frameM = mat("#94A3B8", { m: 0.6, r: 0.35 }), car = mat("#FDE9B8", { r: 0.8, e: "#FDE9B8", ei: 0.25 });
    const z0 = LIFT_DOOR.y0, z1 = LIFT_DOOR.y1, zh = 2.15, mid = (z0 + z1) / 2, half = (z1 - z0) / 2;
    ([[base, 0], [up, FLOOR2_Y], [up3, FLOOR3_Y], [up4, FLOOR4_Y], [up5, FLOOR5_Y]] as const).forEach(([g, off], fi) => {
      box(0.06, zh + 0.2, z1 - z0 + 0.3, frameM, 0.03, (zh + 0.2) / 2, off + mid, g);
      box(0.02, zh, z1 - z0, car, 0.06, zh / 2, off + mid, g, { cast: false });
      for (const k of [-1, 1]) {
        const d = box(0.04, zh, half, steel, 0.09, zh / 2, off + mid + (k * half) / 2, g);
        d.userData.base = off + mid + (k * half) / 2;
        d.userData.dir = k;
        liftDoors[fi].push(d);
        if (fi === 1) upKeep.push(d);
        if (fi === 2) up3Keep.push(d);
        if (fi === 3) up4Keep.push(d);
        if (fi === 4) up5Keep.push(d);
      }
      const num = canvasTex(64, 64, (c) => { c.fillStyle = "#0F172A"; c.fillRect(0, 0, 64, 64); c.fillStyle = "#FFB020"; c.font = "700 44px Inter, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(fi + 1), 32, 34); });
      const n = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), new THREE.MeshBasicMaterial({ map: num }));
      n.position.set(0.07, zh + 0.38, off + mid);
      n.rotation.y = Math.PI / 2;
      g.add(n);
    });
  }
  // the lift shaft: a glass column on the west wall, shown in the gap between the floors
  const shaft = new THREE.Group();
  {
    const sg = mat("#BFE3FF", { op: 0.35, r: 0.05, ds: true }), sf = mat("#64748B", { m: 0.6, r: 0.35 });
    const zc = (LIFT_DOOR.y0 + LIFT_DOOR.y1) / 2;
    box(0.9, 1, 1.3, sg, -0.45, 0.5, zc, shaft, { cast: false });
    for (const [dx, dz] of [[-0.9, -0.65], [0, -0.65], [-0.9, 0.65], [0, 0.65]]) box(0.07, 1, 0.07, sf, dx, 0.5, zc + dz, shaft);
    shaft.position.y = UP_Y;
    shaft.scale.y = 0.001;
    root.add(shaft);
  }
  const setLift = (open: readonly number[]) => {
    liftDoors.forEach((doors, fi) => {
      for (const d of doors) d.position.z = d.userData.base + d.userData.dir * open[fi] * ((LIFT_DOOR.y1 - LIFT_DOOR.y0) / 2) * 0.95;
    });
  };
  // the Launch Studio screen on floor 2's back wall
  const LS = LAUNCH_SCREEN;
  const launchCanvas = document.createElement("canvas");
  launchCanvas.width = 960;
  launchCanvas.height = Math.round((960 * (LS.z1 - LS.z0) * 40) / ((LS.x1 - LS.x0) * 32));
  const launchTex = new THREE.CanvasTexture(launchCanvas);
  launchTex.colorSpace = THREE.SRGBColorSpace;
  const launchH = (LS.z1 - LS.z0) * 1.2;
  const launchM = new THREE.Mesh(new THREE.PlaneGeometry(LS.x1 - LS.x0, launchH), new THREE.MeshBasicMaterial({ map: launchTex, toneMapped: false }));
  launchM.position.set((LS.x0 + LS.x1) / 2, LS.z0 * 1.2 + launchH / 2, FLOOR2_Y + 0.04);
  up.add(launchM);
  upKeep.push(launchM);
  const drawLaunch = (st: StudioState, t: number) => {
    const c = launchCanvas.getContext("2d")!;
    c.clearRect(0, 0, launchCanvas.width, launchCanvas.height);
    drawStudioScreen(c, launchCanvas.width, launchCanvas.height, st, t, LAUNCH_BOARD);
    launchTex.needsUpdate = true;
  };
  drawLaunch(STUDIO_IDLE, 0);
  // the Commerce Desk and Creative Studio screens, hung on their glass facing the desks
  const glassScreen = (S: { x0: number; x1: number; y: number; z0: number; z1: number }, board: typeof COMMERCE_BOARD, back: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = Math.round((960 * (S.z1 - S.z0) * 40) / ((S.x1 - S.x0) * 32));
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const h = (S.z1 - S.z0) * 1.2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(S.x1 - S.x0, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.position.set((S.x0 + S.x1) / 2, S.z0 * 1.2 + h / 2, FLOOR2_Y + S.y + 0.05 * back);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(S.x1 - S.x0 + 0.08, h + 0.08, 0.04), mat("#1F2937", { r: 0.6 }));
    frame.position.set((S.x0 + S.x1) / 2, S.z0 * 1.2 + h / 2, FLOOR2_Y + S.y + 0.025 * back);
    up.add(m, frame);
    upKeep.push(m, frame);
    const draw = (st: StudioState, t: number) => {
      const c = canvas.getContext("2d")!;
      c.clearRect(0, 0, canvas.width, canvas.height);
      drawStudioScreen(c, canvas.width, canvas.height, st, t, board);
      tex.needsUpdate = true;
    };
    draw(STUDIO_IDLE, 0);
    return draw;
  };
  const drawCommerce = glassScreen(COMMERCE_SCREEN, COMMERCE_BOARD, 1);
  const drawCreative = glassScreen(CREATIVE_SCREEN, CREATIVE_BOARD, 1);

  // ---- level decorations (same thresholds as the 2D office) -------------------------------------
  plant(levels[2], 0.5, 7.5, true);
  plant(levels[2], 4.5, 12.5, false);
  box(0.4, 0.4, 0.34, mat("#C0C4CC", { m: 0.8, r: 0.25 }), 5.6, 1.25, 7.5, levels[3]); // espresso machine
  for (const [x, z] of [[4.5, 7.5], [9.5, 15.5], [23.5, 8.5]]) {
    cyl(0.12, 0.15, 0.04, mat("#1F2937"), x, 0.02, z, levels[4], 12);
    cyl(0.015, 0.015, 1.6, mat("#1F2937", { m: 0.5 }), x, 0.82, z, levels[4], 8);
    cyl(0.12, 0.2, 0.25, mat("#FFF4D6", { e: "#FFE8B0", ei: 0.9 }), x, 1.7, z, levels[4], 14);
    if (!q.low) { const l = new THREE.PointLight("#ffd9a0", 1.2, 4.5, 2); l.position.set(x, 1.6, z); levels[4].add(l); }
  }
  const art = canvasTex(512, 320, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#FDE68A"); gr.addColorStop(1, "#F9A8D4"); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = "#2F5BEA"; c.beginPath(); c.arc(150, 170, 90, 0, 7); c.fill(); c.fillStyle = "#14B8A6"; c.fillRect(270, 80, 170, 170); });
  const artM = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.3), new THREE.MeshStandardMaterial({ map: art, roughness: 0.6 }));
  artM.position.set(0.03, 1.8, 9.75); artM.rotation.y = Math.PI / 2; levels[5].add(artM);
  const pp = new THREE.Group();
  box(1.9, 0.05, 0.95, mat("#1D6F4A", { r: 0.5 }), 0, 0.76, 0, pp);
  box(0.02, 0.15, 0.95, mat("#E2E8F0", { op: 0.8 }), 0, 0.86, 0, pp);
  for (const [lx, lz] of [[-0.85, -0.4], [0.85, -0.4], [-0.85, 0.4], [0.85, 0.4]]) box(0.05, 0.75, 0.05, mat("#1F2937"), lx, 0.375, lz, pp);
  pp.position.set(8, 0, 13.5);
  levels[6].add(pp);
  const pingBall = ball(0.03, mat("#FFFFFF", { e: "#FFFFFF", ei: 0.2 }), 8, 0.9, 13.5, levels[6]);
  const photos = canvasTex(512, 160, (c, w, h) => { c.fillStyle = "#C8A27A"; c.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { c.fillStyle = ["#FDE68A", "#BFDBFE", "#FBCFE8", "#BBF7D0"][i % 4]; c.fillRect(14 + i * 62, 20 + (i % 2) * 24, 48, 60); } });
  const photoM = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshStandardMaterial({ map: photos }));
  photoM.position.set(0.03, 2.0, 3.0); photoM.rotation.y = Math.PI / 2; levels[7].add(photoM);
  for (let x = 9; x < 29; x += 3.2) box(1.2, 0.18, 0.22, mat("#7A5134"), x, 0.95, 0.2, levels[7]);
  const shelf = new THREE.Group();
  box(0.8, 1.1, 0.4, darkWood, 0, 0.55, 0, shelf);
  for (let i = 0; i < 3; i++) cyl(0.05, 0.03, 0.18, mat("#FFC94D", { m: 0.9, r: 0.25 }), -0.25 + i * 0.25, 1.2, 0, shelf, 12);
  shelf.position.set(23.5, 0, 14.6);
  shelf.userData.hotspot = "trophies";
  shelf.children.forEach((m) => (m.userData.hotspot = "trophies"));
  levels[8].add(shelf);
  hotspots.push(...shelf.children);
  const tank = new THREE.Group();
  box(1.8, 0.55, 0.6, mat("#334155"), 0, 0.275, 0, tank);
  box(1.76, 0.62, 0.56, mat("#5EC8F2", { op: 0.45, r: 0.05 }), 0, 0.86, 0, tank, { cast: false });
  for (let i = 0; i < 4; i++) ball(0.05, mat(["#F97316", "#FACC15", "#EF4444", "#F472B6"][i]), -0.6 + i * 0.4, 0.75 + (i % 2) * 0.15, 0, tank, 1.6, 0.8, 0.6);
  tank.position.set(20, 0, 15.5);
  levels[9].add(tank);
  const neon = canvasTex(1024, 256, (c, w, h) => { c.fillStyle = "#0F172A"; c.fillRect(0, 0, w, h); c.font = "700 150px 'Space Grotesk', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.shadowColor = "#60A5FA"; c.shadowBlur = 30; c.fillStyle = "#FFFFFF"; c.fillText("Agent", w / 2 - 150, h / 2); c.shadowColor = "#FFC94D"; c.fillStyle = "#FFC94D"; c.fillText("Floor", w / 2 + 220, h / 2); });
  const neonM = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshStandardMaterial({ map: neon, emissive: C("#ffffff"), emissiveMap: neon, emissiveIntensity: 1.2 }));
  neonM.position.set(0.03, 2.2, 14.5); neonM.rotation.y = Math.PI / 2; levels[10].add(neonM);

  // the lobby stats screen behind reception, under the neon sign (same drawing as the 2D wall)
  const statsCanvas = document.createElement("canvas");
  statsCanvas.width = 768; statsCanvas.height = 300;
  const statsTex = new THREE.CanvasTexture(statsCanvas);
  statsTex.colorSpace = THREE.SRGBColorSpace;
  statsTex.anisotropy = 4;
  const statsM = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.9), new THREE.MeshBasicMaterial({ map: statsTex, toneMapped: false }));
  statsM.position.set(0.04, 1.3, 14.5); statsM.rotation.y = Math.PI / 2; walls.west.add(statsM);
  const drawStats = (stats: DayStats | null, t: number, news?: LobbyNews | null, extra?: LobbyExtra | null) => {
    const c = statsCanvas.getContext("2d")!;
    c.clearRect(0, 0, statsCanvas.width, statsCanvas.height);
    drawStatsScreen(c, statsCanvas.width, statsCanvas.height, stats, t, news, extra);
    statsTex.needsUpdate = true;
  };
  drawStats(null, 0);

  // the App Studio screen on the east wing's back wall (same drawing as the 2D wall)
  const studioCanvas = document.createElement("canvas");
  const SS = STUDIO_SCREEN;
  studioCanvas.width = 960; studioCanvas.height = Math.round((960 * (SS.z1 - SS.z0) * 40) / ((SS.x1 - SS.x0) * 32));
  const studioTex = new THREE.CanvasTexture(studioCanvas);
  studioTex.colorSpace = THREE.SRGBColorSpace;
  studioTex.anisotropy = 4;
  const studioH = (SS.z1 - SS.z0) * 1.2;
  const studioM = new THREE.Mesh(new THREE.PlaneGeometry(SS.x1 - SS.x0, studioH), new THREE.MeshBasicMaterial({ map: studioTex, toneMapped: false }));
  studioM.position.set((SS.x0 + SS.x1) / 2, SS.z0 * 1.2 + studioH / 2, 0.04);
  walls.north.add(studioM);
  const drawStudio = (st: StudioState, t: number) => {
    const c = studioCanvas.getContext("2d")!;
    c.clearRect(0, 0, studioCanvas.width, studioCanvas.height);
    drawStudioScreen(c, studioCanvas.width, studioCanvas.height, st, t);
    studioTex.needsUpdate = true;
  };
  drawStudio(STUDIO_IDLE, 0);

  // the Holder Lounge sign over the gold glass door (both faces, so it reads from inside and out)
  const signTex = canvasTex(560, 80, (c, w, h) => drawLoungeSign(c, w, h));
  const signM = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
  for (const [z, ry] of [[9.07, 0], [8.93, Math.PI]] as const) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.4), signM);
    sign.position.set(27.5, H_PART + 0.28, z);
    sign.rotation.y = ry;
    root.add(sign);
  }

  // the holder milestone banner and bunting on the back wall, drawn like the 2D one
  const S = 5;
  const bannerCanvas = document.createElement("canvas");
  bannerCanvas.width = BANNER_BOX.w * S; bannerCanvas.height = BANNER_BOX.h * S;
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.anisotropy = 4;
  const bw = BANNER_BOX.w / 32, bh = (BANNER_BOX.h / 40) * 1.3;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true, alphaTest: 0.4, toneMapped: false }));
  const topY = H_WALL - 0.12; // the bunting hangs from just under the ceiling
  banner.position.set(BANNER.x0 + (BANNER_BOX.x + BANNER_BOX.w / 2) / 32, topY - bh / 2, 0.05);
  banner.visible = false;
  walls.north.add(banner);
  const drawBanner = (n: number | null) => {
    banner.visible = n !== null;
    if (n === null) return;
    const c = bannerCanvas.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, bannerCanvas.width, bannerCanvas.height);
    c.setTransform(S, 0, 0, S, -BANNER_BOX.x * S, -BANNER_BOX.y * S);
    drawPartyBanner(c, n);
    bannerTex.needsUpdate = true;
  };

  // ---- outside -------------------------------------------------------------------------------------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), mat("#7CC46A", { r: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, -0.01, D / 2); ground.receiveShadow = q.shadows; root.add(ground);
  box(W + 6, 0.06, 3.2, mat("#D9DCE3", { r: 0.9 }), W / 2, 0.02, D + 2.0, root, { cast: false });
  box(160, 0.04, 7, mat("#3B4252", { r: 0.9 }), W / 2, 0.01, D + 7.2, root, { cast: false });
  for (let x = -40; x < 70; x += 4) box(1.8, 0.005, 0.18, mat("#F8FAFC"), x, 0.035, D + 7.2, root, { cast: false });
  const tree = (x: number, z: number, s = 1) => { cyl(0.08 * s, 0.11 * s, 1.4 * s, mat("#7A5134"), x, 0.7 * s, z, root, 8); ball(0.75 * s, mat("#3E9A52", { r: 0.9 }), x, 1.9 * s, z, root); if (!q.low) ball(0.55 * s, mat("#4DB063", { r: 0.9 }), x + 0.3 * s, 2.3 * s, z + 0.2, root); };
  for (let x = -2; x < W + 4; x += 5) tree(x, D + 3.2);
  for (let z = -3; z < D; z += 5) { tree(-3, z, 1.1); tree(W + 3, z, 1.1); }
  const winTex = canvasTex(128, 256, (c, w, h) => { c.fillStyle = "#9FB6D6"; c.fillRect(0, 0, w, h); for (let y = 8; y < h; y += 22) for (let x = 8; x < w; x += 24) { c.fillStyle = (x * 7 + y * 3) % 5 ? "#E8F1FF" : "#FFF2C4"; c.fillRect(x, y, 14, 14); } });
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  const building = (x: number, z: number, w: number, d: number, h: number) => { const t = winTex.clone(); t.repeat.set(Math.max(1, w / 4), Math.max(1, h / 6)); t.needsUpdate = true; box(w, h, d, new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), x, h / 2, z, root, { cast: false }); };
  const step = q.low ? 14 : 9;
  for (let x = -30; x < 65; x += step) building(x, -14, 7, 7, 14 + ((x * 13) % 20 + 20) % 20);
  for (let x = -30; x < 65; x += step + 1) building(x, D + 22, 8, 7, 10 + ((x * 7) % 16 + 16) % 16);
  for (let z = -10; z < D + 20; z += step) { building(-22, z, 7, 7, 12 + ((z * 11) % 18 + 18) % 18); building(W + 22, z, 7, 7, 12 + ((z * 5) % 18 + 18) % 18); }

  return { root: base, ceiling, walls, levels, ball: pingBall, hotspots, cabinetAtTrophy, drawStats, drawStudio, up, upKeep, up3, up3Keep, walls3, up4, up4Keep, walls4, up5, up5Keep, walls5, drawPodcast, drawEvents: (st: EventsScreenState | null, t: number) => drawEvents3(st, t), drawFinance, drawPeople: (st: PeopleScreenState | null, t: number) => drawPeople3(st, t), drawLegal: (st: LegalScreenState | null, t: number) => drawLegal3(st, t), drawArena, drawPlaytest: (st: ArenaState | null, t: number) => drawTv3(st, t), drawQueue: (st: ArenaState | null, t: number) => drawQueue3(st, t), setLift, shaft, drawLaunch, drawCommerce, drawCreative, doorPanels, setDoors, banner, drawBanner, floor, paintFloor, drawTv };
}
