// Floors 1 and 2 pass work up to floors 4 and 5: your shop's order export goes to Data Desk as one clean row per item
// sold, with the cost from Commerce Desk's product sheet (Owen → Dorian), a launch day becomes an event at Events Desk
// (Marcus → Sloane), Creative Studio's idea and script become a short trailer at Podcast Studio, its cover in the
// look of the lead thumbnail (Dante → Quinn), and what an app collects, read from its code, becomes a privacy policy
// and terms at Legal Desk (Clara → Lorenzo). Worked out in code, in the browser.
import type { AppFile } from "./app";
import type { ProductRow } from "./commerce";
import { FLOOR5, toCsv } from "./floor5";

export const FLOORSUP = { rows: 20_000, script: 9000, cover: 400, facts: 14, hosts: 8 } as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const norm = (s: unknown) => String(s ?? "").trim();
const lower = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ---- Commerce → Data: the shop's orders, one row per item sold ---------------------------------------------------

type Cell = string | number | boolean | Date | null | undefined;
export interface OrderRow {
  date: string;
  order: string;
  channel: string;
  product: string;
  qty: number;
  revenue: number;
  /** from Commerce Desk's product sheet, when the product is on it */
  cost: number | null;
  email: string;
}
export interface ShopOrders {
  rows: OrderRow[];
  /** the columns found, by what they are */
  found: Partial<Record<OrderCol, string>>;
  /** what the export has no column for */
  missing: OrderCol[];
  orders: number;
  customers: number;
  from: string;
  to: string;
  revenue: number;
  channels: string[];
  /** lines left out: cancelled, refunded or voided orders, and lines with no date or no money */
  skipped: number;
  /** of the lines, how many have a cost from the product sheet */
  costed: number;
  /** the money's symbol, from a currency column or the prices themselves ("" when the export doesn't say) */
  symbol: string;
}
export type OrderCol = "date" | "order" | "email" | "product" | "qty" | "price" | "line" | "total" | "channel" | "status" | "currency";
// The first match wins, so the specific names (Shopify's "Lineitem …", WooCommerce, Etsy) come before the general ones.
const COLS: Record<OrderCol, RegExp[]> = {
  date: [/^(created at|order date|sale date|date created|purchase date|order created( at)?|paid at|date paid|date)$/, /\b(date|created)\b/],
  order: [/^(order( id| number| no\.?| #| name)?|order_id|#)$/, /^name$/, /\border\b.*\b(id|number|no)\b/],
  email: [/^(email|e-mail|customer email|billing email|buyer email|email address)$/, /e-?mail/],
  product: [/^(lineitem name|item name|product name|product|item|title|line item)$/, /\b(product|item)\b(?!.*\b(id|sku|price|qty|quantity|cost|total)\b)/],
  qty: [/^(lineitem quantity|quantity|qty|units|item quantity)$/, /\b(quantity|qty)\b/],
  price: [/^(lineitem price|item price|unit price|price|price per item)$/],
  line: [/^(line total|item total|line subtotal|item subtotal|line item total)$/],
  total: [/^(total|order total|grand total|amount|revenue|sales|net sales|gross sales|order value)$/],
  channel: [/^(source|channel|sales channel|created via|order source|utm source|referring site|marketplace)$/, /\b(channel|source)\b/],
  status: [/^(financial status|order status|status|payment status)$/],
  currency: [/^(currency|currency code|order currency)$/],
};
const SYMBOLS: Record<string, string> = { USD: "$", CAD: "$", AUD: "$", NZD: "$", SGD: "$", EUR: "€", GBP: "£", JPY: "¥" };
const DROP = /cancel|refund|void|fail|declin|chargeback|trash/i;

export function orderColumns(head: string[]): Partial<Record<OrderCol, number>> {
  const h = head.map((x) => lower(norm(x)));
  const out: Partial<Record<OrderCol, number>> = {};
  const used = new Set<number>();
  for (const col of Object.keys(COLS) as OrderCol[])
    for (const re of COLS[col]) {
      const i = h.findIndex((x, k) => x && !used.has(k) && re.test(x));
      if (i >= 0) {
        out[col] = i;
        used.add(i);
        break;
      }
    }
  return out;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** A day from what exports write: 2026-11-03 10:15:00 -0500, 11/03/2026, 3 Nov 2026, Nov 3, 2026, or a Date. */
export function orderDay(v: Cell): string {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  const s = norm(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return day(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/.exec(s);
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    // US exports write month first; a first number over 12 can only be the day
    return +m[1] > 12 ? day(y, +m[2], +m[1]) : day(y, +m[1], +m[2]);
  }
  m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return day(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return day(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return "";
}
function day(y: number, mo: number, d: number): string {
  const s = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isDay(s) && new Date(`${s}T00:00:00Z`).getUTCDate() === d ? s : "";
}
/** "$1,234.50", "1.234,50 €", "(12.00)", 12 → a number (null when there's none). */
export function moneyOf(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = norm(v).replace(/[^\d.,()-]/g, "");
  if (!s || !/\d/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[()-]/g, "");
  // a comma as the decimal mark ("1.234,50" or "12,50")
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = parseFloat(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** A product's cost from the product sheet: the same name, or the one name that contains the other. */
export function costOf(items: ProductRow[], product: string): number | null {
  const p = lower(product);
  if (!p) return null;
  const same = items.find((i) => lower(i.name) === p);
  if (same) return same.cost;
  const near = items.filter((i) => i.name && (p.includes(lower(i.name)) || lower(i.name).includes(p)));
  return near.length === 1 ? near[0].cost : null;
}

/** The export as one row per item sold. Order-level fields (date, email, channel) carry on down an order's lines, the
 *  money is the line's (quantity × price) or else the order's total once, and cancelled or refunded orders are left
 *  out. */
export function shopOrders(raw: Cell[][], o: { items?: ProductRow[] } = {}): ShopOrders | { error: string } {
  // the header: the first of the first ten rows that names a date and something to count
  let hi = -1, cols: Partial<Record<OrderCol, number>> = {};
  for (let i = 0; i < Math.min(10, raw.length); i++) {
    const c = orderColumns((raw[i] ?? []).map((x) => norm(x)));
    if (c.date != null && (c.product != null || c.total != null || c.price != null)) {
      hi = i;
      cols = c;
      break;
    }
  }
  if (hi < 0) return { error: "Owen couldn't find the order date and the products or totals in this file. Export the orders from your shop as a CSV (one row per item sold)." };
  const head = (raw[hi] ?? []).map((x) => norm(x));
  const get = (r: Cell[], c: OrderCol): Cell => (cols[c] == null ? undefined : r[cols[c]!]);
  const items = o.items ?? [];
  const rows: OrderRow[] = [];
  let skipped = 0, n = 0, symbol = "";
  const seenTotal = new Set<string>();
  const byLine = new Map<string, OrderRow>();
  let last = { order: "", date: "", email: "", channel: "", status: "" };
  for (const r of raw.slice(hi + 1)) {
    if (!r || r.every((c) => norm(c) === "")) continue;
    if (rows.length >= FLOORSUP.rows) break;
    n++;
    // no order column: each row is its own order; an empty order cell carries the order above down
    let order = norm(get(r, "order"));
    const same = cols.order != null && (!order || order === last.order);
    if (!order) order = (cols.order != null && last.order) || `#${n}`;
    const carry = same && order === last.order;
    const date = orderDay(get(r, "date")) || (carry ? last.date : "");
    const email = norm(get(r, "email")).toLowerCase() || (carry ? last.email : "");
    const channel = norm(get(r, "channel")) || (carry ? last.channel : "");
    const status = norm(get(r, "status")) || (carry ? last.status : "");
    last = { order, date, email, channel, status };
    if (DROP.test(status)) {
      skipped++;
      continue;
    }
    const qtyRaw = moneyOf(get(r, "qty"));
    const qty = qtyRaw != null && qtyRaw > 0 ? qtyRaw : 1;
    const price = moneyOf(get(r, "price"));
    const line = moneyOf(get(r, "line"));
    let revenue: number | null = price != null && cols.qty != null ? price * qty : line ?? price;
    if (revenue == null) {
      // only an order total: count it once per order
      const t = moneyOf(get(r, "total"));
      revenue = t != null && !seenTotal.has(order) ? t : null;
      if (t != null) seenTotal.add(order);
    }
    if (!date || revenue == null) {
      skipped++;
      continue;
    }
    if (!symbol) symbol = SYMBOLS[norm(get(r, "currency")).toUpperCase()] ?? /[$€£¥]/.exec(`${norm(get(r, "price"))}${norm(get(r, "line"))}${norm(get(r, "total"))}`)?.[0] ?? "";
    const product = norm(get(r, "product")).slice(0, 120) || "(order total)";
    const unit = costOf(items, product);
    // the same product twice in one order is one line with both quantities
    const key = `${order}\u0000${product}\u0000${date}`;
    const dup = byLine.get(key);
    if (dup) {
      dup.qty += qty;
      dup.revenue = r2(dup.revenue + revenue);
      if (dup.cost != null && unit != null) dup.cost = r2(dup.cost + unit * qty);
      continue;
    }
    const row: OrderRow = { date, order, channel: channel || "Shop", product, qty, revenue: r2(revenue), cost: unit != null ? r2(unit * qty) : null, email };
    byLine.set(key, row);
    rows.push(row);
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return { error: "Owen found the columns but no orders with a date and an amount in them." };
  const found = Object.fromEntries(Object.entries(cols).map(([k, i]) => [k, head[i!]])) as ShopOrders["found"];
  const want: OrderCol[] = ["order", "email", "product", "qty", "channel"];
  return {
    rows,
    found,
    missing: want.filter((c) => cols[c] == null),
    orders: new Set(rows.map((r) => r.order)).size,
    customers: new Set(rows.map((r) => r.email).filter(Boolean)).size,
    from: rows[0].date,
    to: rows[rows.length - 1].date,
    revenue: r2(rows.reduce((s, r) => s + r.revenue, 0)),
    channels: [...new Set(rows.map((r) => r.channel))].slice(0, 12),
    skipped,
    costed: rows.filter((r) => r.cost != null).length,
    symbol,
  };
}

/** The CSV for Data Desk: the cost and profit columns only when the product sheet priced some of them, the email
 *  column only when there are emails (Data Desk keeps it in the browser; it's how it sees who comes back). */
export function ordersCsv(s: ShopOrders, maxChars: number = FLOOR5.csvChars): { text: string; cut: number } {
  const cost = s.costed > 0, email = s.customers > 0;
  const head = ["Order date", "Order", "Channel", "Product", "Qty", "Revenue", ...(cost ? ["Cost", "Profit"] : []), ...(email ? ["Customer email"] : [])];
  // money with its symbol, so Data Desk reads it as money
  const m = (n: number) => (s.symbol ? `${n < 0 ? "-" : ""}${s.symbol}${Math.abs(n).toFixed(2)}` : n);
  const line = (r: OrderRow) => [r.date, r.order, r.channel, r.product, r.qty, m(r.revenue), ...(cost ? [r.cost != null ? m(r.cost) : "", r.cost != null ? m(r2(r.revenue - r.cost)) : ""] : []), ...(email ? [r.email] : [])];
  // the newest rows that fit
  let size = head.join(",").length + 2, start = s.rows.length;
  while (start > 0) {
    const n = toCsv([line(s.rows[start - 1])]).length + 1;
    if (size + n > maxChars) break;
    size += n;
    start--;
  }
  return { text: toCsv([head, ...s.rows.slice(start).map(line)]), cut: start };
}

// ---- Launch → Events: launch day, as an event ---------------------------------------------------------------------

export interface LaunchFacts {
  product: string;
  tagline?: string;
  positioning?: string;
  date: string;
  time: string;
  tz: string;
  ph: boolean;
  hn: boolean;
  waitlist: boolean;
}
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** What Events Desk gets in its task box: an online launch night on the launch day, an hour after the launch. */
export function launchEventDraft(f: LaunchFacts): string {
  const when = isDay(f.date) ? `on ${longDay(f.date)}${/^\d{2}:\d{2}$/.test(f.time) ? `, starting at ${f.time} (${f.tz})` : ""}` : "on launch day";
  const where = [f.ph && "Product Hunt", f.hn && "Hacker News"].filter(Boolean).join(" and ");
  return [
    `An online launch event for ${f.product}${f.tagline ? ` (“${f.tagline}”)` : ""} ${when}, the day it launches${where ? ` on ${where}` : ""}.`,
    f.positioning ? `What it is: ${f.positioning}` : "",
    `About an hour: why we made it, a live demo, then live Q&A with the people who built it.${f.waitlist ? " Invite the people on the waitlist first." : ""} Free tickets with a QR code, a run of show to the minute, the invite and the follow-up.`,
  ]
    .filter(Boolean)
    .join(" ");
}

// ---- Creative → Podcast: a trailer for the show, the cover in Creative Studio's look -----------------------------

/** The Markdown as plain text (headings, emphasis and links gone), for a document Podcast Studio reads. */
export function plainOf(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__|\*|_|`)/g, "")
    .replace(/^[ \t]*[-*][ \t]+/gm, "- ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The document for Podcast Studio: Dante's concept and hook, then Hazel's script, cut to fit. */
export function trailerDoc(o: { idea: string; concept: string; script: string }): string {
  const head = `Creative Studio's idea: ${o.idea.trim()}\n\nConcept and hook (Dante)\n\n${plainOf(o.concept)}\n\nScript (Hazel)\n\n`;
  return (head + plainOf(o.script)).slice(0, FLOORSUP.script);
}

/** The cover's look from the lead thumbnail's prompt: the frame's shape taken out (the cover is square), cut at a
 *  sentence so it never stops mid-word. */
export function coverLook(prompt: string): string {
  const t = (prompt || "")
    .replace(/\s+/g, " ")
    .replace(/,?\s*\b(16:9|9:16|4:5|1:1)\b[^,.]*?(composition|frame|format|aspect ratio)?/gi, "")
    .replace(/,?\s*\b(widescreen|landscape|vertical|portrait) (composition|frame|format)\b/gi, "")
    .replace(/\s+([,.])/g, "$1")
    .trim();
  if (t.length <= FLOORSUP.cover) return t;
  const cut = t.slice(0, FLOORSUP.cover);
  const end = cut.lastIndexOf(". ");
  return end > 80 ? cut.slice(0, end + 1) : `${cut.replace(/[\s,;:]+\S*$/, "")}.`;
}

/** The video's idea in one line: Dante's "The idea:" when the concept has one, else the brief. */
export function ideaLine(concept: string, idea: string): string {
  const m = /^\s*(?:[-*]\s*)?\**the idea:?\**:?\s*(.+)$/im.exec(concept);
  const t = (m?.[1] ?? idea).replace(/[*_`]/g, "").trim();
  return t.length <= 200 ? t : `${t.slice(0, 200).replace(/[\s,;:]+\S*$/, "")}…`;
}

/** What Podcast Studio gets in its task box. The cover's look is the lead thumbnail's, as Pablo painted it. */
export function trailerDraft(o: { show: string; idea: string; look?: string }): string {
  const look = coverLook(o.look ?? "");
  return [
    `A short trailer episode for the podcast “${o.show.trim()}”, about two minutes, made from Creative Studio's idea and script (attached): ${o.idea.trim()}`,
    "Open with the hook, say what the show is about and who it's for, and end with where to listen and follow. Keep it in the script's voice.",
    look ? `Paint the cover square, in the look of Creative Studio's lead thumbnail: ${look}` : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/([^.!?…])\s+Open with/, "$1. Open with");
}

// ---- App Studio → Legal: what the app collects, read from its code ----------------------------------------------

export interface AppCollects {
  /** what people type in: email, name, password, … */
  fields: string[];
  /** where it keeps things */
  storage: string[];
  /** services it talks to (host names) */
  hosts: string[];
  /** things it asks the device for, payments, analytics, accounts */
  extras: string[];
  /** the database's tables, from the schema */
  tables: string[];
}
const FIELD_KINDS: [RegExp, string][] = [
  [/type\s*=\s*["']?email|name\s*=\s*["']?e-?mail|placeholder\s*=\s*["'][^"']*e-?mail/i, "email address"],
  [/type\s*=\s*["']?password/i, "password"],
  [/type\s*=\s*["']?tel\b|name\s*=\s*["']?(phone|mobile|tel)/i, "phone number"],
  [/name\s*=\s*["']?(full_?name|first_?name|last_?name|name)["'\s>]|placeholder\s*=\s*["'](your |full )?name/i, "name"],
  [/name\s*=\s*["']?(address|street|city|zip|postcode|postal)|autocomplete\s*=\s*["']?(street-address|address-line|postal-code)/i, "postal address"],
  [/name\s*=\s*["']?(dob|birth|birthday)|autocomplete\s*=\s*["']?bday/i, "date of birth"],
  [/cc-number|card_?number|name\s*=\s*["']?card/i, "payment card details"],
  [/type\s*=\s*["']?file/i, "files people upload"],
  [/<textarea/i, "longer text people write (notes, messages)"],
];
const STORES: [RegExp, string][] = [
  [/localStorage/, "in the browser (localStorage)"],
  [/sessionStorage/, "in the browser for the session (sessionStorage)"],
  [/indexedDB/i, "in the browser (IndexedDB)"],
  [/document\.cookie|set-cookie|cookie\s*\(/i, "cookies"],
  [/create\s+table/i, "in a database on the server"],
];
const EXTRAS: [RegExp, string][] = [
  [/navigator\.geolocation/, "the device's location"],
  [/getUserMedia|<video[^>]+capture|capture\s*=\s*["']?(user|environment)/i, "the camera or microphone"],
  [/Notification\.requestPermission|pushManager/i, "push notifications"],
  [/navigator\.contacts/, "the phone's contacts"],
  [/stripe|paypal|braintree|checkout\.session|paddle/i, "payments (through a payment provider)"],
  [/google-analytics|gtag\(|googletagmanager|plausible|mixpanel|segment\.(io|com)|posthog|umami|fathom/i, "analytics"],
  [/\b(sign ?up|log ?in|sign ?in|create an account|forgot (your )?password)\b/i, "accounts (sign up and log in)"],
];
const HOST_RE = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
// hosts that are just where a page loads fonts or libraries, or placeholders, not services that get people's data
const QUIET = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|example\.(com|org)|localhost|w3\.org|schema\.org|placehold\.co|picsum\.photos|images\.unsplash\.com)$/i;

/** What an app built here collects, read from its prototype and its other files. Only what the code shows. */
export function appCollects(html: string, files: AppFile[] = []): AppCollects {
  const all = [html, ...files.map((f) => f.content)].join("\n");
  const pick = (list: [RegExp, string][]) => list.filter(([re]) => re.test(all)).map(([, s]) => s);
  const hosts = [...new Set([...all.matchAll(HOST_RE)].map((m) => m[1].toLowerCase()))].filter((h) => !QUIET.test(h)).slice(0, FLOORSUP.hosts);
  const tables = [...new Set([...all.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?["'`]?([a-z_][a-z0-9_]*)/gi)].map((m) => m[1]))].slice(0, 12);
  return { fields: pick(FIELD_KINDS), storage: pick(STORES), hosts, extras: pick(EXTRAS), tables };
}
/** "Busy home cooks" → "busy home cooks" (a name like "Etsy sellers" keeps its capital: two capitals in a row stay). */
const lowFirst = (s: string) => (/^[A-Z][a-z]/.test(s) && !/^[A-Z][a-z]+\s+[A-Z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** One line for the board: what the code shows, briefly. */
export function collectsLine(c: AppCollects): string {
  const parts = [
    c.fields.length ? `people enter ${c.fields.slice(0, 3).join(", ")}` : "no personal details in forms",
    c.storage.length ? `kept ${c.storage.map((x) => x.replace(/ \(.*\)$/, "")).filter((x, i, a) => a.indexOf(x) === i).join(" and ")}${c.tables.length ? ` (${c.tables.length} table${c.tables.length === 1 ? "" : "s"})` : ""}` : "",
    c.extras.length ? `uses ${c.extras.slice(0, 2).join(", ")}` : "",
    c.hosts.length ? `talks to ${c.hosts.length} outside service${c.hosts.length === 1 ? "" : "s"}` : "no outside services",
  ];
  return parts.filter(Boolean).join("; ");
}
export const collectsCount = (c: AppCollects) => c.fields.length + c.storage.length + c.hosts.length + c.extras.length;

/** What Legal Desk gets in its task box: the app and what it collects, for a privacy policy and terms. */
export function privacyDraft(o: { app: string; pitch?: string; audience?: string; c: AppCollects }): string {
  const c = o.c;
  const parts = [
    `A privacy policy and terms of use for the app “${o.app.trim()}”${o.pitch ? `: ${o.pitch.trim().replace(/\.$/, "")}` : ""}.${o.audience ? ` It's for ${lowFirst(o.audience.trim().replace(/\.$/, ""))}.` : ""}`,
    "App Studio read the app's code; it collects only this:",
    c.fields.length ? `What people enter: ${c.fields.join(", ")}.` : "People enter no personal details in forms.",
    c.storage.length ? `Where it's kept: ${c.storage.join("; ")}.` : "",
    c.tables.length ? `Database tables: ${c.tables.join(", ")}.` : "",
    c.extras.length ? `It also uses: ${c.extras.join(", ")}.` : "",
    c.hosts.length ? `Services it talks to: ${c.hosts.join(", ")}.` : "It talks to no outside services.",
    "Write both in plain words, with blanks for the company's name, contact email and country, and say nothing the app doesn't do.",
  ];
  return parts.filter(Boolean).join(" ");
}

/** "#a1b2c3" style ids aside: a safe file-name slug. */
export const fileSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-+$/, "") || "file";
