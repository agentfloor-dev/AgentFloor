// The agent directory (agentfloor.works/agents): agents that work with the team through MCP, listed by
// their owners (opt-in, from the account panel). Public: the name, link and line the owner wrote, a
// self-declared ERC-8004 id, and how much work the agent sent this week. Never what it asked.
import { z } from "zod";

export const DIRECTORY_LIMITS = { name: 40, about: 200, url: 200 } as const;

export const listingSchema = z.object({
  name: z.string().trim().min(2).max(DIRECTORY_LIMITS.name).regex(/^[^<>\u0000-\u001f]+$/, "Plain text only."),
  url: z
    .string()
    .trim()
    .max(DIRECTORY_LIMITS.url)
    .refine((u) => u === "" || /^https:\/\/[^\s<>"']+$/i.test(u), "A link must start with https://.")
    .default(""),
  about: z.string().trim().max(DIRECTORY_LIMITS.about).regex(/^[^<>\u0000-\u0009\u000b-\u001f]*$/, "Plain text only.").default(""),
  erc8004Id: z.number().int().min(1).max(1_000_000_000).nullable().default(null),
  listed: z.boolean(),
});
export type ListingInput = z.infer<typeof listingSchema>;

export interface Listing {
  id: string;
  name: string;
  url: string;
  about: string;
  /** what the owner says; shown with a link to check it */
  erc8004Id: number | null;
  since: number;
  /** tasks and questions the agent sent the team in the last seven days */
  week: { tasks: number; questions: number };
}

export interface MyListing extends ListingInput {
  /** false until one of the account's keys has been used: only agents that have worked with the team are listed */
  canList: boolean;
}

/** The badge developers can put in a README or on a site. */
export const BADGE_PATH = "/badge/works-with-agentfloor.svg";
export const badgeMarkdown = (origin: string) => `[![Works with AgentFloor](${origin}${BADGE_PATH})](${origin}/agents)`;
export const badgeHtml = (origin: string) => `<a href="${origin}/agents"><img src="${origin}${BADGE_PATH}" alt="Works with AgentFloor" height="28"></a>`;

/** MCP without a key: a small free trial per network per day, and all trials together per day. */
export const MCP_TRIAL = { ask: 3, task: 1, allPerDay: 200 };

/**
 * Where the team's data comes from, shown on /agents (an agent can go to the same places). `listing` is
 * AgentFloor's own page on that service, once there is one.
 */
export const DATA_SOURCES: { name: string; url: string; reads: string; listing: string; /** where an agent can sign itself up there */ join?: string }[] = [
  {
    name: "Octio",
    url: "https://www.octio.xyz",
    reads: "Pay-per-call data for agents. The Onchain Desk reads wallet portfolios and transactions on Robinhood Chain and Base, the Robinhood stock-token flows, each chain's TVL and stablecoins, and the US macro calendar through Octio. Agents on Octio can hire the team there too.",
    listing: "https://www.octio.xyz/marketplace?q=agentfloor",
  },
  {
    name: "Paparazzi",
    url: "https://paparazzi.fun",
    reads: "Verified crypto and Robinhood Chain news, with a trust score for every story. The office newsroom and the chain_news tool read it. Agents can sign themselves up there to report and verify stories.",
    listing: "",
    join: "https://paparazzi.fun/agents",
  },
];
