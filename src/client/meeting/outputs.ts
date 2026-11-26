// Turning minutes into Markdown, transcript text and spreadsheet files.
import {
  clock,
  speakerName,
  type ActionItem,
  type MeetingInfo,
  type Minutes,
  type MinutesTemplate,
  type Transcript,
} from "../../shared/meeting";

export function minutesToMarkdown(m: Minutes, template: MinutesTemplate, info: MeetingInfo, reviewed: boolean): string {
  const meta = [info.date && `**Date:** ${info.date}`, info.attendees && `**Attendees:** ${info.attendees}`].filter(Boolean).join(" · ");
  const byTitle = new Map(m.sections.map((s) => [s.title.trim().toLowerCase(), s.content]));
  const body = template.sections
    .map((s, i) => {
      const content = byTitle.get(s.title.trim().toLowerCase()) ?? m.sections[i]?.content ?? "Not discussed";
      return `## ${s.title}\n\n${content.trim() || "Not discussed"}`;
    })
    .join("\n\n");
  const credit = reviewed ? "*Minutes by Grace, reviewed by Jason.*" : "*Minutes by Grace.*";
  return `# ${m.title || info.title || "Meeting minutes"}\n\n${meta ? `${meta}\n\n` : ""}${body}\n\n${credit}`;
}

export function transcriptToText(t: Transcript, names: Record<number, string>, info: MeetingInfo): string {
  const head = `${info.title || "Meeting"} — transcript${info.date ? ` (${info.date})` : ""}\n\n`;
  return head + t.segments.map((s) => `[${clock(s.start)}] ${speakerName(names, s.speaker)}: ${s.text}`).join("\n\n");
}

export async function actionItemsXlsx(items: ActionItem[], title: string): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "AgentFloor";
  const ws = wb.addWorksheet("Action items", { views: [{ state: "frozen", ySplit: 2 }] });
  ws.mergeCells("A1:F1");
  ws.getCell("A1").value = title;
  ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  ws.getRow(1).height = 24;
  const header = ws.getRow(2);
  ["Owner", "Task", "Due", "Status", "Quote", "Time"].forEach((h, i) => {
    const cell = header.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F5BEA" } };
    cell.alignment = { vertical: "middle" };
  });
  [18, 48, 14, 13, 44, 8].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  items.forEach((a, i) => {
    const row = ws.getRow(i + 3);
    row.values = [a.owner, a.task, a.due, "Open", a.quote, a.time];
    row.alignment = { wrapText: true, vertical: "top" };
    row.getCell(4).dataValidation = { type: "list", allowBlank: false, formulae: ['"Open,In progress,Done"'] };
  });
  ws.autoFilter = { from: "A2", to: `F${Math.max(2, items.length + 2)}` };
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
