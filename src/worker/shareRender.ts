// Server-rendered public share pages. Shared content is untrusted: raw HTML in the Markdown is
// escaped, the rendered HTML goes through a strict tag/attribute allowlist, and the page is served
// with a CSP that allows no scripts at all.
import { Marked } from "marked";
import type { ShareKind } from "../shared/share";

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

function unesc(s: string): string {
  return s.replace(/&(lt|gt|quot|#39|amp);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" })[e]!);
}

/** http(s) and mailto links only. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^mailto:[^\s<>"]+$/i.test(h)) return h;
  try {
    const u = new URL(h);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const ALLOWED: Record<string, string[]> = {
  p: [], br: [], hr: [], strong: [], em: [], del: [], code: ["class"], pre: [], blockquote: [],
  h1: [], h2: [], h3: [], h4: [], h5: [], h6: [], ul: [], ol: ["start"], li: [],
  table: [], thead: [], tbody: [], tr: [], th: ["align"], td: ["align"],
  a: ["href", "title", "rel", "target"], img: ["src", "alt", "loading"], span: ["class"],
  input: ["type", "checked", "disabled"],
};

/**
 * Second line of defence after Marked: every tag not on the allowlist is escaped, every attribute
 * not allowed for its tag is dropped, and links/images are re-validated.
 */
export function sanitizeHtml(html: string, shareId: string): string {
  return html.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^<>]*)>/g, (whole, close: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    const allowed = ALLOWED[tag];
    if (!allowed) return esc(whole);
    if (close) return `</${tag}>`;
    const attrs: string[] = [];
    for (const m of rawAttrs.matchAll(/([a-zA-Z-]+)(?:\s*=\s*"([^"]*)")?/g)) {
      const name = m[1].toLowerCase();
      const value = m[2] ?? "";
      if (!allowed.includes(name)) continue;
      if (name === "href") {
        const safe = safeHref(unesc(value));
        if (!safe) continue;
        attrs.push(`href="${esc(safe)}"`);
        continue;
      }
      if (name === "src") {
        if (!new RegExp(`^/s/${shareId}/img/\\d{1,2}$`).test(value)) return "";
        attrs.push(`src="${value}"`);
        continue;
      }
      if (tag === "input" && name === "type" && value !== "checkbox") return "";
      if (name === "class" && !/^[\w -]{1,60}$/.test(value)) continue;
      attrs.push(m[2] === undefined ? name : `${name}="${esc(unesc(value))}"`);
    }
    if (tag === "a") attrs.push('rel="nofollow noopener noreferrer ugc"', 'target="_blank"');
    return `<${tag}${attrs.length ? ` ${[...new Set(attrs)].join(" ")}` : ""}>`;
  });
}

export function renderShareMarkdown(md: string, shareId: string, imageCount: number): string {
  const marked = new Marked({ gfm: true, breaks: false, async: false });
  marked.use({
    renderer: {
      html({ text }) {
        return esc(text);
      },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const safe = safeHref(href);
        if (!safe) return inner;
        return `<a href="${esc(safe)}"${title ? ` title="${esc(title)}"` : ""}>${inner}</a>`;
      },
      image({ href, text }) {
        const m = /^share-image:(\d{1,2})$/.exec(href.trim());
        if (!m || Number(m[1]) >= imageCount) return esc(text);
        return `<img src="/s/${shareId}/img/${Number(m[1])}" alt="${esc(text)}" loading="lazy">${text ? `<span class="cap">${esc(text)}</span>` : ""}`;
      },
    },
  });
  return sanitizeHtml(marked.parse(md) as string, shareId);
}

const LOGO = `<svg width="30" height="30" viewBox="0 0 100 100" aria-hidden="true"><polygon points="10,50 50,70 50,82 10,62" fill="#1E3FAE"/><polygon points="50,70 90,50 90,62 50,82" fill="#2549C8"/><polygon points="50,30 90,50 50,70 10,50" fill="#2F5BEA"/><ellipse cx="36" cy="44" rx="6" ry="2.2" fill="#1E3FAE"/><ellipse cx="64" cy="44" rx="6" ry="2.2" fill="#1E3FAE"/><rect x="31" y="33" width="10" height="11" rx="5" fill="#fff"/><circle cx="36" cy="27.5" r="4.6" fill="#fff"/><rect x="59" y="33" width="10" height="11" rx="5" fill="#fff"/><circle cx="64" cy="27.5" r="4.6" fill="#fff"/><ellipse cx="50" cy="54" rx="6.5" ry="2.4" fill="#1E3FAE"/><rect x="45" y="43" width="10" height="11" rx="5" fill="#FFB020"/><circle cx="50" cy="37.5" r="4.6" fill="#FFB020"/></svg>`;

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#f5f7ff;color:#0f172a;font:16px/1.6 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:#2f5bea}header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;background:#fff;border-bottom:1px solid #e3e8f2}
.brand{display:flex;align-items:center;gap:8px;text-decoration:none;color:#0f172a;font:700 19px "Space Grotesk",system-ui,sans-serif}.brand .wm span{color:#2f5bea}
.cta{background:#2f5bea;color:#fff;text-decoration:none;padding:8px 14px;border-radius:10px;font-weight:600;font-size:14px;white-space:nowrap}
main{max-width:820px;margin:24px auto;padding:0 16px}.card{background:#fff;border:1px solid #e3e8f2;border-radius:14px;padding:24px 28px;box-shadow:0 10px 30px rgba(15,23,42,.06)}
.meta{color:#5b6477;font-size:13px;margin:0 0 14px}.note{background:#fff8e6;border:1px solid #f5d58a;border-radius:10px;padding:10px 12px;font-size:14px;margin:0 0 16px}
.content h1{font:700 28px/1.25 "Space Grotesk",system-ui,sans-serif;margin:.2em 0 .6em}.content h2{font:700 21px/1.3 "Space Grotesk",system-ui,sans-serif;margin:1.4em 0 .5em}
.content img{display:block;max-width:100%;height:auto;border-radius:10px;border:1px solid #e3e8f2;margin:12px 0 4px}.content .cap{display:block;color:#5b6477;font-size:13px;margin-bottom:12px}
.content table{border-collapse:collapse;width:100%;display:block;overflow-x:auto;font-size:14px}.content th,.content td{border:1px solid #e3e8f2;padding:6px 10px;text-align:left}.content th{background:#f1f4fb}
.content pre{background:#0f172a;color:#e2e8f0;padding:12px;border-radius:10px;overflow-x:auto}.content code{font-size:.92em}.content blockquote{border-left:4px solid #c7d2fe;margin:0;padding:2px 14px;color:#334155}
.badge{display:inline-block;background:#eef2ff;color:#1e3fae;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600}
footer{max-width:820px;margin:0 auto 40px;padding:0 16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;color:#5b6477;font-size:13px}
footer form{margin:0}button{font:inherit;cursor:pointer;border-radius:10px;padding:7px 12px;border:1px solid #e3e8f2;background:#fff;color:#0f172a}
button.danger{background:#e11d48;border-color:#e11d48;color:#fff;font-weight:600}.promo{margin:18px 0 0;padding:16px 18px;border-radius:14px;background:#0f172a;color:#fff;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.promo b{font-family:"Space Grotesk",system-ui,sans-serif;font-size:17px}.promo .cta{background:#ffb020;color:#0f172a}.promo .ctas{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}.promo .cta.alt{background:rgba(255,255,255,.14);color:#fff}
@media (max-width:600px){.card{padding:18px}header{padding:12px 14px}}`;

export const KIND_LABEL: Record<ShareKind, string> = {
  text: "Team result",
  minutes: "Meeting minutes",
  analysis: "Data analysis",
  image: "AI image",
};

export interface SharePreview {
  url: string;
  image: string;
  description: string;
}

/** Open Graph and Twitter card tags, so a posted link shows a real preview. */
function previewTags(title: string, p: SharePreview): string {
  const t = esc(`${title} · AgentFloor`);
  const d = esc(p.description);
  return `<meta name="description" content="${d}"><meta property="og:type" content="article"><meta property="og:site_name" content="AgentFloor">
<meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:url" content="${esc(p.url)}">
<meta property="og:image" content="${esc(p.image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${esc(p.image)}">
`;
}

export function shell(title: string, body: string, preview?: SharePreview): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(title)} · AgentFloor</title>
${preview ? previewTags(title, preview) : ""}<style>${CSS}</style></head><body>
<header><a class="brand" href="/">${LOGO}<span class="wm">Agent<span>Floor</span></span></a><a class="cta" href="/">Try it free</a></header>${body}</body></html>`;
}

export function sharePage(p: {
  id: string;
  kind: ShareKind;
  title: string;
  html: string;
  createdAt: number;
  expiresAt: number;
  reported?: boolean;
  preview?: SharePreview;
  /** made on the front page by this leader's desk */
  leader?: { id: string; name: string; desk: string; task?: string };
}): string {
  const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
  const notes = [
    p.reported ? `<p class="note">Thanks. Your report was received and will be reviewed.</p>` : "",
    p.kind === "minutes" ? `<p class="note">These meeting minutes were shared by someone who attended. They may contain names from the meeting.</p>` : "",
    p.kind === "image" || p.kind === "analysis" ? `<p class="meta">Images on this page are AI-generated or computed by AgentFloor's AI team.</p>` : "",
  ].join("");
  return shell(
    p.title,
    `<main><article class="card"><p class="meta"><span class="badge">${KIND_LABEL[p.kind]}</span> · Shared ${day(p.createdAt)} · Link expires ${day(p.expiresAt)}</p>
${notes}<div class="content">${p.html}</div></article>
${
      p.leader
        ? `<div class="promo"><span><b>Made by ${esc(p.leader.name)}'s desk at AgentFloor</b><br>${esc(p.leader.id === "jason" ? "The whole office" : p.leader.desk)}. Give them your own task and watch it happen.</span><span class="ctas">${p.leader.task ? `<a class="cta" href="/?leader=${esc(p.leader.id)}&amp;try=${esc(encodeURIComponent(p.leader.task.slice(0, 400)))}&amp;via=remix">Make your own version</a>` : ""}<a class="cta${p.leader.task ? " alt" : ""}" href="/?leader=${esc(p.leader.id)}&amp;via=result">Give ${esc(p.leader.name)} a task too</a></span></div>`
        : `<div class="promo"><span><b>Made with AgentFloor</b><br>An office of AI employees that works on your tasks while you watch.</span><a class="cta" href="/">Try it free</a></div>`
    }</main>
<footer><span>AI-generated content. Check important facts before relying on them. <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="https://x.com/agentfloorworks">X</a> · <a href="https://t.me/agentfloorportal">Telegram</a></span>
<form method="post" action="/s/${p.id}/report"><button type="submit">Report this page</button></form></footer>`,
    p.preview,
  );
}

export function messagePage(title: string, text: string): string {
  return shell(
    title,
    `<main><article class="card"><h1 style="font-family:'Space Grotesk',system-ui,sans-serif;margin-top:0">${esc(title)}</h1><p>${esc(text)}</p>
<p><a class="cta" href="/" style="display:inline-block">Visit AgentFloor</a></p></article></main>`,
  );
}

export function deletePage(id: string, token: string, title: string): string {
  return shell(
    "Delete shared link",
    `<main><article class="card"><h1 style="font-family:'Space Grotesk',system-ui,sans-serif;margin-top:0">Delete this shared link?</h1>
<p>“${esc(title)}” will stop working for everyone immediately. This can't be undone.</p>
<form method="post" action="/s/${id}/delete"><input type="hidden" name="t" value="${esc(token)}"><button class="danger" type="submit">Delete link</button></form>
<p class="meta" style="margin-top:14px"><a href="/s/${id}">Keep it and view the page</a></p></article></main>`,
  );
}

/** Headers for every share page and image: never indexed, never scripted, never cached by proxies. */
export const SHARE_HEADERS: Record<string, string> = {
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "private, no-store",
};
