// "Ready to send": a result as a PDF or Word file with the visitor's logo and business name on top.
// The PDF is laid out and drawn in the browser (so every language renders in the app's fonts) and
// wrapped page by page into a small PDF file. The Word file stays editable.
import { brandedDocx, downloadBlob, mdToBlocks } from "../meeting/docx";
import { useOfficeLook } from "../office/theme";
import { useProfile } from "../profile/profile";
import type { Result } from "../store";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "agentfloor-result";

interface Brand {
  name: string;
  logo: HTMLImageElement | null;
  logoSrc: string | null;
}

async function brand(): Promise<Brand> {
  const p = useProfile.getState().profile;
  const look = useOfficeLook.getState();
  const name = p.name?.trim() || look.name?.trim() || "AgentFloor";
  const logoSrc = look.logo;
  let logo: HTMLImageElement | null = null;
  if (logoSrc) {
    logo = await new Promise((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = logoSrc;
    });
  }
  return { name, logo, logoSrc };
}

const footerLine = () => `Prepared with AgentFloor · ${new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}`;

// ---- Word ---------------------------------------------------------------------------------------

export async function downloadWord(r: Result) {
  const b = await brand();
  let logo = null;
  if (b.logo && b.logoSrc) {
    // re-encode as PNG so Word always accepts it
    const cv = document.createElement("canvas");
    cv.width = b.logo.naturalWidth;
    cv.height = b.logo.naturalHeight;
    cv.getContext("2d")!.drawImage(b.logo, 0, 0);
    const bin = atob(cv.toDataURL("image/png").split(",")[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    logo = { bytes, ext: "png" as const, width: cv.width, height: cv.height };
  }
  downloadBlob(brandedDocx(r.markdown, { name: b.name, logo, footer: footerLine() }), `${slug(r.title)}.docx`);
}

// ---- PDF ----------------------------------------------------------------------------------------

// A4 at 144 dpi
const PW = 1191, PH = 1684, M = 96, TOP = 190, BOTTOM = 120;
const FONT = "Inter, system-ui, sans-serif";
const DISPLAY = "'Space Grotesk', Inter, system-ui, sans-serif";

type Run = { text: string; bold: boolean };
function runsOf(text: string): Run[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((p) => {
      const bold = /^\*\*[^*]+\*\*$/.test(p);
      return { text: (bold ? p.slice(2, -2) : p).replace(/\*([^*]+)\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"), bold };
    });
}

/** Wrap styled runs into lines that fit `max` px. */
function wrap(ctx: CanvasRenderingContext2D, runs: Run[], size: number, max: number, weight = 400) {
  const lines: Run[][] = [];
  let line: Run[] = [];
  let w = 0;
  const font = (b: boolean) => `${b ? 700 : weight} ${size}px ${FONT}`;
  for (const r of runs) {
    for (const word of r.text.split(/(\s+)/)) {
      if (!word) continue;
      ctx.font = font(r.bold);
      const ww = ctx.measureText(word).width;
      if (w + ww > max && line.length && !/^\s+$/.test(word)) {
        lines.push(line);
        line = [];
        w = 0;
      }
      if (!line.length && /^\s+$/.test(word)) continue;
      const last = line[line.length - 1];
      if (last && last.bold === r.bold) last.text += word;
      else line.push({ text: word, bold: r.bold });
      w += ww;
    }
  }
  if (line.length) lines.push(line);
  return lines;
}

interface Page {
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

export async function downloadPdf(r: Result) {
  downloadBlob(imagesToPdf(await pdfPages(r)), `${slug(r.title)}.pdf`);
}

/** The page size the PDFs are drawn at (A4 at 144 dpi), for pages added after pdfPages. */
export const PDF_PAGE = { width: PW, height: PH, margin: M } as const;

/** A result laid out as A4 pages (canvases), with the visitor's logo and name on every page. */
export async function pdfPages(r: Pick<Result, "title" | "markdown">): Promise<HTMLCanvasElement[]> {
  await document.fonts.ready;
  const b = await brand();
  const pages: Page[] = [];
  let y = 0;
  const newPage = () => {
    const cv = document.createElement("canvas");
    cv.width = PW;
    cv.height = PH;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, PW, PH);
    ctx.textBaseline = "alphabetic";
    pages.push({ cv, ctx });
    y = TOP;
  };
  const need = (h: number) => {
    if (y + h > PH - BOTTOM) newPage();
  };
  newPage();
  const ctx0 = () => pages[pages.length - 1].ctx;
  const W = PW - 2 * M;

  const drawLines = (lines: Run[][], size: number, lh: number, x: number, color: string, weight = 400, font = FONT) => {
    for (const ln of lines) {
      need(lh);
      const ctx = ctx0();
      let cx = x;
      for (const r of ln) {
        ctx.font = `${r.bold ? 700 : weight} ${size}px ${font}`;
        ctx.fillStyle = color;
        ctx.fillText(r.text, cx, y + size);
        cx += ctx.measureText(r.text).width;
      }
      y += lh;
    }
  };

  for (const blk of mdToBlocks(r.markdown)) {
    const ctx = ctx0();
    if (blk.kind === "h") {
      const size = [44, 32, 26, 22][blk.level];
      const color = blk.level === 1 ? "#2F5BEA" : "#0F172A";
      ctx.font = `700 ${size}px ${DISPLAY}`;
      const lines = wrap(ctx, [{ text: blk.text.replace(/\*\*/g, ""), bold: false }], size, W, 700);
      y += blk.level === 0 ? 0 : 22;
      need(size * 1.3 * Math.min(lines.length, 2) + 30);
      drawLines(lines, size, size * 1.3, M, color, 700, DISPLAY);
      y += blk.level === 0 ? 18 : 8;
    } else if (blk.kind === "p") {
      const lines = wrap(ctx, runsOf(blk.text), 21, W);
      drawLines(lines, 21, 33, M, "#1F2937");
      y += 12;
    } else if (blk.kind === "li") {
      const lines = wrap(ctx, runsOf(blk.text), 21, W - 34);
      need(33);
      ctx0().fillStyle = "#2F5BEA";
      ctx0().beginPath();
      ctx0().arc(M + 9, y + 15, 4.5, 0, Math.PI * 2);
      ctx0().fill();
      drawLines(lines, 21, 33, M + 34, "#1F2937");
      y += 4;
    } else if (blk.kind === "table") {
      const cols = Math.max(...blk.rows.map((row) => row.length));
      const cw = W / cols;
      y += 6;
      blk.rows.forEach((row, ri) => {
        const cells = Array.from({ length: cols }, (_, ci) => wrap(ctx0(), runsOf(row[ci] ?? "").map((x) => ({ ...x, bold: x.bold || ri === 0 })), 19, cw - 24));
        const h = Math.max(...cells.map((c) => c.length)) * 28 + 20;
        need(h);
        const c = ctx0();
        if (ri === 0) {
          c.fillStyle = "#EEF2FF";
          c.fillRect(M, y, W, h);
        }
        c.strokeStyle = "#CBD5E1";
        c.lineWidth = 1.5;
        c.strokeRect(M, y, W, h);
        for (let ci = 1; ci < cols; ci++) {
          c.beginPath();
          c.moveTo(M + ci * cw, y);
          c.lineTo(M + ci * cw, y + h);
          c.stroke();
        }
        const y0 = y;
        cells.forEach((lines, ci) => {
          y = y0 + 10;
          for (const ln of lines) {
            let cx = M + ci * cw + 12;
            for (const run of ln) {
              c.font = `${run.bold ? 700 : 400} 19px ${FONT}`;
              c.fillStyle = "#1F2937";
              c.fillText(run.text, cx, y + 19);
              cx += c.measureText(run.text).width;
            }
            y += 28;
          }
        });
        y = y0 + h;
      });
      y += 18;
    }
  }

  // header and footer on every page
  const foot = footerLine();
  pages.forEach(({ ctx }, i) => {
    let x = M;
    if (b.logo) {
      const h = 64;
      const w = Math.min(220, (b.logo.naturalWidth / Math.max(1, b.logo.naturalHeight)) * h);
      ctx.drawImage(b.logo, x, 60, w, h);
      x += w + 22;
    }
    ctx.font = `700 30px ${DISPLAY}`;
    ctx.fillStyle = "#0F172A";
    ctx.fillText(b.name, x, 102);
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, 148);
    ctx.lineTo(PW - M, 148);
    ctx.stroke();
    ctx.font = `400 16px ${FONT}`;
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(foot, M, PH - 60);
    const pn = `Page ${i + 1} of ${pages.length}`;
    ctx.fillText(pn, PW - M - ctx.measureText(pn).width, PH - 60);
  });

  return pages.map((p) => p.cv);
}

/** A minimal PDF: one JPEG per A4 page. */
export function imagesToPdf(canvases: HTMLCanvasElement[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (d: string | Uint8Array) => {
    const u = typeof d === "string" ? enc.encode(d) : d;
    parts.push(u);
    len += u.length;
  };
  const obj = (n: number, body: (() => void) | string) => {
    offsets[n] = len;
    push(`${n} 0 obj\n`);
    if (typeof body === "string") push(body);
    else body();
    push("\nendobj\n");
  };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = canvases.length;
  // objects: 1 catalog, 2 pages, then per page: page, content, image
  const kids = canvases.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  const A4W = 595.28, A4H = 841.89;
  canvases.forEach((cv, i) => {
    const pageN = 3 + i * 3, contN = pageN + 1, imgN = pageN + 2;
    obj(pageN, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4W} ${A4H}] /Resources << /XObject << /Im${i} ${imgN} 0 R >> >> /Contents ${contN} 0 R >>`);
    const content = `q ${A4W} 0 0 ${A4H} 0 0 cm /Im${i} Do Q`;
    obj(contN, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const bin = atob(cv.toDataURL("image/jpeg", 0.9).split(",")[1]);
    const jpg = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) jpg[k] = bin.charCodeAt(k);
    obj(imgN, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      push(jpg);
      push("\nendstream");
    });
  });
  const xref = len;
  const total = 3 + n * 3;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let k = 1; k < total; k++) x += `${String(offsets[k]).padStart(10, "0")} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
