// Commerce Desk (floor 2): six people turn a shop into a store kit, one section each. A product or
// review spreadsheet can come along: its numbers (margins, stock cover, ratings) are worked out here,
// by code, and the desk writes from those figures instead of doing the maths itself.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const COMMERCE_LIMITS = { steps: 10, ttlSeconds: 3 * 3600, maxBrief: 50_000, maxSection: 14_000, maxFacts: 12_000, reviews: 300 } as const;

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
  name: /^(product|product name|item|item name|name|title|sku)$/i,
  price: /^(price|selling price|sale price|retail price)\b/i,
  cost: /^(cost|unit cost|cogs|cost price|buy price)\b/i,
  stock: /^(stock|in stock|stock qty|qty|quantity|inventory|on hand)\b/i,
  sold: /^(sold|units sold|sales|monthly sales|sold per month|qty sold)\b/i,
  rating: /^(rating|stars|score)\b/i,
  review: /^(review|reviews|comment|feedback|review text)\b/i,
} as const;
type Col = keyof typeof COLS;

/** A number from a cell: "$12.50", "€1.234,50", "1,200", "4,5" all work. */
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
  /** the product rows as numbers (for the restock plan and week-on-week) */
  items: ProductRow[];
  /** the reviews (for Beatriz's dashboard), in sheet order, at most COMMERCE_LIMITS.reviews */
  reviewList: ReviewItem[];
}

export interface ProductRow {
  name: string;
  price: number | null;
  cost: number | null;
  stock: number | null;
  sold: number | null;
  rating?: number | null;
}
export interface ReviewItem {
  stars: number | null;
  text: string;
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

  const reviewList = body
    .map((r) => ({ stars: cellNumber(get(r, "rating")), text: clean(get(r, "review")).slice(0, 600) }))
    .filter((x) => (x.stars != null && x.stars >= 0 && x.stars <= 5) || x.text.length > 2)
    .slice(0, COMMERCE_LIMITS.reviews);
  const markdown = out.length ? `Figures calculated by code from ${source.slice(0, 80)}. Use them as they are; do not recalculate or invent other figures.\n\n${out.join("\n")}`.slice(0, COMMERCE_LIMITS.maxFacts) : "";
  return {
    markdown,
    columns,
    products: items.length,
    reviews: Math.max(ratings.length, texts.length),
    items: items.slice(0, 200).map(({ name, price, cost, stock, sold }) => ({ name, price, cost, stock, sold })),
    reviewList: idx.rating == null && idx.review == null ? [] : reviewList,
  };
}

// ---------------------------------------------------------------------------------------------
// Margot's listings, read back out of her section (marketplace files, listing images, translations).

export interface ListingProduct {
  name: string;
  title: string;
  description: string;
  bullets: string[];
  specs: [string, string][];
  searchWords: string[];
}

const plain = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .trim();

/** Rows of the first Markdown table in md (the header row becomes columns). */
export function mdTable(md: string): { columns: string[]; rows: string[][] } | null {
  const lines = md.split("\n");
  const start = lines.findIndex((l, i) => /^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? ""));
  if (start < 0) return null;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => plain(c));
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) rows.push(cells(lines[i]));
  return rows.length ? { columns: cells(lines[start]), rows } : null;
}

const LABEL = /^\s*(?:[-*]\s+)?(?:\*\*|__)?([A-Za-z][A-Za-z /-]{1,30}?)\s*(?::\s*(?:\*\*|__)|(?:\*\*|__)\s*:|:)\s*(.*)$/;

/** A labelled part of a product block: "**Title:** text" on one line, or the label with the text below it. */
function part(block: string, label: RegExp): string {
  const lines = block.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = LABEL.exec(lines[i]);
    if (!m || !label.test(m[1].trim())) continue;
    if (m[2].trim()) return m[2].trim();
    const out: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (/^\s*#{1,6}\s/.test(l) || /^\s*(?:\*\*|__)[^*_]{2,30}?:?\s*(?:\*\*|__)\s*:?\s*$/.test(l) || /^\s*(?:\*\*|__)[^*_]{2,30}:(?:\*\*|__)/.test(l)) break;
      if (!l.trim()) {
        if (out.length) break;
        continue;
      }
      out.push(l);
    }
    return out.join("\n").trim();
  }
  return "";
}

const listItems = (md: string) =>
  md
    .split("\n")
    .map((l) => /^\s*(?:[-*+•]|\d+[.)])\s+(.+)$/.exec(l)?.[1])
    .filter((x): x is string => !!x)
    .map(plain)
    .filter(Boolean);

/** Each product in Margot's section: title, description, bullets, specs and search words. */
export function listingProducts(md: string): ListingProduct[] {
  const out: ListingProduct[] = [];
  for (const raw of md.split(/^###\s+/m).slice(1)) {
    const [head, ...rest] = raw.split("\n");
    const name = plain(head.replace(/^\d+[.)]\s*/, "").replace(/^product\s*\d*\s*[:—–-]\s*/i, ""));
    if (!name || /shot list|photos?\b|photography/i.test(name)) continue;
    const block = rest.join("\n");
    const title = plain(part(block, /^(marketplace |product |listing )?title$/i).split("\n")[0] ?? "");
    const description = plain(part(block, /^(short |product )?description$/i).replace(/\n+/g, " "));
    const b = part(block, /^((benefit|key) )?(bullets?|benefits|bullet points)$/i);
    const bullets = (b ? listItems(b) : listItems(block.split(/\n\s*\|/)[0])).slice(0, 7);
    const specT = mdTable(part(block, /^(specs|specifications|spec table)$/i) || block);
    const specs = (specT?.rows ?? []).filter((r) => r.length >= 2 && r[0] && r[1]).map((r) => [r[0], r[1]] as [string, string]).slice(0, 12);
    const sw = plain(part(block, /^(search words|keywords|search terms|tags)$/i));
    const searchWords = [...new Set(sw.split(/[,;\n·]/).map((w) => w.replace(/^[\s\-*"'“”]+|[\s"'“”.]+$/g, "").trim().toLowerCase()).filter((w) => w && w.length <= 60))].slice(0, 20);
    if (!title && !description && !bullets.length) continue;
    out.push({ name, title: title || name, description, bullets, specs, searchWords });
  }
  return out.slice(0, 10);
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The best match for a product name in a list of names (exact, then one containing the other). */
export function matchName<T>(name: string, list: T[], key: (x: T) => string): T | undefined {
  const n = norm(name);
  if (!n) return undefined;
  return list.find((x) => norm(key(x)) === n) ?? list.find((x) => { const k = norm(key(x)); return !!k && (k.includes(n) || n.includes(k)); });
}

/** Prices (and costs) per product from the first table of Arjun's section that has a Price column. */
export function pricesFrom(md: string): { name: string; price: number | null; cost: number | null }[] {
  const t = mdTable(md);
  if (!t) return [];
  const col = (re: RegExp) => t.columns.findIndex((c) => re.test(c));
  const p = col(/^(recommended )?price\b/i), c = col(/^(unit )?cost\b/i), n = col(/^(product|item|name)/i);
  if (p < 0) return [];
  return t.rows.map((r) => ({ name: r[n < 0 ? 0 : n] ?? "", price: cellNumber(r[p]), cost: c < 0 ? null : cellNumber(r[c]) })).filter((x) => x.name);
}

// ---------------------------------------------------------------------------------------------
// Marketplace files: Margot's listings in the columns each marketplace's importer reads.

export const MARKETS = [
  { id: "shopify", label: "Shopify", file: "shopify-products.csv", note: "Shopify's product CSV (Products → Import). Products come in as drafts: add photos, check them, then publish." },
  { id: "etsy", label: "Etsy", file: "etsy-listings.csv", note: "Etsy's listing columns, as in Etsy's own listings download, for bulk-listing tools. Titles up to 140 characters, 13 tags of up to 20 characters." },
  { id: "woocommerce", label: "WooCommerce", file: "woocommerce-products.csv", note: "For WooCommerce's product importer (Products → Import). Products come in as drafts." },
  { id: "amazon", label: "Amazon", file: "amazon-listing-fields.csv", note: "Amazon has a different inventory file for each category: copy these columns into your category's template in Seller Central." },
] as const;
export type MarketId = (typeof MARKETS)[number]["id"];

export interface MarketRow {
  product: ListingProduct;
  price: number | null;
  cost: number | null;
  stock: number | null;
}

/** A CSV file (RFC 4180, CRLF). Text that a spreadsheet would run as a formula loses its leading = + @. */
export function toCsv(rows: (string | number | null | undefined)[][], bom = false): string {
  const esc = (v: string | number | null | undefined) => {
    if (v == null) return "";
    const s = typeof v === "number" ? String(v) : v.replace(/^[=+@\t\r]+/, "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `${bom ? "\uFEFF" : ""}${rows.map((r) => r.map(esc).join(",")).join("\r\n")}\r\n`;
}

const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const handleOf = (s: string) => norm(s).replace(/\s+/g, "-").slice(0, 60).replace(/-+$/, "") || "product";
const money = (n: number | null) => (n == null ? "" : n.toFixed(2));

export function marketplaceCsv(market: MarketId, rows: MarketRow[], opts: { vendor?: string; currency?: string } = {}): string {
  const vendor = (opts.vendor ?? "").slice(0, 80);
  const body = (p: ListingProduct) => `${p.description ? `<p>${html(p.description)}</p>` : ""}${p.bullets.length ? `<ul>${p.bullets.map((b) => `<li>${html(b)}</li>`).join("")}</ul>` : ""}`;
  const sku = (p: ListingProduct, i: number) => `${handleOf(p.name).toUpperCase().slice(0, 30)}-${i + 1}`;
  switch (market) {
    case "shopify":
      return toCsv([
        ["Title", "URL handle", "Description", "Vendor", "Type", "Tags", "Published on online store", "Status", "SKU", "Price", "Cost per item", "Inventory quantity", "Requires shipping", "SEO title", "SEO description"],
        ...rows.map((r, i) => [r.product.title, handleOf(r.product.name), body(r.product), vendor, "", r.product.searchWords.join(", "), "false", "draft", sku(r.product, i), money(r.price), money(r.cost), r.stock ?? "", "true", r.product.title.slice(0, 70), r.product.description.slice(0, 160)]),
      ]);
    case "etsy":
      return toCsv([
        ["TITLE", "DESCRIPTION", "PRICE", "CURRENCY_CODE", "QUANTITY", "TAGS", "MATERIALS", "SKU"],
        ...rows.map((r, i) => [
          r.product.title.slice(0, 140),
          [r.product.description, ...r.product.bullets.map((b) => `• ${b}`)].filter(Boolean).join("\n"),
          money(r.price),
          (opts.currency || "USD").toUpperCase().slice(0, 3),
          r.stock ?? 1,
          r.product.searchWords.filter((w) => w.length <= 20).slice(0, 13).join(","),
          (r.product.specs.find(([k]) => /material/i.test(k))?.[1] ?? "").replace(/\[[^\]]*\]/g, "").trim(),
          sku(r.product, i),
        ]),
      ]);
    case "woocommerce":
      return toCsv([
        ["Type", "SKU", "Name", "Published", "Is featured?", "Visibility in catalog", "Short description", "Description", "Tax status", "In stock?", "Stock", "Regular price", "Tags"],
        ...rows.map((r, i) => [
          "simple",
          sku(r.product, i),
          r.product.title,
          -1,
          0,
          "visible",
          r.product.bullets.length ? `<ul>${r.product.bullets.map((b) => `<li>${html(b)}</li>`).join("")}</ul>` : "",
          r.product.description ? `<p>${html(r.product.description)}</p>` : "",
          "taxable",
          r.stock == null || r.stock > 0 ? 1 : 0,
          r.stock ?? "",
          money(r.price),
          r.product.searchWords.join(", "),
        ]),
      ]);
    case "amazon":
      return toCsv([
        ["item_sku", "item_name", "brand_name", "product_description", "bullet_point1", "bullet_point2", "bullet_point3", "bullet_point4", "bullet_point5", "generic_keywords", "standard_price", "quantity"],
        ...rows.map((r, i) => [sku(r.product, i), r.product.title.slice(0, 200), vendor, r.product.description, ...[0, 1, 2, 3, 4].map((k) => r.product.bullets[k] ?? ""), r.product.searchWords.join(" ").slice(0, 250), money(r.price), r.stock ?? ""]),
      ]);
  }
}

// ---------------------------------------------------------------------------------------------
// Arjun's price and promo calculator (all maths in code).

/** Typical fees (US, late 2026). They change and differ by plan and country: the visitor can edit them. */
export const MARKET_FEES = [
  { id: "own", label: "Own shop (card payments)", pct: 2.9, fixed: 0.3 },
  { id: "shopify", label: "Shopify Payments (Basic plan)", pct: 2.9, fixed: 0.3 },
  { id: "etsy", label: "Etsy (transaction, payment, listing)", pct: 9.5, fixed: 0.45 },
  { id: "amazon", label: "Amazon (referral fee, most categories)", pct: 15, fixed: 0 },
  { id: "ebay", label: "eBay (most categories)", pct: 13.6, fixed: 0.4 },
  { id: "custom", label: "Custom", pct: 0, fixed: 0 },
] as const;

export interface PriceInput {
  price: number;
  cost: number;
  feePct: number;
  feeFixed: number;
  /** shipping and packing the shop pays per order */
  shipping: number;
  discountPct: number;
  /** a one-off spend to win back (ads, a photo shoot) */
  fixedSpend: number;
  targetMargin: number;
}

export interface PriceOut {
  salePrice: number;
  fees: number;
  profit: number;
  margin: number;
  /** without the discount */
  profitFull: number;
  marginFull: number;
  /** how many times as many sales the discount needs to make the same profit (null: no discount, or no profit) */
  salesNeeded: number | null;
  /** units to win back the one-off spend */
  breakEven: number | null;
  /** the list price that gives the target margin after fees and shipping (null: not reachable) */
  priceForTarget: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function priceMaths(i: PriceInput): PriceOut {
  const at = (price: number) => {
    const fees = price > 0 ? (price * i.feePct) / 100 + i.feeFixed : 0;
    const profit = price - i.cost - fees - i.shipping;
    return { fees, profit, margin: price > 0 ? profit / price : 0 };
  };
  const salePrice = Math.max(0, i.price * (1 - i.discountPct / 100));
  const sale = at(salePrice), full = at(i.price);
  const denom = 1 - i.feePct / 100 - i.targetMargin / 100;
  const target = denom > 0 ? (i.cost + i.shipping + i.feeFixed) / denom : null;
  return {
    salePrice: r2(salePrice),
    fees: r2(sale.fees),
    profit: r2(sale.profit),
    margin: sale.margin,
    profitFull: r2(full.profit),
    marginFull: full.margin,
    salesNeeded: i.discountPct > 0 && sale.profit > 0 && full.profit > 0 ? full.profit / sale.profit : null,
    breakEven: i.fixedSpend > 0 && sale.profit > 0 ? Math.ceil(i.fixedSpend / sale.profit) : null,
    priceForTarget: target != null && Number.isFinite(target) && target > 0 ? Math.ceil(target * 100) / 100 : null,
  };
}

// ---------------------------------------------------------------------------------------------
// Sven's restock plan: when to reorder each product and how many, from stock and monthly sales.

export interface RestockLine {
  name: string;
  stock: number | null;
  sold: number | null;
  /** days the stock lasts at this pace */
  daysLeft: number | null;
  reorderPoint: number | null;
  /** YYYY-MM-DD: order by this day (today when it's already due) */
  orderBy: string | null;
  qty: number | null;
  status: "now" | "soon" | "ok" | "unknown";
}

export interface RestockSettings {
  /** days from ordering to having the stock */
  leadDays: number;
  /** extra days of stock kept in case */
  safetyDays: number;
  /** days of sales each order should cover */
  coverDays: number;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function restockPlan(items: { name: string; stock: number | null; sold: number | null }[], s: RestockSettings, today = new Date()): RestockLine[] {
  const day0 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const lines = items.map((p): RestockLine & { wait: number } => {
    const daily = p.sold != null && p.sold > 0 ? p.sold / 30 : 0;
    if (!daily || p.stock == null) return { name: p.name, stock: p.stock, sold: p.sold, daysLeft: null, reorderPoint: null, orderBy: null, qty: null, status: "unknown", wait: Infinity };
    const reorderPoint = Math.ceil(daily * (s.leadDays + s.safetyDays));
    const wait = Math.floor((p.stock - reorderPoint) / daily);
    const by = new Date(day0.getTime() + Math.max(0, wait) * 86_400_000);
    return {
      name: p.name,
      stock: p.stock,
      sold: p.sold,
      daysLeft: Math.floor(p.stock / daily),
      reorderPoint,
      orderBy: isoDay(by),
      qty: Math.ceil(daily * s.coverDays),
      status: wait <= 0 ? "now" : wait <= 14 ? "soon" : "ok",
      wait,
    };
  });
  return lines.sort((a, b) => a.wait - b.wait).map(({ wait: _w, ...l }) => l);
}

/** Stock and monthly sales per product from Sven's stock table (when there was no spreadsheet). */
export function stockFrom(md: string): ProductRow[] {
  const t = mdTable(md);
  if (!t) return [];
  const col = (re: RegExp) => t.columns.findIndex((c) => re.test(c));
  const n = col(/^(product|item|name)/i), st = col(/^(current )?stock\b|on hand/i), so = col(/sold|sales/i);
  if (st < 0 && so < 0) return [];
  return t.rows.map((r) => ({ name: r[n < 0 ? 0 : n] ?? "", price: null, cost: null, stock: st < 0 ? null : cellNumber(r[st]), sold: so < 0 ? null : cellNumber(r[so]) })).filter((x) => x.name);
}

/** A calendar file (.ics) of all-day reminders, each with an alert at 9:00 that morning. */
export function icsCalendar(events: { date: string; title: string; description?: string; uid: string }[], stamp = new Date()): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const fold = (l: string) => {
    const out: string[] = [];
    for (let i = 0; i < l.length; i += i ? 73 : 74) out.push((i ? " " : "") + l.slice(i, i + (i ? 73 : 74)));
    return out.join("\r\n");
  };
  const ymd = (d: string) => d.replace(/-/g, "");
  const next = (d: string) => isoDay(new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000));
  const ts = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AgentFloor//Commerce Desk//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid.replace(/[^\w.@-]/g, "")}@agentfloor.works`,
      `DTSTAMP:${ts}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(next(e.date))}`,
      `SUMMARY:${esc(e.title)}`,
      ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(e.title)}`,
      "TRIGGER:PT9H",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------------------------------------
// Beatriz's review dashboard: the spread is counted here; the themes and replies come from her.

export const COMMERCE_REVIEW_BATCH = 30;
/** reviews read in one dashboard (four batches) */
export const COMMERCE_REVIEW_MAX = 120;

export function ratingSpread(reviews: ReviewItem[]): { count: number; avg: number | null; buckets: { stars: number; n: number }[] } {
  const r = reviews.map((x) => x.stars).filter((n): n is number => n != null && n >= 0 && n <= 5);
  return {
    count: r.length,
    avg: r.length ? r.reduce((a, b) => a + b, 0) / r.length : null,
    buckets: [5, 4, 3, 2, 1].map((stars) => ({ stars, n: r.filter((x) => Math.min(5, Math.max(1, Math.round(x))) === stars).length })),
  };
}

/** Reviews pasted as text, one per line; a line may start with a rating ("4★", "4/5", "★★★★", "4 stars", "4 -"). */
export function parseReviewsText(text: string): ReviewItem[] {
  const out: ReviewItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    let m = /^([1-5](?:[.,]\d)?)\s*(?:★|stars?\b|\/\s*5)\s*[-–—:|)]?\s*(.*)$/i.exec(l);
    if (!m) m = /^([1-5])\s*[-–—:|)]\s+(.*)$/.exec(l);
    const stars = /^(★+)☆*\s*[-–—:|]?\s*(.*)$/.exec(l);
    if (m) out.push({ stars: Number(m[1].replace(",", ".")), text: m[2].trim().slice(0, 600) });
    else if (stars) out.push({ stars: stars[1].length, text: stars[2].trim().slice(0, 600) });
    else out.push({ stars: null, text: l.slice(0, 600) });
  }
  return out.filter((x) => x.text.length > 2 || x.stars != null).slice(0, COMMERCE_LIMITS.reviews);
}

// ---------------------------------------------------------------------------------------------
// This week vs last week: two product sheets, compared by code.

export interface WeekLine {
  name: string;
  soldBefore: number | null;
  soldNow: number | null;
  stockBefore: number | null;
  stockNow: number | null;
  priceBefore: number | null;
  priceNow: number | null;
  status: "both" | "new" | "gone";
}

export function weekCompare(before: ProductRow[], now: ProductRow[]): { lines: WeekLine[]; markdown: string } {
  const lines: WeekLine[] = [];
  const used = new Set<ProductRow>();
  for (const p of now) {
    const b = matchName(p.name, before.filter((x) => !used.has(x)), (x) => x.name);
    if (b) used.add(b);
    lines.push({ name: p.name, soldBefore: b?.sold ?? null, soldNow: p.sold, stockBefore: b?.stock ?? null, stockNow: p.stock, priceBefore: b?.price ?? null, priceNow: p.price, status: b ? "both" : "new" });
  }
  for (const b of before) if (!used.has(b)) lines.push({ name: b.name, soldBefore: b.sold, soldNow: null, stockBefore: b.stock, stockNow: null, priceBefore: b.price, priceNow: null, status: "gone" });
  const f = (n: number | null, d = 0) => (n == null ? "" : fmt(n, d));
  const change = (a: number | null, b: number | null) => (a == null || b == null ? "" : a === 0 ? (b === 0 ? "0%" : "new") : `${b >= a ? "+" : ""}${fmt(((b - a) / a) * 100, 0)}%`);
  const md = [
    "| Product | Sold before | Sold now | Change | Stock before | Stock now | Price before | Price now |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...lines.slice(0, 60).map((l) => `| ${l.name.slice(0, 60)}${l.status === "new" ? " (new)" : l.status === "gone" ? " (not in the new sheet)" : ""} | ${f(l.soldBefore)} | ${f(l.soldNow)} | ${change(l.soldBefore, l.soldNow)} | ${f(l.stockBefore)} | ${f(l.stockNow)} | ${f(l.priceBefore, 2)} | ${f(l.priceNow, 2)} |`),
  ];
  const sum = (k: "soldBefore" | "soldNow") => lines.reduce((a, l) => a + (l[k] ?? 0), 0);
  const notes: string[] = [];
  if (lines.some((l) => l.soldBefore != null) && lines.some((l) => l.soldNow != null)) notes.push(`Total sold: ${fmt(sum("soldBefore"))} before, ${fmt(sum("soldNow"))} now (${change(sum("soldBefore"), sum("soldNow")) || "no change"}).`);
  const moved = lines.filter((l) => l.status === "both" && l.soldBefore != null && l.soldNow != null).sort((a, b) => (b.soldNow! - b.soldBefore!) - (a.soldNow! - a.soldBefore!));
  if (moved.length && moved[0].soldNow! > moved[0].soldBefore!) notes.push(`Biggest rise: ${moved[0].name} (${fmt(moved[0].soldBefore!)} → ${fmt(moved[0].soldNow!)}).`);
  const last = moved[moved.length - 1];
  if (last && last.soldNow! < last.soldBefore!) notes.push(`Biggest fall: ${last.name} (${fmt(last.soldBefore!)} → ${fmt(last.soldNow!)}).`);
  const priced = lines.filter((l) => l.priceBefore != null && l.priceNow != null && Math.abs(l.priceNow - l.priceBefore) > 0.004);
  if (priced.length) notes.push(`Price changed: ${priced.slice(0, 8).map((l) => `${l.name} ${fmt(l.priceBefore!, 2)} → ${fmt(l.priceNow!, 2)}`).join("; ")}.`);
  const nw = lines.filter((l) => l.status === "new"), gone = lines.filter((l) => l.status === "gone");
  if (nw.length) notes.push(`New this time: ${nw.slice(0, 8).map((l) => l.name).join(", ")}.`);
  if (gone.length) notes.push(`Not in the new sheet: ${gone.slice(0, 8).map((l) => l.name).join(", ")}.`);
  return { lines, markdown: `${md.join("\n")}${notes.length ? `\n\n${notes.map((n) => `- ${n}`).join("\n")}` : ""}` };
}

// ---------------------------------------------------------------------------------------------
// Requests for the desk's new jobs.

export const COMMERCE_LANGUAGES = ["English", "Spanish", "German", "French", "Italian", "Portuguese", "Dutch", "Polish", "Swedish", "Turkish", "Arabic", "Japanese", "Korean", "Chinese (Simplified)"] as const;
export type CommerceLanguage = (typeof COMMERCE_LANGUAGES)[number];

const tokenField = z.string().min(10).max(300);

/** Elif answers one buyer message (one of today's chats). */
export const commerceReplySchema = z.object({
  visitorId: visitorIdSchema,
  message: z.string().trim().min(3).max(3000),
  shop: z.string().max(200).default(""),
  /** Elif's replies, the returns policy and FAQ, and the listings, from the kit */
  policies: z.string().max(14_000).default(""),
});
export interface CommerceReplyRes {
  reply: string;
  /** what the shop should check or fill in before sending */
  check: string[];
  mode: import("./api").AiMode;
  quota?: import("./api").QuotaInfo;
}

export const commerceReviewsSchema = z.object({
  token: tokenField,
  shop: z.string().max(200).default(""),
  /** the themes from the first batch; without them Beatriz picks the themes from `sample` */
  themes: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  sample: z.array(z.string().max(220)).max(COMMERCE_REVIEW_MAX).optional(),
  reviews: z.array(z.object({ stars: z.number().min(0).max(5).nullable(), text: z.string().max(600) })).min(1).max(COMMERCE_REVIEW_BATCH),
});
export interface CommerceReviewsRes {
  themes: { name: string; tone: "good" | "bad" | "mixed" }[];
  /** one per review sent, in order: the themes it touches (indexes into themes) and a reply */
  items: { themes: number[]; reply: string }[];
  mode: import("./api").AiMode;
}

export const commerceTranslateSchema = z.object({
  token: tokenField,
  language: z.enum(COMMERCE_LANGUAGES),
  shop: z.string().max(200).default(""),
  listing: z.string().min(20).max(COMMERCE_LIMITS.maxSection),
});

export const commerceRedoSchema = z.object({
  token: tokenField,
  role: z.enum(COMMERCE_ROLES),
  task: z.string().trim().min(3).max(4000),
  facts: z.string().max(COMMERCE_LIMITS.maxFacts).optional(),
  brief: z.string().max(COMMERCE_LIMITS.maxBrief).default(""),
  current: z.string().min(1).max(COMMERCE_LIMITS.maxSection),
  change: z.string().trim().min(3).max(1500),
});

export const commerceCompareSchema = z.object({
  token: tokenField,
  shop: z.string().max(200).default(""),
  /** the comparison table and notes, worked out by code */
  figures: z.string().min(10).max(COMMERCE_LIMITS.maxFacts),
  /** the store kit (plan, prices, stock) for context */
  brief: z.string().max(20_000).default(""),
});
