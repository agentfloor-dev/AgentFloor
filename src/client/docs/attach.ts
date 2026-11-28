// Reading uploaded office files in the browser. Nothing is uploaded to our server.
import PizZip from "pizzip";
import { DOC_LIMITS } from "../../shared/docs";

export type Cell = string | number | Date | null;

export type Attachment =
  | { kind: "sheet"; name: string; size: number; ext: "xlsx" | "csv"; sheets: { name: string; rows: Cell[][] }[]; buf: ArrayBuffer }
  | { kind: "doc"; name: string; size: number; format: "pdf" | "docx"; pages: { page: number; text: string }[]; estimatedPages: boolean; buf: ArrayBuffer }
  | { kind: "slides"; name: string; size: number; slideCount: number; buf: ArrayBuffer }
  /** a picture for the team to look at (screenshot, photo, design), downscaled in the browser */
  | { kind: "image"; name: string; size: number; dataUrl: string; width: number; height: number };

export const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp"];

/** Read an image and shrink it (longest side 1600 px, JPEG) so it fits one request. */
export async function readImageAttachment(file: File): Promise<Extract<Attachment, { kind: "image" }>> {
  if (file.size > 15 * 1024 * 1024) throw new AttachError("That image is larger than 15 MB.");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new AttachError("That image couldn't be read. Try a PNG or JPG.");
  }
  for (const [side, q] of [[1600, 0.85], [1280, 0.8], [1024, 0.75]] as const) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF"; // transparent PNGs on white
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    const dataUrl = cv.toDataURL("image/jpeg", q);
    if (dataUrl.length < 1_350_000) return { kind: "image", name: file.name, size: file.size, dataUrl, width: w, height: h };
  }
  throw new AttachError("That image is too detailed to send. Try a smaller screenshot.");
}

export class AttachError extends Error {}

const ext = (name: string) => name.toLowerCase().split(".").pop() ?? "";

export async function readAttachment(file: File): Promise<Attachment> {
  const e = ext(file.name);
  if (!["xlsx", "csv", "pdf", "docx", "pptx"].includes(e)) {
    throw new AttachError("That file type isn't supported. Use Excel (.xlsx), CSV, PDF, Word (.docx) or PowerPoint (.pptx).");
  }
  if (file.size > DOC_LIMITS.fileBytes) throw new AttachError("That file is larger than 5 MB.");
  const buf = await file.arrayBuffer();
  switch (e) {
    case "csv":
      return { kind: "sheet", name: file.name, size: file.size, ext: "csv", sheets: [{ name: "CSV", rows: limitRows(parseCsv(new TextDecoder().decode(buf))) }], buf };
    case "xlsx":
      return { kind: "sheet", name: file.name, size: file.size, ext: "xlsx", sheets: await readXlsx(buf), buf };
    case "pdf":
      return { kind: "doc", name: file.name, size: file.size, format: "pdf", pages: await readPdf(buf), estimatedPages: false, buf };
    case "docx":
      return { kind: "doc", name: file.name, size: file.size, format: "docx", pages: readDocx(buf), estimatedPages: true, buf };
    default:
      return { kind: "slides", name: file.name, size: file.size, slideCount: countSlides(buf), buf };
  }
}

function limitRows(rows: Cell[][]): Cell[][] {
  if (rows.length > DOC_LIMITS.sheetRows + 1) {
    throw new AttachError(`That sheet has ${rows.length - 1} rows. The free limit is ${DOC_LIMITS.sheetRows.toLocaleString()} rows.`);
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// CSV (quotes, embedded newlines, comma / semicolon / tab separators)

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const nl = clean.indexOf("\n");
  const firstLine = nl === -1 ? clean : clean.slice(0, nl);
  const sep = [",", ";", "\t"].map((s) => [s, firstLine.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// ---------------------------------------------------------------------------------------------
// Excel

function cellValue(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (v instanceof Date) return v;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return cellValue(o.result);
    if ("richText" in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("text" in o) return String(o.text);
    if ("error" in o) return null;
  }
  return String(v);
}

async function readXlsx(buf: ArrayBuffer) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf);
  } catch {
    throw new AttachError("That Excel file couldn't be opened. It may be password-protected or damaged.");
  }
  const sheets: { name: string; rows: Cell[][] }[] = [];
  wb.eachSheet((ws) => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      rows.push((r.values as unknown[]).slice(1).map(cellValue));
    });
    if (rows.length) sheets.push({ name: ws.name, rows: limitRows(rows) });
  });
  if (!sheets.length) throw new AttachError("That workbook is empty.");
  return sheets;
}

// ---------------------------------------------------------------------------------------------
// PDF (text layer only)

async function readPdf(buf: ArrayBuffer) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  } catch (err) {
    if ((err as Error).name === "PasswordException") throw new AttachError("That PDF is password-protected.");
    throw new AttachError("That PDF couldn't be read.");
  }
  if (doc.numPages > DOC_LIMITS.docPages) {
    throw new AttachError(`That PDF has ${doc.numPages} pages. The free limit is ${DOC_LIMITS.docPages} pages.`);
  }
  const pages: { page: number; text: string }[] = [];
  let lowText = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let text = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      text += item.str + (item.hasEOL ? "\n" : " ");
    }
    text = text.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
    if (text.length < 40) lowText++;
    pages.push({ page: i, text });
  }
  if (lowText > doc.numPages / 2) {
    throw new AttachError("This PDF looks scanned (it's images, not text). Scanned documents aren't supported yet.");
  }
  return pages;
}

// ---------------------------------------------------------------------------------------------
// Word: paragraphs grouped into estimated pages (~450 words each)

const unxml = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function readDocx(buf: ArrayBuffer) {
  let xml: string | undefined;
  try {
    xml = new PizZip(buf).file("word/document.xml")?.asText();
  } catch {
    throw new AttachError("That Word file couldn't be opened. It may be password-protected or damaged.");
  }
  if (!xml) throw new AttachError("That doesn't look like a Word document.");
  const paras = xml
    .split(/<\/w:p>/)
    .map((p) => unxml([...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("")).trim())
    .filter(Boolean);
  if (!paras.length) throw new AttachError("That Word document has no text.");
  const pages: { page: number; text: string }[] = [];
  let cur: string[] = [];
  let words = 0;
  for (const p of paras) {
    cur.push(p);
    words += p.split(/\s+/).length;
    if (words >= 450) {
      pages.push({ page: pages.length + 1, text: cur.join("\n\n") });
      cur = [];
      words = 0;
    }
  }
  if (cur.length) pages.push({ page: pages.length + 1, text: cur.join("\n\n") });
  if (pages.length > DOC_LIMITS.docPages) {
    throw new AttachError(`That document is about ${pages.length} pages long. The free limit is ${DOC_LIMITS.docPages} pages.`);
  }
  return pages;
}

function countSlides(buf: ArrayBuffer): number {
  try {
    return Object.keys(new PizZip(buf).files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length;
  } catch {
    throw new AttachError("That PowerPoint file couldn't be opened.");
  }
}

/** Document text with page markers, as Hana reads it. */
export function documentText(a: Extract<Attachment, { kind: "doc" }>): string {
  return a.pages
    .map((p) => `--- Page ${p.page}${a.estimatedPages ? " (estimated)" : ""} ---\n${p.text}`)
    .join("\n\n")
    .slice(0, DOC_LIMITS.docChars);
}

export function describe(a: Attachment): string {
  if (a.kind === "sheet") {
    const rows = a.sheets.reduce((n, s) => n + Math.max(0, s.rows.length - 1), 0);
    return `${a.sheets.length} sheet${a.sheets.length > 1 ? "s" : ""} · ${rows.toLocaleString()} rows`;
  }
  if (a.kind === "doc") return `${a.pages.length} page${a.pages.length > 1 ? "s" : ""}${a.estimatedPages ? " (est.)" : ""}`;
  if (a.kind === "image") return `Image · ${a.width}×${a.height}`;
  return `${a.slideCount} slides`;
}
