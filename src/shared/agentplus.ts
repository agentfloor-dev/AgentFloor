// Agent Studio level 2, the parts the worker and the page share: answers from the visitor's own docs
// (cut into passages and searched by keywords, so the agent can name its source), the real tools Kai
// wires in (web search, a calculator, Paparazzi news), the prompt diff between versions, and the
// shapes of an agent's own page at /a/<slug>.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const PLUS_LIMITS = {
  /** docs the visitor gives the agent */
  docs: 5,
  docChars: 50_000,
  /** one passage, and how many go with each answer */
  passage: 900,
  passages: 120,
  sources: 4,
  /** an agent's own page */
  pageDays: 30,
  pageReportsToHide: 3,
  pageTurns: 6,
  pageChars: 1000,
  /** answers a day: per visitor network on one page, and per page */
  pagePerIp: 30,
  pagePerDay: 300,
} as const;

// ---- docs: passages and keyword search ------------------------------------------------------------

export interface AgentDoc {
  name: string;
  text: string;
}
export interface Passage {
  doc: string;
  text: string;
}
/** A passage picked for one answer, numbered the way the agent cites it ([1], [2] …). */
export interface Source {
  n: number;
  doc: string;
  text: string;
}

export const sourceSchema = z.object({ n: z.number().int().min(1).max(9), doc: z.string().trim().min(1).max(120), text: z.string().trim().min(1).max(PLUS_LIMITS.passage + 100) });
export const docSchema = z.object({ name: z.string().trim().min(1).max(120), text: z.string().max(PLUS_LIMITS.docChars) });

/** Cut text into passages of whole paragraphs (long paragraphs by sentence), about `size` characters each. */
export function passages(docs: AgentDoc[], size: number = PLUS_LIMITS.passage, max: number = PLUS_LIMITS.passages): Passage[] {
  const out: Passage[] = [];
  for (const d of docs) {
    const parts: string[] = [];
    for (const para of d.text.replace(/\r/g, "").split(/\n\s*\n/)) {
      const p = para.replace(/[ \t]+/g, " ").trim();
      if (!p) continue;
      if (p.length <= size) parts.push(p);
      else {
        let cur = "";
        for (const s of p.match(/[^.!?\n]+[.!?]*\s*|\n/g) ?? [p]) {
          if (cur && cur.length + s.length > size) {
            parts.push(cur.trim());
            cur = "";
          }
          cur += s.length > size ? s.slice(0, size) : s;
        }
        if (cur.trim()) parts.push(cur.trim());
      }
    }
    let cur = "";
    for (const p of parts) {
      if (cur && cur.length + p.length + 2 > size) {
        out.push({ doc: d.name, text: cur });
        cur = "";
      }
      cur = cur ? `${cur}\n\n${p}` : p;
    }
    if (cur) out.push({ doc: d.name, text: cur });
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}

const STOP = new Set(
  "a an the and or but of to in on at for with from by as is are was were be been it its this that these those what which who whom how why when where do does did can could should would will shall may might i me my you your we our us they them their he she his her not no yes if then so than there here about into over just also any all some more most very".split(
    " ",
  ),
);
/** The words that matter in a text, lowercased, without accents, with plurals and endings trimmed. */
export function words(text: string): string[] {
  const raw = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  return raw
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 5 ? w.replace(/(ing|ed|es|s)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w));
}

/** The passages that best fit a question (BM25 over the words), numbered from 1. Empty when nothing fits. */
export function pickSources(list: Passage[], query: string, n: number = PLUS_LIMITS.sources): Source[] {
  const q = [...new Set(words(query))];
  if (!q.length || !list.length) return [];
  const docs = list.map((p) => words(`${p.doc} ${p.text}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const w of q) df.set(w, docs.filter((d) => d.includes(w)).length);
  const N = docs.length;
  const scored = docs.map((d, i) => {
    let score = 0;
    for (const w of q) {
      const f = d.filter((x) => x === w).length;
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w)! + 0.5) / (df.get(w)! + 0.5));
      score += (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / avg));
    }
    return { i, score };
  });
  return scored
    .filter((s) => s.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((s, k) => ({ n: k + 1, doc: list[s.i].doc, text: list[s.i].text }));
}

/** The passages as the agent reads them. */
export function sourcesBlock(sources: Source[]): string {
  return sources.length ? `<sources>\n${sources.map((s) => `[${s.n}] from "${s.doc}":\n${s.text}`).join("\n\n")}\n</sources>` : "";
}

/** Which sources an answer really cites ([1], [2] …). */
export function citedIn(answer: string, sources: Source[]): { n: number; doc: string }[] {
  const used = new Set([...answer.matchAll(/\[(\d)\]/g)].map((m) => Number(m[1])));
  return sources.filter((s) => used.has(s.n)).map((s) => ({ n: s.n, doc: s.doc }));
}

// ---- real tools -----------------------------------------------------------------------------------

export const LIVE_TOOLS = ["search", "calc", "news"] as const;
export type LiveTool = (typeof LIVE_TOOLS)[number];
export const LIVE_LABEL: Record<LiveTool, string> = { search: "Web search", calc: "Calculator", news: "Paparazzi news" };
export const LIVE_DONE: Record<LiveTool, string> = { search: "Searched the web", calc: "Calculated", news: "Checked Paparazzi news" };
export const liveSchema = z.array(z.enum(LIVE_TOOLS)).max(3);

/** Kai's picks from his reply ("live": ["web_search", "calculator", "news"] or our own ids). */
export function parseLive(v: unknown): LiveTool[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<LiveTool>();
  for (const x of v) {
    const s = String(x).toLowerCase();
    if (/search|web|browse/.test(s)) out.add("search");
    else if (/calc|math/.test(s)) out.add("calc");
    else if (/news|paparazzi/.test(s)) out.add("news");
  }
  return LIVE_TOOLS.filter((t) => out.has(t));
}

/**
 * A safe calculator: numbers, + − × ÷ ^, brackets, "%" (a percent) and sqrt(). No variables, no code.
 * Returns null for anything else.
 */
export function calc(expr: string): number | null {
  const src = expr
    .replace(/[×xX](?=\s*[\d(])/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, "");
  if (!src || src.length > 200 || !/^[\d.+\-*/^()%sqrt]+$/.test(src)) return null;
  let i = 0;
  const peek = () => src[i];
  const num = (): number | null => {
    if (src.startsWith("sqrt(", i)) {
      i += 4;
      const v = atom();
      return v === null || v < 0 ? null : Math.sqrt(v);
    }
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === "%") {
      i++;
      v /= 100;
    }
    return v;
  };
  const atom = (): number | null => {
    if (peek() === "-") {
      i++;
      const v = atom();
      return v === null ? null : -v;
    }
    if (peek() === "+") {
      i++;
      return atom();
    }
    if (peek() === "(") {
      i++;
      const v = sum();
      if (v === null || peek() !== ")") return null;
      i++;
      if (peek() === "%") {
        i++;
        return v / 100;
      }
      return v;
    }
    return num();
  };
  const power = (): number | null => {
    const b = atom();
    if (b === null) return null;
    if (peek() === "^") {
      i++;
      const e = power();
      return e === null ? null : b ** e;
    }
    return b;
  };
  const product = (): number | null => {
    let v = power();
    while (v !== null && (peek() === "*" || peek() === "/")) {
      const op = src[i++];
      const r = power();
      if (r === null || (op === "/" && r === 0)) return null;
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = product();
    while (v !== null && (peek() === "+" || peek() === "-")) {
      const op = src[i++];
      const r = product();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = sum();
  return v !== null && i === src.length && Number.isFinite(v) ? v : null;
}

/** The sum in a message, if there is one ("what's 15% of 240?" → "15%*240", "(12.5 + 7) × 3" stays). */
export function findMath(text: string): string | null {
  const t = text.replace(/[$€£¥]\s?(?=\d)/g, "").replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d[\d,]*(?:\.\d+)?)/gi, "$1%*$2");
  let best = "";
  for (const m of t.matchAll(/(?:sqrt\s*\()?[\d(.][\d\s.,+\-*/^()%×÷x−]*[\d)%]/g)) {
    const s = m[0].trim();
    // a real sum: + × ÷ ^ or a spaced minus ("9-5" and dates like 12/04/2026 are not sums)
    const op = /\d\s*[+*^×÷x]\s*[\d(.s]|\d\s+[-−]\s+[\d(]|\d\s*\/\s*[\d(.]|\d%\*\d|sqrt/.test(s);
    const dateOrRange = /^\d{1,4}[/.]\d{1,2}[/.]\d{1,4}$/.test(s.replace(/\s+/g, ""));
    if (op && !dateOrRange && s.length > best.length) best = s;
  }
  return best && calc(best) !== null ? best : null;
}

/** A number as people read it (up to 6 decimals, with thousands separators). */
export const showNumber = (v: number) => (Math.abs(v) >= 1e15 ? v.toExponential(6) : v.toLocaleString("en-US", { maximumFractionDigits: 6 }));

// ---- versions: the prompt diff --------------------------------------------------------------------

export interface DiffLine {
  op: "same" | "add" | "del";
  text: string;
}

/** The prompt cut into lines (long lines into sentences), for the diff. */
function units(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .flatMap((l) => (l.length > 220 ? (l.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [l]) : [l]))
    .map((l) => l.trimEnd())
    .slice(0, 400);
}

/** What changed between two prompts, line by line (longest common subsequence). */
export function promptDiff(before: string, after: string): DiffLine[] {
  const a = units(before), b = units(after);
  const n = a.length, m = b.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i].trim() === b[j].trim() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i].trim() === b[j].trim()) {
      out.push({ op: "same", text: b[j] });
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: "del", text: a[i++] });
    else out.push({ op: "add", text: b[j++] });
  }
  while (i < n) out.push({ op: "del", text: a[i++] });
  while (j < m) out.push({ op: "add", text: b[j++] });
  return out;
}

export function diffCount(d: DiffLine[]): { add: number; del: number } {
  return { add: d.filter((x) => x.op === "add" && x.text.trim()).length, del: d.filter((x) => x.op === "del" && x.text.trim()).length };
}

// ---- Agent vs Agent -------------------------------------------------------------------------------

export interface VersusCall {
  id: string;
  winner: "a" | "b" | "tie";
  reason: string;
}
export interface AgentVersus {
  /** the two versions (index into kit.runs) */
  a: number;
  b: number;
  calls: VersusCall[];
  verdict: string;
  at: number;
}

export function versusScore(v: AgentVersus): { a: number; b: number; tie: number } {
  return { a: v.calls.filter((c) => c.winner === "a").length, b: v.calls.filter((c) => c.winner === "b").length, tie: v.calls.filter((c) => c.winner === "tie").length };
}

// ---- an agent's own page (/a/<slug>) --------------------------------------------------------------

export const agentSlugSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/);
export const agentPageTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);

export const agentPagePublishSchema = z.object({
  visitorId: visitorIdSchema,
  name: z.string().trim().min(2).max(40),
  tagline: z.string().trim().max(90).default(""),
  description: z.string().trim().max(600).default(""),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  skills: z.array(z.string().trim().max(80)).max(6).default([]),
  starters: z.array(z.string().trim().max(120)).max(4).default([]),
  prompt: z.string().trim().min(40).max(9000),
  docs: z.array(docSchema).max(PLUS_LIMITS.docs).default([]),
  live: liveSchema.default([]),
  score: z.object({ pass: z.number().int().min(0).max(20), total: z.number().int().min(0).max(20) }).optional(),
});
export type AgentPagePublishReq = z.input<typeof agentPagePublishSchema>;

export const agentPageUpdateSchema = agentPagePublishSchema.omit({ visitorId: true }).extend({ token: agentPageTokenSchema });

export interface AgentPageInfo {
  slug: string;
  url: string;
  token: string;
  expiresAt: number;
  /** what was published, to tell when the kit has changed since */
  stamp: string;
}

export const agentPageChatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(PLUS_LIMITS.pageChars * 3) }))
    .min(1)
    .max(PLUS_LIMITS.pageTurns * 2 + 1),
});

/** A short fingerprint of what a page shows, to tell when the kit has changed since it was published. */
export function pageStamp(p: { name: string; prompt: string; docs: AgentDoc[]; live: LiveTool[] }): string {
  let h = 5381;
  const s = `${p.name}\u0000${p.prompt}\u0000${p.docs.map((d) => `${d.name}:${d.text.length}`).join("|")}\u0000${p.live.join(",")}`;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
