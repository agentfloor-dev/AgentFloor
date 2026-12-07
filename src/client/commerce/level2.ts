// Commerce Desk level 2, in the browser: Elif's flow emails as email-safe HTML and text in one ZIP with
// the timing, and the 90-day forecast's chart and its PDF report (the figures by code, Owen's read).
import { checkFlowEmail, FLOW, flowJson, waitText, type FlowEmail, type FlowKey, type ForecastScenario, type ForecastSettings } from "../../shared/storefront";
import { imagesToPdf } from "../export/branded";
import { emailHtml, emailText, type BrandKit } from "../launch/media";
import { LISTING_THEMES, type ListingTheme } from "./media";

// ---- the email flow --------------------------------------------------------------------------------------

const brandFor = (shop: string, theme: ListingTheme): BrandKit => ({ name: shop, tagline: "", colours: [{ hex: LISTING_THEMES[theme].bg, name: "main" }], fonts: { heading: "", body: "" }, voice: [], positioning: "" });

/** One flow email as a standalone HTML document: the shop's colour, the button to the shop (or a [placeholder]). */
export function flowEmailHtml(e: FlowEmail, shop: string, theme: ListingTheme, url: string): string {
  const ok = /^https:\/\/[^\s"<>]+$/.test(url.trim());
  const body = ok ? e.body : `${e.body}\n\n**${e.cta || "Visit the shop"}:** [link to your shop]`;
  return emailHtml({ name: e.key, subjects: [e.subject], preview: e.preview, body }, brandFor(shop, theme), { subject: e.subject, cta: ok && e.cta ? { text: e.cta, url: url.trim() } : undefined });
}

export function flowEmailText(e: FlowEmail, url: string): string {
  return `Subject: ${e.subject}\nPreview: ${e.preview}\n\n${emailText({ name: e.key, subjects: [e.subject], preview: e.preview, body: e.body })}\n\n${e.cta || "Visit the shop"}: ${url.trim() || "[link to your shop]"}\n\n--\n[Your address] · Unsubscribe: [unsubscribe link]\n`;
}

/** The flow as one ZIP: 1-welcome.html/.txt … 4-winback, flow.json with the triggers and waits, and how to set it up. */
export async function flowZip(shop: string, emails: FlowEmail[], waits: Partial<Record<FlowKey, number>>, theme: ListingTheme, url: string, offer: string): Promise<Blob> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  FLOW.forEach((f, i) => {
    const e = emails.find((x) => x.key === f.key);
    if (!e) return;
    zip.file(`${i + 1}-${f.key}.html`, flowEmailHtml(e, shop, theme, url));
    zip.file(`${i + 1}-${f.key}.txt`, flowEmailText(e, url));
  });
  zip.file("flow.json", flowJson(shop, emails, waits));
  const lines = FLOW.map((f, i) => {
    const e = emails.find((x) => x.key === f.key);
    const issues = e ? checkFlowEmail(e, offer) : [];
    return `${i + 1}. ${f.label}\n   Starts when: ${f.trigger}\n   Wait: ${waitText(waits[f.key] ?? f.wait)}\n   Subject: ${e?.subject ?? "(not written)"}\n${issues.length ? issues.map((x) => `   Check: ${x.text}`).join("\n") + "\n" : ""}`;
  });
  zip.file(
    "README.txt",
    `${shop}: the email flow, written by Elif at Commerce Desk (AgentFloor). AI-generated: read every email before it goes out.

${lines.join("\n")}
How to set it up
- Shopify Email: Marketing → Automations → pick the matching template (welcome, abandoned checkout, thank you, win-back), set the wait, then paste the text or import the HTML in the code editor.
- Klaviyo: Flows → Create flow → the trigger above → Time delay → Email → paste the HTML in a code block.
- Mailchimp: Automations → Customer journeys → the trigger above → Delay → Send email → Code your own.
Before you turn it on: fill in every [placeholder], put your tool's unsubscribe link and your postal address in the footer (the law asks for both in most countries), and send each one to yourself first.
`,
  );
  return zip.generate({ type: "blob", mimeType: "application/zip" });
}

// ---- the forecast ----------------------------------------------------------------------------------------

const COLOURS: Record<ForecastScenario["key"], string> = { slow: "#F59E0B", base: "#0F766E", fast: "#6366F1" };
const F = (w: number, px: number) => `${w} ${px}px Inter, system-ui, sans-serif`;
export const moneyText = (n: number, cur = "$") => `${n < 0 ? "−" : ""}${cur}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;

/** Cash in from sales minus cash out for restocking, day by day, for the three paces; restock days marked. */
export function forecastChart(sc: ForecastScenario[], W = 1200, H = 560, cur = "$"): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#0F172A";
  g.font = F(700, 26);
  g.textBaseline = "alphabetic";
  g.fillText("Cash from sales minus restocking, over 90 days", 30, 44);
  g.fillStyle = "#64748B";
  g.font = F(500, 17);
  g.fillText("Before fees, shipping, ads and other costs. Each dip is a restock order being paid.", 30, 72);
  const x0 = 110, x1 = W - 30, y0 = 110, y1 = H - 60;
  const all = sc.flatMap((s) => s.cash);
  // round steps (100, 250, 500, 1,000…) from below the lowest point to above the highest
  const raw = (Math.max(1, ...all) - Math.min(0, ...all)) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * mag).find((k) => k >= raw) ?? 10 * mag;
  const lo = Math.floor(Math.min(0, ...all) / step) * step, hi = Math.ceil(Math.max(1, ...all) / step) * step;
  const xs = (d: number) => x0 + (d / 89) * (x1 - x0);
  const ys = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
  // grid: four steps and the months
  g.font = F(500, 15);
  g.textAlign = "right";
  for (let v = lo; v <= hi + step / 2; v += step) {
    g.strokeStyle = "#EEF2F7";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, ys(v));
    g.lineTo(x1, ys(v));
    g.stroke();
    g.fillStyle = "#64748B";
    g.fillText(moneyText(v, cur), x0 - 10, ys(v) + 5);
  }
  g.textAlign = "center";
  [0, 30, 60, 89].forEach((d) => {
    g.fillStyle = "#64748B";
    g.fillText(d === 0 ? "Today" : `Day ${d + 1}`, xs(d), y1 + 26);
  });
  if (lo < 0) {
    g.strokeStyle = "#94A3B8";
    g.setLineDash([6, 5]);
    g.beginPath();
    g.moveTo(x0, ys(0));
    g.lineTo(x1, ys(0));
    g.stroke();
    g.setLineDash([]);
  }
  for (const s of sc) {
    g.strokeStyle = COLOURS[s.key];
    g.lineWidth = s.key === "base" ? 4 : 2.5;
    g.beginPath();
    s.cash.forEach((v, d) => (d ? g.lineTo(xs(d), ys(v)) : g.moveTo(xs(d), ys(v))));
    g.stroke();
  }
  const base = sc.find((s) => s.key === "base");
  for (const o of base?.products.flatMap((p) => p.orders) ?? []) {
    g.fillStyle = COLOURS.base;
    g.beginPath();
    g.arc(xs(o.day), ys(base!.cash[o.day]), 6, 0, Math.PI * 2);
    g.fill();
  }
  // legend
  g.textAlign = "left";
  let lx = x0;
  for (const s of sc) {
    g.fillStyle = COLOURS[s.key];
    g.fillRect(lx, 88, 22, 6);
    g.fillStyle = "#334155";
    g.font = F(600, 15);
    const label = `${s.key === "base" ? "Today's pace" : s.key === "slow" ? "Slow" : "Fast"}: ${moneyText(s.cash[89] ?? 0, cur)}`;
    g.fillText(label, lx + 30, 96);
    lx += g.measureText(label).width + 60;
  }
  return c;
}

/** The forecast as A4 pages: the title, the three paces, the months, the chart, the restock orders, Owen's read. */
export function forecastPdf(shop: string, sc: ForecastScenario[], s: ForecastSettings, read: string, cur = "$"): Blob {
  const W = 1240, H = 1754, M = 90;
  const pages: HTMLCanvasElement[] = [];
  let g!: CanvasRenderingContext2D, y = 0;
  const page = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#94A3B8";
    g.font = F(500, 16);
    g.textAlign = "left";
    g.fillText("Commerce Desk at AgentFloor · figures worked out by code from your products; Owen's read is AI-generated, check it before you act on it.", M, H - 50);
    pages.push(c);
    y = M;
  };
  const need = (h: number) => y + h > H - 100 && page();
  const clip = (t: string, max: number) => {
    if (g.measureText(t).width <= max) return t;
    let x = t;
    while (x.length > 1 && g.measureText(`${x}…`).width > max) x = x.slice(0, -1);
    return `${x.trimEnd()}…`;
  };
  const row = (cells: string[], cols: number[], bold = false, colour = "#0F172A") => {
    need(36);
    g.font = F(bold ? 700 : 500, 17);
    g.fillStyle = colour;
    cells.forEach((v, i) => g.fillText(clip(v, (cols[i + 1] ?? W - M) - cols[i] - 14), cols[i], y));
    y += bold ? 14 : 34;
    if (bold) {
      g.fillStyle = "#E2E8F0";
      g.fillRect(M, y, W - 2 * M, 2);
      y += 30;
    }
  };
  page();
  g.fillStyle = "#0F766E";
  g.font = F(800, 18);
  g.fillText("COMMERCE DESK · 90-DAY FORECAST", M, y);
  y += 56;
  g.fillStyle = "#0F172A";
  g.font = F(700, 46);
  g.fillText(clip(shop, W - 2 * M), M, y);
  y += 46;
  g.fillStyle = "#475569";
  g.font = F(500, 19);
  const sub = `${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })} · lead time ${s.leadDays} days · safety stock ${s.safetyDays} days · each order covers ${s.coverDays} days`;
  g.fillText(clip(sub, W - 2 * M), M, y);
  y += 56;
  const c1 = [M, M + 230, M + 330, M + 470, M + 620, M + 730, M + 860];
  row(["Pace", "Units", "Revenue", "Gross profit", "Margin", "Restock", "Lowest point"], c1, true);
  for (const x of sc) row([x.label.replace(/ \(.*\)/, x.key === "base" ? "" : ` (${Math.round(x.k * 100)}%)`), x.units.toLocaleString("en-US"), moneyText(x.revenue, cur), moneyText(x.profit, cur), x.margin == null ? "–" : `${(x.margin * 100).toFixed(1)}%`, moneyText(x.restockCash, cur), x.low.day < 0 ? "never below today" : `${moneyText(x.low.value, cur)}, day ${x.low.day + 1}`], c1, false, COLOURS[x.key]);
  y += 20;
  const c2 = [M, M + 300, M + 560, M + 820];
  row(["Pace", "Month 1 in / restock", "Month 2 in / restock", "Month 3 in / restock"], c2, true);
  for (const x of sc) row([x.label.replace(/ \(.*\)/, ""), ...x.months.map((m) => `${moneyText(m.revenue, cur)} / ${moneyText(m.restock, cur)}`)], c2);
  y += 24;
  const chart = forecastChart(sc, W - 2 * M, 520, cur);
  need(chart.height);
  g.drawImage(chart, M, y);
  y += chart.height + 40;
  const base = sc.find((x) => x.key === "base");
  const orders = base ? base.products.flatMap((p) => p.orders).sort((a, b) => a.day - b.day) : [];
  if (orders.length) {
    need(120);
    g.fillStyle = "#0F172A";
    g.font = F(700, 26);
    g.fillText("Restock orders at today's pace", M, y);
    y += 44;
    const c3 = [M, M + 190, M + 600, M + 720, M + 880];
    row(["Order by", "Product", "Qty", "Cash", "On the shelf"], c3, true);
    for (const o of orders) row([o.date, o.name, o.qty.toLocaleString("en-US"), o.cash == null ? "no cost given" : moneyText(o.cash, cur), o.arrives], c3);
  }
  const outs = base?.products.filter((p) => p.outDay != null) ?? [];
  const notes = [
    outs.length ? `Runs out at today's pace: ${outs.map((p) => `${p.name} on day ${p.outDay! + 1} (${p.lost} sales missed)`).join("; ")}.` : "",
    base?.missing.length ? `No price or cost for ${base.missing.join(", ")}: left out of the money figures.` : "",
  ].filter(Boolean);
  const para = (text: string, font: string, lh: number) => {
    g.font = font;
    g.fillStyle = "#0F172A";
    let line = "";
    for (const w of text.split(/\s+/)) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(t).width > W - 2 * M && line) {
        need(lh);
        g.fillText(line, M, y);
        y += lh;
        line = w;
      } else line = t;
    }
    if (line) {
      need(lh);
      g.fillText(line, M, y);
      y += lh;
    }
  };
  if (notes.length) {
    y += 16;
    for (const n of notes) para(n, F(500, 18), 28);
  }
  // Owen's read, as plain lines
  if (read.trim()) {
    y += 20;
    for (const raw of read.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").split("\n").filter((l) => !/^\s*\|/.test(l))) {
      const h = /^#{1,4}\s+(.+)/.exec(raw);
      const t = h ? h[1] : raw.replace(/^\s*[-*]\s+/, "• ");
      if (!t.trim()) {
        y += 12;
        continue;
      }
      if (h) y += 14;
      para(t, h ? F(700, 26) : F(500, 19), h ? 40 : 30);
    }
  }
  return imagesToPdf(pages);
}
