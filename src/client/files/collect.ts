// Read a folder (or one file) for a team check: text files as-is, PDFs/Word as text, spreadsheets
// as the first rows of each sheet. Stays within FOLDER_LIMITS; everything else is listed as skipped.
import { FOLDER_LIMITS, fileRole } from "../../shared/folder";
import { documentText, readAttachment, type Cell } from "../docs/attach";
import { baseName, list, read, walk, type FsEntry } from "./fs";

export interface Collected {
  files: { path: string; text: string }[];
  skipped: string[];
  chars: number;
  root: string;
}

const csvCell = (v: Cell) => {
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function collect(path: string, isFile = false): Promise<Collected> {
  const root = isFile ? path.slice(0, path.lastIndexOf("/")) || "/" : path;
  let entries: FsEntry[];
  if (isFile) entries = (await list(root)).filter((e) => e.path === path);
  else entries = await walk(path, 600);
  const rel = (p: string) => (isFile ? baseName(p) : p.slice(path.length).replace(/^\//, "") || baseName(p));

  const out: Collected = { files: [], skipped: [], chars: 0, root };
  for (const e of entries) {
    const r = rel(e.path);
    const role = fileRole(r, e.size);
    if (role === "skip" || out.files.length >= FOLDER_LIMITS.files || out.chars >= FOLDER_LIMITS.chars) {
      out.skipped.push(r);
      continue;
    }
    try {
      const blob = await read(e.path);
      let text: string;
      if (role === "text") text = await blob.text();
      else {
        const att = await readAttachment(new File([blob], e.name));
        if (att.kind === "doc") text = documentText(att);
        else if (att.kind === "sheet")
          text = att.sheets
            .map((s) => `## Sheet: ${s.name} (${Math.max(0, s.rows.length - 1)} rows; first 150 shown)\n${s.rows.slice(0, 151).map((row) => row.map(csvCell).join(",")).join("\n")}`)
            .join("\n\n");
        else {
          out.skipped.push(r);
          continue;
        }
      }
      if (text.length > FOLDER_LIMITS.fileChars) text = `${text.slice(0, FOLDER_LIMITS.fileChars)}\n… (cut: file is longer)`;
      if (out.chars + text.length > FOLDER_LIMITS.chars) text = text.slice(0, Math.max(0, FOLDER_LIMITS.chars - out.chars));
      if (!text.trim()) {
        out.skipped.push(r);
        continue;
      }
      out.files.push({ path: r, text });
      out.chars += text.length;
    } catch {
      out.skipped.push(r);
    }
  }
  return out;
}
