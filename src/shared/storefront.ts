// Commerce Desk level 2, "from a store kit to a store that sells": the parts worked out by code. Real
// pre-orders on a published page (settings, what a buyer sends, the totals and the CSV), the Google
// Merchant Center and Meta catalog feed with each platform's rules checked here, Elif's email flow
// (timing and checks), and the 90-day forecast (three paces, restock cash and when, margin).
import { z } from "zod";

/** The shop's name from the way it was described ("Tidewell, a small studio selling…" → "Tidewell"). */
export function shortShop(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  const head = t.split(/\s*[,:;(|—–]\s*|\s+-\s+|\s+(?:is|sells|selling|makes|making|offers)\s+/i)[0].trim().replace(/[.!]+$/, "");
  return (head.length >= 2 ? head : t).slice(0, 40).trim();
}

// ---- pre-orders ------------------------------------------------------------------------------------------

export const PREORDER = { items: 8, variants: 12, maxQty: 10 } as const;

/**
 * Where a "Pay now" button may go: the payment pages of well-known checkout services, over https. We
 * never take the money ourselves; the buyer pays the shop on its own checkout.
 */
const PAY_HOSTS: (string | RegExp)[] = [
  "buy.stripe.com",
  "checkout.stripe.com",
  "donate.stripe.com",
  "gumroad.com",
  /^[a-z0-9-]+\.gumroad\.com$/,
  /^[a-z0-9-]+\.myshopify\.com$/,
  "shop.app",
  "paypal.me",
  "www.paypal.me",
  "www.paypal.com",
  "paypal.com",
  /^[a-z0-9-]+\.lemonsqueezy\.com$/,
  "ko-fi.com",
  "square.link",
  "checkout.square.site",
  /^[a-z0-9-]+\.square\.site$/,
  "buy.paddle.com",
  "pay.paddle.io",
  /^[a-z0-9-]+\.etsy\.com$/,
  "www.etsy.com",
  "etsy.com",
  "payhip.com",
  "www.payhip.com",
];

/** True for an https link to a checkout service we allow on a pre-order button. */
export function payLinkOk(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const h = u.hostname.toLowerCase();
  return PAY_HOSTS.some((p) => (typeof p === "string" ? p === h : p.test(h)));
}
export const PAY_SERVICES = "Stripe Payment Links, Gumroad, Shopify, PayPal, Lemon Squeezy, Ko-fi, Square, Paddle, Etsy or Payhip";

const payField = z
  .string()
  .trim()
  .max(500)
  .refine((s) => !s || payLinkOk(s), { message: `The payment link has to be an https link to ${PAY_SERVICES}.` })
  .default("");

export const preorderItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  price: z.number().min(0).max(1_000_000).nullable().default(null),
  variants: z.array(z.string().trim().min(1).max(40)).max(PREORDER.variants).default([]),
  pay: payField,
});
export type PreorderItem = z.infer<typeof preorderItemSchema>;

export const preorderConfigSchema = z.object({
  items: z.array(preorderItemSchema).min(1).max(PREORDER.items),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).default("USD"),
  /** "Ships in March" */
  ships: z.string().trim().max(60).default(""),
});
export type PreorderConfig = z.infer<typeof preorderConfigSchema>;

/** What the frame sends when a buyer pre-orders (after the clear yes in our panel). */
export const preorderJoinSchema = z.object({
  email: z.string().trim().max(254).email(),
  consent: z.literal(true),
  name: z.string().trim().max(80).default(""),
  item: z.string().trim().min(1).max(80),
  variant: z.string().trim().max(40).default(""),
  qty: z.number().int().min(1).max(PREORDER.maxQty),
});

export interface PreorderRow {
  email: string;
  at: number;
  name?: string | null;
  item?: string | null;
  variant?: string | null;
  qty?: number | null;
}

export interface PreorderTotal {
  item: string;
  variant: string;
  orders: number;
  units: number;
  price: number | null;
  value: number | null;
}

/** Orders, units and value per product and variant, counted from the rows (the price from the settings). */
export function preorderTotals(rows: PreorderRow[], items: PreorderItem[]): { lines: PreorderTotal[]; orders: number; units: number; value: number | null } {
  const map = new Map<string, PreorderTotal>();
  for (const r of rows) {
    if (!r.item) continue;
    const key = `${r.item}\u0000${r.variant ?? ""}`;
    const price = items.find((i) => i.name === r.item)?.price ?? null;
    const t = map.get(key) ?? { item: r.item, variant: r.variant ?? "", orders: 0, units: 0, price, value: price == null ? null : 0 };
    t.orders += 1;
    t.units += r.qty ?? 1;
    if (t.value != null && price != null) t.value = Math.round((t.value + price * (r.qty ?? 1)) * 100) / 100;
    map.set(key, t);
  }
  const lines = [...map.values()].sort((a, b) => b.units - a.units || a.item.localeCompare(b.item));
  const value = lines.some((l) => l.value == null) ? null : Math.round(lines.reduce((s, l) => s + (l.value ?? 0), 0) * 100) / 100;
  return { lines, orders: lines.reduce((s, l) => s + l.orders, 0), units: lines.reduce((s, l) => s + l.units, 0), value };
}

const q = (s: string) => (/[",\n\r]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s);

/** The pre-orders as a CSV (one row per buyer) for your email tool or spreadsheet. */
export function preorderCsv(rows: PreorderRow[], items: PreorderItem[], currency = "USD"): string {
  const head = ["Email", "Name", "Product", "Variant", "Qty", `Unit price (${currency})`, `Value (${currency})`, "Pre-ordered (UTC)", "Consent"];
  const body = rows.map((r) => {
    const price = items.find((i) => i.name === r.item)?.price ?? null;
    const qty = r.qty ?? 1;
    return [
      r.email,
      r.name ?? "",
      r.item ?? "",
      r.variant ?? "",
      String(qty),
      price == null ? "" : price.toFixed(2),
      price == null ? "" : (price * qty).toFixed(2),
      new Date(r.at * 1000).toISOString().slice(0, 16).replace("T", " "),
      "Pre-ordered and asked to be emailed about it",
    ]
      .map(q)
      .join(",");
  });
  return [head.join(","), ...body].join("\n") + "\n";
}

// ---- the product feed: Google Merchant Center and Meta catalog ----------------------------------------------

export type Availability = "in_stock" | "out_of_stock" | "preorder" | "backorder";
export type Condition = "new" | "refurbished" | "used";

export interface FeedItem {
  id: string;
  title: string;
  description: string;
  link: string;
  image: string;
  price: number | null;
  currency: string;
  availability: Availability;
  /** YYYY-MM-DD, for a pre-order or back-order */
  availabilityDate: string;
  brand: string;
  gtin: string;
  mpn: string;
  condition: Condition;
}

export const FEED_LIMITS = {
  google: { id: 50, title: 150, description: 5000 },
  meta: { id: 100, title: 200, description: 9999 },
} as const;
export type FeedPlatform = keyof typeof FEED_LIMITS;

export interface FeedIssue {
  field: string;
  level: "error" | "warn";
  text: string;
}

/** A real GTIN (UPC-A 12, EAN-13, GTIN-8 or GTIN-14): the right length and the check digit adds up. */
export function gtinValid(raw: string): boolean {
  const s = raw.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(s) || ![8, 12, 13, 14].includes(s.length)) return false;
  if (/^0+$/.test(s)) return false;
  const d = [...s].map(Number);
  const check = d.pop()!;
  let sum = 0;
  d.reverse().forEach((n, i) => (sum += n * (i % 2 === 0 ? 3 : 1)));
  return (10 - (sum % 10)) % 10 === check;
}

const PROMO = /\b(free (shipping|delivery)|sale|discount|\d+\s?% off|best price|cheapest|buy now|limited time|hot deal|clearance|bestseller|best seller|order now|shop now)\b/i;
const placeholder = (s: string) => /\[[^\]]*\]/.test(s);
const httpsUrl = (s: string) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !!u.hostname.includes(".");
  } catch {
    return false;
  }
};
const upperShare = (s: string) => {
  const letters = s.replace(/[^A-Za-z]/g, "");
  return letters.length < 8 ? 0 : letters.replace(/[^A-Z]/g, "").length / letters.length;
};

/** Each platform's rules for one product: missing fields, lengths, links, identifiers, promo words. */
export function checkFeedItem(it: FeedItem, platform: FeedPlatform, today = new Date()): FeedIssue[] {
  const L = FEED_LIMITS[platform];
  const out: FeedIssue[] = [];
  const err = (field: string, text: string) => out.push({ field, level: "error", text });
  const warn = (field: string, text: string) => out.push({ field, level: "warn", text });
  if (!it.id.trim()) err("id", "Needs an id (your SKU).");
  else if (it.id.length > L.id) err("id", `The id is ${it.id.length} characters; the most is ${L.id}.`);
  if (!it.title.trim()) err("title", "Needs a title.");
  else {
    if (it.title.length > L.title) err("title", `The title is ${it.title.length} characters; the most is ${L.title}.`);
    if (placeholder(it.title)) err("title", "The title still has a [placeholder].");
    if (upperShare(it.title) > 0.6) warn("title", "Mostly capital letters: both platforms ask for normal capitals.");
    if (PROMO.test(it.title)) warn("title", "Promo words (sale, free shipping, % off) don't belong in a feed title: put offers in a promotion instead.");
    if (/!/.test(it.title)) warn("title", "No exclamation marks in a feed title.");
  }
  if (!it.description.trim()) err("description", "Needs a description.");
  else {
    if (it.description.length > L.description) err("description", `The description is ${it.description.length} characters; the most is ${L.description}.`);
    if (placeholder(it.description)) err("description", "The description still has a [placeholder].");
    if (/https?:\/\//i.test(it.description)) warn("description", "No links in the description.");
    if (PROMO.test(it.description)) warn("description", "Promo words in the description (sale, free shipping, % off): keep it about the product.");
  }
  if (!it.link.trim()) err("link", "Needs the product's page on your shop.");
  else if (!httpsUrl(it.link)) err("link", "The product page has to be a full https:// link.");
  if (!it.image.trim()) err("image_link", "Needs a link to the product photo.");
  else if (!httpsUrl(it.image)) err("image_link", "The photo has to be a full https:// link to the image file.");
  else if (!/\.(jpe?g|png|webp|gif)(\?|$)/i.test(it.image) && !/cdn\.shopify\.com|images?\./i.test(it.image)) warn("image_link", "That doesn't look like an image file (.jpg, .png, .webp). Use the photo's own link, not the page.");
  if (it.price == null || !(it.price > 0)) err("price", "Needs a price.");
  if (!/^[A-Z]{3}$/.test(it.currency)) err("price", "The currency has to be a 3-letter code (USD, EUR, GBP).");
  if (!it.brand.trim()) err("brand", platform === "google" ? "Needs a brand (your shop's name if it's your own product)." : "Meta needs a brand.");
  const gtin = it.gtin.replace(/[\s-]/g, "");
  if (gtin && !gtinValid(gtin)) err("gtin", "That GTIN isn't valid (wrong length or check digit). Leave it empty if the product has none.");
  if (platform === "google" && !gtin && !it.mpn.trim()) warn("gtin", "No GTIN or MPN: the feed says identifier_exists = no. That's right for your own handmade or custom products; if the product has a barcode, add it.");
  if (it.availability === "preorder" || it.availability === "backorder") {
    if (platform === "google") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(it.availabilityDate)) err("availability_date", "A pre-order or back-order needs the date it ships (Google can turn the product down without it).");
      else {
        const days = (Date.parse(`${it.availabilityDate}T00:00:00Z`) - today.getTime()) / 86_400_000;
        if (days < -1) err("availability_date", "The ship date is in the past.");
        else if (days > 366) warn("availability_date", "Google asks for a date within a year.");
      }
    } else warn("availability", "Meta has no pre-order status: the catalog says out of stock, so the product shows as sold out and isn't in ads until it's in stock.");
  }
  return out;
}

const trimTo = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(n * 0.6)))}…`.slice(0, n);
};

/** The safe fixes: whitespace, and titles and descriptions cut at a word to the platform's limit. */
export function tidyFeedItem(it: FeedItem, platform: FeedPlatform): FeedItem {
  const L = FEED_LIMITS[platform];
  return { ...it, id: it.id.trim().slice(0, L.id), title: trimTo(it.title.replace(/!+/g, ""), L.title), description: trimTo(it.description, L.description), gtin: gtinValid(it.gtin) ? it.gtin.replace(/[\s-]/g, "") : "", link: it.link.trim(), image: it.image.trim(), brand: it.brand.trim(), mpn: it.mpn.trim() };
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const priceText = (p: number | null, cur: string) => (p == null ? "" : `${p.toFixed(2)} ${cur}`);

/** Google Merchant Center's RSS 2.0 feed (the g: namespace), ready to upload or fetch on a schedule. */
export function googleFeedXml(items: FeedItem[], shop: { title: string; link: string; description?: string }): string {
  const one = (raw: FeedItem) => {
    const it = tidyFeedItem(raw, "google");
    const f: [string, string][] = [
      ["g:id", it.id],
      ["g:title", it.title],
      ["g:description", it.description],
      ["g:link", it.link],
      ["g:image_link", it.image],
      ["g:availability", it.availability],
    ];
    if ((it.availability === "preorder" || it.availability === "backorder") && it.availabilityDate) f.push(["g:availability_date", `${it.availabilityDate}T00:00:00Z`]);
    f.push(["g:price", priceText(it.price, it.currency)], ["g:brand", it.brand], ["g:condition", it.condition]);
    if (it.gtin) f.push(["g:gtin", it.gtin]);
    if (it.mpn) f.push(["g:mpn", it.mpn]);
    if (!it.gtin && !it.mpn) f.push(["g:identifier_exists", "no"]);
    return `<item>\n${f.filter(([, v]) => v).map(([k, v]) => `  <${k}>${xml(v)}</${k}>`).join("\n")}\n</item>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${xml(shop.title)}</title>
<link>${xml(shop.link)}</link>
<description>${xml(shop.description ?? `Products from ${shop.title}`)}</description>
${items.map(one).join("\n")}
</channel>
</rss>
`;
}

const META_AVAIL: Record<Availability, string> = { in_stock: "in stock", out_of_stock: "out of stock", preorder: "out of stock", backorder: "out of stock" };

/** Meta's catalog CSV (Commerce Manager → Catalog → Data sources → Data feed). */
export function metaFeedCsv(items: FeedItem[]): string {
  const head = ["id", "title", "description", "availability", "condition", "price", "link", "image_link", "brand", "gtin", "mpn"];
  const rows = items.map((raw) => {
    const it = tidyFeedItem(raw, "meta");
    return [it.id, it.title, it.description, META_AVAIL[it.availability], it.condition, priceText(it.price, it.currency), it.link, it.image, it.brand, it.gtin, it.mpn].map(q).join(",");
  });
  return [head.join(","), ...rows].join("\n") + "\n";
}

// ---- Elif's email flow ---------------------------------------------------------------------------------------

export const FLOW_KEYS = ["welcome", "cart", "thanks", "winback"] as const;
export type FlowKey = (typeof FLOW_KEYS)[number];

/** The four emails, what starts each one and how long after it they go (hours, editable in the office). */
export const FLOW: { key: FlowKey; label: string; trigger: string; wait: number; note: string }[] = [
  { key: "welcome", label: "Welcome", trigger: "Someone signs up or pre-orders", wait: 0, note: "Sent right away" },
  { key: "cart", label: "Left in the cart", trigger: "A cart is left without checking out", wait: 4, note: "Hours after the cart was left" },
  { key: "thanks", label: "Thank you + review ask", trigger: "An order is delivered", wait: 120, note: "Hours after delivery (5 days)" },
  { key: "winback", label: "Come back", trigger: "No order since the last one", wait: 1440, note: "Hours after the last order (60 days)" },
];

export const FLOW_LIMITS = { subject: 50, preview: 90, body: 1600 } as const;

export interface FlowEmail {
  key: FlowKey;
  subject: string;
  preview: string;
  /** paragraphs separated by blank lines; may contain **bold** and [placeholders] */
  body: string;
  cta: string;
}

export const commerceEmailsSchema = z.object({
  token: z.string().min(10).max(300),
  shop: z.string().max(200).default(""),
  /** the listings, prices and Elif's replies, from the kit */
  brief: z.string().max(20_000).default(""),
  /** the only offer the come-back email may use, as the visitor typed it ("10% off with COMEBACK10"); "" = none */
  offer: z.string().trim().max(160).default(""),
  /** "Free shipping from $40", from Arjun's section */
  shipping: z.string().trim().max(120).default(""),
  /** emails to write again (all four when empty) */
  only: z.array(z.enum(FLOW_KEYS)).max(4).default([]),
});
export interface CommerceEmailsRes {
  emails: FlowEmail[];
  mode: import("./api").AiMode;
}

const SPAMMY = /\b(act now|100% free|risk[- ]free|guaranteed?|winner|congratulations|cash bonus|no obligation|click here|urgent|once in a lifetime|best price ever|buy now)\b|\${2,}|!{2,}/i;
const URGENCY = /\b(only \d+ left|last chance|ends (tonight|today|soon)|hurry|before (it'?s|they'?re) gone|selling fast)\b/i;
const INCENTIVE = /\b(discount|coupon|code|% off|free gift|gift card|reward|points|entry|enter to win)\b/i;

/** The code checks on one email: lengths, spam-filter words, fake urgency, and no reward for a review. */
export function checkFlowEmail(e: FlowEmail, offer = ""): FeedIssue[] {
  const out: FeedIssue[] = [];
  if (!e.subject.trim()) out.push({ field: "subject", level: "error", text: "No subject line." });
  else if (e.subject.length > FLOW_LIMITS.subject) out.push({ field: "subject", level: "warn", text: `The subject is ${e.subject.length} characters: phones cut it after about ${FLOW_LIMITS.subject}.` });
  if (e.preview.length > FLOW_LIMITS.preview) out.push({ field: "preview", level: "warn", text: `The preview text is ${e.preview.length} characters: inboxes show about ${FLOW_LIMITS.preview}.` });
  if (!e.preview.trim()) out.push({ field: "preview", level: "warn", text: "No preview text: the inbox shows the first words of the email instead." });
  const all = `${e.subject} ${e.preview} ${e.body} ${e.cta}`;
  if (SPAMMY.test(all)) out.push({ field: "body", level: "warn", text: `Words spam filters dislike: “${SPAMMY.exec(all)![0]}”.` });
  if (upperShare(e.subject) > 0.6) out.push({ field: "subject", level: "warn", text: "A subject in capitals looks like spam." });
  if (URGENCY.test(all)) out.push({ field: "body", level: "warn", text: `“${URGENCY.exec(all)![0]}” is urgency: only keep it if it's true (a real end date, a real stock count).` });
  if (e.key === "thanks" && INCENTIVE.test(`${e.body} ${e.cta}`)) out.push({ field: "body", level: "error", text: "The review ask mentions a reward or code: a reward for a review breaks marketplace rules and consumer law in many places." });
  if (e.key !== "thanks" && !offer && /\b\d+\s?% off\b|\bcode [A-Z0-9]{3,}\b/i.test(all)) out.push({ field: "body", level: "error", text: "This email has an offer you didn't give. Remove it, or type the offer in and write it again." });
  if (e.body.length > FLOW_LIMITS.body) out.push({ field: "body", level: "warn", text: `${e.body.length} characters: flow emails work best short.` });
  return out;
}

/** The flow's timing as JSON, to set up the four automations in Shopify Email, Klaviyo, Mailchimp or another tool. */
export function flowJson(shop: string, emails: FlowEmail[], waits: Partial<Record<FlowKey, number>>): string {
  return JSON.stringify(
    {
      shop,
      note: "Set each email up as an automation in your email tool: the trigger, then wait the hours given, then send. Replace [placeholders] and the unsubscribe link with your tool's own before you turn it on.",
      emails: FLOW.map((f, i) => {
        const e = emails.find((x) => x.key === f.key);
        const hours = waits[f.key] ?? f.wait;
        return { order: i + 1, key: f.key, name: f.label, trigger: f.trigger, waitHours: hours, wait: hours ? `PT${hours}H` : "PT0H", subject: e?.subject ?? "", preview: e?.preview ?? "", files: { html: `${i + 1}-${f.key}.html`, text: `${i + 1}-${f.key}.txt` } };
      }),
    },
    null,
    2,
  );
}

/** "4 hours", "5 days", "right away" */
export function waitText(hours: number): string {
  if (!hours) return "right away";
  if (hours % 24 === 0) return `${hours / 24} day${hours === 24 ? "" : "s"}`;
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

// ---- the 90-day forecast -------------------------------------------------------------------------------------

export interface ForecastSettings {
  /** days from ordering to having the stock */
  leadDays: number;
  /** extra days of stock kept in case */
  safetyDays: number;
  /** days of sales each order covers */
  coverDays: number;
  /** the slow and fast paces, as a share of today's pace (0.7 and 1.4) */
  slow: number;
  fast: number;
}
export const FORECAST_DEFAULTS: ForecastSettings = { leadDays: 21, safetyDays: 7, coverDays: 45, slow: 0.7, fast: 1.4 };
export const FORECAST_DAYS = 90;

export interface ForecastOrder {
  name: string;
  day: number;
  date: string;
  qty: number;
  cash: number | null;
  arrives: string;
}
export interface ForecastProduct {
  name: string;
  price: number | null;
  cost: number | null;
  perDay: number;
  startStock: number;
  units: number;
  revenue: number | null;
  profit: number | null;
  /** sales missed while it was out of stock */
  lost: number;
  /** the first day it ran out, or null */
  outDay: number | null;
  endStock: number;
  orders: ForecastOrder[];
}
export interface ForecastScenario {
  key: "slow" | "base" | "fast";
  label: string;
  k: number;
  products: ForecastProduct[];
  units: number;
  revenue: number;
  profit: number;
  /** gross margin on what's sold: profit ÷ revenue */
  margin: number | null;
  restockCash: number;
  lost: number;
  /** per 30-day month: revenue in, restock cash out */
  months: { revenue: number; restock: number; profit: number }[];
  /** per day, cumulative: revenue in minus restock cash out */
  cash: number[];
  /** the lowest point of that line below today's cash (0), and its day; day -1 when it never goes below */
  low: { day: number; value: number };
  /** products with no price or cost: left out of the money figures */
  missing: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Ninety days, day by day, for each product at three paces (slow, today's, fast): sales from the stock on
 * hand, a reorder when stock on hand plus on order falls to the reorder point (daily sales × (lead +
 * safety days)), paid for the day it's ordered and on the shelf lead days later, and sales missed while
 * it's out. Revenue, gross profit and margin from the price and cost; nothing else (fees, shipping, ads).
 */
export function forecast90(items: { name: string; price: number | null; cost: number | null; stock: number | null; sold: number | null }[], s: ForecastSettings, today = new Date()): ForecastScenario[] {
  const day0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const iso = (d: number) => new Date(day0 + d * 86_400_000).toISOString().slice(0, 10);
  const usable = items.filter((p) => p.sold != null && p.sold > 0 && p.stock != null && p.stock >= 0);
  const paces: [ForecastScenario["key"], string, number][] = [
    ["slow", `Slow (${Math.round(s.slow * 100)}% of today's pace)`, s.slow],
    ["base", "Today's pace", 1],
    ["fast", `Fast (${Math.round(s.fast * 100)}% of today's pace)`, s.fast],
  ];
  const lead = Math.max(1, Math.round(s.leadDays));
  return paces.map(([key, label, k]) => {
    const cash = new Array<number>(FORECAST_DAYS).fill(0);
    const months = [0, 1, 2].map(() => ({ revenue: 0, restock: 0, profit: 0 }));
    const products = usable.map((p): ForecastProduct => {
      const perDay = (p.sold! / 30) * k;
      const point = perDay * (lead + s.safetyDays);
      let stock = p.stock!;
      const incoming: { day: number; qty: number }[] = [];
      const orders: ForecastOrder[] = [];
      let units = 0, lost = 0;
      let outDay: number | null = null;
      for (let d = 0; d < FORECAST_DAYS; d++) {
        for (const o of incoming.filter((x) => x.day === d)) stock += o.qty;
        // one order at a time: the next is placed once the last one is on the shelf
        if (stock <= point && !incoming.some((x) => x.day > d)) {
          const qty = Math.max(1, Math.ceil(perDay * s.coverDays));
          incoming.push({ day: d + lead, qty });
          const paid = p.cost == null ? null : r2(qty * p.cost);
          orders.push({ name: p.name, day: d, date: iso(d), qty, cash: paid, arrives: iso(d + lead) });
          if (paid != null) {
            months[Math.min(2, Math.floor(d / 30))].restock += paid;
            cash[d] -= paid;
          }
        }
        const sell = Math.min(stock, perDay);
        stock -= sell;
        units += sell;
        if (sell < perDay - 1e-9) {
          lost += perDay - sell;
          if (outDay === null) outDay = d;
        }
        if (p.price != null) {
          months[Math.min(2, Math.floor(d / 30))].revenue += sell * p.price;
          cash[d] += sell * p.price;
          if (p.cost != null) months[Math.min(2, Math.floor(d / 30))].profit += sell * (p.price - p.cost);
        }
      }
      return {
        name: p.name,
        price: p.price,
        cost: p.cost,
        perDay: r2(perDay),
        startStock: p.stock!,
        units: Math.round(units),
        revenue: p.price == null ? null : r2(units * p.price),
        profit: p.price == null || p.cost == null ? null : r2(units * (p.price - p.cost)),
        lost: Math.round(lost),
        outDay,
        endStock: Math.round(stock),
        orders,
      };
    });
    for (let d = 1; d < FORECAST_DAYS; d++) cash[d] += cash[d - 1];
    let low = { day: -1, value: 0 };
    cash.forEach((v, d) => v < low.value && (low = { day: d, value: v }));
    const revenue = r2(products.reduce((a, p) => a + (p.revenue ?? 0), 0));
    const profit = r2(products.reduce((a, p) => a + (p.profit ?? 0), 0));
    const priced = products.filter((p) => p.revenue != null && p.profit != null).reduce((a, p) => a + p.revenue!, 0);
    return {
      key,
      label,
      k,
      products,
      units: products.reduce((a, p) => a + p.units, 0),
      revenue,
      profit,
      margin: priced > 0 ? profit / priced : null,
      restockCash: r2(products.reduce((a, p) => a + p.orders.reduce((b, o) => b + (o.cash ?? 0), 0), 0)),
      lost: products.reduce((a, p) => a + p.lost, 0),
      months: months.map((m) => ({ revenue: r2(m.revenue), restock: r2(m.restock), profit: r2(m.profit) })),
      cash: cash.map(r2),
      low: { day: low.day, value: r2(low.value) },
      missing: products.filter((p) => p.price == null || p.cost == null).map((p) => p.name),
    };
  });
}

const money = (n: number | null, cur = "$") => (n == null ? "–" : `${n < 0 ? "−" : ""}${cur}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`);

/** The forecast as Markdown tables (for Owen, and for the report). */
export function forecastMarkdown(sc: ForecastScenario[], s: ForecastSettings, cur = "$"): string {
  const lines = [
    `Settings: supplier lead time ${s.leadDays} days, safety stock ${s.safetyDays} days, each order covers ${s.coverDays} days of sales. Paces: slow = ${Math.round(s.slow * 100)}%, fast = ${Math.round(s.fast * 100)}% of today's monthly sales. Restock is paid the day it's ordered. Revenue and gross profit only: no fees, shipping, ads or other costs. The lowest point is the most the cash goes below what you have today, from sales in minus restocking out.`,
    "",
    "| Scenario | Units sold | Revenue | Gross profit | Margin | Restock cash | Lowest point vs today's cash | Sales missed (out of stock) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...sc.map((x) => `| ${x.label} | ${x.units.toLocaleString("en-US")} | ${money(x.revenue, cur)} | ${money(x.profit, cur)} | ${x.margin == null ? "–" : `${(x.margin * 100).toFixed(1)}%`} | ${money(x.restockCash, cur)} | ${x.low.day < 0 ? "never below today's cash" : `${money(x.low.value, cur)} on day ${x.low.day + 1}`} | ${x.lost.toLocaleString("en-US")} units |`),
    "",
    "| Scenario | Month 1 revenue / restock | Month 2 revenue / restock | Month 3 revenue / restock |",
    "| --- | --- | --- | --- |",
    ...sc.map((x) => `| ${x.label} | ${x.months.map((m) => `${money(m.revenue, cur)} / ${money(m.restock, cur)}`).join(" | ")} |`),
  ];
  const base = sc.find((x) => x.key === "base");
  const orders = base ? base.products.flatMap((p) => p.orders).sort((a, b) => a.day - b.day) : [];
  if (orders.length) {
    lines.push("", "Restock orders at today's pace:", "", "| Order by | Product | Qty | Cash | On the shelf |", "| --- | --- | --- | --- | --- |", ...orders.map((o) => `| ${o.date} | ${o.name} | ${o.qty.toLocaleString("en-US")} | ${money(o.cash, cur)} | ${o.arrives} |`));
  }
  const outs = base?.products.filter((p) => p.outDay != null) ?? [];
  if (outs.length) lines.push("", `Runs out at today's pace: ${outs.map((p) => `${p.name} on day ${p.outDay! + 1} (${p.lost} sales missed)`).join("; ")}.`);
  if (base?.missing.length) lines.push("", `No price or cost for ${base.missing.join(", ")}: left out of the money figures.`);
  return lines.join("\n");
}

export const commerceForecastSchema = z.object({
  token: z.string().min(10).max(300),
  shop: z.string().max(200).default(""),
  figures: z.string().min(10).max(12_000),
  brief: z.string().max(20_000).default(""),
});
