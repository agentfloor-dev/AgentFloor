// Send a result to Notion: the visitor's own integration token (pasted, never stored) creates a
// page under a page they shared with that integration. Notion's API doesn't allow browsers to call
// it directly, so the worker passes the request on.
import { Hono } from "hono";
import { z } from "zod";
import type { ApiError } from "../shared/api";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { consume } from "./quota";
import { visitorIdSchema } from "../shared/api";

export const notionRoutes = new Hono<{ Bindings: Env }>();

const schema = z.object({
  visitorId: visitorIdSchema,
  token: z.string().trim().regex(/^(secret_|ntn_)[A-Za-z0-9]{20,80}$/),
  parent: z.string().trim().min(10).max(300),
  title: z.string().trim().min(1).max(200),
  markdown: z.string().max(200_000),
});

/** The page id from a Notion link or a bare id. */
export function notionPageId(s: string): string | null {
  const m = /([0-9a-f]{32})(?:[?#].*)?$/i.exec(s.replace(/-/g, ""));
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

type Rich = { type: "text"; text: { content: string; link?: { url: string } }; annotations?: { bold?: boolean; italic?: boolean; code?: boolean } };
/** Inline Markdown (bold, italic, code, links) to Notion rich text, in pieces under 2000 characters. */
export function richText(s: string): Rich[] {
  const out: Rich[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0, m: RegExpExecArray | null;
  const push = (content: string, extra: Partial<Rich> = {}) => {
    for (let i = 0; i < content.length; i += 1900) out.push({ type: "text", text: { content: content.slice(i, i + 1900) }, ...extra } as Rich);
  };
  while ((m = re.exec(s))) {
    if (m.index > last) push(s.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) push(t.slice(2, -2), { annotations: { bold: true } });
    else if (t.startsWith("`")) push(t.slice(1, -1), { annotations: { code: true } });
    else if (t.startsWith("[")) {
      const label = t.slice(1, t.indexOf("]"));
      out.push({ type: "text", text: { content: label.slice(0, 1900), link: { url: m[2] } } });
    } else push(t.slice(1, -1), { annotations: { italic: true } });
    last = re.lastIndex;
  }
  if (last < s.length) push(s.slice(last));
  return out.slice(0, 90);
}

/** Markdown to Notion blocks: headings, bullets, numbered lists, to-dos, quotes, code and tables (as text). */
export function blocks(md: string): unknown[] {
  const out: unknown[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length && out.length < 95; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.startsWith("```")) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) body.push(lines[i]);
      out.push({ object: "block", type: "code", code: { language: "plain text", rich_text: [{ type: "text", text: { content: body.join("\n").slice(0, 1990) } }] } });
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    if (h) {
      const t = `heading_${h[1].length}`;
      out.push({ object: "block", type: t, [t]: { rich_text: richText(h[2]) } });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      // tables become one monospace block (Notion tables need fixed widths)
      const rows: string[] = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) if (!/^\s*\|?\s*:?-{3,}/.test(lines[i])) rows.push(lines[i].trim());
      i--;
      out.push({ object: "block", type: "code", code: { language: "plain text", rich_text: [{ type: "text", text: { content: rows.join("\n").slice(0, 1990) } }] } });
      continue;
    }
    const todo = /^\s*[-*]\s+\[( |x)\]\s+(.*)$/i.exec(l);
    if (todo) {
      out.push({ object: "block", type: "to_do", to_do: { checked: todo[1].toLowerCase() === "x", rich_text: richText(todo[2]) } });
      continue;
    }
    const b = /^\s*[-*]\s+(.*)$/.exec(l);
    if (b) {
      out.push({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: richText(b[1]) } });
      continue;
    }
    const n = /^\s*\d+[.)]\s+(.*)$/.exec(l);
    if (n) {
      out.push({ object: "block", type: "numbered_list_item", numbered_list_item: { rich_text: richText(n[1]) } });
      continue;
    }
    const q = /^>\s?(.*)$/.exec(l);
    if (q) {
      out.push({ object: "block", type: "quote", quote: { rich_text: richText(q[1]) } });
      continue;
    }
    if (/^-{3,}$/.test(l.trim())) {
      out.push({ object: "block", type: "divider", divider: {} });
      continue;
    }
    out.push({ object: "block", type: "paragraph", paragraph: { rich_text: richText(l) } });
  }
  return out;
}

notionRoutes.post("/page", async (c) => {
  const body = await parse(c, schema);
  if (body instanceof Response) return body;
  const parent = notionPageId(body.parent);
  if (!parent) return c.json<ApiError>({ error: "Paste the link of the Notion page to put it under.", code: "invalid" }, 400);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "notion", visitorKey, ipKey))) return c.json<ApiError>({ error: "That's enough pages sent to Notion for today. Try again tomorrow.", code: "quota" }, 429);
  const all = blocks(body.markdown.replace(/^# .*\n?/, ""));
  const headers = { Authorization: `Bearer ${body.token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" };
  const r = await fetch("https://api.notion.com/v1/pages", {
    method: "POST",
    headers,
    body: JSON.stringify({ parent: { page_id: parent }, properties: { title: { title: [{ type: "text", text: { content: body.title.slice(0, 190) } }] } }, children: all.slice(0, 95) }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!r) return c.json<ApiError>({ error: "Can't reach Notion right now. Try again in a minute.", code: "upstream" }, 502);
  const data = (await r.json().catch(() => ({}))) as { url?: string; message?: string; code?: string };
  if (!r.ok) {
    const msg = r.status === 401 ? "Notion didn't accept that token." : r.status === 404 ? "Notion can't see that page. Open it in Notion, then ••• → Connections → add your integration." : data.message ? `Notion: ${data.message}` : `Notion said no (${r.status}).`;
    return c.json<ApiError>({ error: msg, code: "invalid" }, 400);
  }
  return c.json({ url: data.url ?? "https://www.notion.so" });
});
