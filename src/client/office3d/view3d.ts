// The 3D view of the office. It draws the same simulation the 2D office runs (OfficeScene), so every
// feature keeps working: it reads where everyone is and what they're doing, and sends clicks back.
import { buildDecor3D } from "./decor3d";
import { buildDesks3D } from "./desks3d";
import { STREAK_TAG, type StreakLevel } from "../../shared/holder";
import { shownItems } from "../office/arrange";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EmployeeId } from "../../shared/team";
import { canStep, FURNITURE, GRID_H, GRID_W, isWalkable, type Facing } from "../office/layout";
import type { PetKind } from "../../shared/weekly";
import { FLOOR3_W, floorOf, floorY, type FloorId } from "../../shared/grid";
import type { Char, Hotspot, OfficeScene } from "../office/scene";
import { titleFor, type Guest } from "../office/guests";
import type { Walker } from "../office/visitors";
import { UP_Y, buildOffice3D, type Office3D } from "./world3d";

/** In the overview, floor 2 floats this much higher, so both floors show at once. */
const EXPLODE = 0;
import { buildFigure, poseFigure, type Figure, type Pose } from "./people3d";

export type CamMode = "overview" | "walk";
const ROT: Record<Facing, number> = { "+y": 0, "-y": Math.PI, "+x": Math.PI / 2, "-x": -Math.PI / 2 };
const TAG = [["#FFB020", "#0F172A"], ["#CBD5E1", "#0F172A"], ["#D9925B", "#2A1606"]];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

interface Person { fig: Figure; id: string; guest?: boolean; yaw: number; bubble: HTMLDivElement; html: string }

/** Merge static meshes by material: thousands of furniture parts become a few draw calls. */
function freeze(group: THREE.Object3D, keep: Set<THREE.Object3D>) {
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean }>();
  const remove: THREE.Mesh[] = [];
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    for (let p: THREE.Object3D | null = m; p && p !== group; p = p.parent) if (keep.has(p)) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) return; // keep anything unusual as it is
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const e = byMat.get(m.material) ?? { geos: [], cast: false };
    e.geos.push(g);
    e.cast ||= m.castShadow;
    byMat.set(m.material, e);
    remove.push(m);
  });
  for (const m of remove) m.parent?.remove(m);
  for (const [mtl, { geos, cast }] of byMat) {
    const sameAttrs = geos.every((g) => Object.keys(g.attributes).sort().join() === Object.keys(geos[0].attributes).sort().join());
    if (!sameAttrs) { for (const g of geos) { const me = new THREE.Mesh(g, mtl); me.castShadow = cast; me.receiveShadow = true; group.add(me); } continue; }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const me = new THREE.Mesh(merged, mtl);
    me.castShadow = cast;
    me.receiveShadow = true;
    group.add(me);
  }
}

export class View3D {
  private renderer: THREE.WebGLRenderer;
  private scene3 = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private office: Office3D;
  private people = new Map<string, Person>();
  private lights!: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; hemiI: number; sunI: number; lamps: THREE.PointLight[] };
  private nightSeen = -1;
  private cat: THREE.Group | null = null;
  private decorKey = "";
  private decor: THREE.Group[] | null = null;
  private desksKey = "";
  private desks: THREE.Group | null = null;
  private deskHits: THREE.Object3D[] = [];
  private catParts: { body: THREE.Object3D; head: THREE.Object3D; tail: THREE.Object3D } | null = null;
  private statsSeen: unknown = undefined;
  private launchSeen: unknown = undefined;
  private arenaSeen: unknown = undefined;
  private arenaBlink = -1;
  private playtestSeen: unknown = undefined;
  private playtestBlink = -1;
  private queueSeen: unknown = undefined;
  private financeSeen: unknown = undefined;
  private peopleSeen: unknown = undefined;
  private peopleBlink = -1;
  private legalSeen: unknown = undefined;
  private legalBlink = -1;
  private financeBlink = -1;
  private podcastSeen: unknown = undefined;
  private podcastBlink = -1;
  private eventsSeen: unknown = undefined;
  private eventsBlink = -1;
  private queueBlink = -1;
  private launchBlink = -1;
  private commerceSeen: unknown = undefined;
  private commerceBlink = -1;
  private creativeSeen: unknown = undefined;
  private creativeBlink = -1;
  private statsBlink = -1;
  private studioSeen: unknown = undefined;
  private studioBlink = -1;
  private milestoneSeen: number | null = null;
  private themeSeen = "";
  private tvSeen = "";
  private overlay: HTMLDivElement;
  private ring: THREE.Mesh;
  private raf = 0;
  private mode: CamMode = "overview";
  private modeListeners: ((m: CamMode) => void)[] = [];
  private ro: ResizeObserver;
  private keys = new Set<string>();
  private walk = { x: 5.5, z: 12.5, yaw: Math.PI, pitch: -0.05 };
  private joy: { id: number; x0: number; y0: number; dx: number; dy: number } | null = null;
  private drag: { id: number; x: number; y: number; moved: boolean; yaw: number; pitch: number } | null = null;
  private last = performance.now();
  private hover: string | null = null;
  private joyEl: HTMLDivElement;
  private hintEl: HTMLDivElement;
  private disposers: (() => void)[] = [];

  constructor(private container: HTMLElement, private sim: OfficeScene, private opts: { mobile: boolean }) {
    const low = opts.mobile;
    this.renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.25 : 2));
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = "office3d-canvas";
    container.appendChild(this.renderer.domElement);
    this.overlay = document.createElement("div");
    this.overlay.className = "office3d-overlay";
    container.appendChild(this.overlay);
    this.joyEl = document.createElement("div");
    this.joyEl.className = "office3d-joy";
    this.joyEl.innerHTML = "<span></span>";
    this.joyEl.hidden = true;
    container.appendChild(this.joyEl);
    this.hintEl = document.createElement("div");
    this.hintEl.className = "office3d-hint";
    this.hintEl.hidden = true;
    container.appendChild(this.hintEl);

    const s = this.scene3;
    s.background = new THREE.Color("#CFE4FF");
    s.fog = new THREE.Fog("#CFE4FF", 45, 150);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
    const hemi = new THREE.HemisphereLight("#EAF3FF", "#CDBB9A", low ? 2.2 : 1.6);
    s.add(hemi);
    const sun = new THREE.DirectionalLight("#FFF1D8", low ? 2.4 : 3.2);
    this.lights = { hemi, sun, hemiI: hemi.intensity, sunI: sun.intensity, lamps: [] };
    sun.position.set(GRID_W / 2 - 33, 34, 42);
    sun.target.position.set(GRID_W / 2, 0, 8);
    if (!low) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -GRID_W * 0.75, right: GRID_W * 0.75, top: 26, bottom: -26, near: 1, far: 140 });
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.03;
      for (let x = 4; x < GRID_W; x += 8) for (let z = 4; z < GRID_H; z += 8) { const l = new THREE.PointLight("#FFF4E0", 5, 10, 2); l.position.set(x, 2.8, z); s.add(l); this.lights.lamps.push(l); }
    }
    s.add(sun, sun.target);

    this.office = buildOffice3D(s, { shadows: !low, low });
    const keep = new Set<THREE.Object3D>([...Object.values(this.office.walls), ...this.office.levels, ...this.office.ceiling, ...this.office.hotspots, this.office.floor, ...this.office.doorPanels, this.office.up, this.office.up3, this.office.up4, this.office.up5, this.office.shaft, ...Object.values(this.office.walls3), ...Object.values(this.office.walls4), ...Object.values(this.office.walls5)]);
    freeze(this.office.root, keep);
    freeze(this.office.up, new Set([...this.office.upKeep, ...this.office.doorPanels, ...this.office.ceiling]));
    freeze(this.office.up3, new Set([...this.office.up3Keep, ...this.office.doorPanels, ...this.office.ceiling, ...Object.values(this.office.walls3)]));
    freeze(this.office.up4, new Set([...this.office.up4Keep, ...this.office.doorPanels, ...this.office.ceiling, ...Object.values(this.office.walls4)]));
    freeze(this.office.up5, new Set([...this.office.up5Keep, ...this.office.doorPanels, ...this.office.ceiling, ...Object.values(this.office.walls5)]));
    for (const w of Object.values(this.office.walls3)) freeze(w, new Set());
    for (const w of Object.values(this.office.walls4)) freeze(w, new Set());
    for (const w of Object.values(this.office.walls5)) freeze(w, new Set());
    for (const w of Object.values(this.office.walls)) freeze(w, new Set([this.office.banner, ...this.office.doorPanels]));
    for (const lv of this.office.levels) freeze(lv, new Set(this.office.hotspots));

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.4, 32), new THREE.MeshBasicMaterial({ color: "#2F5BEA", transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    s.add(this.ring);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 55;
    this.controls.maxPolarAngle = 1.32;
    this.controls.screenSpacePanning = false;
    this.resetView();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.bindInput();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---- public API -------------------------------------------------------------------------------
  getMode() { return this.mode; }
  onMode(cb: (m: CamMode) => void) { this.modeListeners.push(cb); }
  setMode(m: CamMode) {
    if (m === this.mode) return;
    this.mode = m;
    this.controls.enabled = m === "overview";
    this.camera.fov = m === "walk" ? 70 : 45;
    this.camera.updateProjectionMatrix();
    if (m === "walk") {
      // start where the overview was looking, at eye height, on a free tile
      const t = this.controls.target;
      const me = this.sim.visitors.me();
      const tile = me && floorOf(me.y) === this.floor ? this.nearestFree(me.x, me.y - floorY(this.floor)) : this.nearestFree(t.x, t.z);
      this.walk.x = tile.x + 0.5; this.walk.z = tile.y + 0.5;
      this.walk.yaw = Math.atan2(-(t.x - this.camera.position.x), -(t.z - this.camera.position.z));
      this.walk.pitch = -0.05;
    } else {
      this.sim.visitors.drive(null);
      this.resetView();
    }
    this.joyEl.hidden = !(m === "walk" && this.opts.mobile);
    this.hintEl.hidden = m !== "walk";
    this.hintEl.textContent = this.opts.mobile ? "Drag to look around, use the stick to walk" : "Drag to look around, W A S D or arrow keys to walk";
    for (const l of this.modeListeners) l(m);
  }
  /** Which floor the 3D view shows (floor 2 is built on top of floor 1). */
  private floor: FloorId = 1;
  /** How high floor 2 stands right now (higher in the overview, where both floors show). */
  private upHeight() {
    return UP_Y + (this.mode === "walk" ? 0 : EXPLODE);
  }
  /** How high a floor stands. */
  private heightOf(f: FloorId) {
    return (f - 1) * this.upHeight();
  }
  /** Is a floor in the picture? Walking: only yours. The overview: floors 1 and 2, and 3 when you're on it
   *  (it would hide floor 2's rooms otherwise). */
  private showsFloor(f: FloorId) {
    return this.mode === "walk" ? f === this.floor : f <= Math.max(2, this.floor);
  }
  setFloor(f: FloorId) {
    if (f === this.floor) return;
    const dy = this.heightOf(f) - this.heightOf(this.floor);
    this.floor = f;
    if (this.mode === "overview") {
      this.camera.position.y += dy;
      this.controls.target.y += dy;
      this.controls.update();
    } else {
      // walking: step out of the lift on the other floor
      this.walk.x = 1.5;
      this.walk.z = 10.5;
    }
  }
  /** Where a tile-space position stands in 3D (floor-2 rows go up one storey). */
  private at(x: number, y: number) {
    const f = floorOf(y);
    return { x, y: this.heightOf(f), z: y - floorY(f) };
  }
  resetView() {
    // both floors, seen from the south-east and a little lower, so floor 1 shows under floor 2
    const h = this.heightOf(this.floor);
    this.camera.position.set(GRID_W / 2 + 14, 19 + h, 37);
    this.controls.target.set(GRID_W / 2 + 1, h + 0.5, 7);
    this.controls.update();
  }
  /** where a person's head is on screen (used by tests and the drop hint) */
  screenOf(id: string) {
    const p = this.people.get(id);
    if (!p) return null;
    const v = new THREE.Vector3(p.fig.root.position.x, 1.1, p.fig.root.position.z).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
  }

  /** the employee under a screen point (for dropping files on someone) */
  employeeAt(clientX: number, clientY: number): EmployeeId | null {
    const hit = this.pickAt(clientX, clientY);
    return hit?.kind === "staff" ? (hit.id as EmployeeId) : null;
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.sim.visitors.drive(null);
    this.ro.disconnect();
    for (const d of this.disposers) d();
    this.controls.dispose();
    this.renderer.dispose();
    this.scene3.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.container.innerHTML = "";
  }

  // ---- internals --------------------------------------------------------------------------------
  private resize() {
    const r = this.container.getBoundingClientRect();
    this.renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = Math.max(1, r.width) / Math.max(1, r.height);
    this.camera.updateProjectionMatrix();
  }

  private nearestFree(x: number, z: number) {
    const fx = Math.floor(x), fz = Math.floor(z);
    for (let r = 0; r < 12; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const tx = fx + dx, tz = fz + dz;
      if (tx >= 0 && tz >= 0 && tx < GRID_W && tz < GRID_H && isWalkable(tx, tz + floorY(this.floor))) return { x: tx, y: tz };
    }
    return { x: 5, y: 12 };
  }

  /** Visitors' own desks in App Studio (rebuilt when they change). */
  private syncDesks() {
    const list = this.sim.shownDesks();
    const key = JSON.stringify(list);
    if (key === this.desksKey) return;
    this.desksKey = key;
    if (this.desks) {
      this.desks.parent?.remove(this.desks);
      this.desks.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const sm = (o as THREE.Sprite).material as THREE.SpriteMaterial | undefined;
        if ((o as THREE.Sprite).isSprite) sm?.map?.dispose();
      });
    }
    const { group, hits } = buildDesks3D(list);
    this.office.root.add(group);
    this.desks = group;
    this.deskHits = hits;
  }

  /** Your own office's decor (rebuilt when it changes). */
  private syncDecor() {
    const items = shownItems();
    const key = JSON.stringify(items);
    if (key === this.decorKey) return;
    this.decorKey = key;
    if (this.decor) {
      for (const g of this.decor) {
        g.parent?.remove(g);
        g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
      }
    }
    const one = buildDecor3D(items, 1), two = buildDecor3D(items, 2), three = buildDecor3D(items, 3), four = buildDecor3D(items, 4), five = buildDecor3D(items, 5);
    this.office.root.add(one);
    this.office.up.add(two);
    this.office.up3.add(three);
    this.office.up4.add(four);
    this.office.up5.add(five);
    this.decor = [one, two, three, four, five];
  }

  /** Evenings on the visitor's clock: the sky darkens, the sun drops, the lamps warm up. */
  private syncNight(k: number, cut = false) {
    const q = Math.round(k * 50) / 50;
    const seen = q + (cut ? 10 : 0);
    if (seen === this.nightSeen) return;
    this.nightSeen = seen;
    const L = this.lights;
    L.hemi.intensity = L.hemiI * (1 - 0.62 * q) * (cut ? 0.4 : 1);
    L.sun.intensity = L.sunI * (1 - 0.8 * q) * (cut ? 0.45 : 1);
    L.sun.color.set(q > 0.5 ? "#9FB4FF" : "#FFF1D8");
    // a power cut (an office event): the lamps go out too
    for (const l of L.lamps) { l.intensity = cut ? 0 : 5 + 9 * q; l.color.set(q > 0.3 ? "#FFC98A" : "#FFF4E0"); }
    const sky = new THREE.Color("#CFE4FF").lerp(new THREE.Color("#141E46"), q);
    this.scene3.background = sky;
    if (this.scene3.fog) (this.scene3.fog as THREE.Fog).color.copy(sky);
  }

  /** Holiday hats on everyone (0 none, 1 Santa, 2 elf), from the 2D simulation. */
  private hats: 0 | 1 | 2 = 0;
  private hatOn(f: Figure, kind: 0 | 1 | 2) {
    const head = f.parts.head;
    let hat = head.userData.hat as THREE.Group | undefined;
    if (!kind) {
      if (hat) hat.visible = false;
      return;
    }
    if (!hat || head.userData.hatKind !== kind) {
      if (hat) head.remove(hat);
      const elf = kind === 2;
      const body = new THREE.MeshStandardMaterial({ color: elf ? "#16A34A" : "#DC2626", roughness: 0.8 });
      const trim = new THREE.MeshStandardMaterial({ color: elf ? "#FACC15" : "#F8FAFC", roughness: 0.9 });
      hat = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, elf ? 0.42 : 0.32, 16), body);
      cone.position.set(0, elf ? 0.36 : 0.31, -0.02);
      cone.rotation.x = -0.35;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.04, 8, 20), trim);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.17, -0.02);
      const bob = new THREE.Mesh(new THREE.SphereGeometry(elf ? 0.035 : 0.055, 10, 8), trim);
      bob.position.set(0, elf ? 0.55 : 0.45, elf ? -0.1 : -0.12);
      hat.add(cone, band, bob);
      head.add(hat);
      head.userData.hat = hat;
      head.userData.hatKind = kind;
    }
    hat.visible = true;
  }

  /** The second office pet (once the community has picked it), from the 2D simulation (floor 1). */
  private petModels = new Map<string, { g: THREE.Group; tail: THREE.Object3D | null }>();
  private syncPets(pets: readonly { kind: PetKind; name: string; x: number; y: number; mode: string; dir: number; walkPhase: number }[], t: number) {
    const keep = new Set<string>();
    for (const p of pets) {
      const key = `${p.kind}:${p.name}`;
      keep.add(key);
      let m = this.petModels.get(key);
      if (!m) {
        m = buildPet3D(p.kind);
        this.scene3.add(m.g);
        this.petModels.set(key, m);
      }
      m.g.visible = this.floor === 1 || this.mode !== "walk";
      const hop = p.mode === "walk" ? Math.abs(Math.sin(p.walkPhase)) * (p.kind === "dog" ? 0.02 : 0.06) : 0;
      m.g.position.set(p.x, hop, p.y);
      m.g.rotation.y = p.dir > 0 ? Math.PI / 4 : (5 * Math.PI) / 4;
      m.g.scale.set(1, p.mode === "sleep" ? 0.7 : 1, 1);
      if (m.tail) m.tail.rotation.z = 0.4 + Math.sin(t * (p.mode === "walk" ? 12 : 6)) * 0.4;
    }
    for (const [k, m] of this.petModels) if (!keep.has(k)) { this.scene3.remove(m.g); this.petModels.delete(k); }
  }

  /** A small gold trophy on the Employee of the Week's desk. */
  private trophy: THREE.Group | null = null;
  private trophyFor: string | null = null;
  private syncTrophy(id: EmployeeId | null) {
    if (id === this.trophyFor) return;
    this.trophyFor = id;
    if (this.trophy) { this.scene3.remove(this.trophy); this.trophy = null; }
    const f = id ? FURNITURE.find((g) => g.owner === id) : undefined;
    if (!f) return;
    const gold = new THREE.MeshStandardMaterial({ color: "#F5B82E", metalness: 0.6, roughness: 0.3 });
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.12), new THREE.MeshStandardMaterial({ color: "#475569" }));
    base.position.y = 0.02;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 8), gold);
    stem.position.y = 0.08;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.03, 0.12, 14), gold);
    cup.position.y = 0.18;
    g.add(base, stem, cup);
    const a = this.at(f.x + (f.seatSide === "-y" ? 0.78 : 0.8), f.y + (f.seatSide === "-y" ? 0.78 : 0.22));
    g.position.set(a.x, a.y + 0.77, a.z);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
    this.scene3.add(g);
    this.trophy = g;
  }

  /** Biscuit the office cat, from the 2D simulation (floor 1). */
  private syncCat(c: { x: number; y: number; mode: string; dir: number; sofa: boolean; walkPhase: number; scarf?: boolean }, t: number, floor: number) {
    if (!this.cat) {
      const fur = new THREE.MeshStandardMaterial({ color: "#F0A04B", roughness: 0.8 });
      const light = new THREE.MeshStandardMaterial({ color: "#FCE7C8", roughness: 0.8 });
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.16), fur);
      body.position.y = 0.14;
      const head = new THREE.Group();
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.13), fur);
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.07), light);
      muzzle.position.set(0.07, -0.02, 0);
      for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 4), fur); ear.position.set(0, 0.08, s * 0.04); head.add(ear); }
      head.add(skull, muzzle);
      head.position.set(0.2, 0.24, 0);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), fur);
      tail.geometry.translate(0, 0.1, 0);
      tail.position.set(-0.17, 0.17, 0);
      for (const [lx, lz] of [[0.11, 0.05], [0.11, -0.05], [-0.11, 0.05], [-0.11, -0.05]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.04), fur); leg.position.set(lx, 0.04, lz); g.add(leg); }
      g.add(body, head, tail);
      g.traverse((o) => { o.userData.pick = { kind: "cat", id: "cat" }; if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      this.scene3.add(g);
      this.cat = g;
      this.catParts = { body, head, tail };
    }
    const g = this.cat, p = this.catParts!;
    g.visible = floor === 1 || this.mode !== "walk";
    let scarf = p.head.userData.scarf as THREE.Mesh | undefined;
    if (c.scarf && !scarf) {
      scarf = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 8, 16), new THREE.MeshStandardMaterial({ color: "#DC2626", roughness: 0.9 }));
      scarf.rotation.y = Math.PI / 2;
      scarf.position.set(-0.02, -0.07, 0);
      p.head.add(scarf);
      p.head.userData.scarf = scarf;
    }
    if (scarf) scarf.visible = !!c.scarf;
    g.position.set(c.x, c.sofa ? 0.42 : 0, c.y - (c.sofa ? 0.5 : 0));
    // facing: screen-right (+1) is world +x/−z, screen-left is −x/+z
    g.rotation.y = c.dir > 0 ? Math.PI / 4 : (5 * Math.PI) / 4;
    const sleeping = c.mode === "sleep";
    g.scale.set(1, sleeping ? 0.6 : 1, sleeping ? 1.3 : 1);
    p.head.position.set(sleeping ? 0.14 : 0.2, sleeping ? 0.16 : c.mode === "walk" ? 0.24 : 0.3, 0);
    p.body.rotation.z = c.mode === "walk" || sleeping ? 0 : 0.5;
    p.tail.rotation.z = 0.5 + Math.sin(t * (c.mode === "purr" ? 7 : 2.2)) * 0.35;
    if (c.mode === "walk") g.position.y += Math.abs(Math.sin(c.walkPhase)) * 0.02;
  }

  private person(key: string, e: Parameters<typeof buildFigure>[0], guest: boolean) {
    let p = this.people.get(key);
    if (!p) {
      const fig = buildFigure(e, { outline: !this.opts.mobile, lowPoly: this.opts.mobile });
      fig.root.traverse((o) => (o.userData.pick = { kind: guest ? "guest" : "staff", id: key }));
      this.scene3.add(fig.root);
      const bubble = document.createElement("div");
      bubble.className = "bubble";
      bubble.style.display = "none";
      this.overlay.appendChild(bubble);
      p = { fig, id: key, guest, yaw: 0, bubble, html: "" };
      this.people.set(key, p);
    }
    return p;
  }

  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const st = this.sim.viewState();
    // level decorations and the cabinet the trophy shelf replaces
    this.office.levels.forEach((g, i) => (g.visible = i <= st.level));
    if (this.office.cabinetAtTrophy) this.office.cabinetAtTrophy.visible = st.level < 8;
    // your office: floor theme, and the logo and name on the meeting room TV
    if (st.look.theme !== this.themeSeen) {
      this.themeSeen = st.look.theme;
      this.office.paintFloor(st.look.theme);
    }
    const tvKey = `${st.look.name}|${st.look.logoSrc ?? ""}|${st.look.logo?.complete ? 1 : 0}`;
    if (tvKey !== this.tvSeen) {
      this.tvSeen = tvKey;
      this.office.drawTv(st.look.name, st.look.logo);
    }
    // the holder milestone banner
    if (st.milestone !== this.milestoneSeen) {
      this.milestoneSeen = st.milestone;
      this.office.drawBanner(st.milestone);
    }
    // the lobby stats screen: redrawn when the numbers change, and twice a second for the live dot
    const blink = Math.floor(st.t * 2);
    if (st.stats !== this.statsSeen || blink !== this.statsBlink) {
      this.statsSeen = st.stats;
      this.statsBlink = blink;
      this.office.drawStats(st.stats, st.t, st.news, st.lobby);
    }
    // the sliding doors follow the 2D simulation
    this.office.setDoors(st.doors);
    // the App Studio screen: redrawn when its state changes, and for the blinking dot while building
    const sBlink = st.studio.step >= 1 && st.studio.step <= 10 ? Math.floor(st.t * 2) : -1;
    if (st.studio !== this.studioSeen || sBlink !== this.studioBlink) {
      this.studioSeen = st.studio;
      this.studioBlink = sBlink;
      this.office.drawStudio(st.studio, st.t);
    }
    // floor 2: the Launch Studio screen and the lift doors
    const lBlink = st.launch.step >= 1 && st.launch.step <= 8 ? Math.floor(st.t * 2) : -1;
    if (st.launch !== this.launchSeen || lBlink !== this.launchBlink) {
      this.launchSeen = st.launch;
      this.launchBlink = lBlink;
      this.office.drawLaunch(st.launch, st.t);
    }
    const cBlink = st.commerce.step >= 1 && st.commerce.step <= 6 ? Math.floor(st.t * 2) : -1;
    if (st.commerce !== this.commerceSeen || cBlink !== this.commerceBlink) {
      this.commerceSeen = st.commerce;
      this.commerceBlink = cBlink;
      this.office.drawCommerce(st.commerce, st.t);
    }
    const crBlink = st.creative.step >= 1 && st.creative.step <= 5 ? Math.floor(st.t * 2) : -1;
    if (st.creative !== this.creativeSeen || crBlink !== this.creativeBlink) {
      this.creativeSeen = st.creative;
      this.creativeBlink = crBlink;
      this.office.drawCreative(st.creative, st.t);
    }
    this.office.setLift(st.lift);
    // floor 2 stands on floor 1 when you walk, and floats above it in the overview
    const up = this.office.up;
    up.visible = this.mode !== "walk" || this.floor >= 2;
    // floor 3 stays in the picture under floor 4 in the overview; walking, you only see your own floor
    this.office.up3.visible = this.mode === "walk" ? this.floor === 3 : this.floor >= 3;
    // floor 4 stays in the picture under floor 5 in the overview, like floor 3 under floor 4
    this.office.up4.visible = this.mode === "walk" ? this.floor === 4 : this.floor >= 4;
    this.office.up5.visible = this.floor === 5;
    if (this.floor === 5 && (st.podcast !== this.podcastSeen || Math.floor(st.t * 4) !== this.podcastBlink)) {
      this.podcastSeen = st.podcast;
      this.podcastBlink = Math.floor(st.t * 4);
      this.office.drawPodcast(st.podcast, st.t);
    }
    if (this.floor === 5 && (st.events !== this.eventsSeen || Math.floor(st.t * 2) !== this.eventsBlink)) {
      this.eventsSeen = st.events;
      this.eventsBlink = Math.floor(st.t * 2);
      this.office.drawEvents(st.events, st.t);
    }
    if (st.finance !== this.financeSeen || (this.floor === 4 && Math.floor(st.t * 4) !== this.financeBlink)) {
      this.financeSeen = st.finance;
      this.financeBlink = Math.floor(st.t * 4);
      if (this.office.up4.visible) this.office.drawFinance(st.finance, st.t);
    }
    if (st.people !== this.peopleSeen || (this.floor === 4 && Math.floor(st.t * 4) !== this.peopleBlink)) {
      this.peopleSeen = st.people;
      this.peopleBlink = Math.floor(st.t * 4);
      if (this.office.up4.visible) this.office.drawPeople(st.people, st.t);
    }
    if (st.legal !== this.legalSeen || (this.floor === 4 && Math.floor(st.t * 4) !== this.legalBlink)) {
      this.legalSeen = st.legal;
      this.legalBlink = Math.floor(st.t * 4);
      if (this.office.up4.visible) this.office.drawLegal(st.legal, st.t);
    }
    if (st.arena !== this.arenaSeen || (st.arena && Math.floor(st.t * 3) !== this.arenaBlink)) {
      this.arenaSeen = st.arena;
      this.arenaBlink = Math.floor(st.t * 3);
      this.office.drawArena(st.arena, st.t);
    }
    // the playtest TV animates its demo slowly when idle, and redraws as checks come in
    const pk = st.playtest ? Math.floor(st.t * 3) : Math.floor(st.t * 4);
    if (st.playtest !== this.playtestSeen || pk !== this.playtestBlink) {
      this.playtestSeen = st.playtest;
      this.playtestBlink = pk;
      if (this.office.up3.visible) this.office.drawPlaytest(st.playtest, st.t);
    }
    const qk = st.queue ? Math.floor(st.t * 3) : -1;
    if (st.queue !== this.queueSeen || qk !== this.queueBlink) {
      this.queueSeen = st.queue;
      this.queueBlink = qk;
      this.office.drawQueue(st.queue, st.t);
    }
    up.position.y += (this.upHeight() - up.position.y) * Math.min(1, dt * 6);
    const gap = up.position.y - UP_Y;
    this.office.shaft.visible = gap > 0.05;
    this.office.shaft.scale.y = Math.max(0.001, gap);
    // the ping-pong ball, on the same clock as the 2D table
    const ph = (st.t * 0.55) % 2, u = ph < 1 ? ph : 2 - ph;
    this.office.ball.position.set(7.15 + u * 1.7, 0.82 + Math.abs(Math.sin(u * Math.PI * 2)) * 0.28, 13.5);

    this.syncNight(st.night, st.blackout);
    this.syncDecor();
    this.syncDesks();
    this.syncCat(st.cat, st.t, st.floor);
    this.syncPets(st.pets, st.t);
    this.syncTrophy(st.eotw);
    this.hats = st.hats;

    // staff and guests
    const seen = new Set<string>();
    for (const c of st.chars) this.syncChar(c, st.now, st.t, dt, st.selected);
    for (const c of st.chars) seen.add(c.e.id);
    for (const g of st.guests) { this.syncGuest(g, st.t, dt, st.guestSelected); seen.add(`guest:${g.address}`); }
    for (const w of st.visitors) { this.syncVisitor(w, st.t, dt); seen.add(`visitor:${w.id}`); }
    for (const [k, p] of this.people) if (!seen.has(k)) { this.scene3.remove(p.fig.root); p.bubble.remove(); this.people.delete(k); }

    // the selection ring
    const selKey = st.selected ?? (st.guestSelected ? `guest:${st.guestSelected}` : null);
    const sel = selKey ? this.people.get(selKey) : undefined;
    this.ring.visible = !!sel;
    if (sel) { this.ring.position.set(sel.fig.root.position.x, sel.fig.root.position.y + 0.03, sel.fig.root.position.z); (this.ring.material as THREE.MeshBasicMaterial).color.set(st.guestSelected ? "#FFB020" : "#2F5BEA"); }

    // camera
    if (this.mode === "overview") {
      this.controls.update();
      const cp = this.camera.position;
      const w = this.office.walls;
      w.north.visible = cp.z > 0; w.west.visible = cp.x > 0; w.south.visible = cp.z < GRID_H; w.east.visible = cp.x < GRID_W;
      this.office.walls3.south.visible = cp.z < GRID_H;
      this.office.walls3.east.visible = cp.x < FLOOR3_W;
      // floor 3's front stays up under floor 4 (it's an outside wall then), and floor 4's own front hides
      if (this.floor === 4) { this.office.walls3.south.visible = true; this.office.walls3.east.visible = true; }
      this.office.walls4.south.visible = cp.z < GRID_H;
      this.office.walls4.east.visible = cp.x < FLOOR3_W;
      // and floor 4's front under floor 5
      if (this.floor === 5) { this.office.walls3.south.visible = true; this.office.walls3.east.visible = true; this.office.walls4.south.visible = true; this.office.walls4.east.visible = true; }
      this.office.walls5.south.visible = cp.z < GRID_H;
      this.office.walls5.east.visible = cp.x < FLOOR3_W;
      for (const c of this.office.ceiling) c.visible = false;
    } else {
      const bx = this.walk.x, bz = this.walk.z;
      this.stepWalk(dt);
      // in walk mode the camera is you: your avatar stands where you stand (and others see you there)
      const fx = -Math.sin(this.walk.yaw), fz = -Math.cos(this.walk.yaw);
      const facing: Facing = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? "+x" : "-x") : fz > 0 ? "+y" : "-y";
      this.sim.visitors.drive({ x: this.walk.x, y: this.walk.z + floorY(this.floor), facing, moving: Math.hypot(this.walk.x - bx, this.walk.z - bz) > 0.0005 });
      for (const w of [...Object.values(this.office.walls), ...Object.values(this.office.walls3), ...Object.values(this.office.walls4), ...Object.values(this.office.walls5)]) w.visible = true;
      for (const c of this.office.ceiling) c.visible = true;
      const { x, z, yaw, pitch } = this.walk;
      const eye = 1.55 + this.heightOf(this.floor);
      this.camera.position.set(x, eye, z);
      this.camera.lookAt(x - Math.sin(yaw) * Math.cos(pitch), eye + Math.sin(pitch), z - Math.cos(yaw) * Math.cos(pitch));
    }
    this.renderer.render(this.scene3, this.camera);
    this.placeBubbles();
    this.raf = requestAnimationFrame(this.frame);
  };

  private syncChar(c: Readonly<Char>, now: number, t: number, dt: number, selected: EmployeeId | null) {
    const p = this.person(c.e.id, c.e, false);
    const f = p.fig;
    const a = this.at(c.x + c.sitOffset.x, c.y + c.sitOffset.y);
    f.root.position.set(a.x, a.y, a.z);
    // everyone shows (both floors are in the picture); names and statuses only on the floor you picked
    f.root.visible = !c.ride && this.showsFloor(floorOf(c.y));
    if (!f.root.visible || floorOf(c.y) !== this.floor) {
      this.setBubble(p, "", "bubble");
      return;
    }
    this.turn(p, ROT[c.facing], dt);
    const walking = c.path.length > 0;
    let pose: Pose = "stand";
    if (walking) pose = "walk";
    else if (c.playing && c.talkUntil > now) pose = "swing";
    else if (c.sitting) pose = c.working && c.atHome ? "type" : "sit";
    else if (c.talkUntil > now) pose = "talk";
    const left = c.jumpUntil - now;
    poseFigure(f, pose, t + c.e.name.length, c.walkPhase, { mug: c.mug, jump: left > 0 ? Math.abs(Math.sin(left * 10)) * 0.15 : 0 });
    this.hatOn(f, this.hats);
    // bubbles: what they say first, then their status (same look as the 2D office)
    let html = "";
    let cls = "bubble";
    if (c.say && c.sayUntil > now) { html = `<b>${esc(c.e.name)}</b><span class="txt">${esc(c.say)}</span>`; cls = "bubble speech"; }
    else if (c.status) html = `<b>${esc(c.e.name)}</b><span class="txt">${esc(c.status)}</span>`;
    else if (this.hover === c.e.id || selected === c.e.id) html = `<b>${esc(c.e.name)}</b><span class="txt">${esc(c.e.role)}</span>`;
    this.setBubble(p, html, cls);
  }

  private syncGuest(g: Readonly<Guest>, t: number, dt: number, selected: string | null) {
    const key = `guest:${g.address}`;
    const p = this.person(key, g.e, true);
    p.fig.root.position.set(g.x, 0, g.y);
    p.fig.root.visible = this.mode !== "walk" || this.floor === 1;
    this.turn(p, ROT[g.facing], dt);
    poseFigure(p.fig, g.path.length ? "walk" : "stand", t + g.rank * 1.7, g.walkPhase, { mug: g.rank === 1 });
    const [bg, fg] = TAG[g.rank - 1] ?? TAG[2];
    const html = `<span class="guest-pill" style="background:${bg};color:${fg}">${esc(titleFor(g.rank))}</span>${selected === g.address ? `<span class="txt">${esc(g.address.slice(0, 6))}…${esc(g.address.slice(-4))}</span>` : ""}`;
    this.setBubble(p, this.floor === 1 ? html : "", "bubble guest-bubble");
  }

  private syncVisitor(w: Readonly<Walker>, t: number, dt: number) {
    const p = this.person(`visitor:${w.id}`, w.e, true);
    p.fig.root.userData.look ??= w.e;
    if (p.fig.root.userData.look !== w.e) {
      // a new look: rebuild the figure
      this.scene3.remove(p.fig.root);
      p.fig = buildFigure(w.e, { outline: !this.opts.mobile, lowPoly: this.opts.mobile });
      p.fig.root.traverse((o) => (o.userData.pick = { kind: "guest", id: `visitor:${w.id}` }));
      p.fig.root.userData.look = w.e;
      this.scene3.add(p.fig.root);
    }
    // your own figure is hidden while the walk camera is you, and everyone is shown on their own floor
    p.fig.root.visible = !(w.me && w.driven) && this.showsFloor(floorOf(w.y));
    const wa = this.at(w.x, w.y);
    p.fig.root.position.set(wa.x, wa.y, wa.z);
    this.turn(p, ROT[w.facing], dt);
    poseFigure(p.fig, w.moving || w.path.length ? "walk" : "stand", t, w.walkPhase, {});
    // holders: the streak colour (gold, then deeper with a longer hold streak), the same as the 2D tags
    const tag = w.tier > 0 ? STREAK_TAG[Math.min(3, Math.max(0, w.streak ?? 0)) as StreakLevel] : null;
    const style = w.me ? `background:#2F5BEA;color:#fff${tag ? `;box-shadow:0 0 0 2px ${tag.bg}` : ""}` : tag ? `background:${tag.bg};color:${tag.fg}` : "background:#fff;color:#0F172A";
    const html = p.fig.root.visible ? `<span class="guest-pill" style="${style}">${esc(w.me ? "You" : w.spec.name || "Visitor")}</span>` : "";
    this.setBubble(p, floorOf(w.y) === this.floor ? html : "", "bubble guest-bubble");
  }

  private turn(p: Person, target: number, dt: number) {
    let d = target - p.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    p.yaw += d * Math.min(1, dt * 12);
    p.fig.root.rotation.y = p.yaw;
  }

  private setBubble(p: Person, html: string, cls: string) {
    if (html !== p.html) {
      p.html = html;
      p.bubble.innerHTML = html;
      p.bubble.className = cls;
    }
    p.bubble.style.display = html ? "flex" : "none";
  }

  private placeBubbles() {
    const r = this.container.getBoundingClientRect();
    const v = new THREE.Vector3();
    const items: { p: Person; x: number; y: number; d: number }[] = [];
    for (const p of this.people.values()) {
      if (!p.html || !p.fig.root.visible) { if (!p.fig.root.visible) p.bubble.style.display = "none"; continue; }
      v.set(p.fig.root.position.x, p.fig.root.position.y + p.fig.parts.head.position.y + 0.42 + (p.fig.parts.head.parent?.position.y ?? 0), p.fig.root.position.z);
      const d = v.distanceTo(this.camera.position);
      v.project(this.camera);
      if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1 || (this.mode === "walk" && d > 14)) { p.bubble.style.display = "none"; continue; }
      items.push({ p, x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height, d });
    }
    // nearer bubbles on top
    items.sort((a, b) => b.d - a.d).forEach((it, i) => {
      it.p.bubble.style.transform = `translate(${Math.round(it.x)}px, ${Math.round(it.y)}px) translate(-50%, -100%)`;
      it.p.bubble.style.zIndex = String(i + 1);
    });
  }

  private stepWalk(dt: number) {
    let fwd = 0, side = 0;
    if (this.keys.has("w") || this.keys.has("arrowup")) fwd += 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) fwd -= 1;
    if (this.keys.has("a") || this.keys.has("arrowleft")) side -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) side += 1;
    if (this.joy) { fwd -= this.joy.dy / 50; side += this.joy.dx / 50; }
    const len = Math.hypot(fwd, side);
    if (len < 0.05) return;
    const speed = (this.keys.has("shift") ? 3.6 : 2.2) * Math.min(1, len);
    fwd /= Math.max(1, len); side /= Math.max(1, len);
    const { yaw } = this.walk;
    const dx = (-Math.sin(yaw) * fwd + Math.cos(yaw) * side) * speed * dt;
    const dz = (-Math.cos(yaw) * fwd - Math.sin(yaw) * side) * speed * dt;
    const ok = (nx: number, nz: number) => {
      const a = { x: Math.floor(this.walk.x), y: Math.floor(this.walk.z) }, b = { x: Math.floor(nx), y: Math.floor(nz) };
      if (b.x < 0 || b.y < 0 || b.x >= GRID_W || b.y >= GRID_H) return false;
      if (a.x === b.x && a.y === b.y) return true;
      const off = floorY(this.floor);
      const A = { x: a.x, y: a.y + off }, Bt = { x: b.x, y: b.y + off };
      if (!this.sim.visitors.canEnter(Bt.x, Bt.y)) return false; // the Holder Lounge
      return isWalkable(Bt.x, Bt.y) && (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1 || canStep(A, Bt));
    };
    if (ok(this.walk.x + dx, this.walk.z)) this.walk.x += dx;
    if (ok(this.walk.x, this.walk.z + dz)) this.walk.z += dz;
  }

  private pickAt(clientX: number, clientY: number): { kind: "staff" | "guest" | "cat"; id: string } | { kind: "hotspot"; id: Hotspot } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = [...(this.cat?.visible ? [this.cat] : []), ...[...this.people.values()].filter((p) => p.fig.root.visible).map((p) => p.fig.root), ...this.office.hotspots.filter((h) => { for (let o: THREE.Object3D | null = h; o; o = o.parent) if (!o.visible) return false; return true; }), ...(this.floor === 1 ? this.deskHits : [])];
    for (const hit of ray.intersectObjects(targets, true)) {
      const pk = hit.object.userData.pick as { kind: "staff" | "guest" | "cat"; id: string } | undefined;
      if (pk) return pk;
      const hs = hit.object.userData.hotspot as Hotspot | undefined;
      if (hs) return { kind: "hotspot", id: hs };
    }
    return null;
  }

  private click(clientX: number, clientY: number) {
    const hit = this.pickAt(clientX, clientY);
    if (!hit) { this.sim.pick(null); this.sim.pickGuest(null); return; }
    if (hit.kind === "cat") this.sim.petCat();
    else if (hit.kind === "staff") this.sim.pick(hit.id as EmployeeId);
    else if (hit.id.startsWith("visitor:")) this.sim.pickVisitor(hit.id.slice(8));
    else if (hit.kind === "guest") this.sim.pickGuest(hit.id.replace(/^guest:/, ""));
    else this.sim.openHotspot(hit.id as Hotspot);
  }

  private bindInput() {
    const cv = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, ev: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(ev, fn as EventListener, o);
      this.disposers.push(() => el.removeEventListener(ev, fn as EventListener));
    };
    on(cv, "pointerdown", (e) => {
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, yaw: this.walk.yaw, pitch: this.walk.pitch };
    });
    on(cv, "pointermove", (e) => {
      if (this.drag && this.drag.id === e.pointerId) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (Math.hypot(dx, dy) > 6) this.drag.moved = true;
        if (this.mode === "walk" && this.drag.moved) {
          this.walk.yaw = this.drag.yaw + dx * 0.005;
          this.walk.pitch = Math.max(-0.9, Math.min(0.6, this.drag.pitch + dy * 0.004));
        }
      } else if (!this.opts.mobile && e.pointerType === "mouse") {
        const hit = this.pickAt(e.clientX, e.clientY);
        this.hover = hit?.kind === "staff" ? hit.id : null;
        cv.style.cursor = hit ? "pointer" : this.mode === "walk" ? "grab" : "default";
      }
    });
    on(cv, "pointerup", (e) => {
      if (this.drag && this.drag.id === e.pointerId && !this.drag.moved) this.click(e.clientX, e.clientY);
      this.drag = null;
    });
    on(cv, "pointercancel", () => (this.drag = null));
    on(window, "keydown", (e) => {
      if (this.mode !== "walk") return;
      const tgt = e.target as HTMLElement;
      if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) { this.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); }
      if (k === "escape") this.setMode("overview");
    });
    on(window, "keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    on(window, "blur", () => this.keys.clear());
    // the touch stick for walking on phones
    const stick = this.joyEl.querySelector("span") as HTMLSpanElement;
    on(this.joyEl, "pointerdown", (e) => { this.joyEl.setPointerCapture(e.pointerId); this.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 }; e.stopPropagation(); });
    on(this.joyEl, "pointermove", (e) => {
      if (!this.joy || this.joy.id !== e.pointerId) return;
      const dx = e.clientX - this.joy.x0, dy = e.clientY - this.joy.y0, l = Math.hypot(dx, dy), k = l > 50 ? 50 / l : 1;
      this.joy.dx = dx * k; this.joy.dy = dy * k;
      stick.style.transform = `translate(${this.joy.dx}px, ${this.joy.dy}px)`;
    });
    const end = () => { this.joy = null; stick.style.transform = ""; };
    on(this.joyEl, "pointerup", end);
    on(this.joyEl, "pointercancel", end);
  }
}

/** Can this browser draw the 3D office? */
export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** A simple 3D model of the second office pet, in the same blocky style as Biscuit. */
function buildPet3D(kind: PetKind): { g: THREE.Group; tail: THREE.Object3D | null } {
  const g = new THREE.Group();
  const M = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  let tail: THREE.Object3D | null = null;
  if (kind === "dog") {
    const fur = M("#D9A066"), dark = M("#A86B35");
    add(new THREE.BoxGeometry(0.44, 0.2, 0.2), fur, 0, 0.2, 0);
    for (const [lx, lz] of [[0.15, 0.07], [0.15, -0.07], [-0.15, 0.07], [-0.15, -0.07]]) add(new THREE.BoxGeometry(0.06, 0.12, 0.06), dark, lx, 0.06, lz);
    add(new THREE.BoxGeometry(0.17, 0.16, 0.16), fur, 0.27, 0.34, 0);
    add(new THREE.BoxGeometry(0.08, 0.07, 0.09), M("#F5DEB8"), 0.38, 0.31, 0);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.12, 0.05), dark, 0.24, 0.32, s * 0.1);
    add(new THREE.BoxGeometry(0.03, 0.03, 0.17), M("#DC2626"), 0.2, 0.27, 0);
    tail = add(new THREE.BoxGeometry(0.03, 0.18, 0.03), fur, -0.23, 0.26, 0);
    (tail as THREE.Mesh).geometry.translate(0, 0.08, 0);
  } else if (kind === "rabbit") {
    const fur = M("#C9C3BC"), pink = M("#F4A7B9");
    add(new THREE.SphereGeometry(0.12, 12, 10), fur, 0, 0.12, 0).scale.set(1.3, 1, 1);
    add(new THREE.SphereGeometry(0.08, 12, 10), fur, 0.14, 0.22, 0);
    for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.03, 0.16, 0.05), fur, 0.12, 0.36, s * 0.035); add(new THREE.BoxGeometry(0.032, 0.11, 0.025), pink, 0.135, 0.36, s * 0.035); }
    add(new THREE.SphereGeometry(0.04, 8, 6), M("#F8F5F1"), -0.16, 0.14, 0);
  } else {
    const body = M("#3B82F6");
    add(new THREE.SphereGeometry(0.08, 12, 10), body, 0, 0.12, 0).scale.set(1.2, 1, 1);
    add(new THREE.SphereGeometry(0.055, 12, 10), body, 0.08, 0.21, 0);
    add(new THREE.SphereGeometry(0.05, 10, 8), M("#FDE68A"), 0.05, 0.1, 0);
    const beak = add(new THREE.ConeGeometry(0.02, 0.06, 6), M("#F59E0B"), 0.15, 0.21, 0);
    beak.rotation.z = -Math.PI / 2;
    tail = add(new THREE.BoxGeometry(0.1, 0.02, 0.06), M("#1D4ED8"), -0.12, 0.14, 0);
  }
  return { g, tail };
}
