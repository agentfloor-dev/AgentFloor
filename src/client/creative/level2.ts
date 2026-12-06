// Creative Studio level 2, in the browser: the voice-over, Kwame's soundtrack, the animatic, Hazel's
// three Shorts, Valentina's thumbnail test set and the one ZIP. Media made in this visit is kept here
// per kit (out of storage: it's big and quick to remake); a change to the script makes it again.
import { create } from "zustand";
import { aspectOf, cuesToSrt, fallbackShorts, imageBriefs, musicOf, parseShorts, scriptCues, scriptToSrt, tables, thumbTitles, type Short, type VoiceoverVoice } from "../../shared/creative";
import type { GeneratedImage } from "../../shared/images";
import { tablesToXlsx } from "../docs/workbook";
import { labeledPng, paint } from "../images/pablo";
import { slugify } from "../markdown";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { checkThumb, composeThumb, makeVoiceOver, mixTracks, musicBed, renderAnimatic, sheetPng, storyboardSheet, thumbJpeg, wavBlob, type ThumbCheck, type VideoOut, type VoiceOver } from "./media";

export type Creative = Extract<ResultExtra, { kind: "creative" }>;

export interface Made extends VideoOut {
  url: string;
}
export interface MadeShort extends Made {
  short: Short;
  srt: string;
}
export interface KitMedia {
  voice?: { script: string; vo: VoiceOver; url: string };
  /** the soundtrack (voice and music) and what it was made from */
  sound?: { key: string; buf: AudioBuffer };
  animatic?: Made & { key: string; srt: string };
  shorts?: { key: string; list: MadeShort[] };
}
export interface Job {
  id: string;
  what: string;
  sec: number;
  total: number;
  canvas?: HTMLCanvasElement;
}

export const useMedia = create<{ media: Record<string, KitMedia>; job: Job | null; stop: AbortController | null }>(() => ({ media: {}, job: null, stop: null }));

const setMedia = (id: string, patch: Partial<KitMedia>) => useMedia.setState((s) => ({ media: { ...s.media, [id]: { ...s.media[id], ...patch } } }));

export const sectionOf = (kit: Creative, role: string) => kit.sections.find((s) => s.role === role);

/** The kit's idea as a title: the first line of the request is cut at 60 letters, so end on a whole word. */
export function kitTitle(kit: Creative): string {
  const t = kit.idea.trim();
  return t.length < 60 ? t : `${t.replace(/[\s,;:.-]+\S*$/, "")}…`;
}

/** What the videos are made from: if any of it changes, they're out of date. */
export function videoKey(kit: Creative): string {
  const md = (role: string) => sectionOf(kit, role)?.markdown ?? "";
  return [md("script"), md("storyboard"), md("audio"), md("concept").length, kit.frames?.dataUrl.length ?? 0, kit.thumbnail?.dataUrl.length ?? 0].join("\u0001");
}

/** The voice-over made for this kit's current script, if there is one. */
export function currentVoice(id: string, kit: Creative): KitMedia["voice"] | undefined {
  const v = useMedia.getState().media[id]?.voice;
  const script = sectionOf(kit, "script")?.markdown;
  return v && v.script === script ? v : undefined;
}

export async function recordVoice(id: string, kit: Creative, voice: VoiceoverVoice): Promise<VoiceOver> {
  const script = sectionOf(kit, "script");
  if (!script) throw new Error("This kit has no script.");
  const have = currentVoice(id, kit);
  if (have) return have.vo;
  services.scene?.setStatus("hazel", "Recording the voice-over…", "work", 15000);
  const vo = await makeVoiceOver(script.markdown, voice);
  const old = useMedia.getState().media[id]?.voice;
  if (old) URL.revokeObjectURL(old.url);
  setMedia(id, { voice: { script: script.markdown, vo, url: URL.createObjectURL(vo.mp3) } });
  actions.log("Hazel recorded the voice-over.", "hazel");
  return vo;
}

/** Hazel's three Shorts for the kit (from her section, else three stretches picked by code). */
export function kitShorts(kit: Creative): { list: Short[]; byHazel: boolean } {
  const script = sectionOf(kit, "script");
  const cues = script ? scriptCues(script.markdown) : [];
  const md = sectionOf(kit, "shorts")?.markdown;
  const picked = md ? parseShorts(md, cues) : [];
  return picked.length ? { list: picked, byHazel: true } : { list: fallbackShorts(cues), byHazel: false };
}

/** Kwame's soundtrack: his music bed at his tempo, under Hazel's voice when she recorded it. */
async function soundtrack(id: string, kit: Creative): Promise<AudioBuffer> {
  const voice = currentVoice(id, kit)?.vo;
  const key = `${videoKey(kit)}\u0001${voice ? voice.timed.length : 0}`;
  const have = useMedia.getState().media[id]?.sound;
  if (have?.key === key) return have.buf;
  const script = sectionOf(kit, "script")!;
  const cues = scriptCues(script.markdown);
  const lines = voice?.lines ?? cues;
  const seconds = Math.max(voice?.timed.duration ?? 0, (cues.at(-1)?.b ?? 5) + 0.6) + 0.2;
  const { bpm, minor } = musicOf(sectionOf(kit, "audio")?.markdown);
  services.scene?.setStatus("kwame", `Mixing the music at ${bpm} BPM…`, "work", 6000);
  const music = await musicBed(seconds, bpm, minor, voice ? lines : []);
  const buf = await mixTracks(voice?.timed, music, voice ? 0.5 : 0.8);
  setMedia(id, { sound: { key, buf } });
  return buf;
}

const progress = (id: string, what: string) => (sec: number, total: number, canvas: HTMLCanvasElement) => useMedia.setState({ job: { id, what, sec, total, canvas } });

async function withJob<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (useMedia.getState().job) throw new Error("The studio is already cutting a video. Wait for it to finish.");
  const stop = new AbortController();
  useMedia.setState({ stop });
  try {
    return await fn(stop.signal);
  } finally {
    useMedia.setState({ job: null, stop: null });
  }
}

export const stopJob = () => useMedia.getState().stop?.abort();

/** The captions as heard: the voice's timing when there is a voice-over, else the script's. */
function heard(id: string, kit: Creative) {
  const script = sectionOf(kit, "script")!;
  return currentVoice(id, kit)?.vo.lines ?? scriptCues(script.markdown);
}

async function cutAnimatic(id: string, kit: Creative, signal: AbortSignal): Promise<Made & { key: string; srt: string }> {
  const script = sectionOf(kit, "script");
  if (!script || !scriptCues(script.markdown).length) throw new Error("This kit's script has no timed lines.");
  const concept = sectionOf(kit, "concept");
  const audio = await soundtrack(id, kit);
  const caps = heard(id, kit);
  services.scene?.setStatus("soren", "Cutting the animatic…", "work", 20000);
  const out = await renderAnimatic(
    { aspect: concept ? aspectOf(concept.markdown) : "9:16", scriptMd: script.markdown, storyboardMd: sectionOf(kit, "storyboard")?.markdown, frames: kit.frames, thumbnail: kit.thumbnail, audio, captions: caps, title: kit.idea, label: "ANIMATIC" },
    progress(id, "Soren is cutting the animatic"),
    signal,
  );
  const old = useMedia.getState().media[id]?.animatic;
  if (old) URL.revokeObjectURL(old.url);
  const made = { ...out, url: URL.createObjectURL(out.blob), key: videoKey(kit), srt: cuesToSrt(caps) };
  setMedia(id, { animatic: made });
  actions.log("Soren cut the animatic: painted frames, camera moves, Hazel's voice and Kwame's music.", "soren");
  return made;
}

async function cutShorts(id: string, kit: Creative, signal: AbortSignal): Promise<MadeShort[]> {
  const script = sectionOf(kit, "script");
  if (!script) throw new Error("This kit has no script.");
  const { list } = kitShorts(kit);
  if (!list.length) throw new Error("There are no Shorts to cut from this script.");
  const audio = await soundtrack(id, kit);
  const caps = heard(id, kit);
  const out: MadeShort[] = [];
  for (let k = 0; k < list.length; k++) {
    const sh = list[k];
    // on the voice's clock: from the first line heard to the end of the last one
    const a = Math.max(0, (caps[sh.first]?.a ?? sh.a) - 0.2);
    const b = (caps[sh.last]?.b ?? sh.b) + 0.25;
    services.scene?.setStatus("hazel", `Cutting Short ${k + 1} of ${list.length}…`, "work", 15000);
    const v = await renderAnimatic(
      { aspect: "9:16", scriptMd: script.markdown, storyboardMd: sectionOf(kit, "storyboard")?.markdown, frames: kit.frames, thumbnail: kit.thumbnail, audio, captions: caps, title: kit.idea, range: { a, b }, hook: sh.hook, endCard: "Full video on the channel", label: `SHORT ${k + 1}/${list.length}` },
      progress(id, `Hazel is cutting Short ${k + 1} of ${list.length}`),
      signal,
    );
    const srt = cuesToSrt(caps.slice(sh.first, sh.last + 1).map((c) => ({ ...c, a: c.a - a, b: c.b - a })));
    out.push({ ...v, url: URL.createObjectURL(v.blob), short: sh, srt });
  }
  useMedia.getState().media[id]?.shorts?.list.forEach((x) => URL.revokeObjectURL(x.url));
  setMedia(id, { shorts: { key: videoKey(kit), list: out } });
  actions.log(`Hazel cut ${out.length} Shorts from the script.`, "hazel");
  return out;
}

export const makeAnimatic = (id: string, kit: Creative) => withJob((signal) => cutAnimatic(id, kit, signal));
export const makeShorts = (id: string, kit: Creative) => withJob((signal) => cutShorts(id, kit, signal));

/** Everything that's missing (voice-over, animatic, Shorts), in one go. */
export async function makeAll(id: string, kit: Creative, voice: VoiceoverVoice, withVoice: boolean) {
  if (withVoice) await recordVoice(id, kit, voice);
  await withJob(async (signal) => {
    const m = useMedia.getState().media[id] ?? {};
    const key = videoKey(kit);
    if (m.animatic?.key !== key || (withVoice && !m.animatic.srt)) await cutAnimatic(id, kit, signal);
    if (m.shorts?.key !== key) await cutShorts(id, kit, signal);
  });
}

// ---- Valentina's three thumbnails ----------------------------------------------------------------

export interface Take {
  title: string;
  image: GeneratedImage;
  /** painted from its own concept (not the recommended picture) */
  own: boolean;
  canvas: HTMLCanvasElement;
  check: ThumbCheck;
}

/** Each title on its own concept's picture when Pablo painted it, with Valentina's test worked out. */
export async function thumbTakes(kit: Creative): Promise<Take[]> {
  const thumb = sectionOf(kit, "thumbnail");
  if (!thumb || !kit.thumbnail) return [];
  const titles = thumbTitles(thumb.markdown);
  return Promise.all(
    titles.map(async (title, i) => {
      const image = (i > 0 ? kit.concepts?.[i - 1] : undefined) ?? kit.thumbnail!;
      const { canvas, meta } = await composeThumb(image, title, i, "wide");
      return { title, image, own: i === 0 || !!kit.concepts?.[i - 1], canvas, check: checkThumb(canvas, meta) };
    }),
  );
}

/** Pablo paints Valentina's other two concepts (two of today's images), so all three can be tested. */
export async function paintConcepts(id: string): Promise<string | null> {
  const r = useStore.getState().results.find((x) => x.id === id);
  if (r?.extra?.kind !== "creative") return "This isn't a video kit.";
  const thumb = sectionOf(r.extra, "thumbnail");
  const briefs = thumb ? imageBriefs(thumb.markdown).slice(1) : [];
  if (briefs.length < 2) return "Valentina's section has no briefs for the other two concepts. Change the thumbnail section to get them.";
  const out: GeneratedImage[] = [...(r.extra.concepts ?? [])];
  for (let k = out.length; k < 2; k++) {
    services.scene?.setStatus("pablo", `Painting concept ${k + 2}…`, "work", 30000);
    const res = await paint(`${briefs[k]} 16:9 YouTube-style thumbnail illustration, bold and clear, no text.`, "landscape", "fast");
    if (!res.ok) return res.reason === "refused" ? `Pablo didn't paint concept ${k + 2}: ${res.message}` : res.message;
    out.push(res.image);
    const cur = useStore.getState().results.find((x) => x.id === id);
    if (cur?.extra?.kind === "creative") actions.updateExtra(id, { ...cur.extra, concepts: [...out] });
  }
  actions.log("Pablo painted Valentina's other two thumbnail concepts.", "valentina");
  return null;
}

// ---- the one ZIP ---------------------------------------------------------------------------------

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const LETTERS = ["A", "B", "C"];

/** What goes in the ZIP, ready or not. */
export function zipPlan(id: string, kit: Creative) {
  const m = useMedia.getState().media[id] ?? {};
  const key = videoKey(kit);
  const script = sectionOf(kit, "script");
  return {
    animatic: m.animatic?.key === key ? m.animatic : undefined,
    shorts: m.shorts?.key === key ? m.shorts.list : undefined,
    voice: currentVoice(id, kit),
    srt: !!script && !!scriptToSrt(script.markdown),
    storyboard: !!sectionOf(kit, "storyboard"),
    thumbs: !!kit.thumbnail,
  };
}

export async function kitZip(r: Result, kit: Creative): Promise<{ blob: Blob; name: string; files: string[] }> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const base = slugify(r.title) || "video-kit";
  const files: string[] = [];
  const add = (path: string, data: Uint8Array | string, store = false) => {
    zip.file(`${base}/${path}`, data, typeof data === "string" ? {} : { binary: true, compression: store ? "STORE" : "DEFLATE" });
    files.push(path);
  };
  const plan = zipPlan(r.id, kit);
  const script = sectionOf(kit, "script");
  const board = sectionOf(kit, "storyboard");
  if (plan.animatic) {
    add(`animatic.${plan.animatic.ext}`, await bytes(plan.animatic.blob), true);
    add("animatic.srt", plan.animatic.srt);
  } else if (script) {
    const srt = scriptToSrt(script.markdown);
    if (srt) add("captions.srt", srt);
  }
  for (const [k, s] of (plan.shorts ?? []).entries()) {
    add(`shorts/short-${k + 1}.${s.ext}`, await bytes(s.blob), true);
    add(`shorts/short-${k + 1}.srt`, s.srt);
  }
  if (plan.shorts?.length) add("shorts/captions-for-posts.txt", plan.shorts.map((s, k) => `Short ${k + 1} (${Math.round(s.seconds)} s)\nHook: ${s.short.hook}\nCaption: ${s.short.caption}\n`).join("\n"));
  const takes = await thumbTakes(kit);
  const lead = Math.min(takes.length - 1, Math.max(0, kit.thumbPick ?? 0));
  const order = takes.map((_, i) => i).sort((x, y) => (x === lead ? -1 : y === lead ? 1 : x - y));
  for (const [n, i] of order.entries()) add(`thumbnails/thumbnail-${LETTERS[n]}.jpg`, await bytes(await thumbJpeg(takes[i].canvas)), true);
  if (kit.thumbnail) add("thumbnails/picture.png", await bytes(await labeledPng(kit.thumbnail)), true);
  if (board) {
    try {
      add("storyboard.png", await bytes(await sheetPng(await storyboardSheet({ title: kitTitle(kit), storyboardMd: board.markdown, scriptMd: script?.markdown, frames: kit.frames }))), true);
    } catch {
      /* no timed shots */
    }
  }
  if (kit.frames) add("frames.png", await bytes(await labeledPng(kit.frames)), true);
  if (plan.voice) {
    add("audio/voice-over.mp3", await bytes(plan.voice.vo.mp3), true);
    add("audio/voice-track-timed.wav", await bytes(wavBlob(plan.voice.vo.timed)));
  }
  const sound = useMedia.getState().media[r.id]?.sound;
  if (sound) add("audio/soundtrack.wav", await bytes(wavBlob(sound.buf)));
  const sheets = [script && tables(script.markdown)[0] ? { title: "Script", ...tables(script.markdown)[0] } : null, board && tables(board.markdown)[0] ? { title: "Storyboard", ...tables(board.markdown)[0] } : null].filter((s): s is { title: string; columns: string[]; rows: string[][] } => !!s);
  if (sheets.length) add("script-and-storyboard.xlsx", await bytes(await tablesToXlsx(sheets)));
  add("video-kit.md", r.markdown);
  const readme = [
    `# ${kitTitle(kit)}`,
    "",
    "Made by Creative Studio at AgentFloor. AI-generated: check names, facts and claims before you publish.",
    "",
    ...files.map((f) => `- ${f}`),
    "",
    takes.length > 1 ? `Thumbnails: A leads the test (your pick, or Valentina's recommendation if you didn't pick). Upload all ${takes.length} to YouTube's Test & compare (each is 1280 x 720 and under 2 MB).` : "",
    plan.animatic ? "" : "Not in this ZIP: the animatic (make it in the kit first).",
    plan.shorts?.length ? "" : "Not in this ZIP: the Shorts (cut them in the kit first).",
    "The .srt files open in CapCut, Premiere, DaVinci Resolve and YouTube.",
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n").trim() + "\n";
  add("README.md", readme);
  return { blob: zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, name: `${base}.zip`, files };
}
