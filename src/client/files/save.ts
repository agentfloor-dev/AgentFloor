// Every result is saved into Files › Results/<kind>/ automatically, so nothing is lost on reload.
import { HERO_SRC } from "../../shared/site";
import { buildDeck } from "../docs/deck";
import { transcriptToText } from "../meeting/outputs";
import { useStore, type Result } from "../store";
import { ensureDir, join, write } from "./fs";

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const clip = (s: string, n = 70) => (s.length > n ? s.slice(0, n).trim() : s).replace(/[\\/:*?"<>|]+/g, " ").trim() || "Result";

function dataUrlBlob(url: string): Blob {
  const [head, data] = url.split(",");
  const bin = atob(data ?? "");
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: head.match(/:(.*?);/)?.[1] ?? "application/octet-stream" });
}
const extOf = (mime: string) => (mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg");

/** Save one result. Returns the path to show ("open in Files"). */
export async function saveResult(r: Result, overwrite = false): Promise<string> {
  const name = `${day(r.createdAt)} ${clip(r.title)}`;
  const ex = r.extra;
  if (r.meeting) {
    const dir = await ensureDir(`/Results/Minutes/${name}`);
    await write(dir, "Minutes.md", r.markdown, { overwrite: true });
    await write(dir, "Transcript.txt", transcriptToText(r.meeting.transcript, r.meeting.names, r.meeting.info), { overwrite: true });
    return dir;
  }
  switch (ex?.kind) {
    case "site": {
      const dir = await ensureDir(`/Results/Websites/${clip(ex.plan.title || r.title)}`);
      await write(dir, "index.html", ex.html, { overwrite: true });
      if (ex.hero) await write(join(dir, "assets"), HERO_SRC.split("/").pop()!, dataUrlBlob(ex.hero.dataUrl), { overwrite: true });
      return dir;
    }
    case "app": {
      // the whole project, at its paths, so it opens like a repository in Files
      const { projectFiles } = await import("../studio/studio");
      const dir = await ensureDir(`/Results/Apps/${clip(ex.spec.title || r.title)}`);
      for (const f of projectFiles(ex, r.markdown)) {
        const at = f.path.lastIndexOf("/");
        const sub = at > 0 ? await ensureDir(join(dir, f.path.slice(0, at))) : dir;
        await write(sub, f.path.slice(at + 1), f.content, { overwrite: true });
      }
      return dir;
    }
    case "images": {
      let last = "";
      for (const [i, img] of ex.images.entries()) {
        const blob = dataUrlBlob(img.dataUrl);
        last = await write("/Results/Images", `${name}${ex.images.length > 1 ? ` ${i + 1}` : ""}.${extOf(blob.type)}`, blob, { overwrite });
      }
      return last;
    }
    case "workbook":
      return write("/Results/Spreadsheets", `${name}.xlsx`, ex.blob, { overwrite });
    case "deck":
      return write("/Results/Slides", `${name}.pptx`, await buildDeck(ex.spec, ex.spec.theme, ex.images ?? {}), { overwrite: true });
    case "files": {
      const dir = await ensureDir(`/Results/Files/${name}`);
      for (const f of ex.files) await write(dir, f.filename, f.blob, { overwrite: true });
      await write(dir, "About.md", r.markdown, { overwrite: true });
      return dir;
    }
    case "analysis":
      return write("/Results/Analyses", `${name}.md`, r.markdown, { overwrite });
    case "doc":
      return write("/Results/Documents", `${name}.md`, r.markdown, { overwrite });
    default:
      return write("/Results/Reports", `${name}.md`, r.markdown, { overwrite });
  }
}

let started = false;

/** Watch the results list: save new results, and re-save when a website or deck changes. */
export function startAutosave(onSaved?: (path: string) => void) {
  if (started) return;
  started = true;
  const seen = new Map<string, unknown>();
  for (const r of useStore.getState().results) seen.set(r.id, r.extra);
  useStore.subscribe((s) => {
    for (const r of s.results) {
      const known = seen.has(r.id);
      if (known && seen.get(r.id) === r.extra) continue;
      seen.set(r.id, r.extra);
      if (!known && r.savedPath) continue; // the job saved it itself
      const changed = known && (r.extra?.kind === "site" || r.extra?.kind === "deck");
      if (known && !changed) continue;
      saveResult(r, changed)
        .then((path) => {
          if (!known) useStore.getState().results.some((x) => x.id === r.id) && setPath(r.id, path);
          onSaved?.(path);
        })
        .catch((err) => console.warn("autosave failed:", err));
    }
  });
}

function setPath(id: string, path: string) {
  useStore.setState((s) => ({ results: s.results.map((r) => (r.id === id ? { ...r, savedPath: path } : r)) }));
}
