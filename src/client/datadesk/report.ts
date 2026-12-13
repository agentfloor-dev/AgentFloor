// Data Desk level 2 in the browser: the monthly report as a PDF (the notes and every figure, then the charts on
// their own pages) and as slides (native, editable charts where PowerPoint has them; the forecast, the cohorts and
// the odd days drawn from the same SVGs as the kit). Every figure is worked out in code from the table; no customer
// is named in either.
import { fmt, type DataKit } from "../../shared/datadesk";
import { cohortSvg, DATA2_LIMITS, forecastSvg, monthMarkdown, monthName, monthsSvg, oddSvg, type Level2 } from "../../shared/datadesk2";
import { imagesToPdf, PDF_PAGE, pdfPages } from "../export/branded";

const FONT = "Inter, system-ui, sans-serif";
const DISPLAY = "'Space Grotesk', Inter, system-ui, sans-serif";

/** An SVG drawn onto a canvas (at 2× for sharp text). */
export async function svgCanvas(svg: string, scale = 2): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const im = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Couldn't draw the chart."));
      i.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = Math.round(im.naturalWidth * scale);
    cv.height = Math.round(im.naturalHeight * scale);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(im, 0, 0, cv.width, cv.height);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Text cut with an ellipsis to fit a width on the canvas. */
function clipText(g: CanvasRenderingContext2D, text: string, w: number): string {
  if (g.measureText(text).width <= w) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > w) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** The charts behind the report, as [title, note, svg]. */
function reportCharts(l: Level2): [string, string, string][] {
  const out: [string, string, string][] = [];
  if (l.month) out.push(["Every month", `${l.month.label} in blue`, monthsSvg(l.month)]);
  if (l.fc && l.d) out.push(["The next 90 days", "The last 60 days as they happened, then the forecast with its range", forecastSvg(l.fc, l.d)]);
  if (l.ret && l.ret.cohorts.length) out.push(["Customers who came back", "By the month they first bought: the share who bought again 1 to 5 months later", cohortSvg(l.ret)]);
  if (l.odd && l.d) out.push(["Odd days", l.odd.days.length ? "Ringed: far outside the usual for that weekday" : "None stood out", oddSvg(l.d, l.odd.days)]);
  return out;
}

/** The monthly report as a PDF: the notes and figures, then two charts a page. */
export async function monthPdf(kit: DataKit, l: Level2): Promise<Blob> {
  const m = l.month!;
  const pages = await pdfPages({ title: `${m.label}: the monthly report`, markdown: monthMarkdown(kit.name, l, kit.monthNotes) });
  const charts = reportCharts(l);
  const { width: PW, height: PH, margin: M } = PDF_PAGE;
  for (let i = 0; i < charts.length; i += 2) {
    const cv = document.createElement("canvas");
    cv.width = PW;
    cv.height = PH;
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, PW, PH);
    let y = 130;
    for (const [title, note, svg] of charts.slice(i, i + 2)) {
      g.fillStyle = "#13203F";
      g.font = `700 36px ${DISPLAY}`;
      g.fillText(title, M, y);
      g.fillStyle = "#64748B";
      g.font = `500 21px ${FONT}`;
      g.fillText(note, M, y + 34);
      const c = await svgCanvas(svg);
      const w = PW - 2 * M, h = Math.min(560, (c.height / c.width) * w);
      g.drawImage(c, M, y + 60, (c.width / c.height) * h, h);
      y += 60 + h + 110;
    }
    g.fillStyle = "#94A3B8";
    g.font = `500 18px ${FONT}`;
    g.fillText(clipText(g, `${m.label} · ${kit.name} · Data Desk at AgentFloor`, PW - 2 * M), M, PH - 60);
    pages.push(cv);
  }
  return imagesToPdf(pages);
}

/** The monthly report as slides (16:9). */
export async function monthSlides(kit: DataKit, l: Level2): Promise<Blob> {
  const m = l.month!;
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pptx.title = `${kit.name}: ${m.label}`;
  pptx.company = "AgentFloor";
  const W = 13.33, BLUE = "2563EB", PALE = "93C5FD", INK = "13203F", MUTED = "64748B", SOFT = "EFF6FF";
  const f = (v: number) => fmt(v, m.unit, m.symbol);
  const fc0 = m.unit === "money" ? `"${m.symbol.replace(/"/g, "")}"#,##0` : "#,##0";
  const NOTE = "Every figure on this slide was worked out in code from the file, in the browser (Data Desk at AgentFloor).";
  let n = 0;
  const slide = (title: string) => {
    const s = pptx.addSlide();
    n++;
    s.background = { color: "FFFFFF" };
    s.addText(title, { x: 0.7, y: 0.45, w: W - 1.4, h: 0.8, fontFace: "Arial", fontSize: 28, bold: true, color: INK });
    s.addShape("rect", { x: 0.7, y: 1.25, w: 1.1, h: 0.07, fill: { color: BLUE }, line: { color: BLUE } });
    s.addText(`${kit.name} · ${m.label}  ·  ${n}`, { x: 0.7, y: 7.0, w: W - 1.4, h: 0.3, fontSize: 10, color: MUTED, fontFace: "Arial", align: "right" });
    s.addNotes(NOTE);
    return s;
  };
  const stats = (s: ReturnType<typeof slide>, items: [string, string][], y = 1.9) => {
    const k = Math.max(1, items.length), bw = (W - 1.4 - (k - 1) * 0.35) / k;
    items.forEach(([label, value], i) => {
      const x = 0.7 + i * (bw + 0.35);
      s.addShape("roundRect", { x, y, w: bw, h: 1.9, fill: { color: SOFT }, line: { color: SOFT }, rectRadius: 0.12 });
      s.addText(value, { x, y: y + 0.25, w: bw, h: 0.9, fontSize: 30, bold: true, color: BLUE, align: "center", fontFace: "Arial", fit: "shrink" });
      s.addText(label, { x: x + 0.15, y: y + 1.1, w: bw - 0.3, h: 0.6, fontSize: 13, color: INK, align: "center", fontFace: "Arial" });
    });
  };
  const image = async (s: ReturnType<typeof slide>, svg: string, y = 1.6, maxH = 5.2) => {
    const c = await svgCanvas(svg);
    const w = W - 1.4, h = Math.min(maxH, (c.height / c.width) * w), ww = (c.width / c.height) * h;
    s.addImage({ data: c.toDataURL("image/png"), x: (W - ww) / 2, y, w: ww, h });
  };

  // 1. title
  const t = pptx.addSlide();
  n++;
  t.background = { color: INK };
  t.addShape("rect", { x: 0, y: 0, w: 0.35, h: 7.5, fill: { color: BLUE }, line: { color: BLUE } });
  t.addText(m.label, { x: 1.0, y: 2.0, w: W - 2, h: 1.3, fontFace: "Arial", fontSize: 48, bold: true, color: "FFFFFF" });
  t.addText(kit.name, { x: 1.0, y: 3.3, w: W - 2, h: 0.8, fontFace: "Arial", fontSize: 24, color: PALE });
  t.addText(`The monthly report · Data Desk at AgentFloor · from ${kit.file}`, { x: 1.0, y: 5.8, w: W - 2, h: 0.5, fontFace: "Arial", fontSize: 14, color: "CBD5E1" });
  t.addNotes(NOTE);

  // 2. the month in numbers, and the headline
  const s2 = slide(kit.monthNotes?.headline || `${m.label} in numbers`);
  const items: [string, string][] = [[`${m.measure ?? "Rows"} in ${m.label}`, f(m.total)], ["On the month before", m.pct == null ? "new" : `${m.pct > 0 ? "+" : ""}${m.pct}%`]];
  if (m.newCustomers != null) items.push(["New customers", m.newCustomers.toLocaleString("en-US")], ["Customers back again", (m.backCustomers ?? 0).toLocaleString("en-US")]);
  else items.push(["Rows", m.rows.toLocaleString("en-US")]);
  stats(s2, items);
  if (m.bestDay) s2.addText(`Best day: ${m.bestDay.date}, ${f(m.bestDay.value)}`, { x: 0.7, y: 4.2, w: W - 1.4, h: 0.5, fontSize: 18, color: INK, fontFace: "Arial" });

  // 3. what it says
  const notes = kit.monthNotes;
  if (notes && (notes.notes.length || notes.next.length)) {
    const s3 = slide("What the month says");
    const colW = (W - 1.4 - 0.5) / 2;
    [["Notes", notes.notes], ["What to do next", notes.next]].forEach(([head, list], i) => {
      const x = 0.7 + i * (colW + 0.5);
      s3.addShape("roundRect", { x, y: 1.6, w: colW, h: 5.1, fill: { color: SOFT }, line: { color: SOFT }, rectRadius: 0.12 });
      s3.addText(head as string, { x: x + 0.3, y: 1.75, w: colW - 0.6, h: 0.6, fontSize: 20, bold: true, color: BLUE, fontFace: "Arial" });
      s3.addText((list as string[]).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })), { x: x + 0.3, y: 2.4, w: colW - 0.6, h: 4.1, fontSize: 15, color: INK, fontFace: "Arial", valign: "top", paraSpaceAfter: 8, fit: "shrink" });
    });
    s3.addNotes(`${NOTE} The notes are AI-written from those figures; any line with a number that wasn't in them was taken out.`);
  }

  // 4. every month (a native chart)
  const ms = m.months.slice(-12);
  const s4 = slide("Every month");
  s4.addChart(pptx.ChartType.bar, [{ name: m.measure ?? "Rows", labels: ms.map((x) => monthName(x.month).replace(/ \d{4}$/, "")), values: ms.map((x) => Math.round(x.total * 100) / 100) }], {
    x: 0.7, y: 1.6, w: W - 1.4, h: 5.2, barDir: "col", chartColors: [BLUE], showValue: true, dataLabelFormatCode: fc0, valAxisLabelFormatCode: fc0, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, dataLabelFontSize: 11, showLegend: false, valGridLine: { color: "E2E8F0", size: 1 },
  });

  // 5. by group (a native chart)
  if (m.by && m.by.items.length > 1) {
    const s5 = slide(`${m.label} by ${m.by.col}`);
    const it = m.by.items.slice(0, 10);
    const up = [...it].reverse(); // a bar chart draws the first one at the bottom
    s5.addChart(pptx.ChartType.bar, [{ name: m.label, labels: up.map((x) => x.value), values: up.map((x) => Math.round(x.total * 100) / 100) }], {
      x: 0.7, y: 1.6, w: 8.2, h: 5.2, barDir: "bar", chartColors: [BLUE], showValue: true, dataLabelFormatCode: fc0, valAxisHidden: true, catAxisLabelFontSize: 12, dataLabelFontSize: 11, showLegend: false, valGridLine: { style: "none" },
    });
    s5.addText(it.map((x) => ({ text: `${x.value}: ${x.pct == null ? "new" : `${x.pct > 0 ? "+" : ""}${x.pct}%`}`, options: { breakLine: true } })), { x: 9.2, y: 1.8, w: 3.4, h: 4.8, fontSize: 14, color: INK, fontFace: "Arial", valign: "top", paraSpaceAfter: 6, fit: "shrink" });
  }

  // 6. customers who came back
  if (l.ret) {
    const r = l.ret;
    const s6 = slide("Customers who came back");
    stats(s6, [["Customers", r.customers.toLocaleString("en-US")], ["Bought on 2+ days", `${r.returningPct}%`], ["Orders each", String(r.ordersPerCustomer)], ...(r.returningSharePct != null ? [[`Of ${r.measure}, from them`, `${r.returningSharePct}%`] as [string, string]] : [])], 1.55);
    if (r.cohorts.length) await image(s6, cohortSvg(r), 3.7, 3.1);
  }

  // 7. the forecast
  if (l.fc && l.d) {
    const fc = l.fc, g = (v: number) => fmt(v, fc.unit, fc.symbol);
    const s7 = slide("The next 30 and 90 days");
    await image(s7, forecastSvg(fc, l.d), 1.5, 4.0);
    s7.addText([
      { text: `Next 30 days: ${g(fc.next30.total)}`, options: { bold: true, breakLine: true } },
      { text: `likely between ${g(fc.next30.low)} and ${g(fc.next30.high)} · last 30 days ${g(fc.last30)}`, options: { breakLine: true } },
      { text: `Next 90 days: ${g(fc.next90.total)}`, options: { bold: true, breakLine: true } },
      { text: `between ${g(fc.next90.low)} and ${g(fc.next90.high)}` },
    ], { x: 0.7, y: 5.6, w: W - 1.4, h: 1.3, fontSize: 15, color: INK, fontFace: "Arial", valign: "top" });
    s7.addNotes(`${NOTE} The forecast is the trend over the last ${fc.historyDays} days plus the usual weekday pattern, eased off further out; odd days are left out of it. The range would have held about 8 days in 10.`);
  }

  // 8. odd days
  if (l.odd && l.d) {
    const s8 = slide(l.odd.days.length ? `${l.odd.days.length} odd day${l.odd.days.length === 1 ? "" : "s"}` : "No odd days");
    await image(s8, oddSvg(l.d, l.odd.days), 1.5, 2.9);
    const od = l.odd.days.slice(0, DATA2_LIMITS.odd);
    if (od.length) {
      const hd = (x: string) => ({ text: x, options: { bold: true, color: "FFFFFF", fill: { color: BLUE } } });
      s8.addTable([[hd("Day"), hd(m.measure ?? "Rows"), hd("Usual"), hd("What stood out")], ...od.map((x) => [`${x.weekday.slice(0, 3)} ${x.date}`, f(x.value), f(x.typical), x.standout ? `${x.standout.col} ${x.standout.value}: ${x.standout.share}% (usually ${x.standout.usual}%)` : ""].map((text) => ({ text })))], { x: 0.7, y: 4.55, w: W - 1.4, colW: [2.4, 2.0, 2.0, W - 1.4 - 6.4], fontSize: 11, fontFace: "Arial", color: INK, border: { type: "solid", color: "E2E8F0", pt: 1 }, autoPage: false, rowH: 0.25 });
    }
  }

  return (await pptx.write({ outputType: "blob" })) as Blob;
}
