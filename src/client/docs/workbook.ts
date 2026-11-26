// Sofia's workbook spec → a styled .xlsx with live formulas (built in the browser).
import type { WorkbookSpec } from "../../shared/docs";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function colLetter(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Formulas may only reference cells that exist (same sheet, or another sheet by name). */
export function validateFormula(formula: string, spec: WorkbookSpec, sheetIdx: number): string | null {
  const refRe = /(?:'([^']+)'|([A-Za-z_][\w ]*))?!?\$?([A-Z]{1,3})\$?(\d{1,5})/g;
  for (const m of formula.matchAll(refRe)) {
    const full = m[0];
    if (!/\d$/.test(full)) continue;
    const sheetName = m[1] ?? (full.includes("!") ? m[2] : undefined);
    const sheet = sheetName ? spec.sheets.find((s) => s.name === sheetName) : spec.sheets[sheetIdx];
    if (sheetName && !sheet) return `refers to a sheet that doesn't exist (${sheetName})`;
    if (!sheet) return "invalid reference";
    const c = colIndex(m[3]);
    const r = Number(m[4]);
    const maxRow = sheet.rows.length + 1 + (sheet.totalsRow ? 1 : 0);
    if (c >= sheet.columns.length || r < 1 || r > maxRow) return `references ${m[3]}${m[4]}, outside the sheet`;
  }
  return null;
}

export function parseCell(v: string): { formula?: string; number?: number; text?: string } {
  const s = v.trim();
  if (s.startsWith("=")) return { formula: s.slice(1) };
  if (/^-?\d+(\.\d+)?%$/.test(s)) return { number: Number(s.slice(0, -1)) / 100 };
  if (/^-?\d+(\.\d+)?$/.test(s)) return { number: Number(s) };
  return { text: v };
}

const FORMATS = {
  number: "#,##0.##",
  currency: "#,##0.00",
  percent: "0.0%",
  date: "yyyy-mm-dd",
  text: "@",
} as const;

export interface WorkbookIssue {
  sheet: string;
  cell: string;
  problem: string;
}

export async function buildWorkbook(spec: WorkbookSpec): Promise<{ blob: Blob; issues: WorkbookIssue[] }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "AgentFloor (Sofia)";
  const issues: WorkbookIssue[] = [];
  spec.sheets.forEach((sheet, si) => {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = sheet.columns.map((c) => ({
      header: c.header,
      width: c.width ?? Math.min(40, Math.max(10, c.header.length + 4)),
      style: c.format && c.format !== "text" ? { numFmt: FORMATS[c.format] } : {},
    }));
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F5BEA" } };
    header.alignment = { vertical: "middle" };
    header.height = 20;

    const allRows = [...sheet.rows];
    if (sheet.totalsRow) {
      const last = sheet.rows.length + 1;
      allRows.push(
        sheet.columns.map((c, i) =>
          i === 0 ? "Total" : c.format === "number" || c.format === "currency" ? `=SUM(${colLetter(i)}2:${colLetter(i)}${last})` : "",
        ),
      );
    }
    allRows.forEach((r, ri) => {
      const row = ws.getRow(ri + 2);
      r.forEach((v, ci) => {
        if (ci >= sheet.columns.length) return;
        const cell = row.getCell(ci + 1);
        const p = parseCell(v);
        if (p.formula !== undefined) {
          const problem = validateFormula(p.formula, spec, si);
          if (problem) {
            issues.push({ sheet: sheet.name, cell: `${colLetter(ci)}${ri + 2}`, problem });
            cell.value = `=${p.formula}`;
            cell.note = `Check this formula: it ${problem}.`;
          } else cell.value = { formula: p.formula };
        } else if (p.number !== undefined) cell.value = p.number;
        else cell.value = p.text ?? "";
      });
      const firstCell = String(r[0] ?? "").toLowerCase();
      if (/^(total|grand total|jumlah|subtotal)/.test(firstCell) || (sheet.totalsRow && ri === allRows.length - 1)) {
        row.font = { bold: true };
        row.border = { top: { style: "thin", color: { argb: "FF2F5BEA" } } };
      } else if (ri % 2 === 1) {
        row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7FF" } };
      }
    });
    ws.autoFilter = { from: "A1", to: `${colLetter(sheet.columns.length - 1)}1` };
  });
  if (spec.notes) {
    const ws = wb.addWorksheet("Notes");
    ws.getColumn(1).width = 100;
    ws.getCell("A1").value = spec.title;
    ws.getCell("A1").font = { bold: true, size: 14 };
    spec.notes.split(/\n+/).forEach((line, i) => (ws.getCell(`A${i + 3}`).value = line));
  }
  const buf = await wb.xlsx.writeBuffer();
  return { blob: new Blob([buf], { type: XLSX_MIME }), issues };
}

/** Results tables (from an analysis) as a simple .xlsx. */
export async function tablesToXlsx(tables: { title: string; columns: string[]; rows: (string | number | null)[][] }[]): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  tables.forEach((t, i) => {
    let name = (t.title || `Result ${i + 1}`).replace(/[\\/?*[\]:]/g, " ").slice(0, 28);
    while (used.has(name)) name = `${name.slice(0, 26)}${i}`;
    used.add(name);
    const ws = wb.addWorksheet(name);
    ws.addRow(t.columns);
    ws.getRow(1).font = { bold: true };
    for (const r of t.rows) ws.addRow(r);
    t.columns.forEach((c, ci) => (ws.getColumn(ci + 1).width = Math.min(40, Math.max(10, c.length + 4))));
  });
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: XLSX_MIME });
}
