// Every desk as an MCP tool: what each desk does when another AI asks for it from a chat, who works on it, and the
// link that opens the office with that desk picked and the request typed in (for the whole kit: PDFs, pages, audio,
// files read in the browser). Shared by the MCP server and the office (which reads the link).
import { AGENT_IDS, COMMERCE_IDS, CREATIVE_IDS, DATA_IDS, EVENTS_IDS, FINANCE_IDS, GAME_IDS, LAUNCH_IDS, LEGAL_IDS, ONCHAIN_IDS, PEOPLE_IDS, PODCAST_IDS, STUDIO_IDS, SUPPORT_IDS, type EmployeeId } from "./team";

export const SITE = "https://agentfloor.works";

/** The office's own name for each desk's kit (the task box's output kind). */
export type DeskKind = "app" | "launch" | "commerce" | "creative" | "onchain" | "agent" | "game" | "support" | "finance" | "people" | "legal" | "podcast" | "events" | "datadesk";

export interface McpDesk {
  /** the MCP tool's name */
  tool: string;
  kind: DeskKind;
  name: string;
  floor: 1 | 2 | 3 | 4 | 5;
  lead: EmployeeId;
  ids: readonly EmployeeId[];
  /** what the desk writes back into the chat */
  makes: string;
  /** what opening it in the office adds */
  kit: string;
}

export const MCP_DESKS: McpDesk[] = [
  { tool: "app_studio", kind: "app", name: "App Studio", floor: 1, lead: "ada", ids: STUDIO_IDS, makes: "the plan for an app or website: what it does, the screens, the data it keeps, how it's built and tested, and its store listing", kit: "the studio builds the working app there, with the code, a test run, icons and an installable version" },
  { tool: "launch_studio", kind: "launch", name: "Launch Studio", floor: 2, lead: "marcus", ids: LAUNCH_IDS, makes: "a launch plan: positioning, the launch-day timeline, the Product Hunt and Show HN posts, emails and posts for the week", kit: "a real waitlist page, a trailer, a launch-day board with a calendar file and a one-week report" },
  { tool: "commerce_desk", kind: "commerce", name: "Commerce Desk", floor: 2, lead: "owen", ids: COMMERCE_IDS, makes: "work for an online shop: product listings, prices and promos, ad copy, an email flow and what to stock", kit: "the store kit with a product sheet, a 15-second ad, Google and Meta feeds and a 90-day forecast" },
  { tool: "creative_studio", kind: "creative", name: "Creative Studio", floor: 2, lead: "dante", ids: CREATIVE_IDS, makes: "a short video concept: the hook, the script, the shot list, captions and thumbnail ideas", kit: "a painted storyboard, an animatic with voice and music, three thumbnails and three Shorts" },
  { tool: "onchain_desk", kind: "onchain", name: "Onchain Desk", floor: 2, lead: "viktor", ids: ONCHAIN_IDS, makes: "plain-words onchain work: what a token or contract does, the risks to check, and a token or community plan (never a buy or sell signal)", kit: "live data from the chain: any transaction explained and the stock tokens on Robinhood Chain" },
  { tool: "agent_studio", kind: "agent", name: "Agent Studio", floor: 3, lead: "nora", ids: AGENT_IDS, makes: "the design for an AI agent: its job, its instructions, the tools it needs, test questions and how to judge its answers", kit: "the agent itself, on its own page with its documents and real tools, tested before you share it" },
  { tool: "game_studio", kind: "game", name: "Game Studio", floor: 3, lead: "milo", ids: GAME_IDS, makes: "a small game's design: the idea, the rules, the levels, the art direction and the story", kit: "the playable game in the browser, with high scores, a level editor and a trailer" },
  { tool: "support_desk", kind: "support", name: "Support Desk", floor: 3, lead: "iris", ids: SUPPORT_IDS, makes: "customer support work: replies to customers, help articles, saved answers and an FAQ", kit: "a chat bubble for your site, your inbox read in the browser and a weekly report" },
  { tool: "finance_desk", kind: "finance", name: "Finance Desk", floor: 4, lead: "evelyn", ids: FINANCE_IDS, makes: "money work for a small business: a budget, pricing, a cash-flow plan, what to check in the books and how to read them", kit: "your bank file read in the browser (never sent), invoices clients pay online, the month close and an accountant pack" },
  { tool: "people_desk", kind: "people", name: "People Desk", floor: 4, lead: "audrey", ids: PEOPLE_IDS, makes: "hiring and team work: a job post, interview questions with a scorecard, an offer letter and a first-week plan", kit: "a real job page that takes applications, panel scorecards and a welcome page for the new hire" },
  { tool: "legal_desk", kind: "legal", name: "Legal Desk", floor: 4, lead: "simone", ids: LEGAL_IDS, makes: "plain-words legal drafts: contracts, terms, privacy policies and letters, with the blanks to fill in and what a lawyer should check", kit: "e-sign with a certificate, a tracked-changes review and a deal room ZIP" },
  { tool: "podcast_studio", kind: "podcast", name: "Podcast Studio", floor: 5, lead: "quinn", ids: PODCAST_IDS, makes: "a podcast episode on paper: the show plan, the script for two hosts, chapters and the show notes", kit: "the recorded episode in two voices with music, a cover, a show page and a feed for Apple Podcasts and Spotify" },
  { tool: "events_desk", kind: "events", name: "Events Desk", floor: 5, lead: "sloane", ids: EVENTS_IDS, makes: "an event plan: the agenda, a run of show to the minute, the checklist, the invite and a budget", kit: "an event page with real RSVPs, QR tickets, a live screen and live Q&A" },
  { tool: "data_desk", kind: "datadesk", name: "Data Desk", floor: 5, lead: "marlow", ids: DATA_IDS, makes: "a read of the data you paste in context: what it says, what to check and what to do next (send totals rather than private rows)", kit: "your whole file read in the browser (never sent), with charts, a forecast, odd days and a monthly report" },
];

export const MCP_DESK_BY_TOOL: Record<string, McpDesk> = Object.fromEntries(MCP_DESKS.map((d) => [d.tool, d]));
export const DESK_KINDS: readonly DeskKind[] = MCP_DESKS.map((d) => d.kind);
export const isDeskKind = (k: string | null): k is DeskKind => !!k && (DESK_KINDS as readonly string[]).includes(k);

/** The office with the desk picked and the request typed in (cut so the link stays short enough to paste). */
export function officeLink(kind: DeskKind, request: string): string {
  const u = new URL(`${SITE}/office`);
  u.searchParams.set("task", request.trim().slice(0, 1200));
  u.searchParams.set("out", kind);
  u.searchParams.set("from", "mcp");
  return u.toString();
}

/** The connector link with the key in it, for apps that can't send an Authorization header (Claude, ChatGPT). */
export const connectorUrl = (key: string) => `${SITE}/mcp/k/${key}`;

/** The lead's plan: which of the desk's people do which part. Only the desk's own people; 2 to 4 of them. */
export function parseDeskPlan(text: string, members: readonly EmployeeId[]): { id: EmployeeId; instruction: string }[] {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  let parts: unknown = null;
  if (s >= 0 && e > s) {
    try {
      parts = (JSON.parse(text.slice(s, e + 1)) as { parts?: unknown }).parts;
    } catch {
      parts = null;
    }
  }
  const seen = new Set<string>();
  const out: { id: EmployeeId; instruction: string }[] = [];
  if (Array.isArray(parts))
    for (const p of parts) {
      const id = typeof p?.id === "string" ? p.id.trim().toLowerCase() : "";
      const instruction = typeof p?.instruction === "string" ? p.instruction.trim().slice(0, 1200) : "";
      if (!members.includes(id as EmployeeId) || seen.has(id) || instruction.length < 3) continue;
      seen.add(id);
      out.push({ id: id as EmployeeId, instruction });
      if (out.length === 4) break;
    }
  return out;
}
