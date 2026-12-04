// Floor FM, the office radio: endless lo-fi made right in the browser (Web Audio, no files, nothing
// streamed), with DJ Kwame on the mic. In the holiday season it switches to holiday mode: a brighter
// progression, sleigh bells and little bell tunes. Every tune is generated, so it never repeats exactly.
import { create } from "zustand";

const KEY = "agentfloor.radio";

export const DJ_LINES = [
  "You're tuned to Floor FM. I'm Kwame, keeping the office in the groove.",
  "This one goes out to everyone shipping something today.",
  "Slow beats for fast work. Stay with me.",
  "Shout-out to the night shift on floor three.",
  "If the coffee machine breaks again, this is your soundtrack.",
  "Biscuit just walked past the booth. He approves.",
  "Deep focus mode. Headphones on, notifications off.",
  "Requests? Post them on the jobs board. Kidding. Mostly.",
];
export const DJ_HOLIDAY = [
  "Holiday mode on Floor FM. Sleigh bells, warm keys, snow outside.",
  "Hot chocolate in one hand, keyboard in the other. Perfect.",
  "This one's for whoever opens today's advent door.",
  "Counting down to the party on the 19th. Save me a dance.",
  "Secret Santa season. I know who drew me. Not telling.",
];

interface RadioState {
  on: boolean;
  holiday: boolean;
  volume: number;
  line: string;
}
export const useRadio = create<RadioState>(() => ({ on: false, holiday: false, volume: 0.5, line: DJ_LINES[0] }));

/** A small seeded random, so each bar's tune comes from its own seed. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
// chords as MIDI notes (root position, around middle C) and their bass note
const LOFI: { notes: number[]; bass: number }[] = [
  { notes: [65, 69, 72, 76], bass: 41 }, // Fmaj7
  { notes: [64, 67, 71, 74], bass: 40 }, // Em7
  { notes: [62, 65, 69, 72], bass: 38 }, // Dm7
  { notes: [60, 64, 67, 71], bass: 36 }, // Cmaj7
];
const XMAS: { notes: number[]; bass: number }[] = [
  { notes: [60, 64, 67, 72], bass: 36 }, // C
  { notes: [57, 60, 64, 69], bass: 45 }, // Am
  { notes: [65, 69, 72, 77], bass: 41 }, // F
  { notes: [67, 71, 74, 79], bass: 43 }, // G
];
const PENTA = [0, 2, 4, 7, 9];

class Engine {
  ctx: AudioContext;
  master: GainNode;
  tone: BiquadFilterNode;
  noise: AudioBuffer;
  timer = 0;
  step = 0;
  next = 0;
  crackle: AudioBufferSourceNode | null = null;
  bar = Math.floor(Math.random() * 1e6);

  constructor() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.tone = this.ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 2600;
    this.tone.Q.value = 0.4;
    this.tone.connect(this.master).connect(this.ctx.destination);
    // a second of white noise, for drums, sleigh bells and the vinyl crackle
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  start(volume: number) {
    void this.ctx.resume();
    this.setVolume(volume);
    this.next = this.ctx.currentTime + 0.1;
    this.startCrackle();
    this.timer = window.setInterval(() => this.schedule(), 25);
  }
  stop() {
    window.clearInterval(this.timer);
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    this.crackle?.stop(this.ctx.currentTime + 0.6);
    this.crackle = null;
    window.setTimeout(() => void this.ctx.suspend(), 700);
  }
  setVolume(v: number) {
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.55, this.ctx.currentTime, 0.1);
  }

  private startCrackle() {
    // soft vinyl hiss with the odd pop
    const src = this.ctx.createBufferSource();
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0004 ? (Math.random() * 2 - 1) * 0.5 : 0);
    src.buffer = buf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 3000;
    const g = this.ctx.createGain();
    g.gain.value = 0.5;
    src.connect(f).connect(g).connect(this.tone);
    src.start();
    this.crackle = src;
  }

  private schedule() {
    const holiday = useRadio.getState().holiday;
    const bpm = holiday ? 92 : 76;
    const sixteenth = 60 / bpm / 4;
    while (this.next < this.ctx.currentTime + 0.12) {
      this.play(this.step, this.next, sixteenth, holiday);
      // a little swing on the off-beat sixteenths
      this.next += sixteenth * (this.step % 2 === 0 ? 1.12 : 0.88);
      this.step = (this.step + 1) % 64; // four bars
      if (this.step === 0) this.bar++;
    }
  }

  private play(step: number, t: number, s: number, holiday: boolean) {
    const prog = holiday ? XMAS : LOFI;
    const chord = prog[Math.floor(step / 16)];
    const inBar = step % 16;
    const r = rng(this.bar * 97 + step);
    // drums
    if (inBar === 0 || inBar === 10) this.kick(t);
    if (inBar === 4 || inBar === 12) this.snare(t);
    if (inBar % 2 === 0) this.hat(t, inBar % 4 === 2 ? 0.05 : 0.03);
    // keys: the chord at the start of the bar, again softly on beat 3
    if (inBar === 0) chord.notes.forEach((n, i) => this.keys(mtof(n), t + i * 0.012, s * 14, 0.07));
    if (inBar === 8 && r() < 0.6) chord.notes.slice(1).forEach((n) => this.keys(mtof(n + 12), t, s * 6, 0.03));
    // bass
    if (inBar === 0) this.bass(mtof(chord.bass), t, s * 7);
    if (inBar === 7 && r() < 0.7) this.bass(mtof(chord.bass + 7), t, s * 3);
    // a sparse melody from the pentatonic scale of the chord's root
    if ((inBar === 2 || inBar === 6 || inBar === 11 || inBar === 14) && r() < (holiday ? 0.75 : 0.45)) {
      const note = 72 + PENTA[Math.floor(r() * PENTA.length)] + (holiday ? 0 : -12) + (chord.bass % 12 === 0 ? 0 : 0);
      if (holiday) this.bell(mtof(note), t, 0.06);
      else this.keys(mtof(note), t, s * 3, 0.045);
    }
    // sleigh bells on every eighth in holiday mode
    if (holiday && inBar % 2 === 0) this.sleigh(t, inBar % 4 === 0 ? 0.05 : 0.03);
  }

  private env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private keys(f: number, t: number, dur: number, peak: number) {
    const g = this.ctx.createGain();
    this.env(g, t, peak, 0.02, dur);
    g.connect(this.tone);
    for (const det of [-6, 6]) {
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
  private bass(f: number, t: number, dur: number) {
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = f;
    const g = this.ctx.createGain();
    this.env(g, t, 0.22, 0.02, dur);
    o.connect(g).connect(this.tone);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  private bell(f: number, t: number, peak: number) {
    for (const [mul, k] of [[1, 1], [2.76, 0.4], [5.4, 0.15]] as const) {
      const o = this.ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f * mul;
      const g = this.ctx.createGain();
      this.env(g, t, peak * k, 0.005, 1.2 / mul + 0.3);
      o.connect(g).connect(this.tone);
      o.start(t);
      o.stop(t + 1.6);
    }
  }
  private kick(t: number) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = this.ctx.createGain();
    this.env(g, t, 0.45, 0.004, 0.28);
    o.connect(g).connect(this.tone);
    o.start(t);
    o.stop(t + 0.3);
  }
  private hit(t: number, type: BiquadFilterType, freq: number, peak: number, dur: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    this.env(g, t, peak, 0.002, dur);
    src.connect(f).connect(g).connect(this.tone);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
  private snare(t: number) {
    this.hit(t, "bandpass", 1800, 0.12, 0.16);
  }
  private hat(t: number, peak: number) {
    this.hit(t, "highpass", 7000, peak, 0.04);
  }
  private sleigh(t: number, peak: number) {
    this.hit(t, "bandpass", 8500, peak, 0.09);
    this.hit(t + 0.03, "bandpass", 9500, peak * 0.6, 0.07);
  }
}

let engine: Engine | null = null;
let talk = 0;
/** Called for each new DJ line (the office makes Kwame say it). */
let onLine: ((line: string) => void) | null = null;

/** Lines about what's happening in the office right now (a new contest entry, the standup, the Team Battle), by topic. */
const live = new Map<string, string[]>();

function nextLine() {
  const { holiday, line } = useRadio.getState();
  const now = [...live.values()].flat();
  // the news of the day comes up about every other line
  const pool = now.length && Math.random() < 0.5 ? now : holiday ? [...DJ_HOLIDAY, ...DJ_LINES] : DJ_LINES;
  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick === line) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
  useRadio.setState({ line: pick });
  onLine?.(pick);
}

export const radio = {
  /** Turn it on or off (it needs a click first: browsers only play sound after one). */
  toggle(holiday: boolean) {
    const st = useRadio.getState();
    if (st.on) return radio.stop();
    try {
      engine ??= new Engine();
    } catch {
      return false;
    }
    useRadio.setState({ on: true, holiday });
    engine.start(st.volume);
    nextLine();
    talk = window.setInterval(nextLine, 75_000);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode */
    }
    return true;
  },
  stop() {
    engine?.stop();
    window.clearInterval(talk);
    useRadio.setState({ on: false });
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* private mode */
    }
    return true;
  },
  setVolume(v: number) {
    useRadio.setState({ volume: v });
    engine?.setVolume(v);
  },
  setHoliday(on: boolean) {
    useRadio.setState({ holiday: on });
  },
  onLine(fn: ((line: string) => void) | null) {
    onLine = fn;
  },
  /** What Kwame can mention about one topic ([] to drop it). */
  setLive(topic: string, lines: string[]) {
    if (lines.length) live.set(topic, lines);
    else live.delete(topic);
  },
};
