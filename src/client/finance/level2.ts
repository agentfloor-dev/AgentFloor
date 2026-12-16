// Finance Desk level 2 in the browser: receipt photos shrunk before they're read (and kept in this tab only),
// the report and month-close PDFs, and the accountant pack ZIP.
import { buildBooks, money, taxMarkdown, type Books, type FinanceKit } from "../../shared/finance";
import {
  checkImportCsv,
  closeMarkdown,
  FIN2,
  invoiceStatus,
  invoiceTotal,
  ledgerCsv,
  matchReceipts,
  missingCsv,
  missingReceipts,
  pnlCsv,
  quickbooksCsv,
  receiptsCsv,
  transfersCsv,
  transfersOf,
  xeroCsv,
  csvCell,
  type DateFormat,
  type MonthClose,
  type Receipt,
} from "../../shared/financeplus";
import { tablesToXlsx } from "../docs/workbook";
import { imagesToPdf } from "../export/branded";
import { create } from "zustand";

const F = (w: number, px: number) => `${w} ${px}px Inter, system-ui, sans-serif`;
export const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "finance";

// ---- receipt photos (kept in this tab, never stored or synced) ---------------------------------------------

export const useReceiptPhotos = create<{ photos: Record<string, string> }>(() => ({ photos: {} }));
export const receiptPhoto = (id: string) => useReceiptPhotos.getState().photos[id];
export function keepReceiptPhoto(id: string, dataUrl: string) {
  useReceiptPhotos.setState((s) => ({ photos: { ...s.photos, [id]: dataUrl } }));
}

/** A receipt photo, shrunk so it reads well and fits a request (longest side 1400 px, JPEG). */
export async function shrinkReceipt(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} is larger than 20 MB.`);
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} couldn't be read. Use a JPG, PNG or WebP photo.`);
  }
  for (const [side, q] of [[FIN2.receiptSide, 0.82], [1200, 0.76], [1000, 0.7]] as const) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bmp.width * k));
    cv.height = Math.max(1, Math.round(bmp.height * k));
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    const url = cv.toDataURL("image/jpeg", q);
    if (url.length < 950_000) return url;
  }
  throw new Error(`${file.name} is too detailed to send. Crop it to the receipt and try again.`);
}

// ---- a simple paged canvas writer ----------------------------------------------------------------------------

class Pages {
  readonly W = 1240;
  readonly H = 1754;
  readonly M = 90;
  pages: HTMLCanvasElement[] = [];
  g!: CanvasRenderingContext2D;
  y = 0;
  constructor(private footer: string) {
    this.page();
  }
  page() {
    const c = document.createElement("canvas");
    c.width = this.W;
    c.height = this.H;
    this.g = c.getContext("2d")!;
    this.g.fillStyle = "#fff";
    this.g.fillRect(0, 0, this.W, this.H);
    this.g.fillStyle = "#1E3A8A";
    this.g.fillRect(0, 0, this.W, 14);
    this.g.fillStyle = "#94A3B8";
    this.g.font = F(500, 16);
    this.g.textAlign = "left";
    this.g.fillText(this.footer, this.M, this.H - 50);
    this.pages.push(c);
    this.y = this.M;
  }
  need(h: number) {
    if (this.y + h > this.H - 100) this.page();
  }
  clip(t: string, max: number) {
    if (this.g.measureText(t).width <= max) return t;
    let x = t;
    while (x.length > 1 && this.g.measureText(`${x}…`).width > max) x = x.slice(0, -1);
    return `${x.trimEnd()}…`;
  }
  text(t: string, font: string, colour = "#0F172A", gap = 0) {
    this.g.font = font;
    this.g.fillStyle = colour;
    this.g.fillText(this.clip(t, this.W - 2 * this.M), this.M, this.y);
    this.y += gap;
  }
  row(cells: string[], cols: number[], o: { bold?: boolean; colours?: (string | undefined)[]; right?: number[] } = {}) {
    this.need(36);
    const g = this.g;
    g.font = F(o.bold ? 700 : 500, 18);
    cells.forEach((v, i) => {
      const end = (cols[i + 1] ?? this.W - this.M) - 14;
      g.fillStyle = o.colours?.[i] ?? (o.bold ? "#475569" : "#0F172A");
      if (o.right?.includes(i)) {
        g.textAlign = "right";
        g.fillText(this.clip(v, end - cols[i]), end, this.y);
        g.textAlign = "left";
      } else g.fillText(this.clip(v, end - cols[i]), cols[i], this.y);
    });
    this.y += o.bold ? 14 : 34;
    if (o.bold) {
      g.fillStyle = "#E2E8F0";
      g.fillRect(this.M, this.y, this.W - 2 * this.M, 2);
      this.y += 30;
    }
  }
  para(text: string, font: string, lh: number, colour = "#0F172A") {
    // this.g changes when a line goes on to a new page, so it's read again for every line
    this.g.font = font;
    let line = "";
    const out = () => {
      this.need(lh);
      this.g.font = font;
      this.g.fillStyle = colour;
      this.g.fillText(line, this.M, this.y);
      this.y += lh;
    };
    for (const w of text.split(/\s+/)) {
      const t = line ? `${line} ${w}` : w;
      this.g.font = font;
      if (this.g.measureText(t).width > this.W - 2 * this.M && line) {
        out();
        line = w;
      } else line = t;
    }
    if (line) out();
  }
  /** Markdown as plain lines: headings bold, bullets with a dot, tables left out. */
  markdown(md: string) {
    for (const raw of md.replace(/\*\*|__|`/g, "").replace(/\*([^*\n]+)\*/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").split("\n").filter((l) => !/^\s*\|/.test(l))) {
      const h = /^#{1,5}\s+(.+)/.exec(raw);
      const t = h ? h[1] : raw.replace(/^\s*[-*]\s+(\[ \]\s*)?/, "• ");
      if (!t.trim()) {
        this.y += 10;
        continue;
      }
      if (h) this.y += 12;
      this.para(t, h ? F(700, 25) : F(500, 19), h ? 38 : 30);
    }
  }
  kpis(items: [string, string, string?][]) {
    this.need(140);
    const g = this.g, w = (this.W - 2 * this.M - 20 * (items.length - 1)) / items.length;
    items.forEach(([k, v, sub], i) => {
      const x = this.M + i * (w + 20);
      g.fillStyle = "#F1F5F9";
      g.fillRect(x, this.y, w, 124);
      g.fillStyle = "#64748B";
      g.font = F(600, 19);
      g.fillText(k, x + 18, this.y + 36);
      g.fillStyle = "#0F172A";
      g.font = F(800, 30);
      g.fillText(this.clip(v, w - 30), x + 18, this.y + 78);
      if (sub) {
        g.fillStyle = sub.startsWith("-") ? "#B91C1C" : "#15803D";
        g.font = F(600, 17);
        g.fillText(this.clip(sub, w - 30), x + 18, this.y + 108);
      }
    });
    this.y += 160;
  }
  pdf() {
    return imagesToPdf(this.pages);
  }
}

/** The monthly report (Report tab and the pack). */
export function reportPdf(kit: FinanceKit, books: Books): Blob {
  const $ = (n: number) => money(n, books.currency);
  const p = new Pages("Made by Finance Desk at AgentFloor from your own file. General information, not tax or investment advice.");
  const g = p.g;
  p.y = 140;
  p.text("Monthly report", F(700, 46), "#1E3A8A", 46);
  p.text(`${kit.business} · ${books.first} to ${books.last}`, F(500, 24), "#475569", 50);
  p.kpis([["Income", $(books.income)], ["Expenses", $(books.expenses)], ["Net", $(books.net)], ["Avg month out", $(books.avgMonthlyExpenses)]]);
  // the bars
  const ms = books.months.slice(-12), top = Math.max(1, ...ms.flatMap((m) => [m.income, m.expenses]));
  const bx = p.M, by = p.y, bh = 280, step = 1060 / Math.max(1, ms.length);
  ms.forEach((m, i) => {
    const x = bx + i * step, w = Math.min(34, step / 2.6);
    g.fillStyle = "#16A34A";
    g.fillRect(x, by + bh - (m.income / top) * bh, w, (m.income / top) * bh);
    g.fillStyle = "#F97316";
    g.fillRect(x + w + 4, by + bh - (m.expenses / top) * bh, w, (m.expenses / top) * bh);
    g.fillStyle = "#64748B";
    g.font = F(500, 16);
    g.fillText(m.month.slice(2), x, by + bh + 26);
  });
  p.y = by + bh + 80;
  p.text("Profit and loss", F(700, 26), "#0F172A", 44);
  const cols = [p.M, p.M + 270, p.M + 540, p.M + 810];
  p.row(["Month", "Income", "Expenses", "Net"], cols, { bold: true });
  for (const m of books.months.slice(-12)) p.row([m.month, $(m.income), $(m.expenses), $(m.net)], cols, { colours: [undefined, undefined, undefined, m.net < 0 ? "#B91C1C" : undefined] });
  p.y += 30;
  p.need(80);
  p.text("Where the money went", F(700, 26), "#0F172A", 20);
  for (const s of books.spend.slice(0, 8)) {
    p.need(40);
    p.y += 38;
    // the page it's on (need() may have started a new one)
    const pg = p.g;
    pg.fillStyle = "#334155";
    pg.font = F(500, 20);
    pg.fillText(s.category, p.M, p.y);
    pg.fillStyle = "#93C5FD";
    pg.fillRect(470, p.y - 18, s.share * 500, 20);
    pg.fillStyle = "#0F172A";
    pg.fillText(`${$(s.total)} (${Math.round(s.share * 100)}%)`, 990, p.y);
  }
  return p.pdf();
}

const signed = (n: number, cur: string) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${money(Math.abs(n), cur, false)}`;

/** The month close: figures by code, then Evelyn's read. */
export function closePdf(business: string, c: MonthClose, currency: string, read: string): Blob {
  const $ = (n: number) => money(n, currency, false);
  const p = new Pages("Finance Desk at AgentFloor · figures worked out by code from your own files; Evelyn's read is AI-generated. Not tax advice.");
  p.y = 120;
  p.text("FINANCE DESK · MONTH CLOSE", F(800, 18), "#1E3A8A", 56);
  p.text(`${business}: ${new Date(`${c.month}-15T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`, F(700, 44), "#0F172A", 44);
  p.text(c.partial ? `${c.now.n} transactions · the file ends before the month does: figures so far` : `${c.now.n} transactions${c.prev ? ` · compared with ${c.prev}` : ""}`, F(500, 20), "#475569", 50);
  p.kpis([
    ["Income", $(c.now.income), c.before ? `${signed(c.now.income - c.before.income, currency)} vs last month` : undefined],
    ["Expenses", $(c.now.expenses), c.before ? `${signed(c.now.expenses - c.before.expenses, currency)} vs last month` : undefined],
    ["Net", $(c.now.net), c.before ? `${signed(c.now.net - c.before.net, currency)} vs last month` : undefined],
  ]);
  // a rising expense is bad news, so flip the colour of the expenses line
  if (c.cats.length) {
    p.text("Spending by category", F(700, 26), "#0F172A", 44);
    const cols = [p.M, p.M + 430, p.M + 620, p.M + 810];
    p.row(["Category", "This month", "Last month", "Change"], cols, { bold: true, right: [1, 2, 3] });
    for (const r of c.cats.slice(0, 11)) p.row([r.category, $(r.now), $(r.before), `${signed(r.diff, currency)}${r.pct === null ? " (new)" : ` (${r.pct > 0 ? "+" : ""}${r.pct}%)`}`], cols, { right: [1, 2, 3], colours: [undefined, undefined, undefined, r.diff > 0 ? "#B91C1C" : r.diff < 0 ? "#15803D" : undefined] });
    p.y += 20;
  }
  const md = closeMarkdown(c, currency);
  const changed = md.split("**What changed**")[1];
  if (changed) {
    p.need(80);
    p.text("What changed", F(700, 26), "#0F172A", 40);
    p.markdown(changed.trim());
  }
  if (read.trim()) {
    p.y += 10;
    p.markdown(read);
  }
  return p.pdf();
}

// ---- the accountant pack -----------------------------------------------------------------------------------

export interface PackPlan {
  files: { path: string; ok: boolean; note: string }[];
}
const receiptFile = (r: Receipt, i: number) => `receipts/${String(i + 1).padStart(2, "0")}-${r.date || "undated"}-${slugOf(r.merchant || "receipt")}.jpg`;

export async function accountantPack(kit: FinanceKit, f: DateFormat): Promise<{ blob: Blob; name: string; files: string[] }> {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  const base = `${slugOf(kit.business)}-accountant-pack`;
  const files: string[] = [];
  const add = (path: string, data: string | Uint8Array) => {
    zip.file(`${base}/${path}`, data, typeof data === "string" ? {} : { binary: true, compression: "STORE" });
    files.push(path);
  };
  const books = buildBooks(kit.txns, kit.currency, kit.endBalance);
  const receipts = kit.receipts ?? [];
  const matches = matchReceipts(receipts, kit.txns);
  const matched = new Set(matches.map((m) => m.row).filter((r): r is number => r !== null));
  const receiptOf = new Map<number, string>();
  matches.forEach((m, i) => m.row !== null && receiptOf.set(m.row, receiptFile(receipts[i], i)));
  const transfers = transfersOf(kit.txns);
  const missing = missingReceipts(kit.txns, matched);
  const qb = quickbooksCsv(kit.txns, f), xe = xeroCsv(kit.txns, f);
  const qbCheck = checkImportCsv("quickbooks", qb, f), xeCheck = checkImportCsv("xero", xe, f);
  if (!qbCheck.ok || !xeCheck.ok) throw new Error("The import files didn't pass their own checks, so the pack wasn't made. Check the dates and amounts in the ledger.");
  add("ledger.csv", ledgerCsv(kit.txns, kit.currency, receiptOf));
  add("profit-and-loss.csv", pnlCsv(books));
  add("profit-and-loss.pdf", new Uint8Array(await reportPdf(kit, books).arrayBuffer()));
  const $ = (n: number) => Math.round(n * 100) / 100;
  add(
    "books.xlsx",
    new Uint8Array(
      await (
        await tablesToXlsx([
          { title: "Ledger", columns: ["Date", "Account", "Description", "Merchant", "Category", "Amount"], rows: kit.txns.map((t) => [t.date, t.account ?? "", t.desc, t.merchant, t.category, $(t.amount)]) },
          { title: "By month", columns: ["Month", "Income", "Expenses", "Net"], rows: books.months.map((m) => [m.month, $(m.income), $(m.expenses), $(m.net)]) },
          { title: "By category", columns: ["Category", "Spent", "Share %"], rows: books.spend.map((s) => [s.category, $(s.total), Math.round(s.share * 1000) / 10]) },
        ])
      ).arrayBuffer(),
    ),
  );
  add("quickbooks-import.csv", qb);
  add("xero-import.csv", xe);
  if (receipts.length) {
    add("receipts.csv", receiptsCsv(receipts, matches, kit.txns, (r) => receiptFile(r, receipts.indexOf(r))));
    for (const [i, r] of receipts.entries()) {
      const url = receiptPhoto(r.id);
      if (url) add(receiptFile(r, i), Uint8Array.from(atob(url.split(",")[1] ?? ""), (ch) => ch.charCodeAt(0)));
    }
  }
  add("missing-receipts.csv", missingCsv(missing));
  if (transfers.length) add("transfers.csv", transfersCsv(transfers, kit.txns));
  if (kit.invoices?.length) {
    const today = new Date().toISOString().slice(0, 10);
    add(
      "invoices.csv",
      ["Number,Client,Issued,Due,Total,Currency,Status,Days late,Link"]
        .concat(
          kit.invoices.map((inv) => {
            const st = invoiceStatus(inv.data.due, inv.track, today, inv.paidLocal);
            return [csvCell(inv.data.number), csvCell(inv.data.to), inv.data.issued, inv.data.due, invoiceTotal(inv.data.lines).toFixed(2), inv.data.currency, st.status, String(st.daysLate), csvCell(inv.url)].join(",");
          }),
        )
        .join("\r\n") + "\r\n",
    );
  }
  add("tax-checklist.md", `# Tax prep checklist: ${kit.business}\n\n${taxMarkdown(kit.tax)}\n`);
  for (const c of (kit.closes ?? []).slice(0, 3)) add(`month-close-${c.month}.md`, `${c.markdown}\n`);
  const fmt = f === "mdy" ? "MM/DD/YYYY" : "DD/MM/YYYY";
  add(
    "README.txt",
    [
      `Accountant pack: ${kit.business}`,
      `Made by Finance Desk at AgentFloor on ${new Date().toISOString().slice(0, 10)}, in the owner's browser, from their own bank and payment exports.`,
      "",
      `Period: ${books.first} to ${books.last}, ${kit.txns.length} transactions${kit.accounts?.length ? ` from ${kit.accounts.length} accounts (${kit.accounts.map((a) => a.name).join(", ")})` : ""}. Currency: ${kit.currency}.`,
      `Income ${money(books.income, kit.currency)}, expenses ${money(books.expenses, kit.currency)}, net ${money(books.net, kit.currency)}. Transfers between the owner's own accounts and refunds are not counted as income or expenses.`,
      "",
      "What's inside",
      "- ledger.csv: every transaction with its category, account, matched receipt and transfer pair",
      "- books.xlsx: the same ledger, months and categories as a workbook",
      "- profit-and-loss.csv / .pdf: income, expenses and net by month, and spending by category",
      `- quickbooks-import.csv: QuickBooks Online bank upload (Date, Description, Amount; dates ${fmt}; money out negative)`,
      `- xero-import.csv: Xero bank statement import (*Date, *Amount, Payee, Description, Reference; dates ${fmt}); Reference holds the category`,
      receipts.length ? `- receipts.csv and receipts/: ${receipts.length} receipt${receipts.length === 1 ? "" : "s"} read from photos, each matched to a bank line where one fits (${matched.size} matched)` : "- no receipts were added",
      `- missing-receipts.csv: ${missing.length} expense${missing.length === 1 ? "" : "s"} of ${money(FIN2.noReceiptOver, kit.currency, false)} or more with no receipt`,
      transfers.length ? `- transfers.csv: ${transfers.length} transfer${transfers.length === 1 ? "" : "s"} between the owner's accounts` : "",
      kit.invoices?.length ? `- invoices.csv: ${kit.invoices.length} invoices sent to clients, with their status` : "",
      "- tax-checklist.md: Greta's tax prep checklist and the usual deadlines (preparation, not tax advice)",
      kit.closes?.length ? "- month-close-*.md: the latest month closes with Evelyn's read" : "",
      "",
      "Checked by code before this pack was made",
      ...qbCheck.checks.map((c) => `- QuickBooks ${c.label.toLowerCase()}: ${c.detail}`),
      ...xeCheck.checks.map((c) => `- Xero ${c.label.toLowerCase()}: ${c.detail}`),
      "",
      "Categories were set by rules, by Tomas (AI) for merchants the rules missed, and by the owner. Check them before filing. General information, not tax, legal or investment advice.",
      "",
    ]
      .filter((l) => l !== "")
      .join("\r\n")
      .replace(/\r\nWhat's inside/, "\r\n\r\nWhat's inside")
      .replace(/\r\nChecked by code/, "\r\n\r\nChecked by code")
      .replace(/\r\nCategories were set/, "\r\n\r\nCategories were set"),
  );
  return { blob: zip.generate({ type: "blob", mimeType: "application/zip" }), name: `${base}.zip`, files };
}
