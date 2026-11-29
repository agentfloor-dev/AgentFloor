// Builds public/changelog.html and public/changelog.xml (RSS) from scripts/changelog.json.
// Add new entries at the top of the JSON, then run: npm run changelog
import { readFileSync, writeFileSync } from "node:fs";

const SITE = "https://agentfloor.works";
const REPO = "https://github.com/agentfloor-dev/AgentFloor";
const root = new URL("..", import.meta.url);
const entries = JSON.parse(readFileSync(new URL("scripts/changelog.json", root), "utf8"));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const human = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const commitUrl = (c) => `${REPO}/commit/${c}`;
const slug = (e) => `${e.date}-${e.commit || e.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

// group by day, newest first (the JSON is already newest first)
const days = [];
for (const e of entries) {
  const last = days[days.length - 1];
  if (last && last.date === e.date) last.items.push(e);
  else days.push({ date: e.date, items: [e] });
}

const nav = `<nav class="legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/ai">AI disclosure</a><a href="/token">Token</a><a href="/changelog">Changelog</a><a href="https://docs.agentfloor.works">Docs</a><a href="${REPO}">GitHub</a><a href="https://x.com/agentfloorworks">X @agentfloorworks</a><a href="/">AgentFloor</a></nav>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="stylesheet" href="/legal.css"><link rel="alternate" type="application/rss+xml" title="AgentFloor changelog" href="${SITE}/changelog.xml"><title>Changelog · AgentFloor</title><meta name="description" content="What we shipped in AgentFloor, newest first, with a link to the code for each change."></head><body><header><a class="brand" href="/"><img src="/favicon.svg" width="28" height="28" alt=""><b class="wm">Agent<span>Floor</span></b></a><a class="cta" href="/">Open the office</a></header><main><article>
<h1>Changelog</h1><p class="updated">Last updated: ${human(entries[0].date)} · <a href="/changelog.xml">RSS feed</a> · <a href="${REPO}/commits/main">All commits on GitHub</a></p>
<p>What we shipped in AgentFloor, newest first. Each change links to its code in the public repository.</p>
${days
  .map(
    (d) => `<h2 id="${d.date}"><time datetime="${d.date}">${human(d.date)}</time></h2>
<ul>
${d.items.map((e) => `<li id="${slug(e)}"><b>${esc(e.title)}.</b> ${esc(e.text)}${e.commit ? ` <a href="${commitUrl(e.commit)}">Code</a>` : ""}</li>`).join("\n")}
</ul>`,
  )
  .join("\n")}
</article>${nav}</main></body></html>
`;

const rssDate = (d) => new Date(`${d}T12:00:00Z`).toUTCString();
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>AgentFloor changelog</title>
<link>${SITE}/changelog</link>
<atom:link href="${SITE}/changelog.xml" rel="self" type="application/rss+xml"/>
<description>What we shipped in AgentFloor, an isometric office of AI employees.</description>
<language>en</language>
<lastBuildDate>${rssDate(entries[0].date)}</lastBuildDate>
${entries
  .map(
    (e) => `<item>
<title>${esc(e.title)}</title>
<link>${SITE}/changelog#${slug(e)}</link>
<guid isPermaLink="false">agentfloor-${slug(e)}</guid>
<pubDate>${rssDate(e.date)}</pubDate>
<description>${esc(e.commit ? `${e.text} Code: ${commitUrl(e.commit)}` : e.text)}</description>
</item>`,
  )
  .join("\n")}
</channel>
</rss>
`;

writeFileSync(new URL("public/changelog.html", root), html);
writeFileSync(new URL("public/changelog.xml", root), xml);
console.log(`changelog: ${entries.length} entries over ${days.length} days`);
