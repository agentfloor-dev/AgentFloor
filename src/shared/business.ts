// Start a business: one sentence, and the whole office builds its part. Jason turns the sentence into a short
// brief (one call, a project plan's allowance); then each desk runs its own kit from that brief, one after the
// other, each on its own daily allowance; and it all comes back as one business kit with one ZIP.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const BUSINESS = {
  ideaMin: 8,
  ideaMax: 400,
  /** runs kept in this browser */
  keep: 10,
} as const;

export const businessBriefSchema = z.object({
  visitorId: visitorIdSchema,
  idea: z.string().trim().min(BUSINESS.ideaMin).max(BUSINESS.ideaMax),
});

/** What Jason writes from the sentence: every desk works from it. */
export interface BusinessBrief {
  name: string;
  /** one line: what it is, for whom */
  line: string;
  what: string;
  who: string;
  where: string;
  /** what's for sale, with a price when one makes sense */
  offer: { item: string; price: string }[];
  /** how it should sound */
  voice: string;
  /** two colors for the brand */
  colors: [string, string];
  /** the picture for the logo, in a few words */
  logo: string;
  /** the first role to hire, when the business would need one */
  firstHire: string;
  /** the first 30 days, in order */
  first30: string[];
  /** what to watch out for */
  risks: string[];
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : d);

/** Jason's reply, checked: anything missing gets a plain default, never made-up facts. */
export function parseBrief(raw: string, idea: string): BusinessBrief | null {
  const m = raw.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(m[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  const name = str(o.name, 60);
  if (!name) return null;
  const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);
  const offer = Array.isArray(o.offer)
    ? o.offer
        .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
        .map((x) => ({ item: str(x.item, 80), price: str(x.price, 30) }))
        .filter((x) => x.item)
        .slice(0, 6)
    : [];
  const colors = Array.isArray(o.colors) ? o.colors : [];
  return {
    name,
    line: str(o.line, 140) || idea.slice(0, 140),
    what: str(o.what, 400) || idea.slice(0, 400),
    who: str(o.who, 300),
    where: str(o.where, 120),
    offer,
    voice: str(o.voice, 160) || "Warm, plain and friendly.",
    colors: [hex(colors[0], "#13203F"), hex(colors[1], "#E8960C")],
    logo: str(o.logo, 200) || `A simple mark for ${name}`,
    firstHire: str(o.firstHire, 120),
    first30: list(o.first30, 6, 160),
    risks: list(o.risks, 4, 200),
  };
}

/** The brief as context every desk reads. */
export function briefContext(b: BusinessBrief, idea: string): string {
  const offer = b.offer.length ? b.offer.map((x) => `- ${x.item}${x.price ? ` (${x.price})` : ""}`).join("\n") : "- (not set yet)";
  return `<business_brief>
The owner's own words: ${idea}
Name: ${b.name}
In one line: ${b.line}
What it is: ${b.what}
Who it's for: ${b.who || "(not said)"}
Where: ${b.where || "(not said)"}
What it sells:
${offer}
How it sounds: ${b.voice}
Brand colors: ${b.colors.join(" and ")}
</business_brief>
This is one part of a whole business kit the office is making from the brief above. Use the name, the offer and the prices exactly as written, and leave a [placeholder] for anything the brief doesn't say.`;
}

export type BusinessPartId = "plan" | "logo" | "site" | "store" | "launch" | "support" | "agent" | "finance" | "legal" | "people";

export interface BusinessPart {
  id: BusinessPartId;
  label: string;
  /** who on the team, and their desk */
  by: string;
  desk: string;
  /** the daily allowance it uses (the quota kind) */
  quota: "plan" | "image" | "site" | "commerce" | "launch" | "support" | "agent" | "finance" | "legal" | "people";
  /** on unless the visitor takes it off */
  on: boolean;
  /** the task the desk gets */
  task: (b: BusinessBrief) => string;
}

export const BUSINESS_PARTS: BusinessPart[] = [
  { id: "plan", label: "The plan", by: "jason", desk: "Manager", quota: "plan", on: true, task: () => "" },
  { id: "logo", label: "The logo", by: "pablo", desk: "Visual Artist", quota: "image", on: true, task: (b) => `A logo for ${b.name}: ${b.logo}. A clean, simple mark with the name "${b.name}" set beside it, on a plain light background, in ${b.colors[0]} and ${b.colors[1]}. Flat, no mockup, no extra text.` },
  { id: "site", label: "The website", by: "ravi", desk: "Web Developer", quota: "site", on: true, task: (b) => `A one-page website for ${b.name}: ${b.line}. Show what it sells with the prices, who it's for, where it is, and a clear way to buy or get in touch. Use the brand colors ${b.colors.join(" and ")}.` },
  { id: "store", label: "The store", by: "owen", desk: "Commerce Desk", quota: "commerce", on: true, task: (b) => `A store kit for ${b.name}: product listings, prices, buyer replies and the first month's plan for selling ${b.offer.map((x) => x.item).slice(0, 3).join(", ") || "what it sells"}.` },
  { id: "launch", label: "The launch", by: "marcus", desk: "Launch Studio", quota: "launch", on: true, task: (b) => `A launch kit for ${b.name}: ${b.line}. The launch plan, the posts and the email for the first week.` },
  { id: "support", label: "The help center", by: "iris", desk: "Support Desk", quota: "support", on: true, task: (b) => `A support kit for ${b.name}: the help center articles customers will need (orders, shipping or pickup, returns, opening hours), reply templates in this voice: ${b.voice}` },
  { id: "agent", label: "A chat agent", by: "nora", desk: "Agent Studio", quota: "agent", on: false, task: (b) => `An agent for ${b.name}'s website that answers customers' questions about what it sells, the prices and how to buy, in this voice: ${b.voice}` },
  { id: "finance", label: "The money", by: "evelyn", desk: "Finance Desk", quota: "finance", on: true, task: (b) => `A finance kit for ${b.name}, a new business: ${b.what}. Start-up costs, prices against costs, the 13-week cash flow and what to set aside for tax. No bank file yet.` },
  { id: "legal", label: "Terms and privacy", by: "simone", desk: "Legal Desk", quota: "legal", on: true, task: (b) => `Terms of sale, the website's terms of service and privacy policy for ${b.name}, ${b.line}${b.where ? `, based in ${b.where}` : ""}. Leave [placeholders] for the legal name and address.` },
  { id: "people", label: "The first hire", by: "audrey", desk: "People Desk", quota: "people", on: false, task: (b) => `The first hire for ${b.name}: ${b.firstHire || "the first part-time helper"}. The job post, the interview kit and the offer letter.` },
];
export const PART_BY_ID = Object.fromEntries(BUSINESS_PARTS.map((p) => [p.id, p])) as Record<BusinessPartId, BusinessPart>;

/** Jason's plan as a document: the brief, how the parts fit, the first 30 days. */
export function planMarkdown(b: BusinessBrief, idea: string, parts: BusinessPartId[]): string {
  const offer = b.offer.length ? `| What | Price |\n|---|---|\n${b.offer.map((x) => `| ${x.item} | ${x.price || "[price]"} |`).join("\n")}` : "_What it sells isn't set yet._";
  const others = parts.filter((p) => p !== "plan").map((p) => `- **${PART_BY_ID[p].label}**: ${PART_BY_ID[p].desk}`).join("\n");
  return `# ${b.name}: the plan

> ${b.line}

*From your words: "${idea}"*

## What it is
${b.what}

## Who it's for
${b.who || "[who it's for]"}${b.where ? `\n\n**Where:** ${b.where}` : ""}

## What it sells
${offer}

## How it sounds
${b.voice} Brand colors: ${b.colors.join(" and ")}.

## The rest of the office is making
${others || "- Nothing else was picked."}

## The first 30 days
${b.first30.length ? b.first30.map((x, i) => `${i + 1}. ${x}`).join("\n") : "1. [first step]"}

## Watch out for
${b.risks.length ? b.risks.map((x) => `- ${x}`).join("\n") : "- [risk]"}
`;
}

export const slugBiz = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "business";
