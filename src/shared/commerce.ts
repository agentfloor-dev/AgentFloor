// Commerce Desk (floor 2): six people turn a shop into a store kit, one section each. A product or
// review spreadsheet can come along: its numbers (margins, stock cover, ratings) are worked out here,
// by code, and the desk writes from those figures instead of doing the maths itself.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const COMMERCE_LIMITS = { steps: 10, ttlSeconds: 3 * 3600, maxBrief: 50_000, maxSection: 14_000, maxFacts: 12_000 } as const;

export const COMMERCE_ROLES = ["plan", "listing", "pricing", "support", "stock", "reviews"] as const;
export type CommerceRole = (typeof COMMERCE_ROLES)[number];

/** Who writes each section, in order, and its heading in the kit. */
export const COMMERCE_SECTIONS: { role: CommerceRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "plan", who: "owen", title: "Store plan", status: ["Picking the hero products…", "Choosing where to sell…", "Writing the first 30 days…"] },
  { role: "listing", who: "margot", title: "Product listings", status: ["Writing the titles…", "Writing the descriptions…", "Listing the search words…"] },
  { role: "pricing", who: "arjun", title: "Prices and promos", status: ["Checking the margins…", "Building the bundles…", "Testing the promo maths…"] },
  { role: "support", who: "elif", title: "Customer replies", status: ["Writing the replies…", "Drafting the returns policy…", "Writing the shop FAQ…"] },
  { role: "stock", who: "sven", title: "Stock and shipping", status: ["Counting the stock…", "Setting reorder points…", "Writing the packing checklist…"] },
  { role: "reviews", who: "beatriz", title: "Reviews and what to fix", status: ["Reading the reviews…", "Finding the patterns…", "Writing the replies to reviews…"] },
];

export const commerceStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000) });
export const commerceStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  /** figures worked out by code from the visitor's spreadsheet */
  facts: z.string().max(COMMERCE_LIMITS.maxFacts).optional(),
  /** the sections written so far */
  brief: z.string().max(COMMERCE_LIMITS.maxBrief).default(""),
});

export interface CommerceStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---------------------------------------------------------------------------------------------
// Product and review figures, computed from a spreadsheet's rows (first row = headers).

type Cell = string | number | Date | null | undefined;

const COLS = {
  name: /^(product|product name|item|item name|name|title|sku|produk|nama|nama produk|barang|nama barang)$/i,
  price: /^(price|selling price|sale price|retail price|harga|harga jual)\b/i,
  cost: /^(cost|unit cost|cogs|cost price|buy price|modal|hpp|harga modal|harga beli)\b/i,
  stock: /^(stock|in stock|stock qty|qty|quantity|inventory|on hand|stok|jumlah stok|sisa stok)\b/i,
  sold: /^(sold|units sold|sales|monthly sales|sold per month|terjual|penjualan|qty sold)\b/i,
  rating: /^(rating|stars|score|bintang|nilai)\b/i,
  review: /^(review|reviews|comment|feedback|ulasan|komentar|review text)\b/i,
} as const;
type Col = keyof typeof COLS;

/** A number from a cell: "Rp 25.000", "$12.50", "1,200", "4,5" all work. */
export function cellNumber(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null || v instanceof Date) return null;
  let s = String(v).trim().replace(/[^\d.,-]/g, "");
  if (!s || !/\d/.test(s)) return null;
  const dots = (s.match(/\./g) ?? []).length, commas = (s.match(/,/g) ?? []).length;
  if (dots && commas) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (dots > 1 || (dots === 1 && /\.\d{3}$/.test(s))) s = s.replace(/\./g, "");
  else if (commas > 1 || (commas === 1 && /,\d{3}$/.test(s))) s = s.replace(/,/g, "");
  else if (commas === 1) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const pct = (n: number) => `${fmt(n * 100, 1)}%`;
const clean = (v: Cell) => String(v ?? "").replace(/\s+/g, " ").replace(/\|/g, "/").trim();

export interface ProductFacts {
  /** Markdown for the desk (inside <facts>), or "" when nothing useful was found */
  markdown: string;
  /** which columns were recognised */
  columns: Partial<Record<Col, string>>;
  products: number;
  reviews: number;
}

/**
 * Read a product list and/or reviews from spreadsheet rows. Margins, stock cover and rating
 * averages are calculated here; reviews are passed on as quotes (shortened) for Beatriz to read.
 */
export function productFacts(rows: Cell[][], source = "your spreadsheet"): ProductFacts {
  const head = (rows[0] ?? []).map((h) => clean(h));
  const idx: Partial<Record<Col, number>> = {};
  for (const col of Object.keys(COLS) as Col[]) {
    const i = head.findIndex((h, k) => h && COLS[col].test(h) && !Object.values(idx).includes(k));
    if (i >= 0) idx[col] = i;
  }
  const columns = Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, head[i as number]])) as ProductFacts["columns"];
  const body = rows.slice(1).filter((r) => r.some((c) => clean(c)));
  const get = (r: Cell[], col: Col) => (idx[col] == null ? null : r[idx[col] as number]);
  const out: string[] = [];

  // products: price, cost, margin, stock cover
  const hasProducts = idx.price != null || idx.cost != null || idx.stock != null || idx.sold != null;
  const items = hasProducts
    ? body
        .map((r, k) => {
          const price = cellNumber(get(r, "price")), cost = cellNumber(get(r, "cost"));
          const stock = cellNumber(get(r, "stock")), sold = cellNumber(get(r, "sold"));
          const margin = price != null && cost != null && price > 0 ? (price - cost) / price : null;
          const days = stock != null && sold != null && sold > 0 ? (stock / sold) * 30 : null;
          return { name: clean(get(r, "name")) || `Row ${k + 2}`, price, cost, stock, sold, margin, days };
        })
        .filter((p) => p.price != null || p.cost != null || p.stock != null || p.sold != null)
    : [];
  if (items.length) {
    out.push(`### Products (${items.length})`);
    const cols: [string, (p: (typeof items)[number]) => string][] = [["Product", (p) => p.name.slice(0, 60)]];
    if (idx.price != null) cols.push(["Price", (p) => (p.price == null ? "" : fmt(p.price, 2))]);
    if (idx.cost != null) cols.push(["Cost", (p) => (p.cost == null ? "" : fmt(p.cost, 2))]);
    if (idx.price != null && idx.cost != null) {
      cols.push(["Profit / unit", (p) => (p.price != null && p.cost != null ? fmt(p.price - p.cost, 2) : "")]);
      cols.push(["Margin", (p) => (p.margin == null ? "" : pct(p.margin))]);
    }
    if (idx.stock != null) cols.push(["Stock", (p) => (p.stock == null ? "" : fmt(p.stock))]);
    if (idx.sold != null) cols.push(["Sold / month", (p) => (p.sold == null ? "" : fmt(p.sold))]);
    if (idx.stock != null && idx.sold != null) cols.push(["Days of stock", (p) => (p.days == null ? "" : fmt(p.days))]);
    out.push(`| ${cols.map((c) => c[0]).join(" | ")} |`, `| ${cols.map(() => "---").join(" | ")} |`);
    for (const p of items.slice(0, 40)) out.push(`| ${cols.map((c) => c[1](p)).join(" | ")} |`);
    if (items.length > 40) out.push(`\n(${items.length - 40} more products not shown.)`);
    const notes: string[] = [];
    const m = items.filter((p) => p.margin != null);
    if (m.length) {
      const avg = m.reduce((a, p) => a + (p.margin as number), 0) / m.length;
      const lo = [...m].sort((a, b) => (a.margin as number) - (b.margin as number))[0];
      const hi = [...m].sort((a, b) => (b.margin as number) - (a.margin as number))[0];
      notes.push(`Average margin ${pct(avg)} (Margin = (Price − Cost) ÷ Price). Lowest: ${lo.name} at ${pct(lo.margin as number)}. Highest: ${hi.name} at ${pct(hi.margin as number)}.`);
      const thin = m.filter((p) => (p.margin as number) < 0.2).length;
      if (thin) notes.push(`${thin} product${thin > 1 ? "s have" : " has"} a margin under 20%.`);
    }
    const d = items.filter((p) => p.days != null);
    if (d.length) {
      const low = d.filter((p) => (p.days as number) < 14);
      notes.push(`Days of stock = Stock ÷ Sold per month × 30 (the sold column is read as units per month). ${low.length ? `Under 14 days: ${low.slice(0, 8).map((p) => p.name.slice(0, 40)).join(", ")}.` : "Nothing is under 14 days."}`);
    }
    if (notes.length) out.push("", ...notes.map((n) => `- ${n}`));
  }

  // reviews: rating spread and quotes
  const ratings = idx.rating == null ? [] : body.map((r) => cellNumber(get(r, "rating"))).filter((n): n is number => n != null && n >= 0 && n <= 5);
  const texts = idx.review == null ? [] : body.map((r) => ({ text: clean(get(r, "review")), stars: cellNumber(get(r, "rating")) })).filter((x) => x.text.length > 2);
  if (ratings.length || texts.length) {
    out.push("", `### Reviews (${Math.max(ratings.length, texts.length)})`);
    if (ratings.length) {
      const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
      const spread = [5, 4, 3, 2, 1].map((s) => `${s}★ ${ratings.filter((r) => Math.round(r) === s).length}`).join(" · ");
      out.push(`- Average rating ${fmt(avg, 2)} from ${ratings.length} ratings. ${spread}.`);
    }
    if (texts.length) {
      // the low ratings first (they say what to fix), then the rest, each one shortened
      const sorted = [...texts].sort((a, b) => (a.stars ?? 3) - (b.stars ?? 3));
      let used = 0;
      const quotes: string[] = [];
      for (const x of sorted) {
        const q = `- ${x.stars != null ? `(${fmt(x.stars, 1)}★) ` : ""}"${x.text.slice(0, 240)}"`;
        if (used + q.length > 6000 || quotes.length >= 60) break;
        quotes.push(q);
        used += q.length;
      }
      out.push(`Review quotes (lowest ratings first${quotes.length < texts.length ? `, ${quotes.length} of ${texts.length}` : ""}):`, ...quotes);
    }
  }

  const markdown = out.length ? `Figures calculated by code from ${source.slice(0, 80)}. Use them as they are; do not recalculate or invent other figures.\n\n${out.join("\n")}`.slice(0, COMMERCE_LIMITS.maxFacts) : "";
  return { markdown, columns, products: items.length, reviews: Math.max(ratings.length, texts.length) };
}
