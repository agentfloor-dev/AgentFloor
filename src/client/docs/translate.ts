// Format-preserving translation for .docx / .xlsx / .pptx: we swap only the text inside each run,
// so styles, tables, images, headers and footers stay exactly as they were.
import PizZip from "pizzip";
import { DOC_LIMITS } from "../../shared/docs";

type Kind = "docx" | "xlsx" | "pptx";

interface Unit {
  part: string;
  /** Offsets of each text node's content inside the part XML. */
  nodes: { start: number; end: number }[];
  runs: string[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const SPEC: Record<Kind, { parts: RegExp; unit: RegExp; text: RegExp }> = {
  docx: { parts: /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/, unit: /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, text: /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g },
  pptx: { parts: /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/, unit: /<a:p>[\s\S]*?<\/a:p>/g, text: /<a:t>([^<]*)<\/a:t>/g },
  xlsx: { parts: /^xl\/sharedStrings\.xml$/, unit: /<si>[\s\S]*?<\/si>/g, text: /<t(?:\s[^>]*)?>([^<]*)<\/t>/g },
};

export function fileKind(name: string): Kind | null {
  const e = name.toLowerCase().split(".").pop();
  return e === "docx" || e === "xlsx" || e === "pptx" ? e : null;
}

/** Translatable paragraphs (each split into formatting runs). */
export function extractUnits(buf: ArrayBuffer, kind: Kind): { zip: PizZip; units: Unit[] } {
  const zip = new PizZip(buf);
  const spec = SPEC[kind];
  const units: Unit[] = [];
  const parts = Object.keys(zip.files)
    .filter((f) => spec.parts.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const part of parts) {
    const xml = zip.file(part)!.asText();
    for (const um of xml.matchAll(spec.unit)) {
      const base = um.index!;
      const nodes: { start: number; end: number }[] = [];
      const runs: string[] = [];
      for (const tm of um[0].matchAll(spec.text)) {
        const contentStart = base + tm.index! + tm[0].indexOf(">") + 1;
        nodes.push({ start: contentStart, end: contentStart + tm[1].length });
        runs.push(unesc(tm[1]));
      }
      const joined = runs.join("").trim();
      // skip empty paragraphs and pure numbers / dates / symbols
      if (!joined || !/\p{L}/u.test(joined)) continue;
      units.push({ part, nodes, runs });
    }
  }
  return { zip, units };
}

export function batches(units: Unit[]): Unit[][] {
  const out: Unit[][] = [];
  let cur: Unit[] = [];
  let chars = 0;
  for (const u of units) {
    const len = u.runs.join("").length;
    if (cur.length && (cur.length >= DOC_LIMITS.translateBatchItems || chars + len > DOC_LIMITS.translateBatchChars)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(u);
    chars += len;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Write translated runs back into the XML (from the end of each part so offsets stay valid). */
export function applyTranslations(zip: PizZip, units: Unit[], translated: string[][], kind: Kind): Blob {
  const byPart = new Map<string, { start: number; end: number; text: string }[]>();
  units.forEach((u, i) => {
    const runs = translated[i] ?? u.runs;
    u.nodes.forEach((n, j) => {
      if (!byPart.has(u.part)) byPart.set(u.part, []);
      byPart.get(u.part)!.push({ ...n, text: runs[j] ?? "" });
    });
  });
  for (const [part, edits] of byPart) {
    let xml = zip.file(part)!.asText();
    edits.sort((a, b) => b.start - a.start);
    for (const e of edits) xml = xml.slice(0, e.start) + esc(e.text) + xml.slice(e.end);
    if (kind === "docx") xml = xml.replace(/<w:t>/g, '<w:t xml:space="preserve">');
    zip.file(part, xml);
  }
  const mime =
    kind === "docx"
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : kind === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  return zip.generate({ type: "blob", mimeType: mime }) as Blob;
}

export function translatedName(name: string, code: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? `${name.slice(0, i)}.${code}${name.slice(i)}` : `${name}.${code}`;
}
