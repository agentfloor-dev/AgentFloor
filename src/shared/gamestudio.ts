// Game Studio (floor 3): five people make an original little browser game from one sentence. Milo
// designs it, Harper lays out three levels, Celeste draws the sprites as pixel grids, Ezra writes the
// sound as numbers, and Milo writes the game's logic. The page around it is ours, not the model's:
// a shell with the canvas, the controls (keys and touch buttons), sprite drawing, sound, music, a high
// score and the title and game-over screens. Milo's script only fills in a small contract
// (window.__game: start, tick, press, state, draw), which is what Lena's playtest calls for real.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const GAME_LIMITS = {
  steps: 14,
  ttlSeconds: 3 * 3600,
  maxBrief: 40_000,
  maxCode: 60_000,
  /** fix rounds after a playtest, and remixes (rule changes) */
  fixes: 2,
  remixes: 3,
  levels: 3,
  /** the canvas, in game pixels (scaled up, pixelated) */
  width: 384,
  height: 216,
} as const;

export const GAME_ROLES = ["design", "levels", "art", "sound", "build"] as const;
export type GameRole = (typeof GAME_ROLES)[number];

export const GAME_SECTIONS: { role: GameRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "design", who: "milo", title: "Game design", status: ["Thinking up the game…", "Writing the rules…", "Making it fun…"] },
  { role: "levels", who: "harper", title: "Levels", status: ["Sketching level 1…", "Making it harder…", "Balancing the levels…"] },
  { role: "art", who: "celeste", title: "Pixel art", status: ["Picking the palette…", "Drawing the sprites…", "Pixel by pixel…"] },
  { role: "sound", who: "ezra", title: "Sound", status: ["Tuning the bleeps…", "Writing the tune…", "Mixing the chiptune…"] },
  { role: "build", who: "milo", title: "The game", status: ["Writing the game…", "Wiring the controls…", "Putting it together…"] },
];

export const GAME_GENRES = ["platformer", "runner", "dodger", "catcher", "maze", "shooter", "breakout"] as const;
export type GameGenre = (typeof GAME_GENRES)[number];
export const GAME_KEYS = ["left", "right", "up", "down", "action"] as const;
export type GameKey = (typeof GAME_KEYS)[number];

export const gameStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(10_000).optional() });
export const gameStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  brief: z.string().max(GAME_LIMITS.maxBrief).default(""),
});
/** Milo changes the game's script: to fix failed playtest checks, or a rule change (a remix). */
export const gameCodeSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  brief: z.string().max(GAME_LIMITS.maxBrief),
  code: z.string().min(200).max(GAME_LIMITS.maxCode),
  change: z.string().trim().min(3).max(1500),
});

export interface GameStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---- the kit -------------------------------------------------------------------------------------------

export interface GameDesign {
  title: string;
  pitch: string;
  genre: GameGenre;
  /** what each key does, in a few words ("left/right: move", "up: jump") */
  controls: Partial<Record<GameKey, string>>;
  rules: string[];
  win: string;
  lose: string;
  hero: string;
  enemy: string;
  item: string;
}
export interface GameLevel {
  name: string;
  goal: string;
  /** numbers the game reads (speeds, counts, timers) */
  params: Record<string, number>;
  /** an optional tile map, one string per row */
  map?: string[];
}
export interface GameArt {
  /** one character → a colour; "." is always see-through */
  palette: Record<string, string>;
  /** name → rows of palette characters (8 to 16 wide and tall) */
  sprites: Record<string, string[]>;
}
export interface GameSfx {
  wave: "square" | "triangle" | "sawtooth" | "sine" | "noise";
  from: number;
  to: number;
  ms: number;
  vol: number;
}
export interface GameSound {
  sfx: Record<string, GameSfx>;
  music: { tempo: number; wave: "square" | "triangle" | "sawtooth" | "sine"; notes: string[] };
}
export interface PlaytestCheck {
  name: string;
  pass: boolean;
  detail: string;
}
export interface PlaytestRun {
  checks: PlaytestCheck[];
  at: number;
  /** what changed in the script before this run ("" for the first) */
  after: string;
}
export interface GameKit {
  design: GameDesign;
  levels: GameLevel[];
  art: GameArt;
  sound: GameSound;
  /** Milo's script (the game logic) */
  code: string;
  runs: PlaytestRun[];
  /** remixes used */
  remixes: number;
  /** Celeste's art before a hero of your own replaced the player (to switch back) */
  artBase?: GameArt;
  /** 2 for a Part 2, 3 for a Part 3… (absent: the first game) */
  part?: number;
  /** the title of the game this one follows */
  prequel?: string;
  /** levels changed in the level editor */
  edited?: boolean;
}

// ---- the arcade: high scores for published games ----------------------------------------------------------

export const GAME_SCORES = {
  /** shown on the board */
  top: 10,
  /** kept per game */
  keep: 50,
  maxScore: 99_999_999,
  /** score submissions per network per hour (all games) */
  perHour: 30,
} as const;

export const gameScoreSchema = z.object({ name: z.string().max(40), score: z.number().int().min(1).max(GAME_SCORES.maxScore) });
export interface GameScore {
  name: string;
  score: number;
}

// ---- a hero of your own, and Part 2 -------------------------------------------------------------------------

/** Palette keys a new sprite can take, after the ones Celeste used. */
const SPARE_KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz";

/** The art with another player sprite (its own colours get keys the palette doesn't use yet). */
export function withHero(art: GameArt, hero: { palette: Record<string, string>; rows: string[] }): GameArt {
  const palette = { ...art.palette };
  const map: Record<string, string> = {};
  const free = [...SPARE_KEYS].filter((k) => !palette[k]);
  for (const [k, col] of Object.entries(hero.palette)) {
    const same = Object.entries(palette).find(([, c]) => c.toUpperCase() === col.toUpperCase());
    if (same) map[k] = same[0];
    else if (free.length) {
      const nk = free.shift()!;
      palette[nk] = col.toUpperCase();
      map[k] = nk;
    }
  }
  const rows = hero.rows.map((r) => [...r].map((ch) => (ch === "." ? "." : (map[ch] ?? "."))).join(""));
  return { palette, sprites: { ...art.sprites, player: rows } };
}

/** "Moon Hop" → "Moon Hop 2" (Milo may add a subtitle: "Moon Hop 2: The Ice Caves"). */
export function sequelTitle(title: string, prequel: string, part: number): string {
  const t = title.trim();
  if (new RegExp(`\\b${part}\\b`).test(t)) return t.slice(0, 40);
  const base = prequel.replace(/\s+\d+(:.*)?$/, "").trim();
  return `${base} ${part}`.slice(0, 40);
}

// ---- reading what the models write -----------------------------------------------------------------------

/** The first JSON object in a reply (in a code fence or not). */
export function jsonOf(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  for (const s of [fenced, text]) {
    if (!s) continue;
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      const v = JSON.parse(s.slice(a, b + 1));
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* the next one */
    }
  }
  return null;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const strs = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function parseGameDesign(text: string): GameDesign | null {
  const j = jsonOf(text);
  if (!j) return null;
  const title = str(j.title, 40).replace(/[^\p{L}\p{N} .,'!&:-]/gu, "").trim();
  const pitch = str(j.pitch, 300);
  if (title.length < 2 || pitch.length < 10) return null;
  const genre = (GAME_GENRES as readonly string[]).includes(String(j.genre)) ? (j.genre as GameGenre) : "dodger";
  const controls: GameDesign["controls"] = {};
  const c = (j.controls && typeof j.controls === "object" ? j.controls : {}) as Record<string, unknown>;
  for (const k of GAME_KEYS) if (str(c[k], 40)) controls[k] = str(c[k], 40);
  if (!controls.left && !controls.right && !controls.up && !controls.down) Object.assign(controls, { left: "move left", right: "move right" });
  return {
    title,
    pitch,
    genre,
    controls,
    rules: strs(j.rules, 6, 160),
    win: str(j.win, 160) || "Finish all three levels.",
    lose: str(j.lose, 160) || "Run out of lives.",
    hero: str(j.hero, 120),
    enemy: str(j.enemy, 120),
    item: str(j.item, 120),
  };
}

const MAP_ROW = /^[ .#a-zA-Z0-9@*=+^~-]{1,40}$/;
export function parseGameLevels(text: string): GameLevel[] {
  const j = jsonOf(text);
  const out: GameLevel[] = [];
  for (const l of Array.isArray(j?.levels) ? (j!.levels as Record<string, unknown>[]) : []) {
    if (!l || typeof l !== "object") continue;
    const params: Record<string, number> = {};
    const p = (l.params && typeof l.params === "object" ? l.params : {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(p).slice(0, 12)) {
      const key = k.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 24);
      if (key && typeof v === "number" && Number.isFinite(v)) params[key] = Math.round(v * 1000) / 1000;
    }
    const map = Array.isArray(l.map) ? (l.map as unknown[]).filter((r): r is string => typeof r === "string" && MAP_ROW.test(r)).slice(0, 20) : [];
    out.push({ name: str(l.name, 40) || `Level ${out.length + 1}`, goal: str(l.goal, 200), params, ...(map.length >= 3 ? { map } : {}) });
    if (out.length >= GAME_LIMITS.levels) break;
  }
  // always three levels: a missing one repeats the last, a little harder
  while (out.length && out.length < GAME_LIMITS.levels) {
    const prev = out[out.length - 1];
    const params = Object.fromEntries(Object.entries(prev.params).map(([k, v]) => [k, Math.round(v * 1.2 * 1000) / 1000]));
    out.push({ ...prev, name: `Level ${out.length + 1}`, params });
  }
  return out;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Celeste's palette and sprites: grids of palette characters, 8 to 16 square-ish, every row the same width. */
export function parseGameArt(text: string): GameArt | null {
  const j = jsonOf(text);
  if (!j) return null;
  const palette: Record<string, string> = {};
  const p = (j.palette && typeof j.palette === "object" ? j.palette : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(p).slice(0, 12)) if (/^[a-zA-Z0-9]$/.test(k) && typeof v === "string" && HEX.test(v)) palette[k] = v.toUpperCase();
  if (Object.keys(palette).length < 2) return null;
  const sprites: Record<string, string[]> = {};
  const s = (j.sprites && typeof j.sprites === "object" ? j.sprites : {}) as Record<string, unknown>;
  for (const [name, rows] of Object.entries(s).slice(0, 10)) {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
    if (!key || !Array.isArray(rows)) continue;
    const r = rows.filter((x): x is string => typeof x === "string").map((x) => x.replace(/\s/g, "."));
    const w = r[0]?.length ?? 0;
    if (r.length < 6 || r.length > 16 || w < 6 || w > 16 || r.some((x) => x.length !== w)) continue;
    // characters outside the palette are see-through
    sprites[key] = r.map((x) => [...x].map((ch) => (palette[ch] ? ch : ".")).join(""));
  }
  if (!sprites.player) return null;
  return { palette, sprites };
}

const WAVES = ["square", "triangle", "sawtooth", "sine", "noise"] as const;
const NOTE = /^([A-G]#?[2-6]|-)$/;
/** Ezra's sound: effects as numbers, and a short tune. */
export function parseGameSound(text: string): GameSound {
  const j = jsonOf(text);
  const sfx: Record<string, GameSfx> = {};
  const s = (j?.sfx && typeof j.sfx === "object" ? j.sfx : {}) as Record<string, unknown>;
  for (const [name, v] of Object.entries(s).slice(0, 8)) {
    const key = name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 12);
    if (!key || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    sfx[key] = {
      wave: (WAVES as readonly string[]).includes(String(o.wave)) ? (o.wave as GameSfx["wave"]) : "square",
      from: num(o.from, 40, 4000, 440),
      to: num(o.to, 40, 4000, 440),
      ms: num(o.ms, 30, 1500, 150),
      vol: num(o.vol, 0, 1, 0.3),
    };
  }
  // the shell plays these on its own, so they always exist
  sfx.start ??= { wave: "square", from: 330, to: 660, ms: 180, vol: 0.25 };
  sfx.lose ??= { wave: "triangle", from: 440, to: 110, ms: 600, vol: 0.3 };
  sfx.win ??= { wave: "square", from: 523, to: 1046, ms: 500, vol: 0.25 };
  const m = (j?.music && typeof j.music === "object" ? j.music : {}) as Record<string, unknown>;
  const notes = (Array.isArray(m.notes) ? m.notes : typeof m.notes === "string" ? m.notes.split(/\s+/) : []).map(String).filter((n) => NOTE.test(n)).slice(0, 64);
  return {
    sfx,
    music: {
      tempo: num(m.tempo, 60, 200, 120),
      wave: (["square", "triangle", "sawtooth", "sine"] as const).includes(m.wave as "square") ? (m.wave as GameSound["music"]["wave"]) : "square",
      notes: notes.length >= 8 ? notes : "C4 E4 G4 E4 C4 E4 G4 C5 A4 F4 A4 C5 G4 E4 D4 -".split(" "),
    },
  };
}

/** Milo's script: the JavaScript only (no tags), and it has to define the contract. */
export function parseGameCode(text: string): string | null {
  const fenced = /```(?:js|javascript)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  let code = (fenced ?? text).trim();
  code = code.replace(/^<script[^>]*>/i, "").replace(/<\/script>\s*$/i, "").trim();
  if (code.length < 200 || !/window\.__game\s*=/.test(code)) return null;
  // no way out of the sandbox, and no closing the script tag it sits in
  if (/<\/script|<!--/i.test(code) || /\b(fetch|XMLHttpRequest|WebSocket|importScripts|eval)\s*\(/.test(code) || /\bnew\s+Function\b/.test(code)) return null;
  return code.slice(0, GAME_LIMITS.maxCode);
}

// ---- the page: shell, runtime, the game's script, and (for a playtest) Lena's checks -------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** JSON that is safe inside a <script> tag. */
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** The data the game's script reads (as window.GAME). */
export function gameData(kit: Pick<GameKit, "design" | "levels" | "art" | "sound">) {
  return { design: kit.design, levels: kit.levels, art: kit.art, sound: kit.sound, width: GAME_LIMITS.width, height: GAME_LIMITS.height };
}

/** The shell's runtime: canvas, sprites, sound, music, high score, input (keys and touch), the loop and the screens. */
export const GAME_RUNTIME = String.raw`
var W = GAME.width, H = GAME.height;
var canvas = document.getElementById("game");
var ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;
window.__ctx = ctx;
var SPR = {};
(function () {
  var pal = GAME.art.palette, sp = GAME.art.sprites;
  for (var name in sp) {
    var rows = sp[name], c = document.createElement("canvas");
    c.width = rows[0].length; c.height = rows.length;
    var g = c.getContext("2d");
    for (var y = 0; y < rows.length; y++) for (var x = 0; x < rows[y].length; x++) {
      var ch = rows[y][x];
      if (ch !== "." && pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
    }
    SPR[name] = c;
  }
})();
function hasSprite(name) { return !!SPR[name]; }
function spriteSize(name, scale) { var s = SPR[name]; scale = scale || 2; return s ? { w: s.width * scale, h: s.height * scale } : { w: 0, h: 0 }; }
function drawSprite(c, name, x, y, scale, flip) {
  var s = SPR[name]; if (!s) return;
  scale = scale || 2;
  c.save();
  if (flip) { c.translate(Math.round(x) + s.width * scale, Math.round(y)); c.scale(-1, 1); c.drawImage(s, 0, 0, s.width * scale, s.height * scale); }
  else c.drawImage(s, Math.round(x), Math.round(y), s.width * scale, s.height * scale);
  c.restore();
}
function text(c, s, x, y, size, color, align) {
  c.font = "bold " + (size || 8) + "px ui-monospace, Menlo, monospace";
  c.fillStyle = color || "#fff"; c.textAlign = align || "left"; c.textBaseline = "top";
  c.fillText(String(s), Math.round(x), Math.round(y));
}
var AC = null, muted = false;
function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } } if (AC && AC.state === "suspended") AC.resume(); return AC; }
function tell(m) { try { if (parent !== window) parent.postMessage(m, "*"); } catch (e) {} }
var BOARD = null;
addEventListener("message", function (e) { if (e.source !== parent) return; var d = e.data; if (d && Array.isArray(d.afBoard)) BOARD = d.afBoard.slice(0, 3); });
function sfx(name) {
  if (window.__TRAILER) { tell({ trailer: window.__TRAILER, sfx: String(name) }); return; }
  var s = GAME.sound.sfx[name], ac = AC;
  if (!s || !ac || muted || window.__PLAYTEST) return;
  var t = ac.currentTime, d = s.ms / 1000, g = ac.createGain();
  g.gain.setValueAtTime(s.vol * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); g.connect(ac.destination);
  if (s.wave === "noise") {
    var b = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * d)), ac.sampleRate), ch = b.getChannelData(0);
    for (var i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    var n = ac.createBufferSource(); n.buffer = b; n.connect(g); n.start(t);
  } else {
    var o = ac.createOscillator(); o.type = s.wave; o.frequency.setValueAtTime(s.from, t); o.frequency.exponentialRampToValueAtTime(Math.max(40, s.to), t + d);
    o.connect(g); o.start(t); o.stop(t + d + 0.02);
  }
}
function noteHz(n) { var m = /^([A-G])(#?)(\d)$/.exec(n); if (!m) return 0; var i = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0); return 440 * Math.pow(2, (i + (Number(m[3]) + 1) * 12 - 69) / 12); }
var music = {
  timer: 0, step: 0,
  play: function () {
    var ac = AC; if (!ac || muted || window.__PLAYTEST || music.timer) return;
    var M = GAME.sound.music, beat = 60 / M.tempo / 2;
    music.timer = setInterval(function () {
      var n = M.notes[music.step++ % M.notes.length], hz = noteHz(n);
      if (!hz || muted) return;
      var t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = M.wave; o.frequency.value = hz; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + beat * 0.9);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + beat);
    }, beat * 1000);
  },
  stop: function () { clearInterval(music.timer); music.timer = 0; },
};
var HS_KEY = "agentfloor-game-" + GAME.design.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), HS_MEM = 0;
var hiscore = {
  get: function () { try { return Number(localStorage.getItem(HS_KEY)) || HS_MEM; } catch (e) { return HS_MEM; } },
  set: function (n) { if (n <= hiscore.get()) return; HS_MEM = n; try { localStorage.setItem(HS_KEY, String(n)); } catch (e) {} },
};
var KEYMAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "action", KeyJ: "action", KeyZ: "action", Enter: "action" };
var held = {};
function begin() {
  audio(); var g = window.__game; if (!g) return;
  try { g.start(0); sfx("start"); music.play(); } catch (e) { showError(e); }
}
function key(k, down) {
  var g = window.__game; if (!g) return;
  var st = {}; try { st = g.state() || {}; } catch (e) {}
  if (st.status !== "playing") { if (down && (k === "action" || k === "up")) begin(); return; }
  if (held[k] === down) return; held[k] = down;
  try { g.press(k, down); } catch (e) { showError(e); }
}
addEventListener("keydown", function (e) { var k = KEYMAP[e.code]; if (k) { e.preventDefault(); key(k, true); } if (e.code === "KeyM") { muted = !muted; if (muted) music.stop(); else music.play(); } });
addEventListener("keyup", function (e) { var k = KEYMAP[e.code]; if (k) { e.preventDefault(); key(k, false); } });
Array.prototype.forEach.call(document.querySelectorAll("[data-k]"), function (b) {
  var k = b.getAttribute("data-k");
  b.addEventListener("pointerdown", function (e) { e.preventDefault(); key(k, true); });
  ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { b.addEventListener(ev, function () { key(k, false); }); });
});
canvas.addEventListener("pointerdown", function () { var g = window.__game; var st = {}; try { st = g.state() || {}; } catch (e) {} if (st.status !== "playing") begin(); });
var errBox = document.getElementById("err");
function showError(e) { if (window.__PLAYTEST) throw e; errBox.textContent = "Something broke: " + (e && e.message ? e.message : e); errBox.style.display = "block"; }
var last = performance.now(), acc = 0, prevStatus = "title";
function frame(now) {
  requestAnimationFrame(frame);
  var g = window.__game; if (!g || window.__PLAYTEST || window.__TRAILER) return;
  acc += Math.min(250, now - last); last = now;
  try {
    var st = g.state() || {};
    if (st.status === "playing") { while (acc >= 1000 / 60) { g.tick(1); acc -= 1000 / 60; } } else acc = 0;
    st = g.state() || {};
    if (st.status !== prevStatus) {
      if (st.status === "lost") { sfx("lose"); music.stop(); }
      if (st.status === "won") { sfx("win"); music.stop(); }
      if (st.status === "lost" || st.status === "won") { hiscore.set(st.score || 0); if (st.score > 0) tell({ afScore: Math.floor(st.score), won: st.status === "won" }); }
      prevStatus = st.status;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    g.draw(ctx);
    overlay(st);
  } catch (e) { showError(e); }
}
function overlay(st) {
  if (st.status === "playing") return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "rgba(20,16,40,0.72)"; ctx.fillRect(0, 0, W, H);
  var title = st.status === "lost" ? "GAME OVER" : st.status === "won" ? "YOU WIN!" : GAME.design.title.toUpperCase();
  text(ctx, title, W / 2, H / 2 - 44, 18, "#FDE68A", "center");
  if (st.status === "title") text(ctx, GAME.design.pitch.slice(0, 60), W / 2, H / 2 - 16, 7, "#E9E3FA", "center");
  else text(ctx, "SCORE " + (st.score || 0), W / 2, H / 2 - 16, 10, "#FFFFFF", "center");
  text(ctx, "HIGH SCORE " + hiscore.get(), W / 2, H / 2, 8, "#A7F3D0", "center");
  if (BOARD && BOARD[0]) text(ctx, "WORLD BEST " + BOARD[0].score + " BY " + String(BOARD[0].name).toUpperCase().slice(0, 20), W / 2, H / 2 + 10, 7, "#FDE68A", "center");
  var blink = Math.floor(performance.now() / 500) % 2;
  if (blink) text(ctx, st.status === "title" ? "PRESS SPACE OR TAP TO PLAY" : "PRESS SPACE OR TAP TO PLAY AGAIN", W / 2, H / 2 + 22, 8, "#FFFFFF", "center");
  text(ctx, controlsLine(), W / 2, H - 16, 6, "#C4B5FD", "center");
}
function controlsLine() { var c = GAME.design.controls, out = []; for (var k in c) out.push(k.toUpperCase() + ": " + c[k]); return out.join("  ·  ").slice(0, 90); }
setTimeout(function () { requestAnimationFrame(frame); tell({ afReady: 1 }); }, 0);
// the trailer: a bot plays (levels 1 and 2) and every other frame goes to the page that records it
if (window.__TRAILER) setTimeout(function () {
  var g = window.__game, T = window.__TRAILER, tf = 0, lvl = 0, cur = "", until = 0;
  if (!g) return;
  var c = GAME.design.controls, moves = ["left", "right", "up", "down"].filter(function (k) { return c[k]; });
  if (!moves.length) moves = ["left", "right"];
  // most games go to the right: the bot leans that way
  if (c.right) moves = moves.concat(["right", "right"]);
  try { g.start(0); } catch (e) {}
  setInterval(function () {
    tf++;
    try {
      var st = g.state() || {};
      if (tf === 330 && GAME.levels.length > 1) { lvl = 1; g.start(1); }
      else if (st.status === "lost" || st.status === "won") g.start(lvl);
      if (tf >= until) {
        if (cur) g.press(cur, false);
        cur = moves[Math.floor(Math.random() * moves.length)];
        if (cur === "down" && moves.length > 2 && Math.random() < 0.6) cur = moves[0];
        g.press(cur, true);
        until = tf + 14 + Math.floor(Math.random() * 30);
      }
      if (c.action && tf % 24 === 0) g.press("action", true);
      if (c.action && tf % 24 === 5) g.press("action", false);
      if (c.up && cur !== "up" && tf % 50 === 0) g.press("up", true);
      if (c.up && cur !== "up" && tf % 50 === 10) g.press("up", false);
      g.tick(1);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      g.draw(ctx);
      if (tf % 2 === 0 && window.createImageBitmap) createImageBitmap(canvas).then(function (b) { parent.postMessage({ trailer: T, frame: b }, "*", [b]); });
    } catch (e) {}
  }, 1000 / 60);
}, 120);
`;

/** The names of Lena's checks, in order (the TV shows them before the results come in). */
export const PLAYTEST_NAMES = ["It loads", "It starts", "The controls move the player", "You can lose", "You can score", "All 3 levels load", "It runs fast", "No errors"];

/** Lena's playtest: it drives the contract directly (no real-time waiting) and posts the checks to the page. */
export const PLAYTEST_JS = String.raw`
(function () {
  var N = window.__PLAYTEST, errors = window.__ERRS || [];
  function done(r) { parent.postMessage({ playtest: N, results: r }, "*"); }
  setTimeout(function () {
    var R = [], g = window.__game;
    function add(name, pass, detail) { R.push({ name: name, pass: !!pass, detail: String(detail || "").slice(0, 200) }); }
    function safe(f) { try { return f(); } catch (e) { errors.push(String(e && e.message ? e.message : e)); return undefined; } }
    var api = g && ["start", "tick", "press", "state", "draw"].every(function (k) { return typeof g[k] === "function"; });
    add("It loads", api && !errors.length, !g ? "window.__game isn't there" : !api ? "window.__game is missing start, tick, press, state or draw" : errors[0]);
    if (!api) return done(R);
    function st() { return safe(function () { return g.state(); }) || {}; }
    function pos() { var p = st().player || {}; return { x: Number(p.x) || 0, y: Number(p.y) || 0 }; }
    safe(function () { g.start(0); g.tick(1); });
    add("It starts", st().status === "playing", "after start(0) the status is " + st().status);
    var moves = ["left", "right", "up", "down"].filter(function (k) { return GAME.design.controls[k]; }), moved = [];
    moves.forEach(function (k) {
      safe(function () { g.start(0); g.tick(20); });
      var a = pos();
      safe(function () { g.press(k, true); g.tick(20); g.press(k, false); });
      var b = pos();
      if (Math.abs(b.x - a.x) + Math.abs(b.y - a.y) > 0.5) moved.push(k);
    });
    add("The controls move the player", moved.length >= Math.max(1, Math.ceil(moves.length / 2)), moved.length ? "moves with: " + moved.join(", ") : "state().player didn't change for any key");
    safe(function () { g.start(0); });
    var lives0 = st().lives, lost = false;
    for (var i = 0; i < 90 && !lost; i++) { safe(function () { g.tick(60); }); var s = st(); if (s.status === "lost" || (typeof s.lives === "number" && typeof lives0 === "number" && s.lives < lives0)) lost = true; }
    add("You can lose", lost, lost ? "" : "90 seconds without touching anything and nothing went wrong");
    safe(function () { g.start(0); });
    var best = 0, keys = moves.length ? moves : ["left", "right"];
    for (var j = 0; j < 120; j++) {
      var k = keys[j % keys.length];
      safe(function () { g.press(k, true); g.press("action", true); g.tick(15); g.press("action", false); g.tick(15); g.press(k, false); });
      best = Math.max(best, Number(st().score) || 0);
      if (st().status !== "playing") safe(function () { g.start(0); });
    }
    add("You can score", best > 0, best > 0 ? "best score in a minute of play: " + best : "the score stayed at 0 in a minute of play");
    var ok = 0;
    for (var l = 0; l < 3; l++) { safe(function () { g.start(l); g.tick(5); }); var s2 = st(); if (s2.status === "playing" && s2.level === l) ok++; }
    add("All 3 levels load", ok === 3, ok + " of 3 start");
    safe(function () { g.start(0); });
    var t0 = performance.now(); safe(function () { g.tick(600); safe(function () { g.draw(window.__ctx); }); }); var ms = performance.now() - t0;
    add("It runs fast", ms < 1200, Math.round(ms) + " ms for 10 seconds of play");
    add("No errors", !errors.length, errors[0]);
    done(R);
  }, 500);
})();
`;

const SHELL_CSS = `*{box-sizing:border-box;margin:0}html,body{height:100%;background:#1E1B33;color:#fff;font-family:ui-sans-serif,system-ui,sans-serif;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none}
#wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:10px}
canvas{width:min(100%,calc((100vh - 52px) * 16 / 9));aspect-ratio:16/9;image-rendering:pixelated;image-rendering:crisp-edges;border-radius:10px;box-shadow:0 0 0 3px #C4B5FD;background:#000;cursor:pointer}
#pad{display:flex;gap:10px;align-items:center}#pad button{width:52px;height:52px;border-radius:14px;border:0;background:#E9E3FA;color:#1E1B33;font:800 20px ui-monospace,monospace;touch-action:none}
#pad .a{width:72px;background:#A7F3D0}
#foot{font:600 11px ui-sans-serif,system-ui;color:#A79FD0}#foot a{color:#C4B5FD}@media (pointer:coarse){#foot .km{display:none}}
#err{display:none;position:absolute;left:12px;right:12px;top:12px;background:#7F1D1D;color:#fff;padding:8px 12px;border-radius:8px;font:600 12px ui-monospace,monospace}
@media (pointer:fine){#pad{display:none}}@media (pointer:coarse){canvas{width:min(100%,calc((100vh - 124px) * 16 / 9))}}`;

/** The whole game as one HTML document. `playtest` (a nonce) adds Lena's checks and posts them to the parent. */
export function gameHtml(kit: Pick<GameKit, "design" | "levels" | "art" | "sound" | "code">, o: { playtest?: string; trailer?: string } = {}): string {
  const d = kit.design;
  const pad = (["left", "up", "down", "right"] as const).filter((k) => d.controls[k]).map((k) => `<button data-k="${k}" aria-label="${k}">${{ left: "◀", up: "▲", down: "▼", right: "▶" }[k]}</button>`).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(d.title)}</title><meta name="description" content="${esc(d.pitch)}"><style>${SHELL_CSS}</style></head>
<body><div id="wrap"><canvas id="game" width="${GAME_LIMITS.width}" height="${GAME_LIMITS.height}" aria-label="${esc(d.title)}"></canvas>
<div id="pad">${pad}<button class="a" data-k="action" aria-label="action">●</button></div>
<div id="foot">${esc(d.title)} · made by Game Studio at <a href="https://agentfloor.works" target="_blank" rel="noopener">AgentFloor</a><span class="km"> · M to mute</span></div></div><div id="err"></div>
<script>${o.playtest ? `window.__PLAYTEST=${scriptJson(o.playtest)};window.__ERRS=[];addEventListener("error",function(e){window.__ERRS.push(String(e.message||e))});` : ""}${o.trailer ? `window.__TRAILER=${scriptJson(o.trailer)};` : ""}window.GAME=${scriptJson(gameData(kit))};</script>
<script>${GAME_RUNTIME}</script>
<script>${kit.code}</script>
${o.playtest ? `<script>${PLAYTEST_JS}</script>` : ""}
</body></html>`;
}

/** The contract Milo's script must fill in (shown to him, and in the docs). */
export const GAME_CONTRACT = `Your script runs after the shell, in the same page. The shell already gives you:
- GAME: { design, levels (3), art: { palette, sprites }, sound, width: ${GAME_LIMITS.width}, height: ${GAME_LIMITS.height} } (read-only data)
- ctx: the 2D context of the ${GAME_LIMITS.width}x${GAME_LIMITS.height} canvas (pixel art; draw whole numbers)
- drawSprite(ctx, name, x, y, scale = 2, flip = false), spriteSize(name, scale = 2) → { w, h }, hasSprite(name)
- text(ctx, string, x, y, size = 8, color = "#fff", align = "left")
- sfx(name) for the names in GAME.sound.sfx (the shell plays start, win and lose itself), hiscore.get()
- the input: the shell turns keys and touch buttons into press() calls, shows the title, game over and win screens, keeps the high score and runs the loop at 60 frames a second.
Define exactly this, and nothing that waits for real time:
window.__game = {
  start(level) { /* reset everything and start that level (0, 1 or 2): status "playing", lives full, score 0 */ },
  tick(frames) { /* advance the game by that many frames of 1/60 s, synchronously, using the keys currently held */ },
  press(key, down) { /* key is "left" | "right" | "up" | "down" | "action"; down is true or false */ },
  state() { return { status: "title" | "playing" | "won" | "lost", level, score, lives, player: { x, y } }; },
  draw(ctx) { /* draw the whole frame: background, level, sprites, and a small HUD with score, lives and level */ },
};
Rules: status starts as "title"; finishing a level moves on to the next one by itself, and finishing the last one sets "won"; losing every life sets "lost". Standing still must lose a life within about 30 seconds (a timer, enemies or falling hazards). Points must be easy to get in the first seconds. No timers, setInterval, requestAnimationFrame, network, storage, DOM changes or external code: only the contract above.`;

// ---- the result ---------------------------------------------------------------------------------------------

export function runScore(run: PlaytestRun | undefined) {
  return run ? { pass: run.checks.filter((c) => c.pass).length, total: run.checks.length } : { pass: 0, total: 0 };
}

export const gameSlug = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "game";

const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");

/** The kit as Markdown: the design doc, the levels, the art and sound, and the last playtest. */
export function gameMarkdown(kit: GameKit): string {
  const d = kit.design;
  const run = kit.runs[kit.runs.length - 1];
  const sc = runScore(run);
  const keys = Object.entries(d.controls).map(([k, v]) => `- **${k}**: ${v}`).join("\n");
  const paramKeys = [...new Set(kit.levels.flatMap((l) => Object.keys(l.params)))].slice(0, 5);
  const levels = `| Level | Goal | ${paramKeys.join(" | ")} |\n|---|---|${paramKeys.map(() => "---|").join("")}\n${kit.levels
    .map((l, i) => `| ${i + 1}. ${cell(l.name)} | ${cell(l.goal)} | ${paramKeys.map((k) => l.params[k] ?? "").join(" | ")} |`)
    .join("\n")}`;
  const tests = run ? `| Check | Result | Detail |\n|---|---|---|\n${run.checks.map((c) => `| ${cell(c.name)} | ${c.pass ? "Pass" : "Fail"} | ${cell(c.detail)} |`).join("\n")}` : "Not run yet.";
  return [
    `## ${d.title}`,
    `*${d.pitch}*`,
    `**Genre:** ${d.genre} · **Win:** ${d.win} · **Lose:** ${d.lose}`,
    `## How to play`,
    `${keys}\n- On a phone, use the buttons under the game. Press M to mute.`,
    d.rules.length ? `**Rules**\n\n${d.rules.map((r) => `- ${r}`).join("\n")}` : "",
    [d.hero && `**Hero:** ${d.hero}`, d.enemy && `**Trouble:** ${d.enemy}`, d.item && `**Collect:** ${d.item}`].filter(Boolean).join(" · "),
    `## Levels (Harper)`,
    levels,
    `## Art and sound (Celeste and Ezra)`,
    `${Object.keys(kit.art.sprites).length} sprites in a ${Object.keys(kit.art.palette).length}-colour palette. Sound effects: ${Object.keys(kit.sound.sfx).join(", ")}. A ${kit.sound.music.notes.length}-step chiptune at ${kit.sound.music.tempo} bpm.`,
    `## Playtest (Lena)${run ? ` · ${sc.pass} of ${sc.total} passed` : ""}`,
    tests,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Does a request look like it's for Game Studio? */
export function looksGame(text: string): boolean {
  return /\b(make|build|create|design|code|buat(?:kan|in)?|bikin(?:in|kan)?)\b[^.?!\n]{0,40}\b(game|arcade|platformer|mini-?game)\b/i.test(text);
}
