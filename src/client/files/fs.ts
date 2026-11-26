// The visitor's files, VS Code style. Two kinds of roots:
//  - the workspace ("/…"): stored in this browser (IndexedDB), works everywhere;
//  - folders on the visitor's computer ("local:<id>:/…"), opened with the File System Access API
//    (Chrome/Edge desktop). Nothing here is uploaded to our server.
import { create } from "zustand";

export type Kind = "dir" | "file";
export interface FsEntry {
  path: string;
  name: string;
  kind: Kind;
  size?: number;
  mime?: string;
  updatedAt?: number;
}

interface Row extends FsEntry {
  parent: string;
  blob?: Blob;
}

export interface Mount {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
}

// Minimal typings for the parts of the File System Access API we use.
type PermissionMode = { mode: "read" | "readwrite" };
interface DirHandleExtras {
  queryPermission(d: PermissionMode): Promise<PermissionState>;
  requestPermission(d: PermissionMode): Promise<PermissionState>;
  values(): AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
}
type Dir = FileSystemDirectoryHandle & DirHandleExtras;
declare global {
  interface Window {
    showDirectoryPicker?: (o?: { mode?: "read" | "readwrite"; id?: string }) => Promise<FileSystemDirectoryHandle>;
  }
}

export const canOpenLocal = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

// ---------------------------------------------------------------------------------------------
// IndexedDB

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open("agentfloor-files", 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        const s = d.createObjectStore("entries", { keyPath: "path" });
        s.createIndex("parent", "parent");
        d.createObjectStore("mounts", { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req ? (req.result as T) : (undefined as T));
        t.onerror = () => reject(t.error);
      }),
  );
}

// ---------------------------------------------------------------------------------------------
// Paths

export const parentOf = (p: string) => {
  const local = parseLocal(p);
  if (local) {
    const i = local.rel.lastIndexOf("/");
    return `local:${local.id}:${i <= 0 ? "/" : local.rel.slice(0, i)}`;
  }
  const i = p.lastIndexOf("/");
  return i <= 0 ? "/" : p.slice(0, i);
};
export const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1) || p;
export const join = (dir: string, name: string) => (dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`);
export const isLocal = (p: string) => p.startsWith("local:");

export function parseLocal(p: string): { id: string; rel: string } | null {
  const m = /^local:([^:]+):(\/.*)?$/.exec(p);
  return m ? { id: m[1], rel: m[2] ?? "/" } : null;
}

/** File names that are safe everywhere (no slashes, no control characters, not too long). */
export function safeName(name: string): string {
  const n = name
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120);
  return n || "untitled";
}

export function mimeOf(name: string): string {
  const e = name.toLowerCase().split(".").pop() ?? "";
  const map: Record<string, string> = {
    md: "text/markdown", txt: "text/plain", html: "text/html", htm: "text/html", css: "text/css", js: "text/javascript", ts: "text/typescript",
    json: "application/json", csv: "text/csv", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml",
    pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip: "application/zip",
  };
  return map[e] ?? "application/octet-stream";
}

// ---------------------------------------------------------------------------------------------
// Change notifications (the explorer re-renders on version bumps)

export const useFs = create<{ version: number }>(() => ({ version: 0 }));
const bump = () => useFs.setState((s) => ({ version: s.version + 1 }));

// ---------------------------------------------------------------------------------------------
// Local folders

const mountCache = new Map<string, Mount>();

export async function mounts(): Promise<Mount[]> {
  const list = (await tx<Mount[]>("mounts", "readonly", (s) => s.getAll())) ?? [];
  for (const m of list) mountCache.set(m.id, m);
  return list;
}

export async function mountLocal(): Promise<Mount | null> {
  if (!window.showDirectoryPicker) return null;
  const handle = await window.showDirectoryPicker({ mode: "readwrite", id: "agentfloor" });
  const existing = (await mounts()).find((m) => m.name === handle.name);
  const m: Mount = { id: existing?.id ?? crypto.randomUUID().slice(0, 8), name: handle.name, handle };
  await tx("mounts", "readwrite", (s) => s.put(m));
  mountCache.set(m.id, m);
  bump();
  return m;
}

export async function unmount(id: string) {
  await tx("mounts", "readwrite", (s) => s.delete(id));
  mountCache.delete(id);
  bump();
}

/** "granted" when we may read and write; otherwise the visitor has to click "Reconnect". */
export async function permission(id: string, ask = false): Promise<PermissionState> {
  const m = mountCache.get(id) ?? (await mounts()).find((x) => x.id === id);
  if (!m) return "denied";
  const h = m.handle as Dir;
  const st = await h.queryPermission({ mode: "readwrite" });
  if (st === "granted" || !ask) return st;
  const r = await h.requestPermission({ mode: "readwrite" });
  bump();
  return r;
}

async function localDir(p: string, create = false): Promise<Dir> {
  const l = parseLocal(p)!;
  const m = mountCache.get(l.id) ?? (await mounts()).find((x) => x.id === l.id);
  if (!m) throw new Error("That folder isn't connected any more.");
  let h = m.handle as Dir;
  for (const part of l.rel.split("/").filter(Boolean)) h = (await h.getDirectoryHandle(part, { create })) as Dir;
  return h;
}

// ---------------------------------------------------------------------------------------------
// Operations

export async function list(dir: string): Promise<FsEntry[]> {
  let out: FsEntry[];
  if (isLocal(dir)) {
    const h = await localDir(dir);
    out = [];
    for await (const child of h.values()) {
      if (child.name.startsWith(".") || child.name === "node_modules") continue;
      const path = join(dir, child.name);
      if (child.kind === "directory") out.push({ path, name: child.name, kind: "dir" });
      else {
        const f = await (child as FileSystemFileHandle).getFile();
        out.push({ path, name: child.name, kind: "file", size: f.size, mime: f.type || mimeOf(child.name), updatedAt: f.lastModified });
      }
    }
  } else {
    const rows = await db().then(
      (d) =>
        new Promise<Row[]>((resolve, reject) => {
          const req = d.transaction("entries").objectStore("entries").index("parent").getAll(dir);
          req.onsuccess = () => resolve(req.result as Row[]);
          req.onerror = () => reject(req.error);
        }),
    );
    out = rows.map(({ blob: _b, parent: _p, ...e }) => e);
  }
  return out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.kind === "dir" ? -1 : 1));
}

export async function read(path: string): Promise<Blob> {
  if (isLocal(path)) {
    const dir = await localDir(parentOf(path));
    return (await dir.getFileHandle(baseName(path))).getFile();
  }
  const row = await tx<Row | undefined>("entries", "readonly", (s) => s.get(path));
  if (!row?.blob) throw new Error("File not found.");
  return row.blob;
}

export async function exists(path: string): Promise<boolean> {
  if (isLocal(path)) {
    try {
      const dir = await localDir(parentOf(path));
      const name = baseName(path);
      for await (const c of dir.values()) if (c.name === name) return true;
      return false;
    } catch {
      return false;
    }
  }
  return Boolean(await tx<Row | undefined>("entries", "readonly", (s) => s.get(path)));
}

/** Create every missing folder along a workspace path. */
export async function ensureDir(path: string): Promise<string> {
  if (isLocal(path)) {
    await localDir(path, true);
    return path;
  }
  const parts = path.split("/").filter(Boolean).map(safeName);
  let cur = "/";
  for (const part of parts) {
    const next = join(cur, part);
    const row = await tx<Row | undefined>("entries", "readonly", (s) => s.get(next));
    if (!row) await tx("entries", "readwrite", (s) => s.put({ path: next, parent: cur, name: part, kind: "dir", updatedAt: Date.now() } satisfies Row));
    cur = next;
  }
  bump();
  return cur;
}

async function uniquePath(dir: string, name: string): Promise<string> {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let p = join(dir, name);
  for (let i = 2; await exists(p); i++) p = join(dir, `${stem} (${i})${ext}`);
  return p;
}

/** Save a file. Returns its path. Without `overwrite`, an existing name gets " (2)" etc. */
export async function write(dir: string, name: string, data: Blob | string, opts: { overwrite?: boolean } = {}): Promise<string> {
  const clean = safeName(name);
  const blob = typeof data === "string" ? new Blob([data], { type: mimeOf(clean) }) : data;
  if (blob.size > MAX_FILE_BYTES) throw new Error(`${clean} is larger than 25 MB.`);
  await ensureDir(dir);
  const path = opts.overwrite ? join(dir, clean) : await uniquePath(dir, clean);
  if (isLocal(path)) {
    const d = await localDir(dir, true);
    const fh = await d.getFileHandle(baseName(path), { create: true });
    const w = await (fh as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
    await w.write(blob);
    await w.close();
  } else {
    const row: Row = { path, parent: dir, name: baseName(path), kind: "file", size: blob.size, mime: blob.type || mimeOf(clean), updatedAt: Date.now(), blob };
    await tx("entries", "readwrite", (s) => s.put(row));
  }
  bump();
  return path;
}

export async function mkdir(dir: string, name: string): Promise<string> {
  const p = await uniquePath(dir, safeName(name));
  return ensureDir(p);
}

async function descendants(path: string): Promise<Row[]> {
  const all = await tx<Row[]>("entries", "readonly", (s) => s.getAll());
  return all.filter((r) => r.path === path || r.path.startsWith(`${path}/`));
}

export async function remove(path: string) {
  if (isLocal(path)) {
    const l = parseLocal(path)!;
    if (l.rel === "/") return unmount(l.id);
    const dir = await localDir(parentOf(path));
    await dir.removeEntry(baseName(path), { recursive: true });
  } else {
    const rows = await descendants(path);
    await tx("entries", "readwrite", (s) => {
      for (const r of rows) s.delete(r.path);
    });
  }
  bump();
}

/** Rename or move inside the workspace (local folders: use your file manager). */
export async function move(path: string, newDir: string, newName = baseName(path)): Promise<string> {
  if (isLocal(path) || isLocal(newDir)) throw new Error("Rename and move work in the workspace. For folders on your computer, use your file manager.");
  if (newDir === path || newDir.startsWith(`${path}/`)) throw new Error("A folder can't go inside itself.");
  const target = await uniquePath(newDir, safeName(newName));
  const rows = await descendants(path);
  await ensureDir(newDir);
  await tx("entries", "readwrite", (s) => {
    for (const r of rows) {
      s.delete(r.path);
      const np = target + r.path.slice(path.length);
      s.put({ ...r, path: np, parent: r.path === path ? newDir : parentOf(np), name: r.path === path ? baseName(target) : r.name, updatedAt: Date.now() });
    }
  });
  bump();
  return target;
}

export const rename = (path: string, name: string) => move(path, parentOf(path), name);

/** Every file below a folder (depth-first), up to `max`. */
export async function walk(dir: string, max = 400): Promise<FsEntry[]> {
  const out: FsEntry[] = [];
  const visit = async (d: string) => {
    for (const e of await list(d)) {
      if (out.length >= max) return;
      if (e.kind === "dir") await visit(e.path);
      else out.push(e);
    }
  };
  await visit(dir);
  return out;
}

export async function usage(): Promise<{ used: number; quota: number } | null> {
  const est = await navigator.storage?.estimate?.();
  return est ? { used: est.usage ?? 0, quota: est.quota ?? 0 } : null;
}

export function displayPath(p: string): string {
  const l = parseLocal(p);
  if (!l) return `Workspace${p === "/" ? "" : p}`;
  return `${mountCache.get(l.id)?.name ?? "Computer"}${l.rel === "/" ? "" : l.rel}`;
}

/** Ask the browser to keep the workspace when storage runs low. */
export function persistStorage() {
  void navigator.storage?.persist?.().catch(() => {});
}
