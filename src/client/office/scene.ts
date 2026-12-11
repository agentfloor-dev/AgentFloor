// The living office: camera, render loop, characters, status bubbles, idle life and an awaitable
// animation API used by the task orchestrator.
import { arrangeUi, setBaseBlocked, shownItems, useArrange } from "./arrange";
import { drawDecorItem } from "./decorItems";
import { HIRE_IDS, TEAM, TEAM_BY_ID, type Employee, type EmployeeId } from "../../shared/team";
import { backDrawables, drawGround, drawSky, frontDrawables, WORLD } from "./outdoor";
import { buildingHull, drawNight, drawSnow, drawSnowGround, drawStars, drawWinterTree, isWinterSeason, nightLevel, WINTER_TREE } from "./ambience";
import { CAT_NAME, drawCat, OfficeCat } from "./cat";
import {
  backWallX,
  backWallY,
  box,
  chairBack,
  chairBackDepth,
  chairSeat,
  glassDoor,
  drawCharacter,
  drawFurniture,
  drawVisitorDesk,
  setClaimedDesks,
  flatRect,
  floorTile,
  glassSegment,
  wallSegment,
  headTopOffset,
  iso,
  TH,
  TW,
  wallPanelY,
} from "./draw";
import {
  COFFEE_SPOTS,
  FURNITURE,
  GRID_H,
  GRID_W,
  HOME_SEATS,
  LOUNGE_SPOTS,
  MEETING_SEATS,
  MEETING_STANDS,
  BREAK_SPOTS,
  PARTITIONS,
  STANDS_AT_HOME,
  STRETCH_SPOTS,
  STUDIO_SCREEN,
  SPARE_CHAIRS,
  TERRACE_X,
  COMMERCE_SCREEN,
  CREATIVE_SCREEN,
  DOORS,
  type Door,
  NORTH_WINDOWS,
  WEST_WINDOWS,
  type Facing,
  type Spot,
  type Tile,
  tileKey,
  visitSpotFor,
  zoneAt,
} from "./layout";
import { findPath } from "./path";
import { PERSONAS } from "./personas";
import { LAUGHS, PINGPONG, pickExchange, SOLO } from "./smalltalk";
import { decorItems, decorTiles, drawDecorFloor, drawDecorWalls, drawStatsWall, TROPHY_TILE, trophyQuad } from "./decor";
import type { LobbyNews } from "../../shared/news";
import type { DayStats, LobbyContest, LobbyExtra } from "./statsboard";
import { COMMERCE_BOARD, CREATIVE_BOARD, drawStudioScreen, STUDIO_IDLE, type StudioState } from "./studioboard";
import { FLOOR2_Y, floorOf, floorY, FLOORS as FLOOR_IDS, liftOn, type FloorId } from "../../shared/grid";
import { isRide } from "./path";
import type { ArenaState } from "./agentboard";
import { drawFloor1Facade, drawFloor2Facade, drawFloor3Facade, drawFloor3Static, drawFloor4Facade, drawFloor4Static, drawFloor5Static, drawLiftDoor, drawUpperStatic, railings, terraceWallSlice, UP_H, type FinanceScreenState, type LegalScreenState, type PeopleScreenState, type PodcastScreenState, type EventsScreenState } from "./upstairs";
import { BANNER, drawPartyBanner, PARTY_LINES } from "./party";
import { drawLoungeSign, LOUNGE_SIGN } from "./loungeSign";
import { drawOfficeScreen, FLOORS, type OfficeTheme } from "./theme";
import { boardQuad, WallBoard } from "./wallboard";
import type { Card } from "../board/cards";
import type { Pt } from "./draw";
import { Guests, type HolderGuest } from "./guests";
import { Visitors, type AvatarSpec } from "./visitors";
import { ALLHANDS_LINES, COFFEE_LINES, DARK_LINES, HOLIDAY_LINES, OFFICE_EVENTS, PIZZA_LINES, ZOOMIES_LINES, type OfficeEventId } from "./events";
import { DOOR_SECONDS, openDoors, partyCountdown, PARTY_CHATTER, PARTY_SECONDS, PARTY_TALK, type AdventDoor } from "../../shared/holiday";
import type { PetKind } from "../../shared/weekly";
import { drawPet, OfficePet } from "./pet";

export type Hotspot = "board" | "trophies" | "files" | `desk:${number}`;

/** Little symbols that float up from someone who is working. */
const WORK_ICONS: Partial<Record<EmployeeId, string[]>> = {
  jason: ["📋", "✔️", "💼"],
  hana: ["🔍", "📖", "🌐"],
  leo: ["✍️", "💬", "📝"],
  sofia: ["📊", "∑", "📈"],
  kenji: ["📐", "🎨", "✨"],
  pablo: ["🖌️", "🎨", "✨"],
  omar: ["</>", "{ }", "🐞"],
  chloe: ["📣", "💡", "📈"],
  grace: ["📝", "✅"],
  elena: ["🌍", "あ", "¡Hola!"],
  ravi: ["</>", "📱", "🎨"],
  lucia: ["🗂️", "✅", "📅"],
  lukas: ["💶", "📈", "∑"],
  amara: ["⚖️", "📜", "§"],
  diego: ["🤝", "📞", "💼"],
  yuna: ["🎬", "🎞️", "▶️"],
  ingrid: ["🔎", "✅", "❓"],
  viktor: ["⛓️", "🔗", "0x"],
  theo: ["♟️", "🧭", "📈"],
  clara: ["🗒️", "🎯", "✅"],
  henrik: ["🧩", "📐", "🗂️"],
  aiko: ["🎨", "📱", "✨"],
  mateo: ["📱", "</>", "⚡"],
  felix: ["{ }", "🔌", "</>"],
  priya: ["🗄️", "🔑", "∑"],
  zoe: ["🐞", "🔍", "✅"],
  kofi: ["🔒", "🛡️", "🔑"],
  bruno: ["🚀", "⚙️", "✅"],
  ada: ["👀", "✔️", "📋"],
  marcus: ["🚀", "🎯", "📈"],
  sienna: ["✨", "🎨", "💬"],
  hugo: ["🔎", "📈", "🔑"],
  freya: ["📅", "📱", "💬"],
  rafael: ["📣", "🎯", "💸"],
  oscar: ["✉️", "📬", "✅"],
  camille: ["📰", "🖊️", "🎤"],
  jonas: ["📊", "📈", "∑"],
  owen: ["🛒", "🎯", "📦"],
  margot: ["🏷️", "✍️", "🔎"],
  arjun: ["💲", "∑", "🧮"],
  elif: ["💬", "🤝", "✅"],
  sven: ["📦", "🚚", "🏷️"],
  beatriz: ["⭐", "💬", "📊"],
  dante: ["🎬", "💡", "🎯"],
  hazel: ["✍️", "⏱️", "💬"],
  soren: ["🎞️", "✏️", "✨"],
  valentina: ["🖼️", "🎨", "✨"],
  kwame: ["🎙️", "🎧", "🎵"],
  nadia: ["📜", "🔍", "✅"],
  felipe: ["📊", "🧮", "📈"],
  ines: ["🔗", "📊", "🐋"],
  tobias: ["🛡️", "🔒", "🚫"],
  mei: ["📝", "📚", "✨"],
};

function inPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export type Tone = "idle" | "walk" | "work" | "wait";

export type Target =
  | { kind: "home" }
  | { kind: "visit"; id: EmployeeId }
  | { kind: "meeting"; seat?: number }
  | { kind: "lounge"; spot: number }
  | { kind: "coffee"; spot: number }
  | { kind: "break"; spot: number }
  | { kind: "tile"; x: number; y: number; facing?: Facing };

export interface Char {
  e: Employee;
  x: number;
  y: number;
  path: Tile[];
  facing: Facing;
  sitting: boolean;
  sitOffset: { x: number; y: number };
  atHome: boolean;
  walkPhase: number;
  working: boolean;
  status: string;
  tone: Tone;
  statusUntil: number;
  busy: boolean;
  /** Sent somewhere by the visitor (meeting room, sofa, coffee); stays until sent back. */
  held: boolean;
  idleToken: object | null;
  nextIdleAt: number;
  arrive: { resolve: (ok: boolean) => void; spot: Spot; sit: boolean; home: boolean } | null;
  walkDeadline: number;
  reserved: string | null;
  jumpUntil: number;
  bubble: HTMLDivElement;
  bubbleText: string;
  /** Hanging out in the lounge after "take a break" (sofa, coffee bar or standing). */
  onBreak: boolean;
  say: string;
  sayUntil: number;
  talkUntil: number;
  mug: boolean;
  playing: boolean;
  /** inside the lift, on the way to another floor */
  ride: { until: number; to: { x: number; y: number }; from: FloorId } | null;
}

const WALK_SPEED = 2.6; // tiles per second
/** Seconds inside the lift between the floors. */
const RIDE_S = 1.7;
/** How many storeys above the ground floor a floor is drawn in 2D (height units). */
const rise = (f: FloorId) => (f - 1) * UP_H;
const now = () => performance.now() / 1000;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class OfficeScene {
  private ctx: CanvasRenderingContext2D;
  /** A small live view of the other floor (2D), drawn a few times a second. */
  private mini: HTMLCanvasElement | null = null;
  private miniTick = 0;
  private chars = new Map<EmployeeId, Char>();
  private reservations = new Map<string, EmployeeId>();
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  private userMovedCamera = false;
  private raf = 0;
  private last = 0;
  private t = 0;
  private resizeObs: ResizeObserver;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; ox: number; oy: number; moved: boolean } | null = null;
  private pinch: { dist: number; scale: number } | null = null;
  private hovered: EmployeeId | null = null;
  private hoverSpot: Hotspot | null = null;
  selected: EmployeeId | null = null;
  private dt = 0;
  private level = 1;
  private trophies = 0;
  private art: HTMLImageElement | null = null;
  private stats: DayStats | null = null;
  /** verified Robinhood Chain news for the lobby screen (Paparazzi), or null */
  private news: LobbyNews | null = null;
  private studio: StudioState = STUDIO_IDLE;
  private launch: StudioState = STUDIO_IDLE;
  private commerce: StudioState = STUDIO_IDLE;
  private creative: StudioState = STUDIO_IDLE;
  /** the screens hung on floor 2's glass (Commerce Desk, Creative Studio): drawn once per change, copied in tile slices */
  private glassCanvas = new Map<string, { canvas: HTMLCanvasElement; drawn: { s: StudioState; blink: number } | null }>();
  /** Which floor the 2D view shows. */
  private floor: FloorId = 1;
  /** While floor 3 is shown, floor 2 is drawn in two parts (its rooms, then the terrace): which one. */
  private xPart: ((x: number) => boolean) | null = null;
  /** The Agent Studio test arena screen (null: waiting for an agent). */
  private arena: ArenaState | null = null;
  /** Game Studio's playtest TV (null: the TV plays its demo). */
  private playtest: ArenaState | null = null;
  /** Support Desk's queue screen (null: all caught up). */
  private queue: ArenaState | null = null;
  private floorListeners = new Set<(f: FloorId) => void>();
  /** how far each lift door is open (floor 1, floor 2) */
  private liftOpen: number[] = [0, 0, 0, 0, 0];
  /** how far each sliding door is open, 0 (closed) to 1 */
  private doors = new Map<string, number>();
  private milestone: number | null = null;
  /** the power cut of an office event (seconds on the scene clock) */
  private blackout = { from: 0, until: 0 };
  /** who an office event moved (they go back to their desks when it ends) */
  private eventMoved = new Set<EmployeeId>();
  private look: { theme: OfficeTheme; name: string; logo: HTMLImageElement | null; logoSrc: string | null } = { theme: "classic", name: "", logo: null, logoSrc: null };

  /** Your office: name and logo on the meeting room screen, and the floor colours. */
  setOfficeLook(name: string, logo: string | null, theme: OfficeTheme) {
    this.look.name = name;
    this.look.theme = theme;
    if (logo !== this.look.logoSrc) {
      this.look.logoSrc = logo;
      if (logo) {
        const img = new Image();
        img.src = logo;
        this.look.logo = img;
      } else this.look.logo = null;
    }
  }
  private wallBoard = new WallBoard();
  private hotspotListeners: ((h: Hotspot) => void)[] = [];
  private nextBreakTick = 0;
  private pingPongOn = false;
  private timers: { at: number; fn: () => void }[] = [];
  private floaters: { x: number; y: number; text: string; born: number; floor: FloorId }[] = [];
  private nextFloat = new Map<EmployeeId, number>();

  private selectListeners: ((id: EmployeeId | null) => void)[] = [];
  private guests = new Guests();
  /** your avatar and the other people looking at the office */
  readonly visitors = new Visitors();
  private visitorListeners: ((id: string) => void)[] = [];
  private guestSelected: string | null = null;
  private guestListeners: ((g: HolderGuest | null) => void)[] = [];
  private statusListeners: ((id: EmployeeId, text: string, tone: Tone) => void)[] = [];
  private heldListeners: ((ids: EmployeeId[]) => void)[] = [];

  private overlayEl: HTMLDivElement;
  constructor(
    private canvas: HTMLCanvasElement,
    overlay: HTMLDivElement,
  ) {
    this.overlayEl = overlay;
    this.ctx = canvas.getContext("2d")!;
    for (const e of TEAM) this.addChar(e);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas.parentElement ?? canvas);
    this.bindInput();
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    for (const c of this.chars.values()) c.bubble.remove();
    this.roomBubble?.remove();
    this.breakBubble?.remove();
  }

  /** Put someone in the office, at their desk. */
  private addChar(e: Employee) {
    const seat = HOME_SEATS[e.id];
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.style.display = "none";
    this.overlayEl.appendChild(bubble);
    this.chars.set(e.id, {
      e,
      x: seat.x + 0.5,
      y: seat.y + 0.5,
      path: [],
      facing: seat.facing,
      sitting: !STANDS_AT_HOME[e.id],
      sitOffset: { x: 0, y: 0 },
      atHome: true,
      walkPhase: 0,
      working: false,
      status: "",
      tone: "idle",
      statusUntil: 0,
      busy: false,
      held: false,
      idleToken: null,
      nextIdleAt: now() + rand(8, 40),
      arrive: null,
      walkDeadline: 0,
      ride: null,
      reserved: null,
      jumpUntil: 0,
      bubble,
      bubbleText: "",
      onBreak: false,
      say: "",
      sayUntil: 0,
      talkUntil: 0,
      mug: false,
      playing: false,
    });
  }

  /** The visitor's own hires come and go (Hire your own): add or remove them at their desks. */
  setHires(ids: readonly EmployeeId[]) {
    for (const id of HIRE_IDS) {
      const want = ids.includes(id);
      const c = this.chars.get(id);
      if (want && !c) this.addChar(TEAM_BY_ID[id]);
      else if (!want && c) {
        this.release(c);
        c.bubble.remove();
        this.chars.delete(id);
        if (this.selected === id) this.pick(null);
      }
    }
  }

  // ------------------------------------------------------------------------------------------
  // Public API

  /** Office level (1–10): decides which upgrades are visible and which tiles they block. */
  setLevel(level: number) {
    if (level === this.level) return;
    this.level = level;
    this.blockDecor();
  }
  private blockDecor() {
    setBaseBlocked([...decorTiles(this.level), ...(this.winter() ? [WINTER_TREE] : [])]);
  }

  // ---- your own office: the decor you place (see arrange.ts) ------------------------------------
  private arrangeHover: { x: number; y: number } | null = null;
  private arrangeListeners: ((note: string) => void)[] = [];
  /** A message about a placement that didn't work ("That spot isn't free."). */
  onArrangeNote(fn: (note: string) => void) {
    this.arrangeListeners.push(fn);
    return () => {
      this.arrangeListeners = this.arrangeListeners.filter((x) => x !== fn);
    };
  }
  /** The floor tile under a screen point (on the floor being shown). */
  private tileAt(px: number, py: number) {
    const up = this.shift(floorY(this.floor));
    const w = { x: (px - this.ox) / this.scale - up.x, y: (py - this.oy) / this.scale - up.y };
    const a = w.x / (TW / 2), b = w.y / (TH / 2);
    return { x: Math.floor((a + b) / 2), y: Math.floor((b - a) / 2) + floorY(this.floor) };
  }

  // ---- office life: the cat, nights on the visitor's clock, winter decor ------------------------
  readonly cat = new OfficeCat((a, b) => findPath(a, b));
  private autoNight = true;
  private seasonal = true;
  private nightK = 0;
  private nightCheckedAt = -1;
  /** Night that follows your clock, and seasonal decor (both on unless switched off in "Your office"). */
  setAmbience(autoNight: boolean, seasonal: boolean) {
    this.autoNight = autoNight;
    this.seasonal = seasonal;
    this.nightCheckedAt = -1;
    this.blockDecor();
  }
  private winter() {
    return this.seasonal && isWinterSeason();
  }
  /** How dark it is right now (0 day … 1 night). */
  night() {
    return this.nightK;
  }

  setTrophies(n: number) {
    this.trophies = n;
  }

  /** Visitors' own desks on App Studio's free desk ends (one per slot, null = the shared table as usual). */
  private visitorDesks: { slot: number; at: { x: number; y: number; seatSide: string }; desk: { name: string; thing: string; color: string; pin?: { kind: string }; mine?: boolean } }[] = [];
  /** the visitors' desks shown now (the 3D view draws the same ones) */
  shownDesks() {
    return this.visitorDesks;
  }
  setVisitorDesks(list: { slot: number; at: { x: number; y: number; seatSide: string }; desk: { name: string; thing: string; color: string; pin?: { kind: string }; mine?: boolean } }[]) {
    this.visitorDesks = list;
    setClaimedDesks(list.map((d) => `${d.at.x},${d.at.y}`));
  }

  setWallArt(dataUrl: string | null) {
    if (!dataUrl) {
      this.art = null;
      return;
    }
    const img = new Image();
    img.src = dataUrl;
    this.art = img;
  }

  /** Today's numbers for the lobby screen. */
  setStats(stats: DayStats | null) {
    this.stats = stats;
  }

  /** Headlines and breaking alerts for the lobby screen (it takes turns with the day's numbers). */
  setNews(news: LobbyNews | null) {
    this.news = news && (news.stories.length || news.breaking.length) ? news : null;
  }

  /** Draw the other floor into this canvas too (null to stop). */
  setMini(c: HTMLCanvasElement | null) {
    this.mini = c;
    if (c) this.renderMini();
  }

  /** The other floor, fitted into the mini canvas: the same drawing as the main view, swapped in for one frame. */
  private renderMini() {
    const m = this.mini;
    if (!m || !m.isConnected) return;
    const w = m.clientWidth, h = m.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (m.width !== Math.round(w * dpr)) m.width = Math.round(w * dpr);
    if (m.height !== Math.round(h * dpr)) m.height = Math.round(h * dpr);
    const other: FloorId = this.miniFloor();
    const minX = iso(-1, GRID_H + 1).x, maxX = iso(GRID_W + 1, -1).x;
    const minY = iso(0, 0, 2.3 + rise(other)).y - 10, maxY = iso(GRID_W, GRID_H + 1).y;
    const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
    const saved = { ctx: this.ctx, canvas: this.canvas, ox: this.ox, oy: this.oy, scale: this.scale, dpr: this.dpr, floor: this.floor };
    this.ctx = m.getContext("2d")!;
    this.canvas = m;
    this.floor = other;
    this.scale = scale;
    this.dpr = dpr;
    this.ox = w / 2 - ((minX + maxX) / 2) * scale;
    this.oy = h / 2 - ((minY + maxY) / 2) * scale;
    try {
      this.render();
    } finally {
      Object.assign(this, saved);
    }
  }

  /** Which floor the 2D view shows. */
  getFloor(): FloorId {
    return this.floor;
  }
  setFloor(f: FloorId) {
    if (f === this.floor) return;
    this.lastFloor = this.floor;
    this.floor = f;
    this.hovered = null;
    if (this.selected && floorOf(this.chars.get(this.selected)?.y ?? 0) !== f) {
      this.selected = null;
      for (const l of this.selectListeners) l(null);
    }
    if (!this.userMovedCamera) this.fitCamera();
    for (const l of this.floorListeners) l(f);
  }
  onFloor(fn: (f: FloorId) => void) {
    this.floorListeners.add(fn);
    return () => this.floorListeners.delete(fn);
  }
  /** Who is working, walking or riding on each floor (the floor switcher shows it). */
  floorActivity(): Record<FloorId, number> {
    const out: Record<FloorId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const c of this.chars.values()) if (c.busy) out[floorOf(c.ride ? c.ride.to.y : c.y)]++;
    return out;
  }
  /** Which floor someone is on (or riding to). */
  floorFor(id: EmployeeId): FloorId {
    const c = this.chars.get(id)!;
    return floorOf(c.ride ? c.ride.to.y : c.y);
  }

  /** World offset of an upper floor in the 2D view: its rows are drawn on top of the one below, a storey up each. */
  private shift(y: number) {
    const f = floorOf(y), fy = floorY(f);
    return { x: fy * 32, y: -fy * 16 - rise(f) * 40 };
  }
  /** The floor the mini view shows: the one you were last on, else the next one down. */
  private lastFloor: FloorId = 2;
  miniFloor(): FloorId {
    return this.lastFloor !== this.floor ? this.lastFloor : this.floor === 1 ? 2 : 1;
  }
  /** Is this position on the floor being shown? */
  private shown(y: number) {
    return floorOf(y) === this.floor;
  }

  /** Podcast Studio's on-air screen on floor 5 (null: a sample episode). */
  private podcast: PodcastScreenState | null = null;
  setPodcastScreen(p: PodcastScreenState | null) {
    this.podcast = p;
  }
  /** Events Desk's board on floor 5 (null: a sample meetup). */
  private events: EventsScreenState | null = null;
  setEventsScreen(p: EventsScreenState | null) {
    this.events = p;
  }
  /** Finance Desk's screen on floor 4 (null: a sample month). */
  private finance: FinanceScreenState | null = null;
  setFinanceScreen(f: FinanceScreenState | null) {
    this.finance = f;
  }
  /** People Desk's pipeline screen on floor 4 (null: a sample role). */
  private legal: LegalScreenState | null = null;
  /** Legal Desk's contract screen on floor 4 (null: the sample). */
  setLegalScreen(p: LegalScreenState | null) {
    this.legal = p;
  }
  private people: PeopleScreenState | null = null;
  setPeopleScreen(p: PeopleScreenState | null) {
    this.people = p;
  }
  /** The Agent Studio test arena screen on floor 3 (null: waiting for the next agent). */
  setArena(a: ArenaState | null) {
    this.arena = a;
  }
  /** Game Studio's playtest TV on floor 3 (null: the TV plays its demo). */
  setPlaytest(p: ArenaState | null) {
    this.playtest = p;
  }
  /** Support Desk's queue screen on floor 3 (null: all caught up). */
  setQueue(q: ArenaState | null) {
    this.queue = q;
  }
  /** The Launch Studio screen on floor 2. */
  setLaunch(patch: Partial<StudioState> | null) {
    this.launch = patch ? { ...this.launch, ...patch } : STUDIO_IDLE;
  }
  /** The Commerce Desk screen on floor 2. */
  setCommerce(patch: Partial<StudioState> | null) {
    this.commerce = patch ? { ...this.commerce, ...patch } : STUDIO_IDLE;
  }
  /** The Creative Studio screen on floor 2. */
  setCreative(patch: Partial<StudioState> | null) {
    this.creative = patch ? { ...this.creative, ...patch } : STUDIO_IDLE;
  }
  /** A glass screen as a picture (2x for sharpness), redrawn only when it changes. */
  private glassScreen(key: "commerce" | "creative") {
    const S = key === "commerce" ? COMMERCE_SCREEN : CREATIVE_SCREEN;
    const board = key === "commerce" ? COMMERCE_BOARD : CREATIVE_BOARD;
    const w = (S.x1 - S.x0) * 32, h = (S.z1 - S.z0) * 40;
    const s = this[key];
    const blink = s.step >= 1 && s.step <= board.ids.length ? Math.floor(this.t * 2) % 2 : -1;
    let slot = this.glassCanvas.get(key);
    if (!slot) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * 2);
      canvas.height = Math.round(h * 2);
      slot = { canvas, drawn: null };
      this.glassCanvas.set(key, slot);
    }
    if (slot.drawn?.s !== s || slot.drawn.blink !== blink) {
      const g = slot.canvas.getContext("2d")!;
      g.setTransform(2, 0, 0, 2, 0, 0);
      g.clearRect(0, 0, w, h);
      drawStudioScreen(g, w, h, s, this.t, board);
      slot.drawn = { s, blink };
    }
    return { img: slot.canvas, w, h };
  }

  /** The App Studio screen: who is working on the app, bugs, security findings, the verdict. */
  setStudio(patch: Partial<StudioState> | null) {
    this.studio = patch ? { ...this.studio, ...patch } : STUDIO_IDLE;
  }

  setBoard(cards: Card[]) {
    this.wallBoard.set(cards);
  }

  /** Clicks on the wall task board or the trophy shelf. */
  onHotspot(cb: (h: Hotspot) => void) {
    this.hotspotListeners.push(cb);
  }

  /** "📁 Saved" pops up over the file cabinets when a result is filed. */
  fileSaved() {
    for (const f of FURNITURE) {
      if (f.kind !== "cabinet" || (this.level >= 8 && f.x === TROPHY_TILE.x && f.y === TROPHY_TILE.y)) continue;
      const p = iso(f.x + 0.5, f.y + 0.5, 1.6), d = this.shift(f.y);
      this.floaters.push({ x: p.x + d.x, y: p.y + d.y, text: "📁 Saved", born: now(), floor: floorOf(f.y) });
    }
  }

  cheerAll() {
    this.cheer(TEAM.map((e) => e.id));
  }

  /** The holder milestone banner on the back wall (null takes it down). */
  setMilestone(n: number | null) {
    this.milestone = n;
  }

  /** A holder milestone was reached: the whole team cheers, Jason thanks everyone. */
  party(n: number) {
    const ids = TEAM.map((e) => e.id);
    for (let i = 0; i < 3; i++) this.after(i * 1.3, () => this.cheer(ids));
    const jason = this.chars.get("jason");
    const rosa = this.chars.get("rosa");
    if (jason) this.speak(jason, `${n.toLocaleString("en-US")} holders. Thank you!`, 4);
    if (rosa) this.after(1.4, () => this.speak(rosa, "Cake's at the coffee bar!", 3.2));
    const others = ids.filter((id) => id !== "jason" && id !== "rosa").sort(() => Math.random() - 0.5).slice(0, 4);
    others.forEach((id, i) => this.after(0.7 + i * 0.8, () => {
      const c = this.chars.get(id);
      if (c) this.speak(c, PARTY_LINES[(i + Math.floor(Math.random() * PARTY_LINES.length)) % PARTY_LINES.length], 2.2);
    }));
  }

  // ---- office events (see events.ts): small things that happen on the floor once an hour ----

  /** How dark a power cut makes it now: 0, or up to 0.9 with a flicker as the lights come back. */
  blackoutK(): number {
    const t = now(), b = this.blackout;
    if (t < b.from || t > b.until) return 0;
    const into = t - b.from, left = b.until - t;
    if (into < 0.5) return into < 0.12 || (into > 0.25 && into < 0.35) ? 0.9 : 0; // flick, flick, out
    if (left < 1.4) return Math.floor(left * 9) % 2 ? 0.9 : 0; // the lights stutter back
    return 0.9;
  }

  /** People on floor 1 who are free (no task, not sent somewhere by the visitor, at their desk), shuffled. */
  private freeOnFloor1(n: number, not: EmployeeId[] = []): Char[] {
    return [...this.chars.values()]
      .filter((c) => !c.busy && !c.held && c.atHome && !c.path.length && this.floorFor(c.e.id) === 1 && !not.includes(c.e.id))
      .sort(() => Math.random() - 0.5)
      .slice(0, n);
  }
  private freeChar(id: EmployeeId): Char | null {
    const c = this.chars.get(id);
    return c && !c.busy && !c.held && this.floorFor(id) === 1 ? c : null;
  }
  private moveFor(c: Char, action: "meeting" | "coffee" | "break" | "stand", delay: number) {
    this.after(delay, () => {
      if (c.busy || c.held) return;
      if (this.command(c.e.id, action) === "ok") this.eventMoved.add(c.e.id);
    });
  }
  private chatter(cs: Char[], lines: string[], from: number, to: number) {
    const pool = [...lines].sort(() => Math.random() - 0.5);
    cs.forEach((c, i) => {
      if (i >= pool.length) return;
      this.after(from + Math.random() * Math.max(1, to - from), () => this.speak(c, pool[i], 2.8));
    });
  }

  /** Everyone an event sent somewhere goes back to their desk. */
  private endEventMoves() {
    for (const e of this.eventMoved) {
      const c = this.chars.get(e);
      if (c && c.held && !c.busy) this.command(e, "home");
    }
    this.eventMoved.clear();
  }

  // ---- the holidays (see shared/holiday.ts): the advent doors and the year-end party ----

  /** Holiday hats on everyone until then (elf = green). */
  private hats = { until: 0, elf: false };
  hatsOn(): 0 | 1 | 2 {
    return now() < this.hats.until ? (this.hats.elf ? 2 : 1) : 0;
  }
  /** The lobby tree sparkles until then. */
  private treeGlowUntil = 0;
  /** The year-end party is on until then. */
  partyUntil = 0;
  partyOn() {
    return now() < this.partyUntil;
  }
  /** Biscuit wears the scarf from door 6 to the end of the season. */
  catScarf() {
    return this.winter() && openDoors() >= 6;
  }

  /** Open an advent door: a little scene on the floor, about a minute long. */
  playAdvent(d: AdventDoor, dur = DOOR_SECONDS): { confetti: boolean } {
    this.after(dur, () => this.endEventMoves());
    const onFloor = (n: number) => [...this.chars.values()].filter((c) => this.floorFor(c.e.id) === this.floor && !c.ride).sort(() => Math.random() - 0.5).slice(0, n);
    const cheerEnd = (cs: Char[], at = dur - 8) => this.after(at, () => this.cheer(cs.map((c) => c.e.id)));
    switch (d.kind) {
      case "hats": {
        this.hats = { until: now() + dur, elf: !!d.elf };
        const ppl = onFloor(4);
        this.chatter(ppl, d.lines, 1.5, 20);
        cheerEnd(ppl, 24);
        return { confetti: false };
      }
      case "windows":
      case "carols":
      case "tree": {
        const ppl = this.freeOnFloor1(d.kind === "carols" ? 5 : 6);
        ppl.forEach((c, i) => this.moveFor(c, "stand", 0.6 + i * 0.35));
        if (d.kind === "tree") this.treeGlowUntil = now() + dur;
        if (d.kind === "carols") {
          // they sing in turns, then all together
          for (let k = 0; k < 8; k++) this.after(12 + k * 4.5, () => { const c = ppl[k % Math.max(1, ppl.length)]; if (c) this.speak(c, d.lines[k % d.lines.length], 3.2); });
        } else this.chatter(ppl, d.lines, 12, dur - 12);
        cheerEnd(ppl);
        return { confetti: false };
      }
      case "cocoa": {
        const ppl = this.freeOnFloor1(5);
        ppl.forEach((c, i) => this.moveFor(c, "coffee", 0.6 + i * 0.4));
        this.chatter(ppl, d.lines, 10, dur - 10);
        return { confetti: false };
      }
      case "lounge": {
        const ppl = this.freeOnFloor1(7);
        ppl.forEach((c, i) => this.moveFor(c, "break", 0.8 + i * 0.35));
        this.chatter(ppl, d.lines, 12, dur - 10);
        cheerEnd(ppl);
        return { confetti: false };
      }
      case "meeting": {
        const lead = this.freeChar("jason") ?? this.freeChar("lucia");
        const ppl = this.freeOnFloor1(7, lead ? [lead.e.id] : []);
        if (lead) {
          this.moveFor(lead, "meeting", 0.2);
          this.after(10, () => this.speak(lead, d.lines[0], 3.2));
        }
        ppl.forEach((c, i) => this.moveFor(c, "meeting", 1 + i * 0.3));
        this.chatter(ppl, d.lines.slice(1), 16, dur - 10);
        cheerEnd(lead ? [lead, ...ppl] : ppl);
        return { confetti: false };
      }
      case "desks": {
        const ppl = onFloor(5);
        ppl.forEach((c, i) => this.after(1.5 + i * 3.2, () => this.speak(c, d.lines[i % d.lines.length], 3.4)));
        return { confetti: false };
      }
      case "scarf": {
        this.cat.zoom(now(), 12);
        const ppl = this.freeOnFloor1(4);
        this.chatter(ppl, d.lines, 1, 20);
        return { confetti: false };
      }
      case "eve": {
        this.hats = { until: now() + dur, elf: false };
        const lead = this.freeChar("jason");
        const ppl = this.freeOnFloor1(10, lead ? ["jason"] : []);
        ppl.forEach((c, i) => this.moveFor(c, i % 2 ? "stand" : "break", 0.8 + i * 0.3));
        if (lead) {
          this.moveFor(lead, "stand", 0.3);
          this.after(14, () => this.speak(lead, "Happy holidays, everyone. Thank you for this year!", 4.2));
        }
        this.chatter(ppl, d.lines, 20, dur - 8);
        cheerEnd(lead ? [lead, ...ppl] : ppl);
        return { confetti: true };
      }
    }
  }

  /** The year-end party (December 19, 18:00 UTC, ten minutes): `into` = seconds since it started. */
  playParty(into = 0): number {
    const left = PARTY_SECONDS - into;
    if (left < 5 || now() < this.partyUntil) return 0;
    this.partyUntil = now() + left;
    this.hats = { until: now() + left, elf: false };
    this.after(left, () => this.endEventMoves());
    const lead = this.freeChar("jason");
    const ppl = this.freeOnFloor1(14, lead ? ["jason"] : []);
    ppl.forEach((c, i) => this.moveFor(c, i % 2 ? "stand" : "break", 0.6 + i * 0.25));
    if (lead) {
      this.moveFor(lead, "stand", 0.3);
      [15, 70, 140, 230, 300].forEach((at, i) => at - into > 2 && this.after(at - into, () => this.speak(lead, PARTY_TALK[i], 4.6)));
      // the contest winner, named live (the office fetches the result as the party starts)
      if (100 - into > 2) {
        this.after(100 - into, () => {
          const w = this.contest?.winner;
          if (!w) return;
          this.speak(lead, "And now, the Holiday Build Contest. The winner is…", 3.6);
          this.after(4, () => {
            this.speak(lead, `“${w.title}” by ${w.nick}! Congratulations!`, 5);
            this.cheer([lead, ...ppl].map((c) => c.e.id));
          });
        });
      }
    }
    for (let at = 25; at < left - 5; at += 9) {
      this.after(at, () => {
        const c = ppl[Math.floor(Math.random() * ppl.length)];
        if (c) this.speak(c, PARTY_CHATTER[Math.floor(Math.random() * PARTY_CHATTER.length)], 2.6);
      });
    }
    for (let at = 60; at < left - 5; at += 90) this.after(at, () => this.cheer([...(lead ? [lead] : []), ...ppl].map((c) => c.e.id)));
    return left;
  }

  // ---- Employee of the Week and the second office pet ----

  /** The office's own pages on the lobby screen. */
  lobbyExtra(): LobbyExtra {
    const e = this.eotw ? TEAM_BY_ID[this.eotw] : null;
    return { eotw: e ? { name: e.name, role: e.role } : null, partyIn: this.winter() ? partyCountdown() : null, contest: this.contest };
  }
  /** The Office Contest, for the lobby screen and Jason's announcement at the party. */
  private contest: LobbyContest | null = null;
  setContest(c: LobbyContest | null) {
    this.contest = c;
  }
  /** Last week's Employee of the Week: a trophy on their desk and a page on the lobby screen. */
  private eotw: EmployeeId | null = null;
  setEotw(id: EmployeeId | null) {
    this.eotw = id;
  }
  /** The pet the community picked, once it has moved in. */
  readonly pets: OfficePet[] = [];
  setPet(spec: { kind: PetKind; name: string } | null) {
    if (!spec) return void this.pets.splice(0);
    if (this.pets[0]?.kind === spec.kind && this.pets[0]?.name === spec.name) return;
    this.pets.splice(0, this.pets.length, new OfficePet(spec.kind, spec.name, (a, b) => findPath(a, b)));
  }

  /** Play an office event; it ends by itself. Returns the name of who it was about (a birthday), if any. */
  playEvent(id: OfficeEventId): { who?: string } {
    const dur = OFFICE_EVENTS[id].seconds;
    this.after(dur, () => this.endEventMoves());
    switch (id) {
      case "pizza": {
        const rosa = this.chars.get("rosa");
        if (rosa) this.speak(rosa, "Pizza's here! 🍕", 3.5);
        const people = this.freeOnFloor1(9);
        people.forEach((c, i) => this.moveFor(c, "break", 1 + i * 0.35));
        this.chatter(people, PIZZA_LINES, 12, dur - 12);
        this.after(dur - 6, () => this.cheer(people.map((c) => c.e.id)));
        return {};
      }
      case "powercut": {
        const t = now();
        this.blackout = { from: t, until: t + dur - 4 };
        const people = [...this.chars.values()].filter((c) => this.floorFor(c.e.id) === this.floor).sort(() => Math.random() - 0.5).slice(0, 4);
        this.chatter(people, DARK_LINES, 1.5, 12);
        const omar = this.chars.get("omar");
        if (omar && this.floorFor("omar") === this.floor) this.after(9, () => this.speak(omar, "Not me this time!", 2.6));
        const fixer = this.chars.get("bruno") ?? this.chars.get("omar");
        this.after(dur - 3, () => {
          if (fixer) this.speak(fixer, "Power's back!", 2.6);
          this.cheer([...this.chars.values()].filter((c) => this.floorFor(c.e.id) === this.floor).map((c) => c.e.id));
        });
        return {};
      }
      case "zoomies": {
        this.cat.zoom(now(), dur - 4);
        const people = this.freeOnFloor1(4);
        this.chatter(people, ZOOMIES_LINES, 1, dur - 6);
        return {};
      }
      case "allhands": {
        const lead = this.freeChar("jason") ?? this.freeChar("lucia");
        if (!lead) return this.playEvent("pizza");
        this.speak(lead, "Quick all-hands, everyone!", 3);
        this.moveFor(lead, "meeting", 0.2);
        const people = this.freeOnFloor1(8, [lead.e.id]);
        people.forEach((c, i) => this.moveFor(c, "meeting", 1 + i * 0.3));
        ALLHANDS_LINES.forEach((l, i) => this.after(16 + i * 10, () => this.speak(lead, l, 4)));
        this.after(16 + ALLHANDS_LINES.length * 10 - 4, () => this.cheer([lead.e.id, ...people.map((c) => c.e.id)]));
        return {};
      }
      case "coffee": {
        const people = this.freeOnFloor1(4, ["omar"]);
        people.forEach((c, i) => this.moveFor(c, "coffee", 0.5 + i * 0.4));
        this.chatter(people, COFFEE_LINES, 8, 30);
        const fixer = this.freeChar("omar") ?? this.freeOnFloor1(1, people.map((c) => c.e.id))[0];
        if (fixer) {
          this.moveFor(fixer, "coffee", 3);
          this.after(18, () => this.speak(fixer, "Have you tried turning it off and on again?", 3.5));
          this.after(dur - 12, () => {
            this.speak(fixer, "Fixed it!", 2.6);
            this.cheer([fixer.e.id, ...people.map((c) => c.e.id)]);
          });
        }
        return {};
      }
      case "birthday": {
        const star = this.freeOnFloor1(1)[0] ?? [...this.chars.values()][Math.floor(Math.random() * this.chars.size)];
        const name = star.e.name;
        const people = this.freeOnFloor1(7, [star.e.id]);
        if (!star.busy && !star.held) this.moveFor(star, "stand", 0.3);
        people.forEach((c, i) => this.moveFor(c, "break", 1 + i * 0.35));
        people.forEach((c, i) => this.after(12 + i * 1.6, () => this.speak(c, i === 0 ? `Happy birthday, ${name}! 🎂` : i === 1 ? "Make a wish!" : `Happy birthday!`, 2.8)));
        this.after(26, () => {
          this.speak(star, "Thank you, everyone!", 3);
          this.cheer([star.e.id, ...people.map((c) => c.e.id)]);
        });
        return { who: name };
      }
      case "holiday": {
        const people = this.freeOnFloor1(8);
        people.forEach((c, i) => this.moveFor(c, "stand", 1 + i * 0.35));
        this.chatter(people, HOLIDAY_LINES, 12, dur - 14);
        this.after(dur - 8, () => this.cheer(people.map((c) => c.e.id)));
        return {};
      }
    }
  }

  /** Top holders who visit the office (cosmetic). */
  setGuests(list: HolderGuest[]) {
    this.guests.set(list, now());
  }

  onGuest(cb: (g: HolderGuest | null) => void) {
    this.guestListeners.push(cb);
  }

  /** Your avatar in the office (null removes it). */
  setAvatar(spec: AvatarSpec | null) {
    this.visitors.setMe(spec, now());
  }

  /** A visitor was clicked ("me" for your own avatar). */
  onVisitor(cb: (id: string) => void) {
    this.visitorListeners.push(cb);
  }

  /** Clicked a visitor in another view (3D). */
  pickVisitor(id: string) {
    if (id !== "me") this.visitors.wave("me", now()); // say hi back
    for (const l of this.visitorListeners) l(id);
  }

  /** Walk your avatar to a tile (from another view). */
  walkMeTo(tile: { x: number; y: number }) {
    return this.visitors.goTo(tile);
  }

  onSelect(cb: (id: EmployeeId | null) => void) {
    this.selectListeners.push(cb);
  }

  onStatus(cb: (id: EmployeeId, text: string, tone: Tone) => void) {
    this.statusListeners.push(cb);
  }

  select(id: EmployeeId | null) {
    this.selected = id;
  }

  onHeld(cb: (ids: EmployeeId[]) => void) {
    this.heldListeners.push(cb);
  }

  heldIds(): EmployeeId[] {
    return [...this.chars.values()].filter((c) => c.held).map((c) => c.e.id);
  }

  isBusy(id: EmployeeId): boolean {
    return this.chars.get(id)!.busy;
  }

  isAtHome(id: EmployeeId): boolean {
    const c = this.chars.get(id)!;
    return c.atHome && !c.path.length && !c.arrive;
  }

  private setHeld(c: Char, held: boolean) {
    if (c.held === held) return;
    c.held = held;
    if (!held) c.nextIdleAt = now() + rand(20, 50);
    const ids = this.heldIds();
    for (const l of this.heldListeners) l(ids);
  }

  setBusy(id: EmployeeId, busy: boolean) {
    const c = this.chars.get(id)!;
    c.busy = busy;
    if (busy) {
      c.idleToken = null;
      this.leaveBreak(c);
      this.setHeld(c, false); // a real task always wins over a manual command
    } else c.nextIdleAt = now() + rand(20, 50);
  }

  /**
   * Visitor commands: send someone to the meeting room, the sofa or the coffee bar (they stay
   * there until sent back), or back to their desk. Busy employees can't be moved.
   */
  command(id: EmployeeId, action: "meeting" | "lounge" | "coffee" | "home" | "break" | "stand"): "ok" | "busy" | "full" {
    const c = this.chars.get(id)!;
    if (c.busy) return "busy";
    if (action === "break") {
      // sofa first, then the coffee bar, then standing around the lounge
      for (const a of ["lounge", "coffee", "stand"] as const) {
        const r = this.command(id, a);
        if (r !== "full") return r;
      }
      return "full";
    }
    if (action === "home") {
      this.setHeld(c, false);
      c.idleToken = null;
      this.setStatus(id, "Back to desk", "walk");
      void this.goHome(id).then((ok) => {
        if (ok && !c.busy && !c.held && c.status === "Back to desk") this.clearStatus(id);
      });
      return "ok";
    }
    const where = {
      meeting: { spots: [...MEETING_SEATS, ...MEETING_STANDS], going: "Heading to the meeting room", there: "In the meeting room", tone: "wait" as Tone },
      lounge: { spots: LOUNGE_SPOTS, going: "Heading to the sofa", there: "Relaxing on the sofa", tone: "idle" as Tone },
      coffee: { spots: COFFEE_SPOTS, going: "Grabbing coffee", there: "Coffee break", tone: "idle" as Tone },
      stand: { spots: BREAK_SPOTS, going: "Taking a break", there: "On a break", tone: "idle" as Tone },
    }[action];
    // Already there? Nothing to do.
    if (c.held && c.reserved && where.spots.some((s) => tileKey(s.x, s.y) === c.reserved)) return "ok";
    const mine = c.reserved;
    const free = where.spots.findIndex((s) => {
      const k = tileKey(s.x, s.y);
      return !this.reservations.has(k) || k === mine;
    });
    if (free < 0) return "full";
    c.idleToken = null;
    this.setHeld(c, true);
    this.setStatus(id, where.going, "walk");
    const target: Target =
      action === "meeting"
        ? { kind: "meeting", seat: free }
        : action === "lounge"
          ? { kind: "lounge", spot: free }
          : action === "coffee"
            ? { kind: "coffee", spot: free }
            : { kind: "break", spot: free };
    void this.walkTo(id, target).then((ok) => {
      if (!ok || !c.held || c.busy) return;
      this.setStatus(id, where.there, where.tone);
      if (action !== "meeting") this.joinBreak(c, action === "coffee");
    });
    return "ok";
  }

  setWorking(id: EmployeeId, working: boolean) {
    this.chars.get(id)!.working = working;
  }

  setStatus(id: EmployeeId, text: string, tone: Tone = "work", ms = 0) {
    const c = this.chars.get(id)!;
    c.status = text;
    c.tone = tone;
    c.statusUntil = ms > 0 ? now() + ms / 1000 : 0;
    for (const l of this.statusListeners) l(id, text, tone);
  }

  clearStatus(id: EmployeeId) {
    this.setStatus(id, "", "idle");
  }

  cheer(ids: EmployeeId[]) {
    for (const id of ids) this.chars.get(id)!.jumpUntil = now() + 0.9;
  }

  wait(ms: number) {
    return new Promise<void>((r) => setTimeout(r, ms));
  }

  /** Walk to a target. Resolves true on arrival, false if superseded by another walk. */
  walkTo(id: EmployeeId, target: Target, keepBreak = false): Promise<boolean> {
    const c = this.chars.get(id)!;
    if (!keepBreak) this.leaveBreak(c);
    if (c.arrive) {
      c.arrive.resolve(false);
      c.arrive = null;
    }
    this.release(c);

    let spot: Spot;
    let sit = false;
    let home = false;
    switch (target.kind) {
      case "home":
        spot = HOME_SEATS[id];
        sit = !STANDS_AT_HOME[id];
        home = true;
        break;
      case "visit":
        spot = visitSpotFor(target.id, new Set(this.reservations.keys()));
        break;
      case "meeting": {
        // seats first; when they're all taken, people stand around the room
        const all = [...MEETING_SEATS, ...MEETING_STANDS];
        const auto = this.freeSpot(all);
        const idx = (target.seat ?? (auto >= 0 ? auto : 0)) % all.length;
        spot = all[idx];
        sit = idx < MEETING_SEATS.length;
        break;
      }
      case "lounge":
        spot = LOUNGE_SPOTS[target.spot % LOUNGE_SPOTS.length];
        sit = true;
        break;
      case "coffee":
        spot = COFFEE_SPOTS[target.spot % COFFEE_SPOTS.length];
        break;
      case "break":
        spot = BREAK_SPOTS[target.spot % BREAK_SPOTS.length];
        break;
      case "tile":
        spot = { x: target.x, y: target.y, facing: target.facing ?? c.facing };
        break;
    }
    if (target.kind !== "home" && target.kind !== "tile") {
      const k = tileKey(spot.x, spot.y);
      this.reservations.set(k, id);
      c.reserved = k;
    }

    const start = { x: Math.floor(c.x), y: Math.floor(c.y) };
    const path = findPath(start, spot) ?? null;
    c.sitting = false;
    c.atHome = false;
    c.sitOffset = { x: 0, y: 0 };
    c.path = path ?? [];
    if (!path) {
      c.x = spot.x + 0.5;
      c.y = spot.y + 0.5;
    }
    c.walkDeadline = now() + Math.max(25, (c.path.length / WALK_SPEED) * 1.6 + 8);
    return new Promise<boolean>((resolve) => {
      c.arrive = { resolve, spot, sit, home };
    });
  }

  goHome(id: EmployeeId) {
    return this.walkTo(id, { kind: "home" });
  }

  /** A speech bubble over someone's head (meetings you can watch). */
  say(id: EmployeeId, text: string, seconds: number) {
    const c = this.chars.get(id);
    if (c) this.speak(c, text, seconds);
  }

  async gatherInMeetingRoom(ids: EmployeeId[]) {
    // Seats are picked one by one so nobody shares a chair with people already in the room.
    await Promise.all(ids.map((id) => this.walkTo(id, { kind: "meeting" })));
  }

  async returnToDesks(ids: EmployeeId[]) {
    await Promise.all(ids.map((id) => this.goHome(id)));
  }

  /** The employee under a viewport point (e.g. where a file was dropped). */
  employeeAt(clientX: number, clientY: number): EmployeeId | null {
    const r = this.canvas.getBoundingClientRect();
    return this.hitTest(clientX - r.left, clientY - r.top);
  }

  /** Screen-space rectangle of the canvas, used by the tour spotlight. */
  get element() {
    return this.canvas;
  }

  fit() {
    this.userMovedCamera = false;
    this.camTarget = null;
    this.fitCamera();
  }

  // ------------------------------------------------------------------------------------------
  // City Cam: the camera drifts from room to room on its own (see citycam.ts)

  private camTarget: { ox: number; oy: number; scale: number } | null = null;

  /** Glide the 2D camera to a tile (x, floor-local y) at `zoom` times the fitted view. Another floor: cut straight to it. */
  camLook(x: number, ly: number, floor: FloorId, zoom: number, yFrac = 0.52) {
    this.userMovedCamera = true;
    const cut = floor !== this.floor;
    if (cut) this.setFloor(floor);
    const saved = { ox: this.ox, oy: this.oy, scale: this.scale };
    this.fitCamera();
    const scale = Math.min(3.4, this.scale * zoom);
    Object.assign(this, saved);
    const r = this.canvas.getBoundingClientRect();
    const focus = iso(x + 0.5, ly + 0.5);
    focus.y -= rise(floor) * 40;
    this.camTarget = { scale, ox: r.width / 2 - focus.x * scale, oy: r.height * yFrac - focus.y * scale };
    if (cut) Object.assign(this, this.camTarget);
  }

  private camGlide(dt: number) {
    const t = this.camTarget;
    if (!t) return;
    const k = 1 - Math.exp(-dt * 2.2);
    this.scale += (t.scale - this.scale) * k;
    this.ox += (t.ox - this.ox) * k;
    this.oy += (t.oy - this.oy) * k;
  }

  /** Who is in a room of a floor right now, and what they're doing (City Cam's caption). */
  camPeople(floor: FloorId, inRoom: (x: number, y: number) => boolean) {
    const out: { id: EmployeeId; name: string; role: string; status: string; working: boolean }[] = [];
    for (const c of this.chars.values()) {
      if (floorOf(c.y) !== floor || !inRoom(c.x, c.y)) continue;
      out.push({ id: c.e.id, name: c.e.name, role: c.e.role, status: c.status, working: c.working || c.busy });
    }
    return out;
  }

  zoomBy(f: number) {
    const r = this.canvas.getBoundingClientRect();
    this.zoomAt(r.width / 2, r.height / 2, f);
  }

  // ------------------------------------------------------------------------------------------
  // Camera & input

  private resize() {
    const parent = this.canvas.parentElement!;
    const r = parent.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.canvas.style.width = `${r.width}px`;
    this.canvas.style.height = `${r.height}px`;
    if (!this.userMovedCamera) this.fitCamera();
  }

  private fitCamera() {
    const r = this.canvas.getBoundingClientRect();
    // the office plus a strip of the street, park and skyline around it
    const minX = iso(-1, GRID_H + 2.5).x;
    const maxX = iso(GRID_W + 3, -1).x;
    // floor 2 sits one storey higher in the picture
    const minY = iso(0, 0, 2.3 + rise(this.floor)).y - 90;
    const maxY = iso(GRID_W, GRID_H + 3).y;
    const s = Math.min(r.width / (maxX - minX), r.height / (maxY - minY));
    if (r.width < 640) {
      // a phone: the whole floor would be tiny, so start closer, on the lobby and the open space
      // (drag to look around, or zoom out)
      this.scale = Math.max(0.42, Math.min(0.9, r.width / 720));
      const focus = iso(9.5, 9.5);
      focus.y -= rise(this.floor) * 40;
      this.ox = r.width / 2 - focus.x * this.scale;
      this.oy = r.height * 0.55 - focus.y * this.scale;
      return;
    }
    this.scale = Math.max(0.3, Math.min(2.2, s));
    this.ox = r.width / 2 - ((minX + maxX) / 2) * this.scale;
    this.oy = r.height / 2 - ((minY + maxY) / 2) * this.scale;
  }

  private zoomAt(px: number, py: number, f: number) {
    const ns = Math.max(0.3, Math.min(3.4, this.scale * f));
    const wx = (px - this.ox) / this.scale;
    const wy = (py - this.oy) / this.scale;
    this.scale = ns;
    this.ox = px - wx * ns;
    this.oy = py - wy * ns;
    this.userMovedCamera = true;
    this.camTarget = null;
  }

  private local(ev: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  private bindInput() {
    const cv = this.canvas;
    cv.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const p = this.local(ev);
      this.zoomAt(p.x, p.y, Math.exp(-ev.deltaY * 0.0015));
    }, { passive: false });

    cv.addEventListener("pointerdown", (ev) => {
      cv.setPointerCapture(ev.pointerId);
      const p = this.local(ev);
      this.pointers.set(ev.pointerId, p);
      if (this.pointers.size === 1) {
        this.dragStart = { x: p.x, y: p.y, ox: this.ox, oy: this.oy, moved: false };
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: this.scale };
        if (this.dragStart) this.dragStart.moved = true;
      }
    });

    cv.addEventListener("pointermove", (ev) => {
      const p = this.local(ev);
      if (!this.pointers.has(ev.pointerId)) {
        if (useArrange.getState().editing) {
          this.arrangeHover = this.tileAt(p.x, p.y);
          cv.style.cursor = "crosshair";
          return;
        }
        this.arrangeHover = null;
        const hit = this.hitTest(p.x, p.y);
        this.hovered = hit;
        this.hoverSpot = hit ? null : this.hotspotAt(p.x, p.y);
        cv.style.cursor = hit || this.hoverSpot || this.catAt(p.x, p.y) ? "pointer" : "grab";
        return;
      }
      this.pointers.set(ev.pointerId, p);
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const target = this.pinch.scale * (d / Math.max(1, this.pinch.dist));
        this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, target / this.scale);
        return;
      }
      if (this.dragStart) {
        const dx = p.x - this.dragStart.x;
        const dy = p.y - this.dragStart.y;
        if (!this.dragStart.moved && Math.hypot(dx, dy) > 5) this.dragStart.moved = true;
        if (this.dragStart.moved) {
          this.ox = this.dragStart.ox + dx;
          this.oy = this.dragStart.oy + dy;
          this.userMovedCamera = true;
          this.camTarget = null;
          cv.style.cursor = "grabbing";
        }
      }
    });

    const end = (ev: PointerEvent) => {
      const p = this.local(ev);
      const wasClick = this.pointers.size === 1 && this.dragStart && !this.dragStart.moved;
      this.pointers.delete(ev.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        this.dragStart = null;
        cv.style.cursor = "grab";
        if (wasClick && useArrange.getState().editing) {
          const t = this.tileAt(p.x, p.y);
          const note = arrangeUi.click(t.x, t.y);
          if (note) for (const l of this.arrangeListeners) l(note);
          return;
        }
        if (wasClick) {
          if (this.catAt(p.x, p.y)) {
            this.petCat();
            return;
          }
          const visitor = this.visitorAt(p.x, p.y);
          if (visitor) {
            this.pickVisitor(visitor.me ? "me" : visitor.id);
            return;
          }
          const guest = this.guestAt(p.x, p.y);
          this.guestSelected = guest?.address ?? null;
          for (const l of this.guestListeners) l(guest);
          if (guest) {
            this.selected = null;
            for (const l of this.selectListeners) l(null);
            return;
          }
          const hit = this.hitTest(p.x, p.y);
          const spot = hit ? null : this.hotspotAt(p.x, p.y);
          if (spot) {
            for (const l of this.hotspotListeners) l(spot);
            return;
          }
          // an empty spot on the floor: your avatar walks there
          if (!hit && !this.selected && this.visitors.me()) {
            const up = this.shift(floorY(this.floor));
            const w = { x: (p.x - this.ox) / this.scale - up.x, y: (p.y - this.oy) / this.scale - up.y };
            const a = w.x / (TW / 2), b = w.y / (TH / 2);
            this.visitors.goTo({ x: Math.floor((a + b) / 2), y: Math.floor((b - a) / 2) });
          }
          this.selected = hit;
          for (const l of this.selectListeners) l(hit);
        }
      }
    };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("pointerleave", () => {
      if (this.pointers.size === 0) this.hovered = null;
    });
  }

  private catAt(px: number, py: number) {
    if (!this.shown(this.cat.y)) return false;
    return this.cat.hitWorld((px - this.ox) / this.scale, (py - this.oy) / this.scale);
  }
  /** Pet the cat (2D or 3D click): it purrs, and hearts float up. */
  petCat() {
    this.cat.pet(now());
    const p = iso(this.cat.drawPos().x, this.cat.drawPos().y);
    const tn = now();
    ["❤️", "💛", "❤️"].forEach((text, i) => this.floaters.push({ x: p.x + (i - 1) * 9, y: p.y - 20 - (i % 2) * 5, text, born: tn, floor: 1 }));
    this.floaters.push({ x: p.x, y: p.y - 36, text: `${CAT_NAME} purrs`, born: tn, floor: 1 });
    for (const l of this.catListeners) l();
  }
  private catListeners: (() => void)[] = [];
  onCatPetted(fn: () => void) {
    this.catListeners.push(fn);
    return () => { this.catListeners = this.catListeners.filter((x) => x !== fn); };
  }

  private charScreen(c: Char) {
    const p = iso(c.x + c.sitOffset.x, c.y + c.sitOffset.y);
    const d = this.shift(c.y);
    return { x: (p.x + d.x) * this.scale + this.ox, y: (p.y + d.y) * this.scale + this.oy };
  }

  private hotspotAt(px: number, py: number): Hotspot | null {
    if (this.floor !== 1) return null;
    const w = { x: (px - this.ox) / this.scale, y: (py - this.oy) / this.scale };
    if (inPolygon(w, boardQuad())) return "board";
    if (this.level >= 8 && inPolygon(w, trophyQuad())) return "trophies";
    for (const f of FURNITURE) {
      if (f.kind !== "cabinet" || (this.level >= 8 && f.x === TROPHY_TILE.x && f.y === TROPHY_TILE.y)) continue;
      const q = [iso(f.x + 0.1, f.y + 0.85, 0), iso(f.x + 0.9, f.y + 0.85, 0), iso(f.x + 0.9, f.y + 0.15, 0), iso(f.x + 0.9, f.y + 0.15, 1.3), iso(f.x + 0.1, f.y + 0.15, 1.3), iso(f.x + 0.1, f.y + 0.85, 1.3)];
      if (inPolygon(w, q)) return "files";
    }
    for (const vd of this.visitorDesks) {
      const { x, y } = vd.at;
      const q = [iso(x, y + 1, 0), iso(x + 1, y + 1, 0), iso(x + 1, y, 0), iso(x + 1, y, 1.5), iso(x, y, 1.5), iso(x, y + 1, 1.5)];
      if (inPolygon(w, q)) return `desk:${vd.slot}`;
    }
    return null;
  }

  private visitorAt(px: number, py: number) {
    return this.visitors.hit((x, y) => {
      if (!this.shown(y)) return false;
      const w = iso(x, y), d = this.shift(y);
      const sx = (w.x + d.x) * this.scale + this.ox, sy = (w.y + d.y) * this.scale + this.oy;
      return Math.hypot(px - sx, py - (sy - 31 * this.scale)) < 18 * this.scale || (Math.abs(px - sx) < 10 * this.scale && py < sy && py > sy - 64 * this.scale);
    });
  }

  private guestAt(px: number, py: number): HolderGuest | null {
    return this.guests.hit((x, y) => {
      if (this.floor !== 1) return false;
      const w = iso(x, y);
      const sx = w.x * this.scale + this.ox, sy = w.y * this.scale + this.oy;
      return Math.hypot(px - sx, py - (sy - 31 * this.scale)) < 20 * this.scale || (Math.abs(px - sx) < 11 * this.scale && py < sy && py > sy - 64 * this.scale);
    });
  }

  private hitTest(px: number, py: number): EmployeeId | null {
    let best: { id: EmployeeId; depth: number } | null = null;
    for (const c of this.chars.values()) {
      if (c.ride || !this.shown(c.y)) continue;
      const s = this.charScreen(c);
      const cy = s.y - (c.sitting ? 37 : 31) * this.scale;
      const r = 20 * this.scale;
      if (Math.hypot(px - s.x, py - cy) < r || (Math.abs(px - s.x) < 11 * this.scale && py < s.y && py > s.y - 64 * this.scale)) {
        const depth = c.x + c.y;
        if (!best || depth > best.depth) best = { id: c.e.id, depth };
      }
    }
    return best?.id ?? null;
  }

  // ------------------------------------------------------------------------------------------
  // Simulation

  private release(c: Char) {
    if (c.reserved && this.reservations.get(c.reserved) === c.e.id) this.reservations.delete(c.reserved);
    c.reserved = null;
  }

  private arriveNow(c: Char) {
    const a = c.arrive;
    if (!a) return;
    c.path = [];
    c.ride = null;
    c.x = a.spot.x + 0.5;
    c.y = a.spot.y + 0.5;
    c.facing = a.spot.facing;
    c.sitting = a.sit;
    c.sitOffset = a.sit && a.spot.sitOffset ? a.spot.sitOffset : { x: 0, y: 0 };
    c.atHome = a.home;
    c.walkPhase = 0;
    c.arrive = null;
    a.resolve(true);
  }

  /** Is someone close enough to open this door (and allowed through it)? */
  private nearDoor(d: Door): boolean {
    const close = (x: number, y: number) => {
      const n = d.axis === "x" ? x - d.cx : y - d.cy;
      const t = d.axis === "x" ? y - d.cy : x - d.cx;
      return Math.abs(n) < 1.25 && Math.abs(t) < d.span / 2 + 0.4;
    };
    for (const c of this.chars.values()) if (close(c.x, c.y)) return true;
    for (const g of this.guests.all()) if (close(g.x, g.y)) return true;
    for (const w of this.visitors.all()) if ((!d.holderOnly || w.tier > 0) && close(w.x, w.y)) return true;
    return false;
  }

  private updateDoors(dt: number) {
    for (const f of FLOOR_IDS) {
      const cur = this.liftOpen[f - 1], target = this.nearLift(f) ? 1 : 0;
      this.liftOpen[f - 1] = target > cur ? Math.min(1, cur + dt * 3) : Math.max(0, cur - dt * 1.5);
    }
    for (const d of DOORS) {
      const cur = this.doors.get(d.key) ?? 0;
      const target = this.nearDoor(d) ? 1 : 0;
      if (cur === target) continue;
      // quick to open, a little slower to close
      const next = target > cur ? Math.min(1, cur + dt * 3.2) : Math.max(0, cur - dt * 1.6);
      this.doors.set(d.key, next);
    }
  }

  /** Someone is at the lift on this floor, or riding to or from it. */
  private nearLift(f: FloorId): boolean {
    const L = liftOn(f);
    const close = (x: number, y: number) => Math.abs(x - (L.x + 0.5)) < 1.3 && Math.abs(y - (L.y + 0.5)) < 1.1;
    for (const c of this.chars.values()) {
      if (c.ride && ((floorOf(c.ride.to.y) === f && c.ride.until - now() < 0.6) || (c.ride.from === f && c.ride.until - now() > RIDE_S - 0.5))) return true;
      if (!c.ride && close(c.x, c.y)) return true;
    }
    for (const w of this.visitors.all()) if (close(w.x, w.y)) return true;
    return false;
  }

  /** The lift doors on a floor, 0 (closed) to 1 (open). */
  liftDoor(f: FloorId): number {
    return this.liftOpen[f - 1];
  }

  /** 0 (closed) to 1 (open) */
  doorOpen(key: string): number {
    return this.doors.get(key) ?? 0;
  }

  private update(dt: number) {
    this.camGlide(dt);
    this.cat.update(dt, now());
    for (const p of this.pets) p.update(dt, now());
    if (this.t - this.nightCheckedAt > 10 || this.nightCheckedAt < 0) {
      this.nightCheckedAt = this.t;
      this.nightK = this.autoNight ? nightLevel() : 0;
    }
    const tnow = now();
    this.updateDoors(dt);
    if (this.timers.length) {
      const due = this.timers.filter((x) => x.at <= tnow);
      if (due.length) {
        this.timers = this.timers.filter((x) => x.at > tnow);
        for (const x of due) x.fn();
      }
    }
    for (const c of this.chars.values()) {
      if (!(c.working && c.atHome && c.sitting && !c.path.length)) continue;
      const due = this.nextFloat.get(c.e.id) ?? 0;
      if (tnow < due) continue;
      this.nextFloat.set(c.e.id, tnow + rand(1.4, 2.6));
      const icons = WORK_ICONS[c.e.id];
      if (!icons || !due) continue; // skip the very first tick so icons don't all start together
      const p = iso(c.x + c.sitOffset.x, c.y + c.sitOffset.y);
      const d = this.shift(c.y);
      this.floaters.push({ x: p.x + d.x + rand(-8, 8), y: p.y + d.y - headTopOffset(true) + 4, text: icons[Math.floor(Math.random() * icons.length)], born: tnow, floor: floorOf(c.y) });
    }
    if (this.floaters.length) this.floaters = this.floaters.filter((f) => tnow - f.born < 1.8);
    this.guests.update(dt, tnow);
    this.visitors.update(dt);
    // Rosa greets each guest who walks in (a few seconds apart when several arrive together)
    const arrivals = this.guests.takeArrivals();
    if (arrivals.length) {
      const rosa = this.chars.get("rosa");
      const lines = ["Welcome back!", "Good to see you again!", "Coffee's just past the sofa!"];
      arrivals.forEach((g, i) => this.after(1.2 + i * 3.2, () => rosa && this.speak(rosa, g.rank === 1 ? "Welcome back, VIP!" : lines[(g.rank + i) % lines.length], 2.6)));
    }
    if (tnow > this.nextBreakTick) {
      this.nextBreakTick = tnow + rand(1.3, 2.6);
      this.breakTick(tnow);
    }
    for (const c of this.chars.values()) {
      if (c.statusUntil && tnow > c.statusUntil) this.clearStatus(c.e.id);

      if (c.ride) {
        // in the lift: step out on the other floor when the ride is over
        if (tnow >= c.ride.until) {
          c.x = c.ride.to.x + 0.5;
          c.y = c.ride.to.y + 0.5;
          c.facing = "+x";
          c.ride = null;
          if (c.path.length) c.path.shift();
        }
      } else if (c.path.length && isRide({ x: Math.floor(c.x), y: Math.floor(c.y) }, c.path[0])) {
        c.ride = { until: tnow + RIDE_S, to: c.path[0], from: floorOf(c.y) };
        c.facing = "-x";
      } else if (c.path.length) {
        const next = c.path[0];
        const tx = next.x + 0.5;
        const ty = next.y + 0.5;
        const dx = tx - c.x;
        const dy = ty - c.y;
        const dist = Math.hypot(dx, dy);
        const step = WALK_SPEED * dt;
        if (Math.abs(dx) > Math.abs(dy)) c.facing = dx > 0 ? "+x" : "-x";
        else if (dist > 0.001) c.facing = dy > 0 ? "+y" : "-y";
        if (dist <= step) {
          c.x = tx;
          c.y = ty;
          c.path.shift();
        } else {
          c.x += (dx / dist) * step;
          c.y += (dy / dist) * step;
        }
        c.walkPhase += dt * 13;
        if (tnow > c.walkDeadline) this.arriveNow(c);
      } else if (c.arrive) {
        this.arriveNow(c);
      }

      if (!c.busy && !c.held && !c.idleToken && !c.path.length && !c.arrive && c.e.id !== "rosa" && tnow > c.nextIdleAt) {
        void this.runIdle(c);
      }
    }
  }

  /** A free spot on this person's own floor (idle time stays on the floor they work on). */
  private freeSpotNear(spots: Spot[], c: Char): number {
    const f = floorOf(HOME_SEATS[c.e.id].y);
    return spots.findIndex((s) => floorOf(s.y) === f && !this.reservations.has(tileKey(s.x, s.y)));
  }

  private freeSpot(spots: Spot[]): number {
    const i = spots.findIndex((s) => !this.reservations.has(tileKey(s.x, s.y)));
    return i;
  }

  /** Pick an idle activity using this employee's own habits. */
  private pickIdle(id: EmployeeId): "coffee" | "sofa" | "chat" | "stretch" | "desk" {
    const h = PERSONAS[id].habits;
    const opts = [
      ["coffee", h.coffee],
      ["sofa", h.sofa],
      ["chat", h.chat],
      ["stretch", h.stretch],
      ["desk", h.desk],
    ] as const;
    let r = Math.random() * opts.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of opts) {
      if ((r -= w) <= 0) return k;
    }
    return "desk";
  }

  private idleDelay(id: EmployeeId): number {
    const [a, b] = PERSONAS[id].habits.idle;
    return rand(a, b);
  }

  private async runIdle(c: Char) {
    const tok = {};
    c.idleToken = tok;
    const alive = () => c.idleToken === tok && !c.busy;
    const id = c.e.id;
    const habits = PERSONAS[id].habits;
    const action = this.pickIdle(id);
    try {
      if (action === "coffee") {
        const spot = this.freeSpotNear(COFFEE_SPOTS, c);
        if (spot < 0) return;
        this.setStatus(id, id === "grace" || id === "elena" ? "Making tea" : "Grabbing coffee", "walk");
        if (!(await this.walkTo(id, { kind: "coffee", spot })) || !alive()) return;
        this.setStatus(id, id === "leo" ? "Another coffee…" : id === "grace" || id === "elena" ? "Brewing tea" : "Making coffee", "idle");
        await this.wait(3500);
      } else if (action === "sofa") {
        // now and then, someone from floor 1 takes the lift up for a break on the terrace
        const upstairs = floorOf(HOME_SEATS[id].y) === 1 && Math.random() < 0.18;
        const pool = upstairs ? LOUNGE_SPOTS.map((s, i) => ({ s, i })).filter(({ s }) => floorOf(s.y) === 2 && s.x >= 24) : null;
        const pick = pool?.find(({ s }) => !this.reservations.has(tileKey(s.x, s.y)));
        const spot = pick ? pick.i : this.freeSpotNear(LOUNGE_SPOTS, c);
        if (spot < 0) return;
        this.setStatus(id, pick ? "Up to the terrace for a break" : "Taking a break", "walk");
        if (!(await this.walkTo(id, { kind: "lounge", spot })) || !alive()) return;
        this.setStatus(id, pick ? "Enjoying the terrace" : id === "pablo" ? "Daydreaming" : id === "kenji" ? "Looking for inspiration" : "Relaxing on the sofa", "idle");
        await this.wait(rand(6000, 10000));
      } else if (action === "chat") {
        const partners = [...this.chars.values()].filter(
          (p) => p !== c && p.e.id !== "rosa" && !p.busy && !p.held && !p.idleToken && p.atHome && !p.path.length && floorOf(p.y) === floorOf(c.y),
        );
        if (!partners.length) return;
        const p = partners[Math.floor(Math.random() * partners.length)];
        p.idleToken = tok;
        this.setStatus(id, `${habits.visit} ${p.e.name}`, "walk");
        const ok = await this.walkTo(id, { kind: "visit", id: p.e.id });
        if (ok && alive() && p.idleToken === tok && !p.busy) {
          this.setStatus(id, "Chatting", "idle");
          this.setStatus(p.e.id, "Chatting", "idle");
          await this.wait(rand(4000, 6500));
          if (p.idleToken === tok && !p.busy) this.clearStatus(p.e.id);
        }
        if (p.idleToken === tok) {
          p.idleToken = null;
          p.nextIdleAt = now() + this.idleDelay(p.e.id);
        }
      } else if (action === "stretch") {
        const mine = STRETCH_SPOTS.filter((t) => floorOf(t.y) === floorOf(c.y));
        const s = mine[Math.floor(Math.random() * mine.length)] ?? STRETCH_SPOTS[0];
        this.setStatus(id, "Stretching", "walk");
        if (!(await this.walkTo(id, { kind: "tile", x: s.x, y: s.y, facing: "+y" })) || !alive()) return;
        this.setStatus(id, "Stretching", "idle");
        c.jumpUntil = now() + 0.6;
        await this.wait(2200);
      } else {
        // a personal quirk at their own desk
        if (!this.isAtHome(id) && !(await this.goHome(id))) return;
        if (!alive()) return;
        const q = habits.quirks[Math.floor(Math.random() * habits.quirks.length)];
        this.setStatus(id, q, "idle");
        this.setWorking(id, id === "omar" || id === "hana" || id === "sofia");
        await this.wait(rand(5000, 9000));
        if (alive()) this.setWorking(id, false);
        return;
      }
      if (!alive()) return;
      this.setStatus(id, "Back to work", "walk");
      await this.goHome(id);
    } finally {
      if (c.idleToken === tok) {
        c.idleToken = null;
        c.nextIdleAt = now() + this.idleDelay(id);
        if (!c.busy && c.tone !== "work") this.clearStatus(id);
      }
    }
  }

  // ------------------------------------------------------------------------------------------
  // Break life: small talk, laughs, coffee refills and ping-pong while the team is on a break

  private after(seconds: number, fn: () => void) {
    this.timers.push({ at: now() + seconds, fn });
  }

  private joinBreak(c: Char, coffee: boolean) {
    c.onBreak = true;
    if (coffee) this.after(2.5, () => c.onBreak && (c.mug = true));
    else c.mug = Math.random() < 0.35;
  }

  private leaveBreak(c: Char) {
    c.onBreak = false;
    c.say = "";
    c.sayUntil = 0;
    c.talkUntil = 0;
    c.mug = false;
    c.playing = false;
  }

  private speak(c: Char, text: string, seconds: number) {
    c.say = text;
    c.sayUntil = now() + seconds;
    c.talkUntil = now() + Math.min(seconds, 2.6);
  }

  private faceToward(c: Char, other: Char) {
    if (c.sitting) return;
    const dx = other.x - c.x;
    const dy = other.y - c.y;
    c.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "+x" : "-x") : dy > 0 ? "+y" : "-y";
  }

  private settled(c: Char) {
    return c.onBreak && c.held && !c.busy && !c.path.length && !c.arrive && !c.playing;
  }

  private breakTick(tnow: number) {
    // people at an office event say the event's lines instead of the usual small talk
    const pool = [...this.chars.values()].filter((c) => this.settled(c) && !this.eventMoved.has(c.e.id));
    if (!pool.length) return;
    const free = pool.filter((c) => c.sayUntil < tnow);
    if (!free.length) return;
    const standing = free.filter((c) => !c.sitting);
    const r = Math.random();

    if (this.level >= 6 && !this.pingPongOn && standing.length >= 2 && r < 0.1) {
      const pair = [...standing].sort(() => Math.random() - 0.5);
      void this.playPingPong(pair[0], pair[1]);
      return;
    }
    if (r < 0.22 && standing.length) {
      void this.wander(standing[Math.floor(Math.random() * standing.length)]);
      return;
    }

    const speaker = free[Math.floor(Math.random() * free.length)];
    const partners = pool
      .filter((p) => p !== speaker && p.sayUntil < tnow)
      .map((p) => ({ p, d: Math.hypot(p.x - speaker.x, p.y - speaker.y) }))
      .filter((x) => x.d < 3.6)
      .sort((a, b) => a.d - b.d);
    if (!partners.length || Math.random() < 0.12) {
      this.speak(speaker, speaker.mug ? SOLO[0] : SOLO[1 + Math.floor(Math.random() * (SOLO.length - 1))], 2.8);
      return;
    }
    const partner = partners[Math.min(partners.length - 1, Math.floor(Math.random() * Math.min(2, partners.length)))].p;
    const ex = pickExchange(speaker.e.id);
    this.faceToward(speaker, partner);
    this.faceToward(partner, speaker);
    this.speak(speaker, ex.open, 3.2);
    this.after(1.9, () => {
      if (!this.settled(partner)) return;
      this.speak(partner, ex.reply, 3);
      if (ex.laugh || Math.random() < 0.25) {
        this.after(2.4, () => {
          for (const who of Math.random() < 0.5 ? [speaker, partner] : [speaker]) {
            if (!this.settled(who)) continue;
            this.speak(who, LAUGHS[Math.floor(Math.random() * LAUGHS.length)], 1.8);
            who.jumpUntil = now() + 0.5;
          }
        });
      }
    });
  }

  /** A free standing spot in the lounge (or -1). */
  private freeBreakSpot(): number {
    return BREAK_SPOTS.findIndex((s) => !this.reservations.has(tileKey(s.x, s.y)));
  }

  /** Refill coffee, or drift over to another group. */
  private async wander(c: Char) {
    const coffee = !c.mug ? this.freeSpot(COFFEE_SPOTS) : -1;
    if (coffee >= 0) {
      this.speak(c, "☕ Refill time!", 2.2);
      if (!(await this.walkTo(c.e.id, { kind: "coffee", spot: coffee }, true)) || !c.onBreak) return;
      c.playing = true; // busy at the machine: no small talk
      this.after(2.6, () => {
        if (!c.onBreak) return;
        c.mug = true;
        c.playing = false;
        const back = this.freeBreakSpot();
        if (back >= 0) void this.walkTo(c.e.id, { kind: "break", spot: back }, true);
      });
      return;
    }
    const spot = this.freeBreakSpot();
    if (spot < 0) return;
    this.speak(c, "Mind if I join?", 2.2);
    await this.walkTo(c.e.id, { kind: "break", spot }, true);
  }

  private async playPingPong(a: Char, b: Char) {
    this.pingPongOn = true;
    a.playing = b.playing = true;
    this.speak(a, "Ping-pong? 🏓", 2.4);
    this.after(1.2, () => b.playing && this.speak(b, "You're on!", 2));
    const [okA, okB] = await Promise.all([
      this.walkTo(a.e.id, { kind: "tile", x: 6, y: 13, facing: "+x" }, true),
      this.walkTo(b.e.id, { kind: "tile", x: 9, y: 13, facing: "-x" }, true),
    ]);
    const stillOn = () => a.playing && b.playing && a.onBreak && b.onBreak;
    if (!okA || !okB || !stillOn()) {
      this.pingPongOn = false;
      return;
    }
    const rally = 14;
    for (let i = 0; i < 5; i++) {
      this.after(1 + i * 2.8, () => {
        if (!stillOn()) return;
        const p = i % 2 ? b : a;
        this.speak(p, PINGPONG[Math.floor(Math.random() * PINGPONG.length)], 1.8);
        a.talkUntil = b.talkUntil = now() + 2.8; // paddles swinging
      });
    }
    this.after(rally, () => {
      this.pingPongOn = false;
      if (!stillOn()) return;
      const [win, lose] = Math.random() < 0.5 ? [a, b] : [b, a];
      this.speak(win, "🏆 I win!", 2.4);
      win.jumpUntil = now() + 0.8;
      this.after(1, () => lose.playing && this.speak(lose, "Rematch later!", 2.2));
      this.after(3, () => {
        for (const c of [a, b]) {
          if (!c.onBreak) continue;
          c.playing = false;
          const spot = this.freeBreakSpot();
          if (spot >= 0) void this.walkTo(c.e.id, { kind: "break", spot }, true);
        }
      });
    });
  }

  // ------------------------------------------------------------------------------------------
  // Rendering

  private frame = (ts: number) => {
    const dt = Math.min(0.05, (ts - this.last) / 1000);
    this.last = ts;
    this.t += dt;
    this.dt = dt;
    this.update(dt);
    if (this.drawEnabled) {
      this.render();
      if (this.mini && ++this.miniTick % 4 === 0) this.renderMini();
      this.updateBubbles();
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  // ------------------------------------------------------------------------------------------
  // Other views (the 3D office) read the same simulation and send clicks back through these.

  private drawEnabled = true;
  /** Stop drawing the 2D canvas and its bubbles while another view shows the office; the simulation keeps running. */
  setDrawEnabled(on: boolean) {
    this.drawEnabled = on;
    this.overlayEl.style.visibility = on ? "" : "hidden";
    if (on) this.resize();
  }

  /** Read-only state for other views. */
  viewState() {
    return {
      chars: [...this.chars.values()] as readonly Readonly<Char>[],
      guests: this.guests.all(),
      level: this.level,
      trophies: this.trophies,
      stats: this.stats,
      news: this.news,
      lobby: this.lobbyExtra(),
      studio: this.studio,
      launch: this.launch,
      commerce: this.commerce,
      creative: this.creative,
      cat: { x: this.cat.x, y: this.cat.y, mode: this.cat.mode, dir: this.cat.dir, sofa: this.cat.sofa, walkPhase: this.cat.walkPhase, scarf: this.catScarf() },
      pets: this.pets.map((p) => ({ kind: p.kind, name: p.name, x: p.x, y: p.y, mode: p.mode, dir: p.dir, walkPhase: p.walkPhase })),
      hats: this.hatsOn(),
      eotw: this.eotw,
      party: now() < this.partyUntil,
      night: Math.max(this.nightK, this.blackoutK()),
      blackout: this.blackoutK() > 0,
      winter: this.winter(),
      floor: this.floor,
      lift: this.liftOpen as readonly number[],
      arena: this.arena,
      playtest: this.playtest,
      queue: this.queue,
      finance: this.finance,
      people: this.people,
      legal: this.legal,
      podcast: this.podcast,
      events: this.events,
      doors: this.doors as ReadonlyMap<string, number>,
      milestone: this.milestone,
      look: this.look,
      visitors: this.visitors.all(),
      selected: this.selected,
      guestSelected: this.guestSelected,
      t: this.t,
      now: now(),
    };
  }

  /** Select an employee as if they were clicked in the 2D office. */
  pick(id: EmployeeId | null) {
    this.selected = id;
    this.guestSelected = null;
    for (const l of this.guestListeners) l(null);
    for (const l of this.selectListeners) l(id);
  }

  /** Select a holder guest by wallet address (null clears). */
  pickGuest(address: string | null) {
    const g = address ? this.guests.all().find((x) => x.address === address) ?? null : null;
    this.guestSelected = g?.address ?? null;
    for (const l of this.guestListeners) l(g ? { address: g.address, share: g.share, rank: g.rank } : null);
    if (g) {
      this.selected = null;
      for (const l of this.selectListeners) l(null);
    }
  }

  /** Open the task board, the trophy shelf or the files cabinet. */
  openHotspot(h: Hotspot) {
    for (const l of this.hotspotListeners) l(h);
  }

  private render() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawSky(ctx, this.canvas.width, this.canvas.height, this.t, this.dpr);
    drawStars(ctx, this.canvas.width, this.canvas.height, this.t, this.nightK, this.dpr);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.ox, this.dpr * this.oy);
    ctx.lineJoin = "round";

    // the world outside: ground, then the city and trees behind the building
    drawGround(ctx, this.t);
    if (this.winter()) drawSnowGround(ctx, WORLD);
    for (const it of this.backItems) it.draw(ctx, this.t);

    if (this.floor >= 2) {
      // floor 1 with its people, then its front walls with see-through windows, then floor 2 on top
      const top = this.floor;
      this.floor = 1;
      try {
        this.renderGround1(ctx);
        this.renderItems(ctx, false);
      } finally {
        this.floor = top;
      }
      drawFloor1Facade(ctx);
      ctx.save();
      ctx.translate(0, -UP_H * 40);
      drawUpperStatic(ctx, this.look.theme, this.t, this.liftOpen[1], this.launch, this.level);
      ctx.restore();
      if (top >= 3) {
        // floor 2's rooms (seen through its windows), its front walls, then the terrace in front of them,
        // then floor 3 on top of the rooms
        this.floor = 2;
        try {
          this.xPart = (x) => x <= TERRACE_X;
          this.renderItems(ctx, false);
          ctx.save();
          ctx.translate(0, -UP_H * 40);
          drawFloor2Facade(ctx);
          ctx.restore();
          // strictly east of the line: the glass between the rooms and the terrace (on x = TERRACE_X) is
          // part of the rooms, drawn once, under the front wall
          this.xPart = (x) => x > TERRACE_X;
          this.renderItems(ctx, false);
        } finally {
          this.xPart = null;
          this.floor = top;
        }
        ctx.save();
        ctx.translate(0, -2 * UP_H * 40);
        drawFloor3Static(ctx, this.look.theme, this.t, this.liftOpen[2], this.arena, this.playtest, this.queue);
        ctx.restore();
        if (top >= 4) {
          // floor 3's rooms and people (seen through its windows), its front wall, then floor 4 on top
          this.floor = 3;
          try {
            this.renderItems(ctx, false);
          } finally {
            this.floor = top;
          }
          ctx.save();
          ctx.translate(0, -2 * UP_H * 40);
          drawFloor3Facade(ctx);
          ctx.restore();
          ctx.save();
          ctx.translate(0, -3 * UP_H * 40);
          drawFloor4Static(ctx, this.look.theme, this.t, this.liftOpen[3], this.finance, this.people, this.legal);
          ctx.restore();
          if (top === 5) {
            // floor 4's rooms and people (seen through its glass front), its front wall, then floor 5 on top
            this.floor = 4;
            try {
              this.renderItems(ctx, false);
            } finally {
              this.floor = top;
            }
            ctx.save();
            ctx.translate(0, -3 * UP_H * 40);
            drawFloor4Facade(ctx);
            ctx.restore();
            ctx.save();
            ctx.translate(0, -4 * UP_H * 40);
            drawFloor5Static(ctx, this.look.theme, this.t, this.liftOpen[4], this.podcast, this.events);
            ctx.restore();
          }
        }
      }
    } else this.renderGround1(ctx);
    this.renderItems(ctx);
    this.renderAmbience(ctx);
  }

  /** Night (with lamps and screens glowing) and falling snow, over the finished picture. */
  private renderAmbience(ctx: CanvasRenderingContext2D) {
    const W = this.canvas.width, H = this.canvas.height, k = this.dpr * this.scale;
    const toScreen = (x: number, y: number, z = 0) => {
      const p = iso(x, y, z);
      const d = this.shift(y);
      return { x: (p.x + d.x) * k + this.ox * this.dpr, y: (p.y + d.y) * k + this.oy * this.dpr };
    };
    const cut = this.blackoutK();
    if (cut > 0) {
      // a power cut: every light and screen off (day or night), a few phone torches
      const glows = [...this.chars.values()]
        .filter((c) => this.shown(c.y) && c.say)
        .map((c) => ({ ...toScreen(c.x, c.y, 1.1), r: 46 * k, a: 0.9 }));
      drawNight(ctx, W, H, 1.65, glows); // darker than any night
    } else if (this.nightK > 0.001) {
      const glows: { x: number; y: number; r: number; a: number }[] = [];
      for (const f of FURNITURE) {
        if (!this.shown(f.y)) continue;
        if (f.owner) {
          const c = this.chars.get(f.owner);
          glows.push({ ...toScreen(f.x + 0.5, f.y + 0.5, 1.0), r: 62 * k, a: c?.atHome ? (c.working ? 1.1 : 0.8) : 0.35 });
        } else if (f.kind === "coffeeBar" || f.kind === "reception" || f.kind === "bossDesk") glows.push({ ...toScreen(f.x + f.w / 2, f.y + f.d / 2, 1.0), r: 80 * k, a: 0.8 });
      }
      // the floor lamps that come with the office's levels
      if (this.floor === 1) {
        if (this.level >= 2) glows.push({ ...toScreen(4.5, 12.5, 1.6), r: 120 * k, a: 1 });
        if (this.level >= 4) glows.push({ ...toScreen(9.5, 15.5, 1.6), r: 120 * k, a: 1 });
        if (this.winter()) glows.push({ ...toScreen(WINTER_TREE.x + 0.5, WINTER_TREE.y + 0.5, 0.9), r: 90 * k, a: 1.2 });
      }
      drawNight(ctx, W, H, this.nightK, glows);
    }
    if (this.winter()) drawSnow(ctx, W, H, this.t, this.dpr, buildingHull(toScreen, 2.3 + rise(this.floor)));
  }

  /** Floor 1's slab, floors, back walls and everything on them. */
  private renderGround1(ctx: CanvasRenderingContext2D) {
    // floor slab
    box(ctx, 0, 0, -0.35, GRID_W, GRID_H, 0.35, { top: "#E9D9BF", left: "#C9B08A", right: "#B39A75" });
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) {
        const z = zoneAt(x, y);
        const alt = (x + y) % 2 === 0;
        const color = FLOORS[this.look.theme][z][alt ? 0 : 1];
        floorTile(ctx, x, y, color);
      }
    }
    drawDecorFloor(ctx, this.level); // lounge rug
    // business wing lounge rug
    flatRect(ctx, 24.9, 10.75, 5.0, 4.0, "#2F6F62");
    flatRect(ctx, 25.08, 10.93, 4.64, 3.64, "#EAD9BC");
    flatRect(ctx, 25.3, 11.15, 4.2, 3.2, "#D8C39E");
    flatRect(ctx, 19, 10.5, 4, 4, "rgba(196,181,253,0.35)"); // boss rug
    flatRect(ctx, 0.1, 15.1, 1.8, 0.8, "#94A3B8"); // entrance mat

    // back walls
    backWallY(ctx, 0, GRID_W, NORTH_WINDOWS);
    backWallX(ctx, 0, GRID_H, WEST_WINDOWS);
    drawLiftDoor(ctx, this.liftOpen[0], 1);
    // meeting screen, whiteboard, art
    wallPanelY(ctx, 2, 5, 0.85, 1.85, "#1E293B", "#0F172A");
    if (this.look.name || this.look.logo) {
      // your office: logo and name on the meeting room screen
      const o = iso(2.15, 0.01, 1.75);
      ctx.save();
      ctx.transform(1, 0.5, 0, 1, o.x, o.y);
      drawOfficeScreen(ctx, (4.85 - 2.15) * 32, (1.75 - 0.95) * 40, this.look.name, this.look.logo);
      ctx.restore();
    } else wallPanelY(ctx, 2.15, 4.85, 0.95, 1.75, `rgba(47,91,234,${0.75 + 0.1 * Math.sin(this.t)})`, "#0F172A");
    wallPanelY(ctx, 5.4, 6.4, 1.1, 1.75, "#FFB020", "#8B5E3C");
    this.wallBoard.draw(ctx, this.dt, this.hoverSpot === "board");
    if (this.milestone) {
      const o = iso(BANNER.x0, 0.02, BANNER.z1);
      ctx.save();
      ctx.transform(1, 0.5, 0, 1, o.x, o.y);
      drawPartyBanner(ctx, this.milestone);
      ctx.restore();
    }
    drawDecorWalls(ctx, this.level, this.t, this.art);
    drawStatsWall(ctx, this.stats, this.t, this.news, this.lobbyExtra());
    {
      const S = STUDIO_SCREEN;
      const o = iso(S.x0, 0.02, S.z1);
      ctx.save();
      ctx.transform(1, 0.5, 0, 1, o.x, o.y);
      ctx.fillStyle = "rgba(15,23,42,0.16)";
      ctx.fillRect(1.5, 1.5, (S.x1 - S.x0) * 32, (S.z1 - S.z0) * 40);
      drawStudioScreen(ctx, (S.x1 - S.x0) * 32, (S.z1 - S.z0) * 40, this.studio, this.t);
      ctx.restore();
    }

  }

  /** Furniture, people, glass and decorations of the floor being shown, depth-sorted. */
  private renderItems(ctx: CanvasRenderingContext2D, outside = true) {
    const items: { k: number; draw: () => void }[] = [];
    // part of floor 2 only (the rooms or the terrace), when floor 3 is drawn over it
    const part = this.xPart;
    const on = (y: number, x?: number) => this.shown(y) && (!part || x === undefined || part(x));
    for (const f of FURNITURE) {
      if (!on(f.y, f.x + f.w / 2)) continue;
      if (this.level >= 8 && f.kind === "cabinet" && f.x === TROPHY_TILE.x && f.y === TROPHY_TILE.y) continue; // became the trophy shelf
      const owner = f.owner ? this.chars.get(f.owner) : undefined;
      let glow = 0.3;
      if (owner) glow = owner.atHome && owner.working ? 0.8 + 0.2 * Math.sin(this.t * 6) : owner.atHome ? 0.35 : 0.12;
      items.push({ k: f.x + f.w - 0.5 + f.y + f.d - 0.5, draw: () => drawFurniture(ctx, f, glow, this.t) });
    }
    const chairSpots: Spot[] = [
      ...Object.entries(HOME_SEATS)
        .filter(([id]) => !STANDS_AT_HOME[id as EmployeeId])
        .map(([, s]) => s),
      ...MEETING_SEATS,
      ...SPARE_CHAIRS,
    ];
    for (const s of chairSpots) {
      if (!on(s.y, s.x + 0.5)) continue;
      const base = s.x + s.y + 1;
      items.push({ k: base - 0.05, draw: () => chairSeat(ctx, s.x, s.y) });
      items.push({ k: base + chairBackDepth(s.facing), draw: () => chairBack(ctx, s.x, s.y, s.facing) });
    }
    for (const p of PARTITIONS) {
      if (!on(p.axis === "x" ? p.from : p.at, p.axis === "x" ? p.at : (p.from + p.to) / 2)) continue;
      for (let i = p.from; i < p.to; i++) {
        const k = p.at + i + 0.5;
        if (p.doors.includes(i)) items.push({ k, draw: () => glassDoor(ctx, p.axis, p.at, i, p.tint, this.doorOpen(`${p.axis}${p.at}:${i}`)) });
        if (p.axis === "y" && p.at === LOUNGE_SIGN.y && i === p.to - 1) {
          items.push({
            k: p.at + p.to + 0.2,
            draw: () => {
              const S = LOUNGE_SIGN;
              const o = iso(S.x0, S.y + 0.02, S.z1);
              ctx.save();
              ctx.transform(1, 0.5, 0, 1, o.x, o.y);
              drawLoungeSign(ctx, (S.x1 - S.x0) * 32, (S.z1 - S.z0) * 40);
              ctx.restore();
            },
          });
        }
        // the sign hangs over the last segment; the glass (or wall) is still drawn there, as everywhere
        if (p.material === "facade") items.push({ k: k - 0.01, draw: () => terraceWallSlice(ctx, i, p.doors.includes(i), p.at, floorY(floorOf(p.from)), p.windows) });
        else if (p.material === "wall") items.push({ k, draw: () => wallSegment(ctx, p.axis, p.at, i) });
        else items.push({ k, draw: () => glassSegment(ctx, p.axis, p.at, i, p.tint) });
        // the Commerce Desk and Creative Studio screens hang on their glass, one tile-wide slice per
        // segment (so the people on either side of the glass overlap them the right way)
        for (const key of ["commerce", "creative"] as const) {
          const CS = key === "commerce" ? COMMERCE_SCREEN : CREATIVE_SCREEN;
          if (!(p.axis === "y" && p.at === FLOOR2_Y + CS.y && i + 1 > CS.x0 && i < CS.x1)) continue;
          items.push({
            k: k + 0.02,
            draw: () => {
              const { img, w, h } = this.glassScreen(key);
              const o = iso(CS.x0, p.at + 0.03, CS.z1);
              const a = (Math.max(i, CS.x0) - CS.x0) * 32, b = (Math.min(i + 1, CS.x1) - CS.x0) * 32;
              ctx.save();
              ctx.transform(1, 0.5, 0, 1, o.x, o.y);
              ctx.beginPath();
              ctx.rect(a, -1, b - a, h + 4);
              ctx.clip();
              ctx.fillStyle = "rgba(15,23,42,0.16)";
              ctx.fillRect(1.5, 1.5, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              ctx.restore();
            },
          });
        }
      }
    }
    for (const c of this.chars.values()) {
      if (c.ride || !on(c.y, c.x)) continue;
      // someone sitting ON furniture (the sofa) is drawn after it, not behind it
      const onFurniture = c.sitting && (c.sitOffset.x !== 0 || c.sitOffset.y !== 0);
      // someone on a sofa is drawn just after the sofa piece they sit on, however long it is
      let k = c.x + c.y + 0.01;
      if (onFurniture) {
        const tx = Math.floor(c.x + c.sitOffset.x), ty = Math.floor(c.y + c.sitOffset.y);
        const f = FURNITURE.find((g) => tx >= g.x && tx < g.x + g.w && ty >= g.y && ty < g.y + g.d);
        k = f ? f.x + f.w - 0.5 + f.y + f.d - 0.5 + 0.05 : k + 1.2;
        // a sofa turned round has its back towards you: whoever sits on it is drawn before it, behind the back
        if (f?.faces === "-y") k -= 0.1;
      }
      items.push({ k, draw: () => this.drawChar(c) });
    }
    if (this.floor === 1) items.push(...this.guests.items(ctx, this.t, now(), this.guestSelected));
    items.push(...this.visitors.items(ctx, this.t, now(), on));
    if (this.floor === 1) items.push(...decorItems(ctx, this.level, this.t, this.trophies));
    // your own decor (rugs first, under everything), and the one you're about to place
    for (const it of shownItems()) {
      if (!on(it.y, it.x + 0.5)) continue;
      items.push({ k: it.kind === "rug" ? -1e6 : it.x + it.y + 0.5, draw: () => drawDecorItem(ctx, it, this.t) });
    }
    const st = useArrange.getState();
    if (st.editing && this.arrangeHover && on(this.arrangeHover.y, this.arrangeHover.x)) {
      const ghost = { kind: st.tool, x: this.arrangeHover.x, y: this.arrangeHover.y };
      items.push({ k: 1e6, draw: () => drawDecorItem(ctx, ghost, this.t, true) });
    }
    if (on(this.cat.y, this.cat.x)) {
      const cp = this.cat.drawPos();
      items.push({ k: cp.x + cp.y + 0.02 + (this.cat.sofa ? 1.2 : 0), draw: () => drawCat(ctx, this.cat, this.t, this.catScarf()) });
    }
    for (const pet of this.pets) if (on(pet.y, pet.x)) items.push({ k: pet.x + pet.y + 0.02, draw: () => drawPet(ctx, pet, this.t) });
    const prize = this.eotw ? FURNITURE.find((f) => f.owner === this.eotw) : undefined;
    if (this.floor === 1) for (const vd of this.visitorDesks) if (on(vd.at.y, vd.at.x)) items.push({ k: vd.at.x + vd.at.y + 1.07, draw: () => drawVisitorDesk(ctx, vd.at, vd.desk, this.t, !!vd.desk.mine) });
    if (prize && on(prize.y, prize.x)) items.push({ k: prize.x + prize.y + 1.06, draw: () => drawDeskTrophy(ctx, prize.x + (prize.seatSide === "-y" ? 0.78 : 0.8), prize.y + (prize.seatSide === "-y" ? 0.78 : 0.22), this.t) });
    if (this.floor === 1 && this.winter()) items.push({ k: WINTER_TREE.x + WINTER_TREE.y + 1, draw: () => { drawWinterTree(ctx, this.t); if (now() < this.treeGlowUntil) treeSparkle(ctx, this.t); } });
    items.sort((a, b) => a.k - b.k);
    if (this.floor >= 2) {
      const d = this.shift(floorY(this.floor));
      ctx.save();
      ctx.translate(d.x, d.y);
      for (const it of items) it.draw();
      ctx.restore();
      if (this.floor === 2 && (!part || part(GRID_W))) {
        ctx.save();
        ctx.translate(0, -UP_H * 40);
        railings(ctx, this.level, this.t);
        ctx.restore();
      }
    } else for (const it of items) it.draw();

    if (!outside) return;
    // street, park and passers-by in front of the building
    const front = frontDrawables(this.t).sort((a, b) => a.k - b.k);
    for (const it of front) it.draw(ctx, this.t);

    // work symbols floating up from busy desks
    if (this.floaters.length) {
      const tn = now();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 9px Inter, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
      for (const f of this.floaters) {
        if (f.floor !== this.floor) continue;
        const age = (tn - f.born) / 1.8;
        ctx.globalAlpha = age < 0.15 ? age / 0.15 : Math.max(0, 1 - (age - 0.15) / 0.85);
        const y = f.y - age * 22;
        const x = f.x + Math.sin(age * 5 + f.born) * 2;
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        const w = ctx.measureText(f.text).width + 6;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - 6.5, w, 13, 6);
        ctx.fill();
        ctx.fillStyle = "#1E293B";
        ctx.fillText(f.text, x, y + 0.5);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = "start";
    }
  }

  private drawChar(c: Char) {
    const ctx = this.ctx;
    const p = iso(c.x + c.sitOffset.x, c.y + c.sitOffset.y);
    if (this.selected === c.e.id) {
      ctx.strokeStyle = "#2F5BEA";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 16, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const jumpLeft = c.jumpUntil - now();
    const jump = jumpLeft > 0 ? Math.abs(Math.sin(jumpLeft * 10)) * 8 : 0;
    drawCharacter(ctx, p.x, p.y, c.e, {
      facing: c.facing,
      sitting: c.sitting,
      walkPhase: c.walkPhase,
      working: c.working && c.atHome,
      t: this.t + c.e.name.length,
      jump,
      talk: c.talkUntil > now(),
      mug: c.mug,
      workStyle: this.workStyle(c),
      hat: this.hatsOn(),
    });
  }

  private workStyle(c: Char): "type" | "draw" | "mouse" {
    const id = c.e.id;
    if (id === "pablo") return "draw";
    const phase = Math.floor((this.t + c.e.name.length * 3) / 5) % 3;
    if (id === "sofia" || id === "kenji") return phase === 0 ? "type" : "mouse";
    if (id === "hana") return phase === 2 ? "mouse" : "type";
    return "type";
  }

  private backItems = backDrawables().sort((a, b) => a.k - b.k);
  private bubbleSize = new Map<EmployeeId, { w: number; h: number }>();
  private roomBubble: HTMLDivElement | null = null;

  /** One group label over the meeting room instead of a tower of identical bubbles. */
  private updateRoomBubble(inMeeting: Char[]) {
    if (!this.roomBubble) {
      this.roomBubble = document.createElement("div");
      this.roomBubble.className = "bubble room-bubble";
      this.canvas.parentElement?.querySelector(".office-overlay")?.appendChild(this.roomBubble);
    }
    const el = this.roomBubble;
    if (inMeeting.length === 0) {
      el.style.display = "none";
      return;
    }
    const names = inMeeting.map((c) => c.e.name);
    const who = names.length <= 3 ? names.join(", ") : `${names.length} people`;
    const html = `<span class="dot dot-wait"></span><b>Meeting room</b><span class="txt">${escapeHtml(who)}</span>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.style.display = "flex";
    const p = iso(3.5, 2.5, 2.2);
    el.style.transform = `translate(${Math.round(p.x * this.scale + this.ox)}px, ${Math.round(p.y * this.scale + this.oy)}px) translate(-50%, -100%)`;
    el.style.zIndex = "2000";
  }

  private breakBubble: HTMLDivElement | null = null;

  /** "Break time · N people" over the lounge instead of ten "On a break" bubbles. */
  private updateBreakBubble(n: number) {
    if (!this.breakBubble) {
      this.breakBubble = document.createElement("div");
      this.breakBubble.className = "bubble room-bubble";
      this.canvas.parentElement?.querySelector(".office-overlay")?.appendChild(this.breakBubble);
    }
    const el = this.breakBubble;
    if (n < 2) {
      el.style.display = "none";
      return;
    }
    const html = `<span class="dot dot-idle"></span><b>☕ Break time</b><span class="txt">${n} people</span>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.style.display = "flex";
    const p = iso(0.6, 10.4, 2.6);
    el.style.transform = `translate(${Math.round(p.x * this.scale + this.ox)}px, ${Math.round(p.y * this.scale + this.oy)}px) translate(-50%, -100%)`;
    el.style.zIndex = "1900";
  }

  private updateBubbles() {
    const showIdle = this.scale >= 0.7;
    const visible: { c: Char; x: number; y: number; w: number; h: number }[] = [];
    const inMeeting: Char[] = [];
    const onBreak: Char[] = [];
    const tnow = now();
    for (const c of this.chars.values()) {
      // in the lift, or on the other floor: no bubble
      if (c.ride || !this.shown(c.y)) {
        if (c.bubble.style.display !== "none") c.bubble.style.display = "none";
        continue;
      }
      const speaking = c.say !== "" && c.sayUntil > tnow;
      if (c.bubble.classList.contains("speech") !== speaking) {
        c.bubble.classList.toggle("speech", speaking);
        c.bubbleText = "";
      }
      if (speaking) {
        const html = `<b>${escapeHtml(c.e.name)}</b><span class="txt">${escapeHtml(c.say)}</span>`;
        if (c.bubble.style.display === "none") c.bubble.style.display = "flex";
        if (html !== c.bubbleText) {
          c.bubble.innerHTML = html;
          c.bubbleText = html;
          this.bubbleSize.set(c.e.id, { w: c.bubble.offsetWidth, h: c.bubble.offsetHeight });
        }
        const size = this.bubbleSize.get(c.e.id) ?? { w: 120, h: 26 };
        const sp = this.charScreen(c);
        visible.push({ c, x: sp.x, y: sp.y - headTopOffset(c.sitting) * this.scale - 6, ...size });
        continue;
      }
      if (c.onBreak && c.held && this.hovered !== c.e.id && this.selected !== c.e.id) {
        onBreak.push(c);
        if (c.bubble.style.display !== "none") c.bubble.style.display = "none";
        continue;
      }
      if (c.held && c.status === "In the meeting room" && this.hovered !== c.e.id && this.selected !== c.e.id) {
        inMeeting.push(c);
        if (c.bubble.style.display !== "none") c.bubble.style.display = "none";
        continue;
      }
      const text = c.status || (this.hovered === c.e.id || this.selected === c.e.id ? "" : null);
      const show = text !== null && (c.tone !== "idle" || showIdle || !c.status);
      if (!show) {
        if (c.bubble.style.display !== "none") c.bubble.style.display = "none";
        continue;
      }
      const html = c.status
        ? `<span class="dot dot-${c.tone}"></span><b>${escapeHtml(c.e.name)}</b><span class="txt">${escapeHtml(c.status)}</span>`
        : `<b>${escapeHtml(c.e.name)}</b><span class="txt role">${escapeHtml(c.e.role)}</span>`;
      if (c.bubble.style.display === "none") c.bubble.style.display = "flex";
      if (html !== c.bubbleText) {
        c.bubble.innerHTML = html;
        c.bubbleText = html;
        this.bubbleSize.set(c.e.id, { w: c.bubble.offsetWidth, h: c.bubble.offsetHeight });
      }
      const size = this.bubbleSize.get(c.e.id) ?? { w: 120, h: 26 };
      const s = this.charScreen(c);
      visible.push({ c, x: s.x, y: s.y - headTopOffset(c.sitting) * this.scale - 6, ...size });
    }

    this.updateRoomBubble(inMeeting);
    this.updateBreakBubble(onBreak.length + [...this.chars.values()].filter((c) => c.onBreak && c.say && c.sayUntil > tnow).length);

    // Stack overlapping bubbles upward; characters nearer the viewer keep their spot.
    visible.sort((a, b) => b.y - a.y);
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    const viewW = this.canvas.getBoundingClientRect().width;
    for (const v of visible) {
      // keep a bubble inside the view when its person is near an edge
      if (v.x > -v.w / 2 && v.x < viewW + v.w / 2) v.x = Math.min(Math.max(v.x, v.w / 2 + 6), viewW - v.w / 2 - 6);
      let bottom = v.y;
      const l = v.x - v.w / 2;
      const r = v.x + v.w / 2;
      for (let guard = 0; guard < visible.length; guard++) {
        const hit = placed.find((p) => l < p.r + 2 && r > p.l - 2 && bottom > p.t - 2 && bottom - v.h < p.b + 2);
        if (!hit) break;
        bottom = hit.t - 4;
      }
      placed.push({ l, r, t: bottom - v.h, b: bottom });
      v.c.bubble.style.transform = `translate(${Math.round(v.x)}px, ${Math.round(bottom)}px) translate(-50%, -100%)`;
      v.c.bubble.style.zIndex = String(Math.round((v.c.x + v.c.y) * 10) + (v.c.status ? 1000 : 0));
    }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

export const ALL_IDS = TEAM.map((e) => e.id);
export const nameOf = (id: EmployeeId) => TEAM_BY_ID[id].name;

/** A small gold trophy on the Employee of the Week's desk. */
function drawDeskTrophy(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const p = iso(x, y, 0.68);
  const gold = "#F5B82E", dark = "#B7791F";
  ctx.save();
  ctx.fillStyle = "#475569";
  ctx.fillRect(p.x - 3.2, p.y - 2.4, 6.4, 2.4);
  ctx.fillStyle = dark;
  ctx.fillRect(p.x - 0.9, p.y - 6, 1.8, 3.6);
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(p.x - 4, p.y - 12.5);
  ctx.lineTo(p.x + 4, p.y - 12.5);
  ctx.quadraticCurveTo(p.x + 3.6, p.y - 6, p.x, p.y - 5.6);
  ctx.quadraticCurveTo(p.x - 3.6, p.y - 6, p.x - 4, p.y - 12.5);
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(p.x + s * 4.4, p.y - 10.4, 1.7, s > 0 ? -Math.PI / 2 : Math.PI / 2, s > 0 ? Math.PI / 2 : (3 * Math.PI) / 2);
    ctx.stroke();
  }
  // a glint now and then
  const g = (Math.sin(t * 2.2) + 1) / 2;
  ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * g})`;
  ctx.fillRect(p.x - 2.6, p.y - 11.6, 1, 3.2);
  ctx.restore();
}

/** Extra twinkle round the lobby tree (advent door 9). */
function treeSparkle(ctx: CanvasRenderingContext2D, t: number) {
  const c = iso(WINTER_TREE.x + 0.5, WINTER_TREE.y + 0.5, 1.2);
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + t * 0.7;
    const r = 8 + ((i * 7) % 18);
    const x = c.x + Math.cos(a) * r * 0.9, y = c.y - 10 + Math.sin(a * 1.3) * r * 0.9;
    const k = (Math.sin(t * 5 + i * 1.7) + 1) / 2;
    ctx.fillStyle = ["rgba(253,224,71,", "rgba(248,113,113,", "rgba(96,165,250,", "rgba(74,222,128,"][i % 4] + (0.4 + 0.6 * k) + ")";
    ctx.beginPath();
    ctx.arc(x, y, 1 + k * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(c.x, c.y - 10, 2, c.x, c.y - 10, 46);
  g.addColorStop(0, "rgba(253,224,71,0.25)");
  g.addColorStop(1, "rgba(253,224,71,0)");
  ctx.fillStyle = g;
  ctx.fillRect(c.x - 48, c.y - 58, 96, 96);
  ctx.restore();
}
