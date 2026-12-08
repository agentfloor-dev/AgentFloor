// Legal Desk level 2: from checking contracts to getting them signed and kept on track. Worked out by code
// here: what a signing request's status is and the fingerprint (SHA-256) of what was signed, where each of
// Declan's changes goes in the contract and the Word file with real tracked changes, when a contract that
// renews on its own really ends and what falls due in the next 30, 60 and 90 days, and what a website loads
// (trackers, cookies, forms, a cookie banner) compared with its privacy policy. The AI only writes Declan's
// new wording and Wesley's email; it never decides a date, a status or a scan finding.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { ContractDoc, KeyDate, Level, ReviewResult, SiteTerms, Term } from "./legal";

export const LEGAL2 = {
  /** a signing page stays online this long (sign and download the signed copy before then) */
  signDays: 120,
  maxBody: 40_000,
  maxSigners: 4,
  /** a drawn signature as a PNG data URL */
  sigChars: 160_000,
  reportsToHide: 3,
  redlineMax: 12,
  scanBytes: 1_500_000,
  scanTimeoutMs: 8000,
  policyChars: 30_000,
  horizonDays: 90,
} as const;

const DAY_MS = 86_400_000;
/** a real calendar day: Date.parse rolls 2026-02-31 over to March, so check it comes back the same */
const safeDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** add whole months, keeping the day (or the month's last day: Jan 31 + 1 month = Feb 28) */
export function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
}

// ---- 1 contracts signed online ---------------------------------------------------------------------------------

export const signIdSchema = z.string().regex(/^[0-9a-f]{16}$/);
export const signKeySchema = z.string().regex(/^[0-9a-f]{24}$/);
export const signerSchema = z.object({ role: z.string().trim().min(1, "Give each signer a role, like Client.").max(40), name: z.string().trim().max(80).default("") });
export const signDocSchema = z.object({
  title: z.string().trim().min(3, "Give the contract a title.").max(120),
  /** the business sending it */
  from: z.string().trim().min(2, "Add your business name.").max(80),
  /** the contract in Markdown (headings, lists, bold), shown as written */
  body: z.string().trim().min(200, "The contract is too short to sign.").max(LEGAL2.maxBody, "The contract is too long to sign here."),
  signers: z.array(signerSchema).min(1).max(LEGAL2.maxSigners),
});
export type SignDoc = z.infer<typeof signDocSchema>;
export const signPublishSchema = z.object({ visitorId: visitorIdSchema, doc: signDocSchema });
export const signOwnerSchema = z.object({ token: z.string().min(16).max(64) });
export const signSubmitSchema = z.object({
  key: signKeySchema,
  name: z.string().trim().min(2, "Type your full name.").max(80),
  consent: z.literal(true),
  signature: z
    .string()
    .max(LEGAL2.sigChars)
    .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/, "Draw your signature."),
  /** the fingerprint of the text the signer saw: it must still be the one stored */
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export const signViewSchema = z.object({ key: signKeySchema });

/** What the fingerprint is taken of: the title and the text, exactly as shown on the page. */
export const signHashInput = (d: Pick<SignDoc, "title" | "body">) => `${d.title}\n\n${d.body}`;

/** Placeholders a contract still has ([client name], [amount]): it can't go out for signing with any left. */
export const blanksLeft = (s: string) => [...new Set((s.match(/\[[^\]\n]{1,60}\]/g) ?? []).filter((x) => !/^\[(x| )\]$/i.test(x)))];

export interface SignerTrack {
  role: string;
  /** the name typed when signing, or the name the sender gave */
  name: string;
  openedAt: number | null;
  signedAt: number | null;
}
export interface SignTrack {
  online: boolean;
  hidden: boolean;
  voided: boolean;
  doneAt: number | null;
  expiresAt: number;
  hash: string;
  signers: SignerTrack[];
}
export interface SignRec {
  id: string;
  token: string;
  title: string;
  hash: string;
  /** one private link per signer */
  links: { role: string; url: string }[];
  publishedAt: number;
  track: SignTrack;
}
/** the signed copy (owner only): each signature with when and from where */
export interface SignedSigner {
  /** which signer in the contract's list */
  idx: number;
  role: string;
  name: string;
  signedAt: number;
  openedAt: number | null;
  signature: string;
  /** a short, one-way fingerprint of the network it was signed from (never the address itself) */
  network: string;
  device: string;
}
export interface SignedCopy {
  doc: SignDoc;
  hash: string;
  createdAt: number;
  doneAt: number | null;
  signers: SignedSigner[];
}

export type SignStage = "sent" | "opened" | "signing" | "done" | "void" | "offline";
export function signStage(t: SignTrack): { stage: SignStage; signed: number; of: number; label: string } {
  const of = t.signers.length;
  const signed = t.signers.filter((s) => s.signedAt).length;
  if (t.voided) return { stage: "void", signed, of, label: "Cancelled" };
  if (t.doneAt || (of > 0 && signed === of)) return { stage: "done", signed, of, label: "Signed by everyone" };
  if (!t.online) return { stage: "offline", signed, of, label: t.hidden ? "Hidden after reports" : "Expired" };
  if (signed > 0) return { stage: "signing", signed, of, label: `${signed} of ${of} signed` };
  if (t.signers.some((s) => s.openedAt)) return { stage: "opened", signed, of, label: "Opened" };
  return { stage: "sent", signed, of, label: "Sent" };
}

/** A short browser and system name from a user agent ("Safari on iPhone"), for the certificate. */
export function deviceOf(ua: string): string {
  const u = ua || "";
  const b = /Edg\//.test(u) ? "Edge" : /OPR\/|Opera/.test(u) ? "Opera" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "A browser";
  const o = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Mac OS X|Macintosh/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : /Linux/.test(u) ? "Linux" : "";
  return o ? `${b} on ${o}` : b;
}

// ---- 2 the redline -------------------------------------------------------------------------------------------

export const redlineClauseSchema = z.object({
  ref: z.string().max(20).default(""),
  topic: z.string().max(60),
  level: z.enum(["red", "amber"]),
  quote: z.string().max(400),
  means: z.string().max(400).default(""),
  ask: z.string().max(400).default(""),
});
export const redlineSchema = z.object({
  token: z.string().min(10).max(300),
  side: z.string().trim().max(1200).default(""),
  /** the contract as Naomi saw it (names and numbers already taken out in the browser) */
  text: z.string().min(200).max(20_000),
  clauses: z.array(redlineClauseSchema).min(1).max(LEGAL2.redlineMax),
});
export interface Change {
  ref: string;
  /** the words to take out, copied from the contract */
  quote: string;
  /** the words to put in instead */
  replacement: string;
  why: string;
}
export interface Redline {
  changes: Change[];
  email: { subject: string; body: string };
  madeAt: number;
}
const str = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const line = (v: unknown, max = 400) => str(v, max).replace(/\s+/g, " ");
function jsonObj(text: string): Record<string, unknown> | null {
  const m = text.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v: unknown = JSON.parse(m[0]);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
export function parseRedline(text: string, now = Date.now()): Redline | null {
  const j = jsonObj(text);
  if (!j || !Array.isArray(j.changes)) return null;
  const changes = (j.changes as unknown[])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => ({ ref: line(c.ref, 20), quote: line(c.quote, 600), replacement: str(c.replacement, 1500).replace(/\s*\n\s*/g, " "), why: line(c.why, 400) }))
    .filter((c) => c.quote.length >= 8 && c.replacement && c.replacement !== c.quote)
    .slice(0, LEGAL2.redlineMax);
  if (!changes.length) return null;
  const e = j.email && typeof j.email === "object" ? (j.email as Record<string, unknown>) : {};
  return { changes, email: { subject: line(e.subject, 160), body: str(e.body, 4000) }, madeAt: now };
}

/** The contract as paragraphs (lines a PDF broke in the middle of a sentence are joined back up). */
export function paragraphsOf(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n\s*\n|\n(?=\s*(?:#{1,4}\s|\d+(?:\.\d+)*[.)]?\s|\([a-z]\)\s|[-*•]\s))/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").replace(/^#{1,4}\s+/, "").trim())
    .filter(Boolean);
}
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Where the quote is in the paragraph: loose about case, quotes, punctuation and spacing, strict about the words. */
export function locate(para: string, quote: string): { start: number; end: number } | null {
  const words = quote.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < 2) return null;
  const re = new RegExp(words.map(reEsc).join("[^\\p{L}\\p{N}]+"), "iu");
  const m = re.exec(para);
  if (!m) return null;
  let start = m.index, end = m.index + m[0].length;
  // punctuation at either end of the quote goes with it ("…losses." replaced by "…business." leaves one full stop)
  const tail = /[^\p{L}\p{N}\s]+$/u.exec(quote.trim())?.[0] ?? "";
  if (tail && para.startsWith(tail, end)) end += tail.length;
  const head = /^[^\p{L}\p{N}\s]+/u.exec(quote.trim())?.[0] ?? "";
  if (head && start >= head.length && para.slice(start - head.length, start) === head) start -= head.length;
  return { start, end };
}
export interface Placed extends Change {
  para: number;
  start: number;
  end: number;
}
/** Each change in its place; the ones whose words aren't in the contract (or overlap another) are kept apart. */
export function placeChanges(paras: string[], changes: Change[]): { placed: Placed[]; unplaced: Change[] } {
  const placed: Placed[] = [];
  const unplaced: Change[] = [];
  for (const c of changes) {
    let hit: Placed | null = null;
    for (let i = 0; i < paras.length && !hit; i++) {
      const at = locate(paras[i], c.quote);
      if (at && !placed.some((p) => p.para === i && at.start < p.end && p.start < at.end)) hit = { ...c, para: i, ...at };
    }
    if (hit) placed.push(hit);
    else unplaced.push(c);
  }
  return { placed, unplaced };
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const run = (t: string, rpr = "") => (t ? `<w:r>${rpr}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>` : "");
const heading = (p: string) => /^(?:\d+(?:\.\d+)*[.)]?\s+)?[A-Z][A-Z0-9 ,&'’()-]{2,60}$/.test(p) || /^#{1,4}\s/.test(p);

/** The Word parts of a redline: the contract with each change as a tracked deletion and insertion (Accept or
 *  Reject in Word), Declan's reason as a comment on it, and the changes that couldn't be placed at the end. */
export function redlineParts(text: string, changes: Change[], o: { author: string; date: string; title: string }): { document: string; comments: string; placed: number; unplaced: Change[] } {
  const paras = paragraphsOf(text);
  const { placed, unplaced } = placeChanges(paras, changes);
  const date = o.date.replace(/\.\d+Z$/, "Z");
  const au = xml(o.author);
  let rev = 1;
  const comments: string[] = [];
  const body: string[] = [`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${run(o.title)}</w:p>`];
  paras.forEach((p, i) => {
    const mine = placed.filter((c) => c.para === i).sort((a, b) => a.start - b.start);
    const bold = heading(p) ? "<w:rPr><w:b/></w:rPr>" : "";
    let at = 0;
    let out = "";
    for (const c of mine) {
      const cid = comments.length;
      out += run(p.slice(at, c.start), bold);
      out += `<w:commentRangeStart w:id="${cid}"/>`;
      out += `<w:del w:id="${rev++}" w:author="${au}" w:date="${date}"><w:r>${bold}<w:delText xml:space="preserve">${xml(p.slice(c.start, c.end))}</w:delText></w:r></w:del>`;
      out += `<w:ins w:id="${rev++}" w:author="${au}" w:date="${date}">${run(c.replacement, bold)}</w:ins>`;
      out += `<w:commentRangeEnd w:id="${cid}"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${cid}"/></w:r>`;
      comments.push(`<w:comment w:id="${cid}" w:author="${au}" w:date="${date}" w:initials="DA"><w:p>${run(c.why || "Suggested change.")}</w:p></w:comment>`);
      at = c.end;
    }
    out += run(p.slice(at), bold);
    body.push(`<w:p>${out}</w:p>`);
  });
  if (unplaced.length) {
    body.push(`<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>${run("Changes to make by hand")}</w:p>`);
    body.push(`<w:p>${run("These words weren't found in the contract word for word, so they're not tracked above. Find the clause and make the change yourself.", "<w:rPr><w:i/></w:rPr>")}</w:p>`);
    for (const c of unplaced) {
      body.push(`<w:p>${run(`${c.ref ? `${c.ref}: ` : ""}`, "<w:rPr><w:b/></w:rPr>")}${run(`Replace “${c.quote}” with “${c.replacement}”.`)}${c.why ? run(` ${c.why}`, '<w:rPr><w:color w:val="64748B"/></w:rPr>') : ""}</w:p>`);
    }
  }
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W_NS}"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const commentsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="${W_NS}">${comments.join("")}</w:comments>`;
  return { document, comments: commentsXml, placed: placed.length, unplaced };
}

/** The other files of a .docx with tracked changes and comments (the package around redlineParts). */
export const REDLINE_PACKAGE = {
  contentTypes: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>`,
  rels: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  docRels: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`,
  // track changes stays on, so the other side's edits show up as tracked changes too
  settings: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${W_NS}"><w:trackRevisions/></w:settings>`,
  styles: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="1F2937"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:color w:val="14532D"/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style><w:style w:type="character" w:styleId="CommentReference"><w:name w:val="annotation reference"/><w:rPr><w:sz w:val="16"/></w:rPr></w:style></w:styles>`,
};

export function redlineEmailText(r: Redline): string {
  return [r.email.subject ? `Subject: ${r.email.subject}` : "", r.email.body].filter(Boolean).join("\n\n");
}
export function redlineMarkdown(file: string, r: Redline): string {
  return [
    `### Redline: ${file}`,
    ...r.changes.map((c) => `**${c.ref || "Clause"}**\n\n- Take out: “${c.quote}”\n- Put in: “${c.replacement}”${c.why ? `\n- Why: ${c.why}` : ""}`),
    r.email.body ? `### The email\n\n${redlineEmailText(r)}` : "",
  ].filter(Boolean).join("\n\n");
}

// ---- 3 the contract library and what falls due ------------------------------------------------------------------

export interface Obligation {
  what: string;
  /** whose job it is */
  who: "you" | "them" | "both";
  /** the first (or only) time, YYYY-MM-DD, or "" when the contract gives a rule instead of a date */
  date: string;
  every: "" | "week" | "month" | "quarter" | "year";
  /** the money paid each time, when the contract states it (for a payment) */
  amount?: number | null;
}
export function parseObligations(v: unknown): Obligation[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((o) => {
      const who = line(o.who, 10).toLowerCase();
      const every = line(o.every, 10).toLowerCase();
      const date = line(o.date, 10);
      const amount = typeof o.amount === "number" && Number.isFinite(o.amount) && o.amount > 0 && o.amount < 1e9 ? Math.round(o.amount * 100) / 100 : null;
      return {
        what: line(o.what, 200),
        who: (who === "them" || who === "both" ? who : "you") as Obligation["who"],
        date: safeDay(date) ? date : "",
        every: (["week", "month", "quarter", "year"].includes(every) ? every : "") as Obligation["every"],
        ...(amount ? { amount } : {}),
      };
    })
    .filter((o) => o.what)
    .slice(0, 12);
}

/** How long one term is, in months (a year when the contract gives no start date). */
export function termMonths(term: Term): number {
  if (!term.start || !safeDay(term.start) || !safeDay(term.end)) return 12;
  return Math.max(1, Math.round((dayNum(term.end) - dayNum(term.start)) / 30.44));
}
/** When the term really ends: a contract that renews on its own rolls on by its own length past today. */
export function currentEnd(term: Term | null | undefined, today: string): { end: string; rolled: number } {
  if (!term?.end || !safeDay(term.end)) return { end: "", rolled: 0 };
  if (!term.renews || term.end >= today) return { end: term.end, rolled: 0 };
  const months = termMonths(term);
  let end = term.end;
  let rolled = 0;
  while (end < today && rolled < 400) {
    end = addMonths(term.end, months * (rolled + 1));
    rolled++;
  }
  return { end, rolled };
}

const STEP: Record<Exclude<Obligation["every"], "">, (d: string, n: number) => string> = {
  week: (d, n) => addDays(d, 7 * n),
  month: (d, n) => addMonths(d, n),
  quarter: (d, n) => addMonths(d, 3 * n),
  year: (d, n) => addMonths(d, 12 * n),
};
/** Every time an obligation falls due between two days (a repeating one from its first date on). */
export function occurrences(o: Obligation, from: string, to: string): string[] {
  if (!o.date) return [];
  if (!o.every) return o.date >= from && o.date <= to ? [o.date] : [];
  const out: string[] = [];
  for (let n = 0, d = o.date; d <= to && n < 600; n++, d = STEP[o.every](o.date, n)) if (d >= from) out.push(d);
  return out;
}

export interface Due {
  date: string;
  what: string;
  note: string;
  file: string;
  /** days from today (negative: already past) */
  days: number;
  kind: "notice" | "end" | "date" | "obligation";
  who?: Obligation["who"];
  computed: boolean;
}
export type Bucket = "past" | "30" | "60" | "90" | "later";
export const bucketOf = (days: number): Bucket => (days < 0 ? "past" : days <= 30 ? "30" : days <= 60 ? "60" : days <= 90 ? "90" : "later");

/** Everything that falls due across the contracts, from 30 days back to the horizon: the end date (rolled on
 *  for a contract that renews), the last day to give notice before it, the contract's own dates and each time
 *  an obligation repeats. Sorted by date. */
export function dueList(docs: ContractDoc[], today: string, horizon: number = LEGAL2.horizonDays): Due[] {
  const from = addDays(today, -30), to = addDays(today, horizon);
  const out: Due[] = [];
  const add = (d: Omit<Due, "days">) => {
    if (d.date && d.date >= from && d.date <= to) out.push({ ...d, days: dayNum(d.date) - dayNum(today) });
  };
  for (const doc of docs) {
    const r = doc.review;
    if (!r) continue;
    const { end, rolled } = currentEnd(r.term, today);
    if (end) {
      add({ date: end, what: r.term?.renews ? "Ends and renews on its own" : "The contract ends", note: rolled ? `Renewed ${rolled} time${rolled === 1 ? "" : "s"} since ${r.term?.end}, worked out here` : "", file: doc.file, kind: "end", computed: rolled > 0 });
      if (r.term?.noticeDays) {
        const notice = addDays(end, -r.term.noticeDays);
        add({ date: notice, what: r.term.renews ? "Last day to cancel before it renews" : "Last day to give notice", note: `${r.term.noticeDays} days before ${end}, worked out here`, file: doc.file, kind: "notice", computed: true });
        // too late to stop this renewal: the next chance is before the term after it
        if (r.term.renews && notice < today) {
          const next = addMonths(end, termMonths(r.term));
          add({ date: addDays(next, -r.term.noticeDays), what: "Last day to cancel before the next renewal", note: `${r.term.noticeDays} days before ${next}, worked out here`, file: doc.file, kind: "notice", computed: true });
        }
      }
    }
    for (const d of r.dates) if (d.date && d.date !== r.term?.end) add({ date: d.date, what: d.what, note: d.note, file: doc.file, kind: "date", computed: false });
    for (const o of r.obligations ?? []) for (const d of occurrences(o, from, to)) add({ date: d, what: o.what, note: o.every ? `Every ${o.every}` : "", file: doc.file, kind: "obligation", who: o.who, computed: !!o.every });
  }
  const seen = new Set<string>();
  return out
    .filter((d) => {
      const k = `${d.file}|${d.date}|${d.what.toLowerCase()}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.file.localeCompare(b.file));
}

export interface LibraryRow {
  file: string;
  title: string;
  counts: Record<Level, number>;
  end: string;
  renews: boolean;
  notice: string;
  status: "active" | "ending" | "ended" | "open";
  next: Due | null;
}
export function libraryRows(docs: ContractDoc[], today: string): LibraryRow[] {
  const due = dueList(docs, today, 3650).filter((d) => d.days >= 0);
  return docs
    .filter((d) => d.review)
    .map((d) => {
      const r = d.review as ReviewResult;
      const counts = { red: 0, amber: 0, green: 0 };
      for (const c of r.clauses) counts[c.level]++;
      const { end } = currentEnd(r.term, today);
      let notice = end && r.term?.noticeDays ? addDays(end, -r.term.noticeDays) : "";
      if (notice && notice < today && r.term?.renews && r.term.noticeDays) notice = addDays(addMonths(end, termMonths(r.term)), -r.term.noticeDays);
      const left = end ? dayNum(end) - dayNum(today) : null;
      const status: LibraryRow["status"] = left === null ? "open" : left < 0 ? "ended" : left <= LEGAL2.horizonDays ? "ending" : "active";
      return { file: d.file, title: r.title || d.file, counts, end, renews: !!r.term?.renews, notice, status, next: due.find((x) => x.file === d.file) ?? null };
    });
}
export function dueEvents(ds: Due[]): { date: string; title: string; description: string; uid: string }[] {
  return ds.filter((d) => d.days >= 0).map((d, i) => ({ date: d.date, title: d.what, description: [d.note, `From: ${d.file}`].filter(Boolean).join("\n"), uid: `legal2-${d.date}-${i}-${d.what.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}` }));
}
export const dueToKeyDates = (ds: Due[]): KeyDate[] => ds.map((d) => ({ date: d.date, what: d.what, note: d.note, file: d.file, computed: d.computed }));

// ---- 4 the live privacy scan ---------------------------------------------------------------------------------

export const scanSchema = z.object({ token: z.string().min(10).max(300), url: z.string().trim().min(4).max(300) });

type TrackerKind = "analytics" | "ads" | "session-replay" | "chat" | "embed" | "fonts" | "payments" | "captcha" | "tag-manager";
export const TRACKERS: { id: string; name: string; kind: TrackerKind; consent: boolean; re: RegExp }[] = [
  { id: "ga", name: "Google Analytics", kind: "analytics", consent: true, re: /google-analytics\.com|googletagmanager\.com\/gtag\/js|gtag\(\s*['"]config['"]\s*,\s*['"](?:G|UA)-/i },
  { id: "gtm", name: "Google Tag Manager", kind: "tag-manager", consent: true, re: /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/ },
  { id: "gads", name: "Google Ads", kind: "ads", consent: true, re: /googleadservices\.com|googlesyndication\.com|doubleclick\.net|gtag\(\s*['"]config['"]\s*,\s*['"]AW-/i },
  { id: "meta", name: "Meta Pixel", kind: "ads", consent: true, re: /connect\.facebook\.net\/[^"']*fbevents|fbq\(\s*['"]init/i },
  { id: "tiktok", name: "TikTok Pixel", kind: "ads", consent: true, re: /analytics\.tiktok\.com|ttq\.load\(/i },
  { id: "linkedin", name: "LinkedIn Insight", kind: "ads", consent: true, re: /snap\.licdn\.com|_linkedin_partner_id/i },
  { id: "x", name: "X (Twitter) Pixel", kind: "ads", consent: true, re: /static\.ads-twitter\.com|twq\(\s*['"]config/i },
  { id: "pinterest", name: "Pinterest Tag", kind: "ads", consent: true, re: /s\.pinimg\.com\/ct\/core\.js|pintrk\(/i },
  { id: "hotjar", name: "Hotjar", kind: "session-replay", consent: true, re: /static\.hotjar\.com|hotjar\.com\/c\/hotjar/i },
  { id: "clarity", name: "Microsoft Clarity", kind: "session-replay", consent: true, re: /clarity\.ms\/tag/i },
  { id: "mixpanel", name: "Mixpanel", kind: "analytics", consent: true, re: /cdn\.mxpnl\.com|mixpanel\.init\(/i },
  { id: "segment", name: "Segment", kind: "analytics", consent: true, re: /cdn\.segment\.com\/analytics/i },
  { id: "amplitude", name: "Amplitude", kind: "analytics", consent: true, re: /cdn\.amplitude\.com|amplitude\.getInstance|amplitude\.init/i },
  { id: "posthog", name: "PostHog", kind: "analytics", consent: true, re: /posthog\.init\(|[a-z]+\.posthog\.com/i },
  { id: "plausible", name: "Plausible", kind: "analytics", consent: false, re: /plausible\.io\/js/i },
  { id: "fathom", name: "Fathom", kind: "analytics", consent: false, re: /cdn\.usefathom\.com/i },
  { id: "umami", name: "Umami", kind: "analytics", consent: false, re: /umami\.is\/script|data-website-id=["'][0-9a-f-]{36}/i },
  { id: "cfa", name: "Cloudflare Web Analytics", kind: "analytics", consent: false, re: /static\.cloudflareinsights\.com\/beacon/i },
  { id: "intercom", name: "Intercom", kind: "chat", consent: true, re: /widget\.intercom\.io|intercomSettings/i },
  { id: "crisp", name: "Crisp", kind: "chat", consent: true, re: /client\.crisp\.chat/i },
  { id: "tawk", name: "Tawk.to", kind: "chat", consent: true, re: /embed\.tawk\.to/i },
  { id: "hubspot", name: "HubSpot", kind: "analytics", consent: true, re: /js\.hs-scripts\.com|js\.hs-analytics\.net|hsforms\.net/i },
  { id: "youtube", name: "YouTube embed", kind: "embed", consent: true, re: /youtube\.com\/embed\//i },
  { id: "vimeo", name: "Vimeo embed", kind: "embed", consent: false, re: /player\.vimeo\.com\/video/i },
  { id: "maps", name: "Google Maps embed", kind: "embed", consent: true, re: /google\.com\/maps\/embed|maps\.googleapis\.com/i },
  { id: "gfonts", name: "Google Fonts", kind: "fonts", consent: false, re: /fonts\.googleapis\.com|fonts\.gstatic\.com/i },
  { id: "stripe", name: "Stripe", kind: "payments", consent: false, re: /js\.stripe\.com|buy\.stripe\.com/i },
  { id: "paypal", name: "PayPal", kind: "payments", consent: false, re: /paypal\.com\/sdk\/js|paypalobjects\.com/i },
  { id: "recaptcha", name: "Google reCAPTCHA", kind: "captcha", consent: false, re: /google\.com\/recaptcha|gstatic\.com\/recaptcha/i },
  { id: "turnstile", name: "Cloudflare Turnstile", kind: "captcha", consent: false, re: /challenges\.cloudflare\.com\/turnstile/i },
];
export const CONSENT_TOOLS: { name: string; re: RegExp }[] = [
  { name: "Cookiebot", re: /consent\.cookiebot\.com|cookiebot/i },
  { name: "OneTrust", re: /cdn\.cookielaw\.org|onetrust/i },
  { name: "Osano", re: /cmp\.osano\.com/i },
  { name: "Termly", re: /app\.termly\.io/i },
  { name: "iubenda", re: /cdn\.iubenda\.com|iubenda/i },
  { name: "CookieYes", re: /cdn-cookieyes\.com|cookieyes/i },
  { name: "Complianz", re: /complianz/i },
  { name: "Usercentrics", re: /usercentrics\.eu|usercentrics/i },
  { name: "Klaro", re: /klaro(?:\.min)?\.js|klaroConfig/i },
  { name: "Didomi", re: /sdk\.privacy-center\.org|didomi/i },
  { name: "Quantcast Choice", re: /quantcast\.mgr\.consensu\.org|cmp\.quantcast\.com/i },
  { name: "Shopify cookie banner", re: /shopify-pc__banner|consent-tracking-api/i },
  { name: "Silktide", re: /silktide-consent-manager|silktideCookieBanner/i },
  { name: "Cookie Consent (Orest Bida)", re: /cookieconsent(?:\.umd)?(?:\.min)?\.js|vanilla-cookieconsent/i },
  { name: "Osano Cookie Consent", re: /cookieconsent\.min\.js|window\.cookieconsent/i },
];

export interface ScanCookie {
  name: string;
  /** what it's probably for, from its name */
  use: "essential" | "analytics" | "ads" | "unknown";
  secure: boolean;
  httpOnly: boolean;
  sameSite: string;
  /** max-age or expires, in days (null: ends with the session) */
  days: number | null;
}
export interface ScanResult {
  url: string;
  finalUrl: string;
  https: boolean;
  status: number;
  title: string;
  trackers: { id: string; name: string; kind: TrackerKind; consent: boolean }[];
  cookies: ScanCookie[];
  forms: { count: number; fields: string[]; newsletter: boolean; password: boolean; upload: boolean };
  consentTool: string;
  privacyLink: string;
  termsLink: string;
  /** the page loads tags we can't see from its HTML (a tag manager) */
  hidden: boolean;
  /** the site's own privacy policy, when it links one on the same site (text only) */
  policyText: string;
  scannedAt: number;
}

const COOKIE_USE: [RegExp, ScanCookie["use"]][] = [
  [/^(_ga|_gid|_gat|__utm[a-z]|_hj|_clck|_clsk|mp_|ajs_|amp_|ph_|_pk_|__hstc|hubspotutk|__hssc|__hssrc)/i, "analytics"],
  [/^(_fbp|_fbc|fr|_gcl_|_gac_|IDE|test_cookie|_ttp|_tt_|li_|bcookie|lidc|_pin_|_uetsid|_uetvid|MUID|personalization_id|guest_id)/i, "ads"],
  [/^(__stripe_|__cf_bm|cf_clearance|__cflb|csrf|_csrf|xsrf|XSRF-TOKEN|PHPSESSID|JSESSIONID|ASP\.NET_SessionId|session|sessionid|connect\.sid|_session|wp-settings|wordpress_|cart|_shopify_s|_shopify_y|secure_customer_sig|localization|cookie_?consent|CookieConsent|OptanonConsent|cookieyes-consent|cmplz_|euconsent)/i, "essential"],
];
export function cookieUse(name: string): ScanCookie["use"] {
  for (const [re, use] of COOKIE_USE) if (re.test(name)) return use;
  return "unknown";
}
/** One Set-Cookie header, read: its name, flags and how long it lasts. */
export function parseSetCookie(h: string, now = Date.now()): ScanCookie | null {
  const parts = h.split(";").map((s) => s.trim());
  const name = (parts[0] ?? "").split("=")[0]?.trim();
  if (!name || name.length > 120) return null;
  const attr = (k: string) => parts.slice(1).find((p) => p.toLowerCase().startsWith(`${k}=`) || p.toLowerCase() === k);
  let days: number | null = null;
  const ma = attr("max-age")?.split("=")[1];
  const ex = attr("expires")?.slice(8);
  if (ma && /^-?\d+$/.test(ma)) days = Math.max(0, Math.round(Number(ma) / 86400));
  else if (ex && Number.isFinite(Date.parse(ex))) days = Math.max(0, Math.round((Date.parse(ex) - now) / DAY_MS));
  return { name, use: cookieUse(name), secure: !!attr("secure"), httpOnly: !!attr("httponly"), sameSite: attr("samesite")?.split("=")[1] ?? "", days };
}

const textOf = (html: string) =>
  html
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
export const pageText = textOf;

/** A link on the page whose text or address says what it is ("Privacy policy", /privacy). */
export function findLink(html: string, base: string, re: RegExp): string {
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1], label = textOf(m[2]);
    if (re.test(label) || re.test(href)) {
      try {
        const u = new URL(href, base);
        if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
      } catch {
        /* not a link we can follow */
      }
    }
  }
  return "";
}

/** Read a page's HTML and its Set-Cookie headers: the trackers it loads, the cookies it sets, its forms and
 *  fields, a cookie banner tool, and links to its privacy policy and terms. */
export function scanHtml(o: { url: string; finalUrl: string; status: number; html: string; setCookies: string[]; now?: number }): Omit<ScanResult, "policyText" | "scannedAt"> {
  const html = o.html;
  const trackers = TRACKERS.filter((t) => t.re.test(html)).map(({ id, name, kind, consent }) => ({ id, name, kind, consent }));
  const cookies = o.setCookies.map((h) => parseSetCookie(h, o.now)).filter((c): c is ScanCookie => !!c).filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i).slice(0, 40);
  const forms = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  const fields = new Set<string>();
  let newsletter = false, password = false, upload = false;
  for (const f of forms) {
    for (const i of f.matchAll(/<(input|textarea|select)\b([^>]*)>/gi)) {
      const a = i[2].toLowerCase();
      const type = /type\s*=\s*["']?([a-z]+)/.exec(a)?.[1] ?? (i[1].toLowerCase() === "textarea" ? "textarea" : "text");
      const nm = `${/name\s*=\s*["']?([^"'\s>]+)/.exec(a)?.[1] ?? ""} ${/(?:placeholder|aria-label|autocomplete)\s*=\s*["']([^"']+)/.exec(a)?.[1] ?? ""}`;
      if (["hidden", "submit", "button", "checkbox", "radio", "image", "reset", "search"].includes(type)) continue;
      if (type === "email" || /e-?mail/.test(nm)) fields.add("email");
      else if (type === "tel" || /phone|tel|mobile/.test(nm)) fields.add("phone");
      else if (type === "password") (password = true), fields.add("password");
      else if (type === "file") (upload = true), fields.add("file upload");
      else if (/name/.test(nm)) fields.add("name");
      else if (/address|street|city|zip|postal/.test(nm)) fields.add("address");
      else if (/card|cc-|cvc|cvv/.test(nm)) fields.add("card details");
      else if (type === "textarea" || /message|comment/.test(nm)) fields.add("message");
      else if (type === "date" || /birth|dob/.test(nm)) fields.add("date of birth");
    }
    if (/newsletter|subscribe|sign ?up for|mailchimp|klaviyo|convertkit|beehiiv|substack/i.test(f)) newsletter = true;
  }
  const consentTool = CONSENT_TOOLS.find((c) => c.re.test(html))?.name ?? "";
  const title = textOf(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 120);
  return {
    url: o.url,
    finalUrl: o.finalUrl,
    https: o.finalUrl.startsWith("https:"),
    status: o.status,
    title,
    trackers,
    cookies,
    forms: { count: forms.length, fields: [...fields], newsletter, password, upload },
    consentTool,
    privacyLink: findLink(html, o.finalUrl, /privacy|datenschutz|privacidad|confidentialit/i),
    termsLink: findLink(html, o.finalUrl, /\bterms\b|terms of (service|use)|conditions|\btos\b|agb/i),
    hidden: trackers.some((t) => t.kind === "tag-manager"),
  };
}

export interface ScanFinding {
  level: Level;
  text: string;
}
const KIND_WORDS: Record<TrackerKind, RegExp> = {
  analytics: /analytic|statistic|measure|usage data|how (you|visitors) use/i,
  ads: /advertis|marketing|pixel|retarget|remarket|\bads?\b/i,
  "session-replay": /session (replay|record)|heatmap|record(s|ing)? (your|how)/i,
  chat: /chat|live support|messag/i,
  embed: /embed|video|youtube|map/i,
  fonts: /font/i,
  payments: /payment|stripe|paypal|checkout|card/i,
  captcha: /captcha|spam|bot/i,
  "tag-manager": /tag manager|tags/i,
};
const FIELD_WORDS: Record<string, RegExp> = {
  email: /e-?mail/i,
  phone: /phone|telephone|mobile/i,
  name: /\bname\b/i,
  address: /address/i,
  "file upload": /upload|file|attachment/i,
  "card details": /payment|card/i,
  message: /message|enquir|inquir|contact/i,
  password: /account|password|log ?in|sign ?in/i,
  "date of birth": /birth|age/i,
};

/** Is a cookie banner needed? Worked out from what the page loads and sets (for visitors in the EU and UK,
 *  where non-essential cookies and trackers need consent first). */
export function bannerVerdict(s: Pick<ScanResult, "trackers" | "cookies" | "consentTool" | "hidden">): { level: Level; text: string } {
  const need = s.trackers.filter((t) => t.consent).map((t) => t.name);
  const cks = s.cookies.filter((c) => c.use === "analytics" || c.use === "ads").map((c) => c.name);
  if (!need.length && !cks.length) return { level: "green", text: s.hidden ? "No tracker that needs consent was seen, but a tag manager can add some after the page loads: check what it loads." : "Not needed for what we saw: nothing on the page needs consent first (only essential cookies, or none)." };
  const what = [...need, ...cks.map((c) => `the ${c} cookie`)].slice(0, 5).join(", ");
  if (s.consentTool) return { level: "green", text: `You have one (${s.consentTool}). It's needed for ${what}: make sure they wait until a visitor says yes.` };
  return { level: "red", text: `Likely needed if you have visitors in the EU or UK: ${what} need${need.length + cks.length === 1 ? "s" : ""} their consent first, and no cookie banner was found.` };
}

/** What the site does, compared with what its privacy policy says (one finding per gap, worst first). */
export function compareScan(s: ScanResult, policy: string, cookieNotice = ""): ScanFinding[] {
  const out: ScanFinding[] = [];
  const p = `${policy}\n${cookieNotice}`;
  const has = (re: RegExp) => re.test(p);
  if (!p.trim()) out.push({ level: "red", text: "There's no privacy policy to compare with: add one, and link it from every page." });
  else {
    for (const t of s.trackers) {
      if (t.kind === "tag-manager") continue;
      const named = new RegExp(reEsc(t.name.split(" ")[0]), "i").test(p);
      if (!named && !has(KIND_WORDS[t.kind])) out.push({ level: t.consent ? "red" : "amber", text: `The site loads ${t.name}, but the policy never mentions ${t.kind === "ads" ? "advertising or pixels" : t.kind.replace("-", " ")} or ${t.name}.` });
      else if (!named && t.consent) out.push({ level: "amber", text: `The policy talks about ${t.kind.replace("-", " ")} but doesn't name ${t.name}: name the tools you use.` });
    }
    for (const f of s.forms.fields) if (FIELD_WORDS[f] && !has(FIELD_WORDS[f])) out.push({ level: "amber", text: `A form asks for ${f === "file upload" ? "a file upload" : `a visitor's ${f}`}, but the policy doesn't say you collect it.` });
    if (s.forms.newsletter && !has(/newsletter|marketing e-?mails?|unsubscribe/i)) out.push({ level: "amber", text: "There's a newsletter sign-up, but the policy doesn't cover marketing emails or how to unsubscribe." });
    if (s.cookies.length && !has(/cookie/i)) out.push({ level: "amber", text: `The site sets ${s.cookies.length} cookie${s.cookies.length === 1 ? "" : "s"}, but the policy never mentions cookies.` });
    if (!has(/delete|erase|access|correct|rights/i)) out.push({ level: "amber", text: "The policy doesn't say how people can see, correct or delete their data." });
  }
  const b = bannerVerdict(s);
  if (b.level === "red") out.push(b);
  if (!s.privacyLink) out.push({ level: "red", text: "The page has no link to a privacy policy. Put one in the footer of every page." });
  if (!s.https) out.push({ level: "red", text: "The page isn't served over HTTPS, so what visitors type in its forms can be read on the way." });
  for (const c of s.cookies.filter((c) => !c.secure && s.https)) out.push({ level: "amber", text: `The ${c.name} cookie isn't marked Secure.` });
  if (!out.length) out.push({ level: "green", text: "What the site loads and asks for matches what its policy says." });
  const order = { red: 0, amber: 1, green: 2 } as const;
  return out.sort((a, b) => order[a.level] - order[b.level]).slice(0, 16);
}

export function scanMarkdown(s: ScanResult, findings: ScanFinding[], against: string): string {
  const mark = { red: "Fix", amber: "Check", green: "Fine" } as const;
  const b = bannerVerdict(s);
  return [
    `### Privacy scan: ${s.finalUrl}`,
    `Scanned ${new Date(s.scannedAt).toISOString().slice(0, 16).replace("T", " ")} UTC, from the page's HTML and the cookies it sets on the first visit. Compared with: ${against}.`,
    `**Cookie banner:** ${b.text}`,
    `**Trackers and tools (${s.trackers.length})**\n\n${s.trackers.length ? s.trackers.map((t) => `- ${t.name} (${t.kind.replace("-", " ")})${t.consent ? ", needs consent" : ""}`).join("\n") : "- None seen"}`,
    `**Cookies set (${s.cookies.length})**\n\n${s.cookies.length ? s.cookies.map((c) => `- ${c.name}: ${c.use}, ${c.days === null ? "session" : `${c.days} days`}${c.secure ? ", Secure" : ""}${c.httpOnly ? ", HttpOnly" : ""}`).join("\n") : "- None on the first visit"}`,
    `**Forms (${s.forms.count})**\n\n${s.forms.fields.length ? `- Asks for: ${s.forms.fields.join(", ")}` : "- No personal fields"}${s.forms.newsletter ? "\n- Newsletter sign-up" : ""}`,
    `**What to fix**\n\n${findings.map((f) => `- **${mark[f.level]}:** ${f.text}`).join("\n")}`,
    s.hidden ? "*A tag manager is on the page: it can load more trackers after the page opens, which an HTML scan can't see. Check its container too.*" : "",
  ].filter(Boolean).join("\n\n");
}

/** Lorenzo's privacy policy and cookie notice from the kit, as one text to compare with. */
export const kitPolicy = (t: SiteTerms | null) => (t ? { policy: t.privacy, cookies: t.cookies } : null);

// ---- addresses a scan may fetch -----------------------------------------------------------------------------------

/** A public website address only: http(s), a real domain name (no IP addresses, no local or internal names),
 *  the normal ports, no user name or password in it. */
export function scanTarget(raw: string): URL | null {
  let s = raw.trim();
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || h.startsWith("[") || /^[\d.]+$/.test(h) || /^0x/i.test(h)) return null;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/.test(h)) return null;
  if (!/^[a-z0-9.-]+$/.test(h) || !/\.[a-z][a-z0-9-]{1,62}$/.test(h)) return null;
  u.hash = "";
  return u;
}
