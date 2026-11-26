// Minutes templates live in this browser only: JSON in localStorage, Word files in IndexedDB.
import { BUILT_IN_TEMPLATES, templateSchema, type MinutesTemplate } from "../../shared/meeting";

const KEY = "agentfloor.templates";

export function loadTemplates(): MinutesTemplate[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[];
    const custom = raw
      .map((t) => {
        const r = templateSchema.safeParse(t);
        if (!r.success) return null;
        const docx = (t as { docx?: unknown }).docx;
        return { ...r.data, docx: docx === "tagged" || docx === "styled" ? docx : undefined } as MinutesTemplate;
      })
      .filter((t): t is MinutesTemplate => !!t);
    return [...BUILT_IN_TEMPLATES, ...custom];
  } catch {
    return [...BUILT_IN_TEMPLATES];
  }
}

export function saveTemplate(t: MinutesTemplate): MinutesTemplate[] {
  const custom = loadTemplates().filter((x) => !x.builtIn && x.id !== t.id);
  localStorage.setItem(KEY, JSON.stringify([...custom, { ...t, builtIn: undefined }].slice(-30)));
  return loadTemplates();
}

export async function deleteTemplate(id: string): Promise<MinutesTemplate[]> {
  const custom = loadTemplates().filter((x) => !x.builtIn && x.id !== id);
  localStorage.setItem(KEY, JSON.stringify(custom));
  await deleteFile(id).catch(() => {});
  return loadTemplates();
}

// --- tiny IndexedDB key/value store for template files ---------------------------------------

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("agentfloor", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = fn(d.transaction("files", mode).objectStore("files"));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const putFile = (id: string, data: ArrayBuffer) => tx("readwrite", (s) => s.put(data, id));
export const getFile = (id: string) => tx<ArrayBuffer | undefined>("readonly", (s) => s.get(id));
export const deleteFile = (id: string) => tx("readwrite", (s) => s.delete(id));
