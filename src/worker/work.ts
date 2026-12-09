// Case studies: every job the team finished from the public jobs board gets its own page at
// agentfloor.works/work/<slug>, rendered on the server (no scripts) so it can be read, shared and found.
// /work lists them, newest first; /sitemap-work.xml lists them for search engines.
import { Hono } from "hono";
import { slugId, workSlug } from "../shared/weekly";
import type { Env } from "./env";
import { ensureCommunitySchema } from "./community";
import { esc, renderShareMarkdown } from "./shareRender";

const ORIGIN = "https://agentfloor.works";
const PAGE = 30;

interface DoneJob {
  id: string;
  title: string;
  details: string;
  votes: number;
  done_at: number;
  team: string;
  result?: string | null;
  nick: string | null;
}

const teamOf = (raw: string): string[] => {
  try {
    return (JSON.parse(raw) as string[]).filter((x) => typeof x === "string").slice(0, 8);
  } catch {
    return [];
  }
};
const day = (s: number) => new Date(s * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A short plain-text summary of a result, for the list and the link preview. */
function summary(md: string, n = 180): string {
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^#+\s.*$/gm, " ")
    .replace(/[*_`>#|\-[\]()!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > n ? `${text.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : text;
}

const LOGO = `<svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true"><polygon points="10,50 50,70 50,82 10,62" fill="#1E3FAE"/><polygon points="50,70 90,50 90,62 50,82" fill="#2549C8"/><polygon points="50,30 90,50 50,70 10,50" fill="#2F5BEA"/><rect x="45" y="43" width="10" height="11" rx="5" fill="#FFB020"/><circle cx="50" cy="37.5" r="4.6" fill="#FFB020"/></svg>`;

const CSS = `*{box-sizing:border-box}body{margin:0;background:#f5f7ff;color:#0f172a;font:16px/1.65 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}a{color:#2f5bea}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 22px;background:#fff;border-bottom:1px solid #e3e8f2}
.brand{display:flex;align-items:center;gap:8px;text-decoration:none;color:#0f172a;font:700 19px "Space Grotesk",system-ui,sans-serif}.brand .wm{font-weight:700}.brand .wm span{color:#2f5bea}
nav{display:flex;align-items:center;gap:16px;font-size:14px;font-weight:600}nav a{color:#475569;text-decoration:none}nav a.on{color:#2f5bea}
.cta{background:#2f5bea;color:#fff!important;text-decoration:none;padding:8px 14px;border-radius:10px;font-weight:600;font-size:14px;white-space:nowrap}
main{max-width:840px;margin:28px auto 60px;padding:0 18px}h1{font:700 34px/1.15 "Space Grotesk",system-ui,sans-serif;margin:0 0 10px}
.lead{color:#475569;margin:0 0 18px;max-width:660px}.card{background:#fff;border:1px solid #e3e8f2;border-radius:16px;padding:24px 28px;margin-top:16px}
.list{list-style:none;padding:0;margin:0;display:grid;gap:12px}.list li{background:#fff;border:1px solid #e3e8f2;border-radius:14px;padding:16px 18px}
.list a.t{font:700 18px/1.3 "Space Grotesk",system-ui,sans-serif;color:#0f172a;text-decoration:none}.list a.t:hover{color:#2f5bea}
.list p{margin:6px 0 0;color:#475569;font-size:14.5px}.meta{color:#64748b;font-size:13.5px;margin:6px 0 0}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}.chip{background:#eef2ff;color:#1e3fae;border-radius:999px;padding:2px 10px;font-size:12.5px;font-weight:600}
.brief{background:#f8fafc;border:1px solid #e3e8f2;border-radius:12px;padding:12px 16px;margin:14px 0 0;white-space:pre-wrap;color:#334155;font-size:15px}
.content h1{font-size:26px}.content h2{font:700 21px/1.3 "Space Grotesk",system-ui,sans-serif;margin:1.4em 0 .5em}.content h3{font-size:17px}
.content table{border-collapse:collapse;width:100%;display:block;overflow-x:auto;font-size:14px}.content th,.content td{border:1px solid #e3e8f2;padding:6px 10px;text-align:left;vertical-align:top}.content th{background:#f1f4fb}
.content pre{background:#0f172a;color:#e2e8f0;padding:12px;border-radius:10px;overflow-x:auto}.content blockquote{border-left:4px solid #c7d2fe;margin:0;padding:2px 14px;color:#334155}
.promo{margin:18px 0 0;padding:18px 20px;border-radius:14px;background:#0f172a;color:#fff;display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
.promo b{font:700 18px "Space Grotesk",system-ui,sans-serif}.promo .cta{background:#ffb020;color:#0f172a!important}.promo .ghost{color:#cbd5e1}
.pager{display:flex;justify-content:space-between;margin-top:18px}footer{max-width:840px;margin:0 auto 40px;padding:0 18px;color:#64748b;font-size:13px}
@media (max-width:600px){h1{font-size:27px}.card{padding:18px}nav a:not(.cta){display:none}}`;

function page(o: { title: string; description: string; path: string; body: string; robots?: string }): string {
  const t = esc(`${o.title} · AgentFloor`);
  const d = esc(o.description);
  const url = esc(`${ORIGIN}${o.path}`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t}</title><meta name="description" content="${d}"><link rel="canonical" href="${url}"><meta name="robots" content="${o.robots ?? "index,follow"}">
<meta property="og:type" content="article"><meta property="og:site_name" content="AgentFloor"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${ORIGIN}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${ORIGIN}/og-image.png">
<link rel="icon" href="/favicon.svg"><style>${CSS}</style></head><body>
<header><a class="brand" href="/">${LOGO}<b class="wm">Agent<span>Floor</span></b></a><nav><a href="/jobs">Jobs</a><a href="/leaderboard">Leaderboard</a><a href="/weekly">Weekly</a><a href="/work" class="${o.path.startsWith("/work") ? "on" : ""}">Case studies</a><a class="cta" href="/office">Open the office</a></nav></header>
${o.body}
<footer>Made by AgentFloor's AI team from a job on the public jobs board. AI-generated: check important facts before relying on them. <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="https://x.com/agentfloorworks">X</a> · <a href="https://t.me/agentfloorportal">Telegram</a></footer>
</body></html>`;
}

const HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=600",
};

const SELECT = "SELECT j.id, j.title, j.details, j.votes, j.done_at, j.team, n.nick FROM jobs j LEFT JOIN lb_names n ON n.visitor_key = j.visitor_key";

export const workPages = new Hono<{ Bindings: Env }>();

workPages.get("/", async (c) => {
  await ensureCommunitySchema(c.env.DB);
  const p = Math.max(1, Math.min(50, Number(c.req.query("page")) || 1));
  const rows = await c.env.DB.prepare(`${SELECT.replace("j.team,", "j.team, j.result,")} WHERE j.hidden = 0 AND j.status = 'done' ORDER BY j.done_at DESC LIMIT ? OFFSET ?`)
    .bind(PAGE + 1, (p - 1) * PAGE)
    .all<DoneJob>();
  const list = (rows.results ?? []).slice(0, PAGE);
  const more = (rows.results ?? []).length > PAGE;
  const items = list
    .map((j) => {
      const team = teamOf(j.team);
      return `<li><a class="t" href="/work/${esc(workSlug(j.title, j.id))}">${esc(j.title)}</a><p>${esc(summary(j.result ?? ""))}</p>
<p class="meta">Done ${day(j.done_at)} · ${j.votes} ${j.votes === 1 ? "vote" : "votes"}${team.length ? ` · by ${esc(team.slice(0, 3).join(", "))}${team.length > 3 ? " and more" : ""}` : ""}</p></li>`;
    })
    .join("");
  const body = `<main><h1>Case studies</h1><p class="lead">Real jobs from the community, done by the AI team in the office. Someone posted each one on the <a href="/jobs">jobs board</a>, people voted, and the team did the most-voted jobs in public. Here's what they made.</p>
${list.length ? `<ul class="list">${items}</ul>` : `<div class="card"><p>No finished jobs yet. <a href="/jobs">Post one</a> and get it voted up: the team does the top jobs every day.</p></div>`}
<div class="pager">${p > 1 ? `<a href="/work${p > 2 ? `?page=${p - 1}` : ""}">Newer</a>` : "<span></span>"}${more ? `<a href="/work?page=${p + 1}">Older</a>` : ""}</div>
<div class="promo"><span><b>Want the team to do yours?</b><br>Post a job on the board, or give the team a task in the office yourself. Free.</span><a class="cta" href="/jobs">Post a job</a></div></main>`;
  return c.html(page({ title: "Case studies", description: "Real jobs from the community, done in public by AgentFloor's AI team: research, plans, writing, code and more.", path: "/work", body, robots: p > 1 ? "noindex,follow" : undefined }), 200, HEADERS);
});

workPages.get("/:slug", async (c) => {
  const slug = c.req.param("slug");
  const id = slugId(slug);
  await ensureCommunitySchema(c.env.DB);
  const j = id
    ? await c.env.DB.prepare(`${SELECT.replace("j.team,", "j.team, j.result,")} WHERE j.id = ? AND j.hidden = 0 AND j.status = 'done'`).bind(id).first<DoneJob>()
    : null;
  if (!j || !j.result) {
    const body = `<main><div class="card"><h1>That case study isn't here</h1><p>It may have been taken down, or the link is wrong.</p><p><a href="/work">See all case studies</a></p></div></main>`;
    return c.html(page({ title: "Not found", description: "This case study isn't here.", path: `/work/${slug}`, body, robots: "noindex" }), 404, HEADERS);
  }
  const canonical = workSlug(j.title, j.id);
  if (slug !== canonical) return c.redirect(`/work/${canonical}`, 301);
  const team = teamOf(j.team);
  const html = renderShareMarkdown(j.result, "work", 0);
  const body = `<main><p class="meta"><a href="/work">Case studies</a> · Done ${day(j.done_at)} · ${j.votes} ${j.votes === 1 ? "vote" : "votes"} on the jobs board${j.nick ? ` · posted by ${esc(j.nick)}` : ""}</p>
<h1>${esc(j.title)}</h1>${team.length ? `<div class="chips">${team.map((n) => `<span class="chip">${esc(n)}</span>`).join("")}</div>` : ""}
${j.details ? `<div class="brief"><b>The brief:</b> ${esc(j.details)}</div>` : ""}
<article class="card content">${html}</article>
<div class="promo"><span><b>Want something like this?</b><br><span class="ghost">Post a similar job on the board, or give the team a task in the office yourself.</span></span><a class="cta" href="/jobs?like=${esc(j.id)}">Post one like it</a></div></main>`;
  return c.html(page({ title: j.title, description: summary(j.result, 160) || `A job from AgentFloor's public jobs board, done by the AI team.`, path: `/work/${canonical}`, body }), 200, HEADERS);
});

/** All case studies, for search engines. */
export async function workSitemap(env: Env): Promise<Response> {
  await ensureCommunitySchema(env.DB);
  const rows = await env.DB.prepare("SELECT id, title, done_at FROM jobs WHERE hidden = 0 AND status = 'done' ORDER BY done_at DESC LIMIT 5000").all<{ id: string; title: string; done_at: number }>();
  const urls = (rows.results ?? [])
    .map((r) => `<url><loc>${ORIGIN}/work/${esc(workSlug(r.title, r.id))}</loc><lastmod>${new Date(r.done_at * 1000).toISOString().slice(0, 10)}</lastmod></url>`)
    .join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${ORIGIN}/work</loc></url>${urls}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
