// Launch Studio (floor 2): eight people turn a product into a launch kit, one section each.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const LAUNCH_LIMITS = { steps: 12, ttlSeconds: 3 * 3600, maxBrief: 60_000, maxSection: 14_000 } as const;

export const LAUNCH_ROLES = ["plan", "brand", "seo", "social", "ads", "email", "pr", "metrics"] as const;
export type LaunchRole = (typeof LAUNCH_ROLES)[number];

/** Who writes each section, in order, and its heading in the kit. */
export const LAUNCH_SECTIONS: { role: LaunchRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "plan", who: "marcus", title: "Launch plan", status: ["Setting the goal…", "Picking the channels…", "Writing the timeline…"] },
  { role: "brand", who: "sienna", title: "Brand", status: ["Writing the positioning…", "Trying taglines…", "Setting the voice…"] },
  { role: "seo", who: "hugo", title: "Search (SEO)", status: ["Researching keywords…", "Writing page titles…"] },
  { role: "social", who: "freya", title: "30-day social calendar", status: ["Planning the month…", "Writing the posts…", "Colour-coding the calendar…"] },
  { role: "ads", who: "rafael", title: "Ads", status: ["Writing headlines…", "Picking the audience…", "Splitting the budget…"] },
  { role: "email", who: "oscar", title: "Emails", status: ["Writing the welcome email…", "Writing the launch email…"] },
  { role: "pr", who: "camille", title: "Press release", status: ["Finding the story…", "Writing the release…", "Drafting the pitch…"] },
  { role: "metrics", who: "jonas", title: "What to measure", status: ["Choosing the metrics…", "Setting up tracking…"] },
];

export const launchStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000) });
export const launchStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(10_000).optional(),
  /** the sections written so far */
  brief: z.string().max(LAUNCH_LIMITS.maxBrief).default(""),
});

export interface LaunchStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

/** The first Markdown table in a section, as rows (for the calendar spreadsheet). */
export function firstTable(md: string): { columns: string[]; rows: string[][] } | null {
  const lines = md.split("\n");
  const start = lines.findIndex((l, i) => /^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? ""));
  if (start < 0) return null;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/\*\*/g, ""));
  const columns = cells(lines[start]);
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) rows.push(cells(lines[i]));
  return rows.length ? { columns, rows } : null;
}

// ---------------------------------------------------------------------------------------------
// Reading the kit back out (each person ends their section with labelled lines the tools can read).

const plain = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\((https?:[^)]*)\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .trim();

/** Every Markdown table in md, header row as columns. */
export function tablesIn(md: string): { columns: string[]; rows: string[][] }[] {
  const lines = md.split("\n");
  const out: { columns: string[]; rows: string[][] }[] = [];
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => plain(c));
  for (let i = 0; i < lines.length - 1; i++) {
    if (!/^\s*\|.*\|\s*$/.test(lines[i]) || !/^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) continue;
    const columns = cells(lines[i]);
    const rows: string[][] = [];
    let j = i + 2;
    for (; j < lines.length && /^\s*\|.*\|\s*$/.test(lines[j]); j++) rows.push(cells(lines[j]));
    if (rows.length) out.push({ columns, rows });
    i = j;
  }
  return out;
}

/** A labelled line: "**Label:** value" (or "Label: value"); the last one wins. */
export function labelled(md: string, label: RegExp): string {
  let found = "";
  for (const l of md.split("\n")) {
    const m = /^\s*(?:[-*]\s+)?(?:\*\*|__)?([A-Za-z][A-Za-z ()/-]{1,40}?)\s*(?::\s*(?:\*\*|__)|(?:\*\*|__)\s*:|:)\s*(.+)$/.exec(l);
    if (m && label.test(m[1].trim())) found = plain(m[2]);
  }
  return found;
}

const col = (t: { columns: string[] }, re: RegExp) => t.columns.findIndex((c) => re.test(c));

// ---- Sienna: the brand kit ------------------------------------------------------------------------

export interface BrandKit {
  name: string;
  tagline: string;
  colours: { hex: string; name: string }[];
  fonts: { heading: string; body: string };
  voice: string[];
  positioning: string;
}

/** "Fernway, a plant care app that…" → "Fernway" (the name before the description). */
export function shortName(product: string): string {
  const s = product.split(/[,:(–—]|\s-\s|\s+(?:is|are)\s+|\s+(?:a|an|the)\s+(?=[a-z])/)[0].trim();
  return s.length >= 2 && s.length <= 40 ? s : product.slice(0, 40).trim();
}

export function brandOf(md: string, product: string): BrandKit {
  const colours = [...labelled(md, /^(colou?rs?|palette|brand colou?rs?)$/i).matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b\s*([A-Za-z][A-Za-z -]{0,24})?/gi)]
    .map((m) => ({ hex: `#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]}`.toUpperCase(), name: (m[2] ?? "").replace(/[,;(]+$/, "").trim() }))
    .slice(0, 5);
  const fonts = labelled(md, /^(fonts?|type|typefaces?)$/i).split(/\s*(?:\/|\+|,|\band\b)\s*/).map((f) => f.replace(/\(.*?\)/g, "").replace(/\b(for )?(headings?|body|text)\b.*$/i, "").trim()).filter((f) => /^[A-Za-z][A-Za-z0-9 ]{1,40}$/.test(f));
  const positioning = (/For\s[^.\n]{10,400}\./.exec(plain(md))?.[0] ?? "").slice(0, 400);
  return {
    name: labelled(md, /^(name|product|brand name)$/i) || shortName(product),
    tagline: labelled(md, /^(tagline|recommended tagline)$/i).replace(/^["“]|["”]$/g, ""),
    colours,
    fonts: { heading: fonts[0] ?? "", body: fonts[1] ?? fonts[0] ?? "" },
    voice: labelled(md, /^voice$/i).split(/[,;·]/).map((v) => v.trim()).filter((v) => v && v.length < 30).slice(0, 5),
    positioning,
  };
}

/** Every tagline Sienna offered (for cards): the recommended one first. */
export function taglinesOf(md: string): string[] {
  const rec = labelled(md, /^(tagline|recommended tagline)$/i).replace(/^["“]|["”]$/g, "");
  const quoted = [...md.matchAll(/["“]([^"”\n]{6,80})["”]/g)].map((m) => m[1].trim());
  return [...new Set([rec, ...quoted].filter(Boolean))].slice(0, 6);
}

// ---- Hugo: the page title and description -------------------------------------------------------

export function seoMeta(md: string): { title: string; description: string } {
  return { title: labelled(md, /^(page title|home page title|title tag|seo title)$/i), description: labelled(md, /^(meta description|description)$/i) };
}

// ---- Marcus: the timeline; Freya: the posts --------------------------------------------------------

/** "Day -14", "Week -2", "Launch day", "Day +7", "D+3", "T-5" → days from launch (null when unreadable). */
export function dayOffset(when: string): number | null {
  const s = when.toLowerCase().replace(/[−–—]/g, "-").trim();
  if (/launch day|^day 0\b|\bd-?day\b|^launch$/.test(s)) return 0;
  let m = /(\d{1,3})\s*(days?|weeks?)\s*(before|after)/.exec(s);
  if (m) return (m[3] === "before" ? -1 : 1) * Number(m[1]) * (m[2].startsWith("week") ? 7 : 1);
  const before = /before|prior/.test(s);
  m = /\bt\s*([+-])\s*(\d{1,3})\b/.exec(s);
  if (m) return (m[1] === "-" ? -1 : 1) * Number(m[2]);
  m = /\b(?:day|d)\s*([+-])?\s*(\d{1,3})\b/.exec(s);
  if (m) return (m[1] === "-" || before ? -1 : 1) * Number(m[2]);
  m = /\bweek\s*([+-])?\s*(\d{1,2})\b/.exec(s);
  if (m) {
    const n = Number(m[2]);
    if (m[1] === "-" || before) return -n * 7;
    return m[1] === "+" ? n * 7 : (n - 1) * 7 + 1; // "Week 2" = the start of the second week after launch
  }
  return null;
}

export interface TimelineItem { offset: number; when: string; what: string; who: string }
export function timelineOf(md: string): TimelineItem[] {
  for (const t of tablesIn(md)) {
    const w = col(t, /^when|^date|^day|^timing/i), what = col(t, /^what|^task|^action|^milestone/i), who = col(t, /^who|^owner/i);
    if (w < 0 || what < 0) continue;
    const items = t.rows.map((r) => ({ offset: dayOffset(r[w] ?? ""), when: r[w] ?? "", what: r[what] ?? "", who: who < 0 ? "" : r[who] ?? "" })).filter((x): x is TimelineItem => x.offset !== null && !!x.what);
    if (items.length) return items.slice(0, 40);
  }
  return [];
}

export interface SocialPost { day: number; platform: string; format: string; hook: string; copy: string }
export function postsOf(md: string): SocialPost[] {
  for (const t of tablesIn(md)) {
    const d = col(t, /^day/i), p = col(t, /platform|channel|network/i), f = col(t, /format|type/i), h = col(t, /hook|headline/i), c = col(t, /copy|post|caption|text/i);
    if (d < 0 || c < 0) continue;
    const out = t.rows
      .map((r) => ({ day: Number(/\d{1,2}/.exec(r[d] ?? "")?.[0] ?? NaN), platform: p < 0 ? "" : r[p] ?? "", format: f < 0 ? "" : r[f] ?? "", hook: h < 0 ? "" : r[h] ?? "", copy: r[c] ?? "" }))
      .filter((x) => Number.isFinite(x.day) && x.day >= 1 && x.day <= 60 && x.copy);
    if (out.length) return out.slice(0, 40);
  }
  return [];
}

/** YYYY-MM-DD plus whole days (UTC). */
export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// ---- Rafael: the ads -------------------------------------------------------------------------------

export interface LaunchAd { set: string; platform: string; headline: string; text: string; cta: string; url: string }

/** Character limits, per platform (the commonly published ones; platforms change them). */
export const AD_LIMITS: Record<string, { headline: number; text: number; label: string }> = {
  google: { headline: 30, text: 90, label: "Google search: headline 30, description 90" },
  meta: { headline: 40, text: 125, label: "Meta: headline 40, primary text 125 before it's cut" },
  tiktok: { headline: 40, text: 100, label: "TikTok: ad text 100" },
  linkedin: { headline: 70, text: 150, label: "LinkedIn: headline 70, intro 150 before it's cut" },
  x: { headline: 70, text: 280, label: "X: headline 70, post 280" },
};
export function adPlatform(p: string): keyof typeof AD_LIMITS {
  const s = p.toLowerCase();
  if (/google|search|adwords/.test(s)) return "google";
  if (/tiktok/.test(s)) return "tiktok";
  if (/linkedin/.test(s)) return "linkedin";
  if (/\bx\b|twitter/.test(s)) return "x";
  return "meta";
}
export function adsOf(md: string): LaunchAd[] {
  for (const t of tablesIn(md)) {
    const h = col(t, /headline|title/i), x = col(t, /text|body|description|copy|primary/i), p = col(t, /platform|channel|network/i);
    if (h < 0 || x < 0) continue;
    const s = col(t, /set|campaign|group|audience/i), c = col(t, /cta|call to action|button/i), u = col(t, /url|landing|link/i);
    const out = t.rows.map((r) => ({ set: s < 0 ? "" : r[s] ?? "", platform: p < 0 ? (s < 0 ? "" : r[s] ?? "") : r[p] ?? "", headline: r[h] ?? "", text: r[x] ?? "", cta: c < 0 ? "" : r[c] ?? "", url: u < 0 ? "" : r[u] ?? "" })).filter((a) => a.headline || a.text);
    if (out.length) return out.slice(0, 24);
  }
  return [];
}

/** Google Ads Editor rows: one responsive search ad per Google ad set (map the columns when importing). */
export function googleAdsRows(ads: LaunchAd[], campaign: string, finalUrl: string): (string | number)[][] {
  const groups = new Map<string, LaunchAd[]>();
  for (const a of ads.filter((x) => adPlatform(x.platform) === "google")) groups.set(a.set || "Ad group 1", [...(groups.get(a.set || "Ad group 1") ?? []), a]);
  const rows: (string | number)[][] = [["Campaign", "Ad group", "Headline 1", "Headline 2", "Headline 3", "Description 1", "Description 2", "Final URL"]];
  for (const [g, list] of groups) {
    const hs = [...new Set(list.map((a) => a.headline).filter(Boolean))].slice(0, 3);
    const ds = [...new Set(list.map((a) => a.text).filter(Boolean))].slice(0, 2);
    rows.push([campaign, g, hs[0] ?? "", hs[1] ?? "", hs[2] ?? "", ds[0] ?? "", ds[1] ?? "", list.find((a) => /^https?:/.test(a.url))?.url || finalUrl]);
  }
  return rows;
}

// ---- Oscar: the emails, and a subject line check ----------------------------------------------------

export interface LaunchEmail { name: string; subjects: string[]; preview: string; body: string }
export function emailsOf(md: string): LaunchEmail[] {
  const out: LaunchEmail[] = [];
  for (const raw of md.split(/^###\s+/m).slice(1)) {
    const [head, ...rest] = raw.split("\n");
    const block = rest.join("\n");
    const subjLine = labelled(block, /^(subject lines?|subjects?)$/i);
    let subjects = subjLine ? subjLine.split(/\s*[|;]\s*|\s+\/\s+/) : [];
    if (!subjects.length || subjects.length === 1) {
      // the label alone, with the options as a list under it
      const m = /(?:subject lines?|subjects?)[^\n]*\n((?:\s*(?:[-*]|\d+[.)])\s+.+\n?)+)/i.exec(block);
      if (m) subjects = m[1].split("\n").map((l) => plain(l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ""))).filter(Boolean);
      else if (subjLine) subjects = [subjLine];
    }
    const bodyM = /(?:\*\*|__)?body(?:\*\*|__)?\s*:?(?:\*\*|__)?\s*\n([\s\S]*?)(?=\n\s*(?:\*\*|__)?(?:send|when to send|timing)\b|$)/i.exec(block);
    const body = (bodyM?.[1] ?? "").replace(/(?:\n\s*-{3,}\s*)+$/, "").trim();
    if (!subjects.length && !body) continue;
    out.push({ name: plain(head), subjects: subjects.map((s) => s.replace(/^["“]|["”]$/g, "")).filter(Boolean).slice(0, 5), preview: labelled(block, /^(preview text|preheader|preview)$/i), body });
  }
  return out.slice(0, 6);
}

const SPAMMY = /\b(free!+|act now|100% free|guarantee[d]?|risk[- ]free|winner|cash|urgent|limited time|click here|buy now|no cost|\$\$\$)\b/i;
/** A quick, honest check of a subject line (length, preview, caps, punctuation, spammy words). */
export function subjectCheck(subject: string, preview = ""): { score: number; notes: string[] } {
  const notes: string[] = [];
  let score = 100;
  const n = [...subject].length;
  if (n === 0) return { score: 0, notes: ["No subject line."] };
  if (n > 60) { score -= 25; notes.push(`${n} characters: phones cut it around 40–50.`); }
  else if (n > 45) { score -= 10; notes.push(`${n} characters: may be cut on phones.`); }
  else if (n < 12) { score -= 10; notes.push("Very short: say what's inside."); }
  else notes.push(`${n} characters: fits on phones.`);
  const caps = subject.replace(/[^A-Za-z]/g, "");
  if (caps.length > 6 && caps === caps.toUpperCase()) { score -= 25; notes.push("ALL CAPS reads as shouting and trips spam filters."); }
  if (/[!?]{2,}/.test(subject)) { score -= 15; notes.push("Repeated !! or ?? looks like spam."); }
  if (SPAMMY.test(subject)) { score -= 20; notes.push("Contains words spam filters watch for."); }
  if (/\[[^\]]*\]/.test(subject)) { score -= 10; notes.push("Still has a [placeholder]."); }
  if (!preview) { score -= 10; notes.push("No preview text: the inbox shows the first line of the body instead."); }
  else if (preview.length > 110) notes.push("Preview text over 110 characters is usually cut.");
  else if (preview.trim().toLowerCase() === subject.trim().toLowerCase()) { score -= 10; notes.push("Preview repeats the subject: use it to add something."); }
  return { score: Math.max(0, Math.min(100, score)), notes };
}

// ---- Camille: who to pitch ---------------------------------------------------------------------------

/** The kinds of outlets or creators Camille lists (the last list of the section). */
export function outletsOf(md: string): string[] {
  // a later labelled part (Camille's "Recent coverage to reference") ends the outlets list
  const parts = md.split(/\n(?=#{2,4}\s|\*\*[^*\n]*(?:outlets?|creators?|who to (?:pitch|approach)|coverage)[^*\n]*\*\*)/i);
  const tail = [...parts].reverse().find((p) => /outlets?|creators?|who to (?:pitch|approach)/i.test(p.split("\n")[0]) && !/coverage/i.test(p.split("\n")[0])) ?? "";
  return tail
    .split("\n")
    .map((l) => /^\s*(?:[-*]|\d+[.)])\s+(.+)$/.exec(l)?.[1])
    .filter((x): x is string => !!x)
    .map(plain)
    .slice(0, 10);
}

// ---- Jonas: metrics and tracking links ------------------------------------------------------------------

export interface LaunchMetric { metric: string; why: string; target: string; where: string }
export function metricsOf(md: string): LaunchMetric[] {
  for (const t of tablesIn(md)) {
    const m = col(t, /^metric/i);
    if (m < 0) continue;
    const w = col(t, /why/i), tg = col(t, /target|goal/i), wh = col(t, /where|source|tool/i);
    return t.rows.map((r) => ({ metric: r[m] ?? "", why: w < 0 ? "" : r[w] ?? "", target: tg < 0 ? "" : r[tg] ?? "", where: wh < 0 ? "" : r[wh] ?? "" })).filter((x) => x.metric).slice(0, 12);
  }
  return [];
}

export const UTM_CHANNELS = [
  { source: "instagram", medium: "social" },
  { source: "tiktok", medium: "social" },
  { source: "x", medium: "social" },
  { source: "linkedin", medium: "social" },
  { source: "facebook", medium: "paid_social" },
  { source: "google", medium: "cpc" },
  { source: "newsletter", medium: "email" },
  { source: "press", medium: "referral" },
] as const;

const utmPart = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
/** A tracking link per channel, built by code (lower case, underscores, one campaign name). */
export function utmLinks(base: string, campaign: string, channels: readonly { source: string; medium: string }[] = UTM_CHANNELS): { source: string; medium: string; url: string }[] {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(base) ? base : `https://${base}`);
  } catch {
    return [];
  }
  const c = utmPart(campaign) || "launch";
  return channels.map((ch) => {
    const url = new URL(u.toString());
    url.searchParams.set("utm_source", utmPart(ch.source));
    url.searchParams.set("utm_medium", utmPart(ch.medium));
    url.searchParams.set("utm_campaign", c);
    return { source: ch.source, medium: ch.medium, url: url.toString() };
  });
}

// ---- requests for the studio's new jobs -----------------------------------------------------------------

const tokenField = z.string().min(10).max(300);
export const launchRedoSchema = z.object({
  token: tokenField,
  role: z.enum(LAUNCH_ROLES),
  task: z.string().trim().min(3).max(4000),
  brief: z.string().max(LAUNCH_LIMITS.maxBrief).default(""),
  current: z.string().min(1).max(LAUNCH_LIMITS.maxSection),
  change: z.string().trim().min(3).max(1500),
});
export const launchReviewSchema = z.object({
  token: tokenField,
  product: z.string().max(200).default(""),
  /** the week's numbers as text (a table worked out by code, or pasted) */
  numbers: z.string().min(5).max(12_000),
  /** Marcus's plan and Jonas's metrics, for the targets */
  brief: z.string().max(20_000).default(""),
});
