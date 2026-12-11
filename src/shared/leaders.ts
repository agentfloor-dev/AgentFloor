// The leaders on /meet: one per desk, each with the colour of their own world.
import { TEAM, type Employee, type EmployeeId } from "./team";

export interface Leader {
  id: EmployeeId;
  desk: string;
  floor: 1 | 2 | 3 | 4 | 5;
  /** one line: what their desk makes for you */
  line: string;
  /** the world: background top, bottom, the glow of the light and the accent for text */
  world: { top: string; bottom: string; glow: string; accent: string };
  /** which team flag marks their desk's people (none: the core team on floor 1) */
  flag?: keyof Employee;
  /** three things the desk makes, concrete */
  makes: [string, string, string];
  /** three tasks to try, each opens the office with it typed in */
  tries: [string, string, string];
}

export const LEADERS: Leader[] = [
  {
    id: "jason",
    desk: "The whole office",
    floor: 1,
    line: "Give him one task. He splits it up, hands each part to the right person on five floors, checks the work and brings you one clear result.",
    world: { top: "#0B2A8C", bottom: "#2F6BFF", glow: "#9DBBFF", accent: "#FFC864" },
    makes: ["One clear report from a whole team's work", "A project split into steps, each one done by the right person", "Plans, research and documents, checked before you see them"],
    tries: ["Write a launch plan for my bakery", "Compare three project tools for a five-person team", "Turn my meeting notes into a one-page brief"],
  },
  {
    id: "ada",
    desk: "App Studio",
    floor: 1,
    line: "Ask for an app and her studio builds it: the screens, the code, the tests and a store listing, ready to install on a phone.",
    world: { top: "#06283D", bottom: "#0E7490", glow: "#67E8F9", accent: "#FDE68A" },
    flag: "studio",
    makes: ["A working app you can open on a phone", "Screens, code and a test run, checked by the team", "A store listing with icons and screenshots"],
    tries: ["Build a habit tracker app", "Make an app for booking haircuts at my salon", "A simple app to split bills with friends"],
  },
  {
    id: "marcus",
    desk: "Launch Studio",
    floor: 2,
    line: "Launch Studio plans your launch: a trailer, the Product Hunt and Show HN kits, a waitlist page and a board for launch day.",
    world: { top: "#3B1405", bottom: "#C2410C", glow: "#FDBA74", accent: "#FEF3C7" },
    flag: "launch",
    makes: ["A launch trailer in two sizes", "Product Hunt and Show HN kits, checked line by line", "A waitlist page and a board for launch day"],
    tries: ["Plan the launch of my coffee subscription", "A launch kit for my new budgeting app", "Get my candle shop ready for its first sale week"],
  },
  {
    id: "owen",
    desk: "Commerce Desk",
    floor: 2,
    line: "Commerce Desk sets up your shop: product pages, pre-orders, a 15-second ad, a shopping feed and a 90-day forecast.",
    world: { top: "#3A2604", bottom: "#B45309", glow: "#FCD34D", accent: "#FFFBEB" },
    flag: "commerce",
    makes: ["Product pages written for your shop", "A 15-second ad and a shopping feed", "Pre-orders and a 90-day forecast"],
    tries: ["Set up a shop for my handmade candles", "Write product pages for my coffee beans", "A store kit for a small plant shop"],
  },
  {
    id: "dante",
    desk: "Creative Studio",
    floor: 2,
    line: "Creative Studio makes your video: the script, a painted storyboard, an animatic with voice and music, thumbnails and Shorts.",
    world: { top: "#1E0B3B", bottom: "#6D28D9", glow: "#C4B5FD", accent: "#FDE68A" },
    flag: "creative",
    makes: ["A script and a painted storyboard", "An animatic with a voice and music", "Three thumbnails to test and three Shorts"],
    tries: ["A 60-second video about my bakery", "A YouTube video plan for my fitness channel", "A product video for my new backpack"],
  },
  {
    id: "viktor",
    desk: "Onchain Desk",
    floor: 2,
    line: "Onchain Desk reads any chain for you, a wallet, a token or a transaction, in plain words. It never tells you what to buy.",
    world: { top: "#052E16", bottom: "#15803D", glow: "#86EFAC", accent: "#FDE68A" },
    flag: "onchain",
    makes: ["A wallet or token explained in plain words", "A transaction broken into its parts", "A clear note on the risks, with no tips on what to buy"],
    tries: ["Explain what this wallet has been doing", "What does this token's contract allow its owner to do?", "Summarise today's activity on Robinhood Chain"],
  },
  {
    id: "nora",
    desk: "Agent Studio",
    floor: 3,
    line: "Agent Studio designs an agent for your business, starting with what it should never do, then gives it a page of its own.",
    world: { top: "#140F3D", bottom: "#4338CA", glow: "#A5B4FC", accent: "#FBCFE8" },
    flag: "agent",
    makes: ["An agent kit with its rules and its limits", "A page where people can talk to it", "A test against another agent"],
    tries: ["Design an agent that answers questions about my menu", "An agent that books appointments for my studio", "An agent that helps new staff with our handbook"],
  },
  {
    id: "milo",
    desk: "Game Studio",
    floor: 3,
    line: "Game Studio turns a sticky-note idea into a game you play in the browser, with levels, high scores and a trailer.",
    world: { top: "#3B0726", bottom: "#BE185D", glow: "#F9A8D4", accent: "#A7F3D0" },
    flag: "game",
    makes: ["A game that runs in the browser", "Levels, high scores and a hero of its own", "A trailer to share it"],
    tries: ["Make a snowball dodge game", "A puzzle game about sorting recycling", "A racing game with a cat on a skateboard"],
  },
  {
    id: "iris",
    desk: "Support Desk",
    floor: 3,
    line: "Support Desk answers your customers: a chat bubble for your site, help articles in their language and a weekly report.",
    world: { top: "#042F2E", bottom: "#0F766E", glow: "#5EEAD4", accent: "#FDE68A" },
    flag: "support",
    makes: ["A chat bubble for your website", "Help articles in your customers' language", "A weekly report of what they asked"],
    tries: ["Set up support for my online plant shop", "Write help articles for my booking app", "Answer these five customer emails for my bakery"],
  },
  {
    id: "evelyn",
    desk: "Finance Desk",
    floor: 4,
    line: "Finance Desk reads your bank export in your browser: cash flow, invoices clients can pay, receipts and the month close.",
    world: { top: "#022C22", bottom: "#047857", glow: "#6EE7B7", accent: "#FDE68A" },
    flag: "finance",
    makes: ["A cash flow from your bank export, read in your browser", "Invoices your clients can pay online", "A month close and a pack for your accountant"],
    tries: ["Make sense of my bank export", "Plan my cash for the next 13 weeks", "An invoice for a logo design job, $1,200"],
  },
  {
    id: "audrey",
    desk: "People Desk",
    floor: 4,
    line: "People Desk hires with you: the job page, applications screened fairly, panel scorecards, the offer and the first day.",
    world: { top: "#3F0D12", bottom: "#BE123C", glow: "#FDA4AF", accent: "#FEF3C7" },
    flag: "people",
    makes: ["A job page that collects real applications", "Applications screened fairly, names taken out first", "Scorecards for the panel and an offer to sign"],
    tries: ["Hire our first designer", "Write a job post for a part-time barista", "Plan the first week for a new developer"],
  },
  {
    id: "simone",
    desk: "Legal Desk",
    floor: 4,
    line: "Legal Desk drafts and reviews your contracts, sends them for e-signature and tells you the three things that matter.",
    world: { top: "#0B1023", bottom: "#1E293B", glow: "#94A3B8", accent: "#FCD34D" },
    flag: "legal",
    makes: ["Contracts drafted in plain English", "A review of a contract you were sent", "E-signatures with a certificate"],
    tries: ["A freelance contract for a logo job", "Review this contract before I sign it", "A simple privacy policy for my website"],
  },
  {
    id: "quinn",
    desk: "Podcast Studio",
    floor: 5,
    line: "Podcast Studio turns one topic into a whole episode: a script for two hosts, two AI voices, a cover, and a feed for your own show.",
    world: { top: "#1C1210", bottom: "#7C2D12", glow: "#FB923C", accent: "#FDBA74" },
    flag: "podcast",
    makes: ["A whole episode from one topic, in two AI voices", "A cover, show notes, chapters and three clips", "Your own show with an RSS feed for Apple and Spotify"],
    tries: ["Plan the first five episodes of a podcast for new runners", "Write a one-minute cold open for a podcast about small shops", "Ten episode titles and hooks for a cooking podcast"],
  },
];

const FLAGS = ["studio", "launch", "commerce", "creative", "onchain", "agent", "game", "support", "finance", "people", "legal", "podcast"] as const;
/** The people at a leader's desk (the core team for the manager), the leader first. */
export function teamOf(l: Leader): Employee[] {
  const list = l.flag
    ? TEAM.filter((e) => e[l.flag!] === true)
    : TEAM.filter((e) => !e.custom && !FLAGS.some((f) => e[f] === true) && e.chattable);
  return [...list.filter((e) => e.id === l.id), ...list.filter((e) => e.id !== l.id)];
}
