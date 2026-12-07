// Legal Desk (floor 4): six people do the contracts side of a small business. Declan drafts the contract, Lorenzo
// the site's terms, privacy policy and cookie notice, Adele the name and ownership check, Wesley the formal letter,
// Simone the deal in one page. Naomi reviews the contracts the visitor is sent.
//
// Contract review happens in two halves. The visitor's contract is read here, in the browser, and what says who
// someone is or identifies an account (names in signature blocks, emails, phones, addresses, bank and ID numbers)
// is taken out before any text leaves it. Naomi marks each clause red, amber or green with a quote from it; the
// quote is checked against the contract here, the notice deadline is worked out here from the term she reads, and
// comparing two versions is done here too, with no AI at all. "Ask the contract" answers from the contract only.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { jsonOf } from "./people";
import { addDays, addMonths, parseObligations, type Obligation, type Redline, type ScanResult, type SignRec } from "./legalplus";
import type { EmployeeId } from "./team";

export { fillPlaceholders, placeholdersOf } from "./people";

export const LEGAL_LIMITS = { steps: 14, ttlSeconds: 3 * 3600, maxBrief: 30_000, maxSection: 14_000, docs: 6, docChars: 20_000, compareChars: 60_000 } as const;

export const LEGAL_ROLES = ["contract", "terms", "brand", "letter", "lead"] as const;
export type LegalRole = (typeof LEGAL_ROLES)[number];

export const LEGAL_SECTIONS: { role: LegalRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "contract", who: "declan", title: "The contract", status: ["Working out who does what…", "Drafting the clauses…", "Leaving blanks, not guesses…"] },
  { role: "terms", who: "lorenzo", title: "Terms and privacy", status: ["Listing what the site collects…", "Writing the terms…", "Writing the privacy policy…"] },
  { role: "brand", who: "adele", title: "Name and ownership", status: ["Checking the name…", "Working out who owns the work…", "Listing where to search…"] },
  { role: "letter", who: "wesley", title: "The letter", status: ["Picking the right letter…", "Making it firm but polite…", "Setting the dates…"] },
  { role: "lead", who: "simone", title: "The deal in one page", status: ["Reading everyone's work…", "Finding the three things that matter…", "Writing what to do this week…"] },
];

export const legalStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(16_000).optional() });
export const legalStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(16_000).optional(),
  brief: z.string().max(LEGAL_LIMITS.maxBrief).default(""),
});
export const legalReviewSchema = z.object({
  token: z.string().min(10).max(300),
  /** who the visitor is in this deal (from their brief), so Naomi reads it from their side */
  side: z.string().trim().max(1200).default(""),
  /** the contract with names, contacts and account numbers taken out in the browser */
  text: z.string().min(200).max(LEGAL_LIMITS.docChars),
});
export const legalAskSchema = z.object({
  visitorId: visitorIdSchema,
  question: z.string().trim().min(3).max(300),
  contract: z.string().min(200).max(LEGAL_LIMITS.docChars),
});
export interface LegalStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

// ---- what the team writes ----------------------------------------------------------------------------------

export interface ContractDraft {
  kind: string;
  title: string;
  /** the contract in Markdown, with [placeholders] for every detail nobody gave */
  body: string;
  lawyerNotes: string[];
}
export interface SiteTerms {
  terms: string;
  privacy: string;
  cookies: string;
  /** what the site collects, as the privacy policy says it */
  collects: string[];
  lawyerNotes: string[];
}
export interface BrandCheck {
  name: string;
  /** steps to check the name before using it */
  steps: string[];
  /** what could clash or go wrong with it */
  risks: string[];
  /** making sure the business owns the work it pays for */
  ownership: string[];
}
export interface Letter {
  kind: string;
  subject: string;
  body: string;
  /** what to do and when, if there's no reply */
  steps: { when: string; what: string }[];
}
export type Level = "red" | "amber" | "green";
export interface Clause {
  ref: string;
  topic: string;
  level: Level;
  /** the words from the contract this is about */
  quote: string;
  means: string;
  ask: string;
  /** the quote was found in the contract (checked here, in the browser) */
  found?: boolean;
}
export interface Term {
  start: string;
  end: string;
  renews: boolean;
  noticeDays: number | null;
}
export interface ReviewResult {
  title: string;
  summary: string;
  clauses: Clause[];
  dates: { what: string; date: string; note: string }[];
  term: Term | null;
  missing: string[];
  /** what each side has to do and when (level 2; older reviews don't have it) */
  obligations?: Obligation[];
}
export interface ContractDoc {
  /** the file it came from (kept in the browser) */
  file: string;
  /** the contract as Naomi saw it */
  text: string;
  /** how many names, contacts and numbers were taken out */
  removed: number;
  review?: ReviewResult;
  /** Declan's changes for the red and amber clauses, and Wesley's email (level 2) */
  redline?: Redline;
}
export interface LegalKit {
  business: string;
  need: string;
  contract: ContractDraft | null;
  terms: SiteTerms | null;
  brand: BrandCheck | null;
  letter: Letter | null;
  sections: { role: LegalRole; who: EmployeeId; title: string; markdown: string }[];
  docs: ContractDoc[];
  /** level 2: contracts sent out for signing, and the last privacy scan of the site */
  signs?: SignRec[];
  scan?: ScanResult;
}

const str = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const line = (v: unknown, max = 400) => str(v, max).replace(/\s+/g, " ");
const list = (v: unknown, n = 12, max = 300) => (Array.isArray(v) ? v.map((x) => line(x, max)).filter(Boolean).slice(0, n) : []);
const objs = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, n) : []);
const isoDate = (v: unknown) => {
  const s = line(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(`${s}T00:00:00Z`)) ? s : "";
};

export function parseContract(text: string): ContractDraft | null {
  const j = jsonOf(text);
  if (!j || str(j.body).length < 80) return null;
  return { kind: line(j.kind, 60), title: line(j.title, 120) || "Agreement", body: str(j.body, 14_000), lawyerNotes: list(j.lawyerNotes, 8) };
}

export function parseTerms(text: string): SiteTerms | null {
  const j = jsonOf(text);
  if (!j || (!str(j.terms) && !str(j.privacy))) return null;
  return { terms: str(j.terms, 9000), privacy: str(j.privacy, 9000), cookies: str(j.cookies, 3000), collects: list(j.collects, 12, 160), lawyerNotes: list(j.lawyerNotes, 8) };
}

export function parseBrand(text: string): BrandCheck | null {
  const j = jsonOf(text);
  if (!j) return null;
  const b = { name: line(j.name, 80), steps: list(j.steps, 10), risks: list(j.risks, 8), ownership: list(j.ownership, 8) };
  return b.steps.length || b.ownership.length ? b : null;
}

export function parseLetter(text: string): Letter | null {
  const j = jsonOf(text);
  if (!j || str(j.body).length < 60) return null;
  return {
    kind: line(j.kind, 60),
    subject: line(j.subject, 160),
    body: str(j.body, 6000),
    steps: objs(j.steps, 6).map((s) => ({ when: line(s.when, 60), what: line(s.what, 240) })).filter((s) => s.what),
  };
}

/** The term as Naomi read it. When the contract gives a start and a length but no end date ("for twelve months"),
 *  the end is worked out here: the day before the start date comes round again. */
function termOf(t: Record<string, unknown>, nd: number): Term {
  const start = isoDate(t.start);
  let end = isoDate(t.end);
  const months = Math.round(Number(t.months));
  if (!end && start && Number.isFinite(months) && months > 0 && months <= 120) end = addDays(addMonths(start, months), -1);
  return { start, end, renews: t.renews === true, noticeDays: Number.isFinite(nd) && nd > 0 && nd < 1000 ? nd : null };
}

export function parseReview(text: string): ReviewResult | null {
  const j = jsonOf(text);
  if (!j) return null;
  const clauses = objs(j.clauses, 24)
    .map((c) => {
      const lv = line(c.level, 10).toLowerCase();
      return { ref: line(c.ref, 20), topic: line(c.topic, 60), level: (lv === "red" || lv === "amber" ? lv : "green") as Level, quote: line(c.quote, 400), means: line(c.means, 400), ask: line(c.ask, 400) };
    })
    .filter((c) => c.topic && c.means);
  if (!clauses.length) return null;
  const t = j.term && typeof j.term === "object" ? (j.term as Record<string, unknown>) : null;
  const nd = t ? Math.round(Number(t.noticeDays)) : NaN;
  return {
    title: line(j.title, 120) || "Contract",
    summary: line(j.summary, 600),
    clauses,
    dates: objs(j.dates, 10).map((d) => ({ what: line(d.what, 120), date: isoDate(d.date), note: line(d.note, 240) })).filter((d) => d.what),
    term: t ? termOf(t, nd) : null,
    missing: list(j.missing, 8),
    obligations: parseObligations(j.obligations),
  };
}

// ---- Markdown -------------------------------------------------------------------------------------------------

const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");

export function contractMarkdown(c: ContractDraft): string {
  return [`### ${c.title}`, c.body, c.lawyerNotes.length ? `**Before anyone signs, have a lawyer check:**\n\n${bullets(c.lawyerNotes)}` : ""].filter(Boolean).join("\n\n");
}
export function termsMarkdown(t: SiteTerms): string {
  return [t.terms ? `### Terms of service\n\n${t.terms}` : "", t.privacy ? `### Privacy policy\n\n${t.privacy}` : "", t.cookies ? `### Cookies\n\n${t.cookies}` : "", t.lawyerNotes.length ? `**Have a lawyer check:**\n\n${bullets(t.lawyerNotes)}` : ""].filter(Boolean).join("\n\n");
}
export function brandMarkdown(b: BrandCheck): string {
  return [
    b.name ? `### Checking "${b.name}"` : "### Checking the name",
    b.steps.length ? `**Before you use it**\n\n${b.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}` : "",
    b.risks.length ? `**What could clash**\n\n${bullets(b.risks)}` : "",
    b.ownership.length ? `**Make sure you own the work**\n\n${bullets(b.ownership)}` : "",
  ].filter(Boolean).join("\n\n");
}
export function letterMarkdown(l: Letter): string {
  return [l.subject ? `**Subject:** ${l.subject}` : "", l.body, l.steps.length ? `**If there's no reply**\n\n${l.steps.map((s) => `- **${s.when}**: ${s.what}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
}
export function reviewMarkdown(r: ReviewResult): string {
  const mark = { red: "Red", amber: "Amber", green: "Green" } as const;
  return [
    `### ${r.title}`,
    r.summary,
    `| | Clause | What it means | What to ask for |\n|---|---|---|---|\n${r.clauses.map((c) => `| ${mark[c.level]} | ${[c.ref, c.topic].filter(Boolean).join(" ")} | ${c.means} | ${c.ask || "Fine as it is"} |`).join("\n")}`,
    r.missing.length ? `**Not in the contract (and maybe should be)**\n\n${bullets(r.missing)}` : "",
  ].filter(Boolean).join("\n\n");
}

// ---- the site's terms as one page --------------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Just enough Markdown for a policy page: headings, bullets, numbered lists, bold, paragraphs. */
export function simpleHtml(md: string): string {
  const out: string[] = [];
  let listTag = "";
  const inline = (s: string) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  const close = () => {
    if (listTag) out.push(`</${listTag}>`);
    listTag = "";
  };
  for (const raw of md.split("\n")) {
    const l = raw.trim();
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    const b = /^[-*]\s+(.*)$/.exec(l);
    const n = /^\d+[.)]\s+(.*)$/.exec(l);
    if (h) { close(); const lv = Math.min(4, h[1].length + 1); out.push(`<h${lv}>${inline(h[2])}</h${lv}>`); }
    else if (b || n) {
      const tag = b ? "ul" : "ol";
      if (listTag !== tag) { close(); out.push(`<${tag}>`); listTag = tag; }
      out.push(`<li>${inline((b ?? n)![1])}</li>`);
    } else if (!l) close();
    else { close(); out.push(`<p>${inline(l)}</p>`); }
  }
  close();
  return out.join("\n");
}

/** One HTML file with the terms, the privacy policy and the cookie notice, to put on the visitor's own site. */
export function termsPageHtml(t: SiteTerms, business: string): string {
  const sec = (id: string, h: string, md: string) => (md ? `<section id="${id}"><h2>${esc(h)}</h2>${simpleHtml(md.replace(/^#{1,3}\s+.*\n/, ""))}</section>` : "");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Terms and privacy · ${esc(business)}</title>
<style>
body{margin:0;font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:#1f2a24;background:#fbfaf6}
main{max-width:760px;margin:0 auto;padding:56px 24px 80px}
nav{display:flex;gap:16px;flex-wrap:wrap;margin:0 0 32px;font-weight:600}
nav a{color:#14532d}
h1{font-size:36px;line-height:1.1;margin:0 0 8px;letter-spacing:-.02em}
.meta{color:#64748b;margin:0 0 24px}
h2{font-size:24px;margin:48px 0 8px;padding-top:16px;border-top:1px solid #e2e8e0}
h3,h4{font-size:18px;margin:24px 0 6px}
ul,ol{padding-left:22px}li{margin:4px 0}
footer{margin-top:48px;color:#94a3b8;font-size:13px}
</style></head><body><main>
<h1>${esc(business)}: terms and privacy</h1>
<p class="meta">Last updated: [date]</p>
<nav>${t.terms ? '<a href="#terms">Terms of service</a>' : ""}${t.privacy ? '<a href="#privacy">Privacy policy</a>' : ""}${t.cookies ? '<a href="#cookies">Cookies</a>' : ""}</nav>
${sec("terms", "Terms of service", t.terms)}
${sec("privacy", "Privacy policy", t.privacy)}
${sec("cookies", "Cookies", t.cookies)}
<footer>Questions? Contact us at [contact email].</footer>
</main></body></html>`;
}

// ---- contracts: names and numbers out, in the browser ----------------------------------------------------------

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const ID_LINE = /^[ \t]*(?:address|registered office|registered address|bank|bank name|account (?:name|number|no\.?)|sort code|routing(?: number)?|swift|bic|iban|tax id|tin|ein|vat(?: number| no\.?)?|ssn|social security|passport|national id|company (?:number|no\.?)|registration (?:number|no\.?)|date of birth)\b.*$/gim;
const SIGN_LINE = /^[ \t]*(?:name|signed|signature|by|print name|signatory|authori[sz]ed signatory|witness)(?:\s+(?:for|on behalf of)\s+(?:the\s+)?[^:\n]{1,30})?\s*:.*$/gim;
// "Agency bank details: …", "Remit to: …"
const BANK_LINE = /^[ \t]*(?:[A-Za-z'’]+\s+){0,2}(?:bank(?:ing)?|account|remittance|wire)\s+(?:details|info(?:rmation)?|instructions)\s*:.*$|^[ \t]*remit to\s*:.*$/gim;
// any company name with its legal ending ("Northwind Growth Partners LLC"), wherever it is
const COMPANY = /\b(?:[A-Z][\p{L}&'’-]*\s+){0,4}[A-Z][\p{L}&'’-]*,?\s+(?:LLC|L\.L\.C\.|Ltd\.?|Limited|Inc\.?|Incorporated|Corp\.?|Corporation|GmbH|LLP|PLC|plc|Pty\s+Ltd|S\.A\.|B\.V\.|AG)(?![\p{L}])/gu;
// "between Acme Ltd (the “Client”)" or "Jane Doe, of …, (“Contractor”)": the party's own name goes (the address
// part may run over a line break: PDFs wrap lines where the page ends them)
const PARTY = /\b(between|and)\s+([A-Z][\p{L}&.,'’-]*(?:\s+[A-Z][\p{L}&.,'’-]*){0,5}?)\s*(?:,[^()]{0,160}?)?\s*\((?:the\s+|hereinafter\s+)?["“”']([A-Z][\w\s]{1,24})["“”']\)/gu;

/** Take out what says who the parties are or identifies an account: party names where they're defined (and
 *  wherever they come back), signature and name lines, emails, phone numbers, links, addresses, bank, tax and
 *  ID numbers. Amounts, dates and the clauses themselves stay: they're what Naomi reads. */
export function redactContract(raw: string): { text: string; removed: number } {
  let removed = 0;
  const hit = (tag: string) => () => {
    removed++;
    return tag;
  };
  let t = raw.replace(/\r/g, "").replace(/--- Page \d+[^\n]*---\n?/g, "");
  const names: string[] = [];
  t = t.replace(PARTY, (_m, w: string, name: string, label: string) => {
    if (name.trim().length >= 3 && !/^(the|this|each|both)$/i.test(name.trim())) names.push(name.trim().replace(/[,.]+$/, ""));
    removed++;
    return `${w} [${label.trim()}] ("${label.trim()}")`;
  });
  // the names where they come back, even split over a line break
  const reEsc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const n of [...new Set(names)].filter((n) => n.length >= 3)) t = t.replace(new RegExp(n.split(/\s+/).map(reEsc).join("\\s+"), "g"), hit("[party]"));
  t = t.replace(COMPANY, hit("[company]"));
  t = t
    .replace(SIGN_LINE, (m) => { removed++; return `${m.split(":")[0]}: [name]`; })
    .replace(ID_LINE, (m) => { removed++; return `${(m.includes(":") ? m.slice(0, m.indexOf(":")) : m.trim().split(/\s+/).slice(0, 2).join(" ")).trim()}: [taken out]`; })
    .replace(BANK_LINE, (m) => { removed++; return `${m.slice(0, m.indexOf(":")).trim()}: [taken out]`; })
    .replace(EMAIL, hit("[email]"))
    .replace(URL_RE, hit("[link]"))
    .replace(IBAN, hit("[account]"));
  // dates are kept whole first, so a date that ends a sentence before the next clause number ("starting on
  // 2026-02-05.\n\n5. Ownership") isn't read as one long phone number
  const dates: string[] = [];
  t = t.replace(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/g, (m) => `\u0000${dates.push(m) - 1}\u0000`);
  // phone, account and ID numbers: digit runs of 8+ that aren't a date, a year range or an amount
  t = t.replace(PHONE, (m) => {
    const digits = m.replace(/\D/g, "");
    const s = m.trim();
    if (digits.length < 8 || /^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(s) || /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(s) || /^\d{1,3}([,.]\d{3})+([.,]\d{2})?$/.test(s)) return m;
    removed++;
    return "[number]";
  });
  t = t.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => dates[Number(i)] ?? "");
  t = t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return { text: t.slice(0, LEGAL_LIMITS.docChars), removed };
}

const norm = (s: string) => s.toLowerCase().replace(/[“”"'’‘]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Is the quote Naomi gave really in the contract? (Loose about quotes, case and spacing; a long quote needs
 *  its first eight words in a row.) */
export function quoteFound(quote: string, contract: string): boolean {
  const q = norm(quote);
  if (q.length < 8) return false;
  const c = norm(contract);
  if (c.includes(q)) return true;
  const words = q.split(" ");
  return words.length > 8 && c.includes(words.slice(0, 8).join(" "));
}
export function checkQuotes(r: ReviewResult, contract: string): ReviewResult {
  return { ...r, clauses: r.clauses.map((c) => ({ ...c, found: quoteFound(c.quote, contract) })) };
}
export function levelCounts(r: ReviewResult): Record<Level, number> {
  const n = { red: 0, amber: 0, green: 0 };
  for (const c of r.clauses) n[c.level]++;
  return n;
}
/** Red first, then amber, then green, keeping the contract's order inside each. */
export function sortClauses(cs: Clause[]): Clause[] {
  const o = { red: 0, amber: 1, green: 2 } as const;
  return cs.map((c, i) => ({ c, i })).sort((a, b) => o[a.c.level] - o[b.c.level] || a.i - b.i).map((x) => x.c);
}

// ---- dates: the notice deadline, worked out here ----------------------------------------------------------------

const DAY = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
/** The last day to give notice before the term ends (and, if it renews, rolls on). */
export function noticeDeadline(term: Term | null): string {
  if (!term?.end || !term.noticeDays) return "";
  const end = Date.parse(`${term.end}T00:00:00Z`);
  return Number.isFinite(end) ? isoDay(end - term.noticeDays * DAY) : "";
}
export interface KeyDate {
  date: string;
  what: string;
  note: string;
  /** which contract it's from */
  file: string;
  /** worked out in code rather than read from the contract */
  computed?: boolean;
}
export function keyDates(docs: ContractDoc[]): KeyDate[] {
  const out: KeyDate[] = [];
  for (const d of docs) {
    const r = d.review;
    if (!r) continue;
    const nd = noticeDeadline(r.term);
    // the notice deadline is worked out below, in code: Naomi's own version of it (same date, or none) goes
    for (const x of r.dates) {
      if (nd && (x.date === nd || (!x.date && /notice|renew|cancel/i.test(x.what)))) continue;
      out.push({ date: x.date, what: x.what, note: x.note, file: d.file });
    }
    if (nd) out.push({ date: nd, what: r.term?.renews ? "Last day to cancel before it renews" : "Last day to give notice", note: `${r.term?.noticeDays} days before the end date (${r.term?.end}), worked out here`, file: d.file, computed: true });
    if (r.term?.end && !r.dates.some((x) => x.date === r.term?.end)) out.push({ date: r.term.end, what: r.term.renews ? "The term ends and renews" : "The term ends", note: "", file: d.file });
  }
  const seen = new Set<string>();
  return out
    .filter((x) => {
      const k = `${x.file}|${x.date}|${norm(x.what)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
}
export function dateEvents(ds: KeyDate[]): { date: string; title: string; description: string; uid: string }[] {
  return ds.filter((d) => d.date).map((d, i) => ({ date: d.date, title: d.what, description: [d.note, `From: ${d.file}`].filter(Boolean).join("\n"), uid: `legal-${d.date}-${i}-${norm(d.what).slice(0, 24).replace(/ /g, "-")}` }));
}

// ---- comparing two versions, with no AI --------------------------------------------------------------------------

/** A contract cut into clauses: numbered lines and paragraphs. */
export function clausesOf(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n\s*\n|\n(?=\s*(?:\d+(?:\.\d+)*[.)]?|\([a-z]\)|[A-Z][A-Z ]{3,}:?)\s)/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 1);
}
function lcs<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): [number, number][] {
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs: [number, number][] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { pairs.push([i, j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}
function similarity(a: string, b: string): number {
  const wa = new Set(norm(a).split(" ")), wb = new Set(norm(b).split(" "));
  let both = 0;
  for (const w of wa) if (wb.has(w)) both++;
  return both / Math.max(1, Math.max(wa.size, wb.size));
}
export type WordPart = { t: string; k: "same" | "add" | "del" };
/** Word by word, what changed inside one clause. */
export function wordDiff(a: string, b: string): WordPart[] {
  const wa = a.split(/(\s+)/).filter(Boolean), wb = b.split(/(\s+)/).filter(Boolean);
  if (wa.length * wb.length > 250_000) return [{ t: a, k: "del" }, { t: " ", k: "same" }, { t: b, k: "add" }];
  const pairs = lcs(wa, wb, (x, y) => x === y);
  const out: WordPart[] = [];
  let i = 0, j = 0;
  const push = (t: string, k: WordPart["k"]) => {
    const last = out[out.length - 1];
    if (last && last.k === k) last.t += t;
    else out.push({ t, k });
  };
  for (const [pi, pj] of [...pairs, [wa.length, wb.length] as [number, number]]) {
    while (i < pi) push(wa[i++], "del");
    while (j < pj) push(wb[j++], "add");
    if (pi < wa.length) { push(wa[pi], "same"); i = pi + 1; j = pj + 1; }
  }
  return out;
}
export type DiffRow = { k: "same"; a: string } | { k: "added"; b: string } | { k: "removed"; a: string } | { k: "changed"; a: string; b: string; words: WordPart[] };
/** Clause by clause: what's the same, added, removed or changed (changed ones get a word-by-word diff). */
export function diffContracts(a: string, b: string): DiffRow[] {
  const ca = clausesOf(a.slice(0, LEGAL_LIMITS.compareChars)).slice(0, 400), cb = clausesOf(b.slice(0, LEGAL_LIMITS.compareChars)).slice(0, 400);
  const pairs = lcs(ca, cb, (x, y) => norm(x) === norm(y));
  const rows: DiffRow[] = [];
  let i = 0, j = 0;
  const flush = (ei: number, ej: number) => {
    const dels = ca.slice(i, ei), adds = cb.slice(j, ej);
    // pair up removed and added clauses that are mostly the same words: those were changed
    const used = new Set<number>();
    for (const d of dels) {
      let best = -1, score = 0.45;
      adds.forEach((x, k) => {
        if (used.has(k)) return;
        const s = similarity(d, x);
        if (s > score) { score = s; best = k; }
      });
      if (best >= 0) {
        used.add(best);
        rows.push({ k: "changed", a: d, b: adds[best], words: wordDiff(d, adds[best]) });
      } else rows.push({ k: "removed", a: d });
    }
    adds.forEach((x, k) => { if (!used.has(k)) rows.push({ k: "added", b: x }); });
    i = ei;
    j = ej;
  };
  for (const [pi, pj] of pairs) {
    flush(pi, pj);
    rows.push({ k: "same", a: ca[pi] });
    i = pi + 1;
    j = pj + 1;
  }
  flush(ca.length, cb.length);
  return rows;
}

// ---- where to check a name (links kept here, not written by the model) ------------------------------------------

export const NAME_CHECK_SOURCES: { name: string; url: string; what: string }[] = [
  { name: "WIPO Global Brand Database", url: "https://branddb.wipo.int/", what: "Trademarks from many countries in one search" },
  { name: "USPTO trademark search", url: "https://tmsearch.uspto.gov/", what: "Trademarks in the United States" },
  { name: "EUIPO eSearch", url: "https://euipo.europa.eu/eSearch/", what: "Trademarks across the European Union" },
  { name: "UK IPO trademark search", url: "https://trademarks.ipo.gov.uk/ipo-tmtext", what: "Trademarks in the United Kingdom" },
  { name: "ICANN lookup", url: "https://lookup.icann.org/", what: "Who has the domain" },
];
