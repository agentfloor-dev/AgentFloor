// Builds docs.agentfloor.works: Markdown in content/ → static HTML in dist/.
// Run with `npm run docs:build`. Deployed as its own assets-only Worker (`npm run docs:deploy`).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, "dist");
const APP = "https://agentfloor.works";
const GITHUB = "https://github.com/agentfloor-dev/AgentFloor";
const X = "https://x.com/agentfloorworks";
const TG = "https://t.me/agentfloorportal";
const TG_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M5.5 11.6 16.8 7.2c.53-.19 1 .13.83.92l-1.93 9.07c-.14.64-.53.8-1.07.5l-2.94-2.17-1.42 1.37c-.16.16-.29.29-.6.29l.21-3 5.46-4.93c.24-.21-.05-.33-.37-.12l-6.75 4.25-2.9-.9c-.63-.2-.64-.63.13-.93Z" fill="#fff"/></svg>`;

const NAV = [
  { section: "Getting started", pages: [["index", "Welcome"], ["quick-start", "Quick start"], ["team", "Meet the team"], ["limits", "Free limits"], ["accounts", "Accounts and schedules"], ["install", "Install the app"]] },
  {
    section: "Working with the team",
    pages: [["tasks", "Giving tasks"], ["chat", "Chat and office commands"], ["research", "Research and fact-checking"], ["documents", "Documents and data"], ["files", "Files"], ["images", "Images"], ["websites", "Websites"], ["app-studio", "App Studio"], ["launch-studio", "Launch Studio"], ["commerce-desk", "Commerce Desk"], ["creative-studio", "Creative Studio"], ["hire-your-own", "Hire your own"], ["website-chat", "Chat bubble for your site"], ["gallery", "Publish and the gallery"], ["meetings", "Meetings and voice meetings"], ["onchain", "Onchain Desk"], ["agent-studio", "Agent Studio"], ["game-studio", "Game Studio"], ["support-desk", "Support Desk"], ["finance-desk", "Finance Desk"], ["people-desk", "People Desk"], ["legal-desk", "Legal Desk"], ["podcast-studio", "Podcast Studio"], ["events-desk", "Events Desk"], ["data-desk", "Data Desk"], ["handoffs", "Handoffs between desks"], ["close-the-year", "Close the year"], ["your-month", "Your month"], ["trust", "Trust and control"]],
  },
  { section: "The office", pages: [["office-views", "2D, 3D and visitors"], ["your-office", "My work, your desk, calls and phones"], ["community", "Jobs board, leaderboard and the Weekly"], ["holidays", "The holidays in the office"], ["news", "Robinhood Chain news"], ["holders", "Holder perks"], ["progress", "Task board, levels and badges"], ["sharing", "Sharing results"]] },
  { section: "Help", pages: [["privacy", "Privacy and safety"], ["security", "Security"], ["faq", "FAQ"], ["token", "The $AGFL token"], ["browser-extension", "Browser extension"], ["mcp", "For other agents (MCP)"], ["developers", "For developers"]] },
];
const ORDER = NAV.flatMap((s) => s.pages);

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
const href = (page) => (page === "index" ? "/" : `/${page}`);

const LOGO = `<svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true"><polygon points="10,50 50,70 50,82 10,62" fill="#1E3FAE"/><polygon points="50,70 90,50 90,62 50,82" fill="#2549C8"/><polygon points="50,30 90,50 50,70 10,50" fill="#2F5BEA"/><ellipse cx="36" cy="44" rx="6" ry="2.2" fill="#1E3FAE"/><ellipse cx="64" cy="44" rx="6" ry="2.2" fill="#1E3FAE"/><rect x="31" y="33" width="10" height="11" rx="5" fill="#fff"/><circle cx="36" cy="27.5" r="4.6" fill="#fff"/><rect x="59" y="33" width="10" height="11" rx="5" fill="#fff"/><circle cx="64" cy="27.5" r="4.6" fill="#fff"/><ellipse cx="50" cy="54" rx="6.5" ry="2.4" fill="#1E3FAE"/><rect x="45" y="43" width="10" height="11" rx="5" fill="#FFB020"/><circle cx="50" cy="37.5" r="4.6" fill="#FFB020"/></svg>`;
const GH_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.27 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>`;
const X_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z"/></svg>`;

function render(md) {
  const toc = [];
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const id = slug(text);
        if (depth === 2) toc.push({ id, text });
        return depth === 1 ? `<h1>${text}</h1>\n` : `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${text}</h${depth}>\n`;
      },
      link({ href: url, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const external = /^https?:\/\//.test(url);
        return `<a href="${esc(url)}"${title ? ` title="${esc(title)}"` : ""}${external ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
      },
    },
  });
  return { html: marked.parse(md), toc };
}

function page({ id, title, html, toc, prev, next }) {
  const nav = NAV.map(
    (s) =>
      `<p class="nav-section">${s.section}</p><ul>${s.pages
        .map(([p, t]) => `<li><a href="${href(p)}"${p === id ? ' aria-current="page"' : ""}>${t}</a></li>`)
        .join("")}</ul>`,
  ).join("");
  const onPage = toc.length > 1 ? `<aside class="toc" aria-label="On this page"><p>On this page</p><ul>${toc.map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`).join("")}</ul></aside>` : "";
  const pager = `<nav class="pager" aria-label="Previous and next">${prev ? `<a href="${href(prev[0])}"><span>Previous</span>${prev[1]}</a>` : "<span></span>"}${next ? `<a class="next" href="${href(next[0])}"><span>Next</span>${next[1]}</a>` : ""}</nav>`;
  const full = id === "index" ? "AgentFloor Docs" : `${title} · AgentFloor Docs`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(full)}</title><meta name="description" content="How to use AgentFloor, an office of AI employees: tasks, research, documents, images, apps, websites, meetings, files and more.">
<meta property="og:title" content="${esc(full)}"><meta property="og:image" content="https://docs.agentfloor.works/og-image.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@agentfloorworks">
<link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap"><link rel="stylesheet" href="/style.css"></head>
<body>
<header class="top"><a class="brand" href="/">${LOGO}<b>Agent<span>Floor</span></b><em>Docs</em></a>
<div class="search"><label for="q" class="sr-only">Search the docs</label><input id="q" type="search" placeholder="Search docs…" autocomplete="off"><ul id="results" hidden></ul></div>
<nav class="top-links"><a class="icon" href="${GITHUB}" target="_blank" rel="noopener" aria-label="GitHub">${GH_ICON}</a><a class="icon" href="${X}" target="_blank" rel="noopener" aria-label="X @agentfloorworks">${X_ICON}</a><a class="icon" href="${TG}" target="_blank" rel="noopener" aria-label="Telegram">${TG_ICON}</a><a class="cta" href="${APP}">Open the office</a></nav>
<button class="menu" type="button" aria-label="Menu" aria-expanded="false" aria-controls="side">☰</button></header>
<div class="layout"><nav id="side" class="side" aria-label="Docs">${nav}</nav>
<main><article>${html}</article>${pager}
<footer><a href="${APP}">agentfloor.works</a> · <a href="${APP}/privacy">Privacy</a> · <a href="${APP}/terms">Terms</a> · <a href="${APP}/ai">AI disclosure</a> · <a href="${GITHUB}">GitHub</a> · <a href="${X}">@agentfloorworks</a> · <a href="${TG}">Telegram</a></footer></main>
${onPage}</div>
<script src="/docs.js" defer></script></body></html>`;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const index = [];
ORDER.forEach(([id, title], i) => {
  const md = readFileSync(join(ROOT, "content", `${id}.md`), "utf8");
  const { html, toc } = render(md);
  writeFileSync(join(OUT, id === "index" ? "index.html" : `${id}.html`), page({ id, title, html, toc, prev: ORDER[i - 1], next: ORDER[i + 1] }));
  index.push({ url: href(id), title, text: md.replace(/[#*`|>_\[\]()-]/g, " ").replace(/\s+/g, " ").slice(0, 4000) });
});
writeFileSync(join(OUT, "search-index.json"), JSON.stringify(index));
writeFileSync(
  join(OUT, "404.html"),
  page({ id: "404", title: "Page not found", html: `<h1>Page not found</h1><p>That page doesn't exist. Try the <a href="/">docs home</a> or the search above.</p>`, toc: [], prev: null, next: null }),
);
cpSync(join(ROOT, "static"), OUT, { recursive: true });
cpSync(join(ROOT, "..", "public", "favicon.svg"), join(OUT, "favicon.svg"));
cpSync(join(ROOT, "..", "public", "og-image.png"), join(OUT, "og-image.png"));
console.log(`docs: ${ORDER.length} pages → ${OUT}`);
