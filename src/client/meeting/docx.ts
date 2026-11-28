// Word output for meeting minutes, built in the browser.
// 1. Tagged templates ({title}, {#decisions}{.}{/decisions}, …) are filled with docxtemplater.
// 2. Untagged templates: we keep the file's styles, header and footer and replace the body.
// 3. No template: a clean AgentFloor-styled document.
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import { parseTextTemplate, type Minutes, type MeetingInfo, type TemplateSection } from "../../shared/meeting";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------------------------------------------------------------------------------------
// Reading templates

interface Para {
  style: string;
  text: string;
}

function paragraphs(documentXml: string): Para[] {
  return documentXml
    .split(/<\/w:p>/)
    .map((p) => {
      const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
      const text = [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
      return { style, text: text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() };
    })
    .filter((p) => p.text);
}

export function docxText(buf: ArrayBuffer): string {
  const zip = new PizZip(buf);
  const xml = zip.file("word/document.xml")?.asText();
  if (!xml) throw new Error("not a Word document");
  return paragraphs(xml)
    .map((p) => p.text)
    .join("\n");
}

export function isTaggedDocx(buf: ArrayBuffer): boolean {
  return /\{[#/^]?[a-z_]+\}/i.test(docxText(buf));
}

/** Template sections from an untagged Word file's headings (Heading/Title styles or short "Label:" lines). */
export function sectionsFromDocx(buf: ArrayBuffer): TemplateSection[] {
  const zip = new PizZip(buf);
  const xml = zip.file("word/document.xml")?.asText() ?? "";
  const styles = zip.file("word/styles.xml")?.asText() ?? "";
  const headingIds = new Set<string>();
  for (const m of styles.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const name = m[2].match(/<w:name w:val="([^"]+)"/)?.[1] ?? "";
    if (/^(heading [1-3]|title|subtitle)$/i.test(name)) headingIds.add(m[1]);
  }
  const lines = paragraphs(xml)
    .filter((p) => headingIds.has(p.style) || /^(Heading|Judul)\d?$/i.test(p.style) || (/:$/.test(p.text) && p.text.length <= 60))
    .map((p) => p.text);
  // The first heading is usually the document title — skip it when it looks like one.
  if (lines.length > 1 && /minutes|notulen|notula|risalah|meeting|rapat/i.test(lines[0])) lines.shift();
  return parseTextTemplate(lines.map((l) => `# ${l.replace(/:$/, "")}`).join("\n"));
}

// ---------------------------------------------------------------------------------------------
// Filling tagged templates

function plain(md: string): string {
  return md
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/^\|?\s*-{3,}.*$/gm, "")
    .trim();
}

export function tagData(m: Minutes, info: MeetingInfo, markdown: string) {
  return {
    title: m.title || info.title,
    date: info.date,
    attendees: info.attendees,
    agenda: info.agenda,
    summary: m.summary,
    decisions: m.decisions,
    action_items: m.actionItems.map((a) => ({ owner: a.owner, task: a.task, due: a.due, quote: a.quote, time: a.time })),
    open_questions: m.openQuestions,
    sections: m.sections.map((s) => ({ title: s.title, content: plain(s.content) })),
    minutes: plain(markdown),
  };
}

export function fillTaggedDocx(buf: ArrayBuffer, data: ReturnType<typeof tagData>): Blob {
  const doc = new Docxtemplater(new PizZip(buf), { paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
  doc.render(data);
  return doc.getZip().generate({ type: "blob", mimeType: DOCX_MIME }) as Blob;
}

// ---------------------------------------------------------------------------------------------
// Markdown → WordprocessingML

type Block =
  | { kind: "h"; level: 0 | 1 | 2 | 3; text: string }
  | { kind: "p"; text: string }
  | { kind: "li"; text: string }
  | { kind: "table"; rows: string[][] };

export function mdToBlocks(md: string): Block[] {
  const blocks: Block[] = [];
  let table: string[][] | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^\s*\|/.test(line)) {
      if (/^\s*\|?\s*:?-{3,}/.test(line.replace(/\|/g, "").length ? line : "")) continue;
      if (/^\s*\|(\s*:?-{3,}:?\s*\|)+\s*$/.test(line)) continue;
      const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      (table ??= []).push(cells);
      continue;
    }
    if (table) {
      blocks.push({ kind: "table", rows: table });
      table = null;
    }
    const t = line.trim();
    if (!t) continue;
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) blocks.push({ kind: "h", level: Math.min(3, h[1].length - 1) as 0 | 1 | 2 | 3, text: h[2] });
    else if (/^([-*•]|\d+[.)])\s+/.test(t)) blocks.push({ kind: "li", text: t.replace(/^([-*•]|\d+[.)])\s+/, "") });
    else blocks.push({ kind: "p", text: t.replace(/^>\s?/, "") });
  }
  if (table) blocks.push({ kind: "table", rows: table });
  return blocks;
}

function runs(text: string): string {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts
    .map((p) => {
      const bold = /^\*\*[^*]+\*\*$/.test(p);
      const t = (bold ? p.slice(2, -2) : p).replace(/\*([^*]+)\*/g, "$1").replace(/`([^`]+)`/g, "$1");
      return `<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
    })
    .join("");
}

interface StyleIds {
  title: string;
  h1: string;
  h2: string;
  h3: string;
}

function blockXml(b: Block, s: StyleIds): string {
  switch (b.kind) {
    case "h": {
      const id = [s.title, s.h1, s.h2, s.h3][b.level];
      return `<w:p><w:pPr><w:pStyle w:val="${id}"/></w:pPr>${runs(b.text)}</w:p>`;
    }
    case "p":
      return `<w:p>${runs(b.text)}</w:p>`;
    case "li":
      return `<w:p><w:pPr><w:ind w:left="360" w:hanging="260"/></w:pPr><w:r><w:t xml:space="preserve">• </w:t></w:r>${runs(b.text)}</w:p>`;
    case "table": {
      const cols = Math.max(...b.rows.map((r) => r.length));
      const border = '<w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>';
      const rows = b.rows
        .map(
          (r, i) =>
            `<w:tr>${Array.from({ length: cols }, (_, ci) => {
              const shade = i === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2FF"/>' : "";
              const text = r[ci] ?? "";
              return `<w:tc><w:tcPr>${shade}</w:tcPr><w:p>${i === 0 ? runs(`**${text.replace(/\*\*/g, "")}**`) : runs(text)}</w:p></w:tc>`;
            }).join("")}</w:tr>`,
        )
        .join("");
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>${rows}</w:tbl><w:p/>`;
    }
  }
}

const DEFAULT_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="1F2937"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="2F5BEA"/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/></w:rPr></w:style>
</w:styles>`;

function defaultPackage(): PizZip {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file("word/styles.xml", DEFAULT_STYLES);
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return zip;
}

function styleIds(stylesXml: string): StyleIds {
  const byName = new Map<string, string>();
  for (const m of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const name = m[2].match(/<w:name w:val="([^"]+)"/)?.[1]?.toLowerCase();
    if (name) byName.set(name, m[1]);
  }
  return {
    title: byName.get("title") ?? byName.get("heading 1") ?? "Title",
    h1: byName.get("heading 1") ?? "Heading1",
    h2: byName.get("heading 2") ?? byName.get("heading 1") ?? "Heading2",
    h3: byName.get("heading 3") ?? byName.get("heading 2") ?? "Heading3",
  };
}

/** Build a .docx from Markdown, optionally reusing an uploaded file's styles, header and footer. */
export function markdownToDocx(markdown: string, base?: ArrayBuffer): Blob {
  const zip = base ? new PizZip(base) : defaultPackage();
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) throw new Error("not a Word document");
  const ids = styleIds(zip.file("word/styles.xml")?.asText() ?? "");
  const body = mdToBlocks(markdown)
    .map((b) => blockXml(b, ids))
    .join("");
  const sectPr = docXml.match(/<w:sectPr[\s\S]*<\/w:sectPr>(?=\s*<\/w:body>)/)?.[0] ?? "";
  const out = docXml.replace(/<w:body>[\s\S]*<\/w:body>/, `<w:body>${body}${sectPr}</w:body>`);
  zip.file("word/document.xml", out);
  return zip.generate({ type: "blob", mimeType: DOCX_MIME }) as Blob;
}

export interface DocBrand {
  /** business name for the header */
  name: string;
  /** PNG or JPEG logo as bytes, with its pixel size */
  logo?: { bytes: Uint8Array; ext: "png" | "jpeg"; width: number; height: number } | null;
  /** small grey line in the footer */
  footer: string;
}

/** A clean document with your logo and business name in the header and a footer line. */
export function brandedDocx(markdown: string, brand: DocBrand): Blob {
  const zip = defaultPackage();
  const docXml = zip.file("word/document.xml")!.asText();
  const ids = styleIds(zip.file("word/styles.xml")!.asText());
  const body = mdToBlocks(markdown).map((b) => blockXml(b, ids)).join("");

  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  let drawing = "";
  const headerRels: string[] = [];
  if (brand.logo) {
    zip.file(`word/media/logo.${brand.logo.ext}`, brand.logo.bytes);
    headerRels.push(`<Relationship Id="rLogo" Type="${R}/image" Target="media/logo.${brand.logo.ext}"/>`);
    const h = 457200; // 0.5 inch
    const w = Math.round((h * brand.logo.width) / Math.max(1, brand.logo.height));
    drawing = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rLogo" xmlns:r="${R}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r><w:r><w:t xml:space="preserve">   </w:t></w:r>`;
  }
  const rule = '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="CBD5E1"/></w:pBdr>';
  zip.file(
    "word/header1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="${W}" xmlns:r="${R}"><w:p><w:pPr>${rule}<w:spacing w:after="0"/></w:pPr>${drawing}<w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${esc(brand.name)}</w:t></w:r></w:p></w:hdr>`,
  );
  zip.file(
    "word/footer1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="${W}"><w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:rPr><w:color w:val="94A3B8"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${esc(brand.footer)}   ·   Page </w:t></w:r><w:r><w:rPr><w:color w:val="94A3B8"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:color w:val="94A3B8"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:color w:val="94A3B8"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`,
  );
  if (headerRels.length) zip.file("word/_rels/header1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${headerRels.join("")}</Relationships>`);
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rHdr" Type="${R}/header" Target="header1.xml"/><Relationship Id="rFtr" Type="${R}/footer" Target="footer1.xml"/></Relationships>`,
  );
  const ct = zip.file("[Content_Types].xml")!.asText().replace(
    "</Types>",
    `<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`,
  );
  zip.file("[Content_Types].xml", ct);
  const sect = `<w:sectPr xmlns:r="${R}"><w:headerReference w:type="default" r:id="rHdr"/><w:footerReference w:type="default" r:id="rFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  zip.file("word/document.xml", docXml.replace(/<w:body>[\s\S]*<\/w:body>/, `<w:body>${body}${sect}</w:body>`));
  return zip.generate({ type: "blob", mimeType: DOCX_MIME }) as Blob;
}

/** A downloadable example of a tagged template. */
export function sampleTemplateDocx(): Blob {
  return markdownToDocx(`# {title}
**Date:** {date}
**Attendees:** {attendees}
## Summary
{summary}
## Decisions
{#decisions}
- {.}
{/decisions}
## Action Items
| Owner | Task | Due | Time |
|---|---|---|---|
| {#action_items}{owner} | {task} | {due} | {time}{/action_items} |
## Open Questions
{#open_questions}
- {.}
{/open_questions}
## Approval
Chair: ____________________        Minute taker: ____________________`);
}

export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
