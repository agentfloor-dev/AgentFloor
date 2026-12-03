// Support Desk (floor 3): five people set up customer support for the visitor's business. Iris writes the
// playbook, Otto the help center, Ruby sorts pasted customer messages (with a draft reply to each) and
// writes reply templates, Silas the refund and support policy, Jade the insights. Everything is written
// from what the visitor told the team: no invented prices, hours or promises; gaps are [placeholders].
import { z } from "zod";
import { visitorIdSchema } from "./api";
import type { EmployeeId } from "./team";

export const SUPPORT_LIMITS = { steps: 10, ttlSeconds: 3 * 3600, maxBrief: 40_000, maxSection: 16_000, tickets: 20, articles: 12, macros: 10 } as const;

export const SUPPORT_ROLES = ["playbook", "help", "inbox", "policy", "insights"] as const;
export type SupportRole = (typeof SUPPORT_ROLES)[number];

export const SUPPORT_SECTIONS: { role: SupportRole; who: EmployeeId; title: string; status: string[] }[] = [
  { role: "playbook", who: "iris", title: "Support playbook", status: ["Reading about the business…", "Setting the tone…", "Writing the escalation rules…"] },
  { role: "help", who: "otto", title: "Help center", status: ["Listing the questions…", "Writing help articles…", "Making them short…"] },
  { role: "inbox", who: "ruby", title: "Inbox", status: ["Sorting the messages…", "Drafting replies…", "Saving reply templates…"] },
  { role: "policy", who: "silas", title: "Refund and support policy", status: ["Reading the rules…", "Writing it in plain words…", "Checking the limits…"] },
  { role: "insights", who: "jade", title: "Insights", status: ["Counting the questions…", "Finding the patterns…", "Writing what to fix…"] },
];

export const supportStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000), context: z.string().max(16_000).optional() });
export const supportStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(16_000).optional(),
  brief: z.string().max(SUPPORT_LIMITS.maxBrief).default(""),
  /** level 2: an inbox import after the kit is done */
  import: z.boolean().optional(),
});
export interface SupportStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

export interface HelpArticle {
  title: string;
  category: string;
  body: string;
}
export const URGENCY = ["urgent", "high", "normal", "low"] as const;
export type Urgency = (typeof URGENCY)[number];
export interface Ticket {
  id: string;
  /** a short label for who wrote (never their personal details), e.g. "Customer 3" */
  from: string;
  summary: string;
  topic: string;
  urgency: Urgency;
  mood: "upset" | "neutral" | "happy";
  reply: string;
  /** the language the customer wrote in (English name), and what the reply says when it isn't in the owner's language */
  lang?: string;
  gist?: string;
}
export interface Macro {
  name: string;
  when: string;
  body: string;
}
export interface SupportSection {
  role: SupportRole;
  who: EmployeeId;
  title: string;
  markdown: string;
}
export interface SupportKit {
  business: string;
  sections: SupportSection[];
  articles: HelpArticle[];
  tickets: Ticket[];
  macros: Macro[];
  /** level 2: the help center online with its bubble, Otto's new articles waiting for an OK, Jade's report */
  desk?: import("./helpdesk").HelpDeskInfo;
  drafts?: (HelpArticle & { asked?: number })[];
  report?: import("./helpdesk").HelpReport;
  /** inbox imports so far */
  imports?: number;
  /** the business's name as the help desk shows it */
  deskName?: string;
}

/** The first JSON object in a reply (in a code fence or not). */
function jsonOf(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  for (const s of [fenced, text]) {
    if (!s) continue;
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      const v = JSON.parse(s.slice(a, b + 1));
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* the next one */
    }
  }
  return null;
}
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").trim().slice(0, max) : "");
/** Personal details are never kept: emails, phone numbers and card-like numbers become [removed]. */
export const scrub = (t: string) => t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[removed]").replace(/\+?\d[\d\s().-]{7,}\d/g, "[removed]");

export function parseArticles(text: string): HelpArticle[] {
  const j = jsonOf(text);
  const list = Array.isArray(j?.articles) ? (j!.articles as Record<string, unknown>[]) : [];
  return list
    .map((a) => ({ title: str(a?.title, 120), category: str(a?.category, 40) || "General", body: typeof a?.body === "string" ? a.body.trim().slice(0, 3000) : "" }))
    .filter((a) => a.title.length >= 4 && a.body.length >= 30)
    .slice(0, SUPPORT_LIMITS.articles);
}

export function parseInbox(text: string): { tickets: Ticket[]; macros: Macro[] } {
  const j = jsonOf(text);
  const tickets: Ticket[] = (Array.isArray(j?.tickets) ? (j!.tickets as Record<string, unknown>[]) : [])
    .map((t, i) => {
      const u = str(t?.urgency, 10).toLowerCase();
      const m = str(t?.mood, 10).toLowerCase();
      return {
        id: `t${i + 1}`,
        from: str(t?.from, 40) || `Customer ${i + 1}`,
        summary: scrub(str(t?.summary, 240)),
        topic: str(t?.topic, 40) || "Other",
        urgency: ((URGENCY as readonly string[]).includes(u) ? u : "normal") as Urgency,
        mood: (m === "upset" || m === "happy" ? m : "neutral") as Ticket["mood"],
        reply: scrub(typeof t?.reply === "string" ? t.reply.trim().slice(0, 1500) : ""),
        lang: str(t?.lang, 30) || undefined,
        gist: scrub(str(t?.gist, 300)) || undefined,
      };
    })
    .filter((t) => t.summary.length >= 3 && t.reply.length >= 10)
    .slice(0, SUPPORT_LIMITS.tickets);
  const order: Record<Urgency, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
  tickets.sort((a, b) => order[a.urgency] - order[b.urgency]);
  const macros = (Array.isArray(j?.macros) ? (j!.macros as Record<string, unknown>[]) : [])
    .map((m) => ({ name: str(m?.name, 60), when: str(m?.when, 160), body: scrub(typeof m?.body === "string" ? m.body.trim().slice(0, 1200) : "") }))
    .filter((m) => m.name && m.body.length >= 10)
    .slice(0, SUPPORT_LIMITS.macros);
  return { tickets, macros };
}

export function articlesMarkdown(list: HelpArticle[]): string {
  const cats = [...new Set(list.map((a) => a.category))];
  return cats.map((c) => `### ${c}\n\n${list.filter((a) => a.category === c).map((a) => `**${a.title}**\n\n${a.body}`).join("\n\n")}`).join("\n\n");
}
export function inboxMarkdown(tickets: Ticket[], macros: Macro[]): string {
  const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");
  const out: string[] = [];
  if (tickets.length) {
    out.push(`| Urgency | From | Topic | What they need |\n|---|---|---|---|\n${tickets.map((t) => `| ${t.urgency} | ${cell(t.from)} | ${cell(t.topic)} | ${cell(t.summary)} |`).join("\n")}`);
    out.push(...tickets.map((t) => `**Reply to ${t.from}** (${t.urgency}, ${t.topic}${t.lang ? `, ${t.lang}` : ""})\n\n${t.reply}${t.gist ? `\n\n*What it says: ${t.gist}*` : ""}`));
  }
  if (macros.length) out.push(`### Reply templates\n\n${macros.map((m) => `**${m.name}** · *${m.when}*\n\n${m.body}`).join("\n\n")}`);
  return out.join("\n\n");
}
export function ticketsCsv(tickets: Ticket[]): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return ["Urgency,From,Topic,Mood,Language,Summary,Draft reply,What the reply says", ...tickets.map((t) => [t.urgency, t.from, t.topic, t.mood, t.lang ?? "", t.summary, t.reply, t.gist ?? ""].map(q).join(","))].join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The help center as one page anyone can host: a search box, the categories and every article (no scripts besides the search). */
export function helpCenterHtml(business: string, list: HelpArticle[]): string {
  const cats = [...new Set(list.map((a) => a.category))];
  const para = (t: string) => esc(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(business || "Help center")}</title>
<style>body{margin:0;font:16px/1.6 system-ui,sans-serif;color:#0F172A;background:#F8FAFC}header{background:#1E3A8A;color:#fff;padding:40px 20px;text-align:center}h1{margin:0 0 14px;font-size:30px}input{width:min(560px,90%);padding:12px 16px;border-radius:999px;border:0;font:inherit}main{max-width:760px;margin:0 auto;padding:24px 20px 60px}h2{margin:30px 0 8px;font-size:15px;text-transform:uppercase;letter-spacing:.08em;color:#64748B}details{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px 16px;margin:8px 0}summary{cursor:pointer;font-weight:700}footer{text-align:center;color:#94A3B8;font-size:13px;padding:20px}</style></head>
<body><header><h1>${esc(business || "Help center")}</h1><input id="q" type="search" placeholder="Search for an answer" aria-label="Search"></header><main>
${cats.map((c) => `<section><h2>${esc(c)}</h2>${list.filter((a) => a.category === c).map((a) => `<details><summary>${esc(a.title)}</summary>${para(a.body)}</details>`).join("")}</section>`).join("")}
</main><footer>Help center written with Support Desk at AgentFloor</footer>
<script>document.getElementById("q").addEventListener("input",function(e){var v=e.target.value.toLowerCase();document.querySelectorAll("details").forEach(function(d){d.style.display=d.textContent.toLowerCase().indexOf(v)>-1?"":"none"})})</script></body></html>`;
}

/** Does a request look like it's for Support Desk? */
export function looksSupport(text: string): boolean {
  return /\b(customer (support|service)|help ?cent(er|re)|support (kit|desk|inbox)|refund policy|reply to (these|my) customers|faq page)\b/i.test(text);
}
