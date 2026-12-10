// Public read-only share links: create (rate-limited), view at /s/{id}, delete with a secret link,
// report (auto-hide at 3 reports), owner-only admin, and a daily cleanup of expired shares.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import {
  MAX_SHARE_BYTES,
  MAX_SHARE_OG,
  SHARE_OG_N,
  MAX_TOTAL_SHARE_BYTES,
  shareCreateSchema,
  shareDeleteSchema,
  shareIdSchema,
  type ShareCreateRes,
  type ShareKind,
} from "../shared/share";
import type { Env } from "./env";
import { keys, parse, secret } from "./http";
import { consume, ensureSchema, quotaInfo } from "./quota";
import { deletePage, messagePage, renderShareMarkdown, sharePage, SHARE_HEADERS } from "./shareRender";
import { randomId, sha256Hex } from "./token";
import { humanError, verifyHuman } from "./human";
import { isLeaderId } from "../shared/frontdesk";
import { LEADERS } from "../shared/leaders";
import { TEAM_BY_ID } from "../shared/team";

export const REPORTS_TO_HIDE = 3;
const DAY = 86400;
const nowS = () => Math.floor(Date.now() / 1000);

interface ShareRow {
  id: string;
  created_at: number;
  expires_at: number;
  kind: ShareKind;
  title: string;
  delete_token_hash: string;
  report_count: number;
  hidden: number;
}

const MAGIC: [string, (b: Uint8Array) => boolean][] = [
  ["image/png", (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/webp", (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP"],
];

/** Decode a data URL and confirm the bytes really are the image type it claims. */
export function decodeImage(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  let bin: string;
  try {
    bin = atob(m[2]);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const check = MAGIC.find(([mime]) => mime === m[1]);
  return check && bytes.length > 12 && check[1](bytes) ? { mime: m[1], bytes } : null;
}

/** First pass of sanitizing at creation: drop control characters and image refs that point nowhere. */
export function cleanMarkdown(md: string, imageCount: number): string {
  return md
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/!\[([^\]]*)\]\(share-image:(\d{1,2})\)/g, (all, alt: string, n: string) => (Number(n) < imageCount ? all : alt))
    .replace(/\]\(\s*(?:javascript|data|vbscript):(?:[^()]|\([^()]*\))*\)/gi, "](#)");
}

async function hashToken(env: Env, token: string) {
  return sha256Hex(`${secret(env)}:share:${token}`);
}

async function getShare(env: Env, id: string): Promise<ShareRow | null> {
  if (!shareIdSchema.safeParse(id).success) return null;
  return env.DB.prepare("SELECT * FROM shares WHERE id = ?").bind(id).first<ShareRow>();
}

async function tokenMatches(env: Env, row: ShareRow, token: string): Promise<boolean> {
  const h = await hashToken(env, token);
  if (h.length !== row.delete_token_hash.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ row.delete_token_hash.charCodeAt(i);
  return diff === 0;
}

/** Remove a share and everything stored for it. */
export async function removeShare(env: Env, id: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM shares WHERE id = ?").bind(id),
    env.DB.prepare("DELETE FROM share_reports WHERE share_id = ?").bind(id),
    env.DB.prepare("DELETE FROM share_content WHERE share_id = ?").bind(id),
    env.DB.prepare("DELETE FROM share_images WHERE share_id = ?").bind(id),
    env.DB.prepare("DELETE FROM share_leader WHERE share_id = ?").bind(id),
  ]);
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Cron: delete expired shares. Returns how many were removed. */
export async function cleanupExpired(env: Env, now = nowS()): Promise<number> {
  await ensureSchema(env.DB);
  let removed = 0;
  for (let round = 0; round < 20; round++) {
    const rows = await env.DB.prepare("SELECT id FROM shares WHERE expires_at <= ? LIMIT 100").bind(now).all<{ id: string }>();
    const ids = (rows.results ?? []).map((r) => r.id);
    if (!ids.length) break;
    for (const id of ids) await removeShare(env, id);
    removed += ids.length;
  }
  return removed;
}

/** Plain-text start of a share, for link previews. */
function excerpt(md: string, max = 180): string {
  const text = md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s.*$/m, " ") // the first heading repeats the title
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, " ") // list markers
    .replace(/[#>*_`|~]+|-{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text || "Made by the AI team at AgentFloor.";
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SHARE_HEADERS } });
}

const gone = () => html(messagePage("This link isn't available", "It may have expired or been deleted by the person who shared it."), 404);

// ---------------------------------------------------------------------------------------------
// API: /api/share

export const shareApi = new Hono<{ Bindings: Env }>();

shareApi.post("/", async (c) => {
  const len = Number(c.req.header("Content-Length") ?? 0);
  if (len > MAX_SHARE_BYTES * 1.45 + MAX_SHARE_OG) return c.json<ApiError>({ error: "That result is too large to share (1 MB max).", code: "invalid" }, 413);
  const body = await parse(c, shareCreateSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);

  const images: { mime: string; bytes: Uint8Array }[] = [];
  for (const url of body.images) {
    const img = decodeImage(url);
    if (!img) return c.json<ApiError>({ error: "One of the images couldn't be read.", code: "invalid" }, 400);
    images.push(img);
  }
  const markdown = cleanMarkdown(body.markdown, images.length);
  const total = new TextEncoder().encode(markdown).length + images.reduce((a, i) => a + i.bytes.length, 0);
  if (total > MAX_SHARE_BYTES) return c.json<ApiError>({ error: "That result is too large to share (1 MB max).", code: "invalid" }, 413);

  // the link preview card is optional: a bad one is dropped, never an error
  const og = body.og ? decodeImage(body.og) : null;
  const stored = total + (og?.bytes.length ?? 0);

  const space = await c.env.DB.prepare("SELECT COALESCE(SUM(bytes), 0) AS b FROM shares").first<{ b: number }>();
  if ((space?.b ?? 0) + stored > MAX_TOTAL_SHARE_BYTES) {
    return c.json<ApiError>({ error: "Sharing is very busy right now. Please try again later.", code: "upstream" }, 503);
  }
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "share", visitorKey, ipKey))) {
    return c.json<ApiError>(
      { error: "You've created today's maximum of shared links. Try again tomorrow.", code: "quota", quota: await quotaInfo(c.env, visitorKey) },
      429,
    );
  }

  const id = randomId(16);
  const token = randomId(16);
  const created = nowS();
  const expiresAt = created + body.expiresDays * DAY;
  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO shares (id, created_at, expires_at, kind, title, delete_token_hash, report_count, hidden, bytes) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)",
    ).bind(id, created, expiresAt, body.kind, body.title, await hashToken(c.env, token), stored),
    c.env.DB.prepare("INSERT INTO share_content (share_id, markdown, image_count) VALUES (?, ?, ?)").bind(id, markdown, images.length),
    ...images.map((img, n) => c.env.DB.prepare("INSERT INTO share_images (share_id, n, mime, data) VALUES (?, ?, ?, ?)").bind(id, n, img.mime, toBase64(img.bytes))),
    ...(body.leader ? [c.env.DB.prepare("INSERT INTO share_leader (share_id, leader, task) VALUES (?, ?, ?)").bind(id, body.leader, body.task?.replace(/[\u0000-\u001F\u007F]/g, " ").slice(0, 600) || null)] : []),
    ...(og?.mime === "image/jpeg" ? [c.env.DB.prepare("INSERT INTO share_images (share_id, n, mime, data) VALUES (?, ?, ?, ?)").bind(id, SHARE_OG_N, og.mime, toBase64(og.bytes))] : []),
  ]);

  const origin = new URL(c.req.url).origin;
  return c.json<ShareCreateRes>({
    id,
    url: `${origin}/s/${id}`,
    deleteUrl: `${origin}/s/${id}/delete?t=${token}`,
    deleteToken: token,
    expiresAt,
  });
});

shareApi.post("/:id/delete", async (c) => {
  const body = await parse(c, shareDeleteSchema);
  if (body instanceof Response) return body;
  const row = await getShare(c.env, c.req.param("id"));
  if (!row) return c.json({ ok: true, gone: true });
  if (!(await tokenMatches(c.env, row, body.token))) return c.json<ApiError>({ error: "That delete link isn't valid.", code: "invalid" }, 403);
  await removeShare(c.env, row.id);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------------------------
// Admin: /api/admin/shares (Authorization: Bearer ADMIN_TOKEN)

export const adminApi = new Hono<{ Bindings: Env }>();

adminApi.use("*", async (c, next) => {
  const expected = c.env.ADMIN_TOKEN;
  const got = (c.req.header("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || expected.length < 16) return c.json<ApiError>({ error: "Not found.", code: "invalid" }, 404);
  const [a, b] = await Promise.all([sha256Hex(`admin:${got}`), sha256Hex(`admin:${expected}`)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  if (diff !== 0) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 401);
  await next();
});

adminApi.get("/shares", async (c) => {
  const hiddenOnly = c.req.query("hidden") === "1";
  const rows = await c.env.DB.prepare(
    `SELECT id, created_at, expires_at, kind, title, report_count, hidden FROM shares ${hiddenOnly ? "WHERE hidden = 1" : ""} ORDER BY report_count DESC, created_at DESC LIMIT 200`,
  ).all();
  const origin = new URL(c.req.url).origin;
  return c.json({ shares: (rows.results ?? []).map((r) => ({ ...r, url: `${origin}/s/${r.id}` })) });
});

adminApi.post("/shares/:id/unhide", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  if (!row) return c.json<ApiError>({ error: "Not found.", code: "invalid" }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE shares SET hidden = 0, report_count = 0 WHERE id = ?").bind(row.id),
    c.env.DB.prepare("DELETE FROM share_reports WHERE share_id = ?").bind(row.id),
  ]);
  return c.json({ ok: true });
});

adminApi.delete("/shares/:id", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  if (!row) return c.json<ApiError>({ error: "Not found.", code: "invalid" }, 404);
  await removeShare(c.env, row.id);
  return c.json({ ok: true });
});

adminApi.post("/cleanup", async (c) => c.json({ removed: await cleanupExpired(c.env) }));

/** Usage for one UTC day (default today): what visitors used, counted once per visitor (owner use never counts). */
adminApi.get("/stats", async (c) => {
  const q = c.req.query("day");
  const day = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : new Date().toISOString().slice(0, 10);
  const rows = await c.env.DB.prepare("SELECT kind, SUM(count) AS n, COUNT(DISTINCT key) AS visitors FROM usage_daily WHERE day = ? AND key LIKE 'v:%' GROUP BY kind").bind(day).all<{ kind: string; n: number; visitors: number }>();
  const all = await c.env.DB.prepare("SELECT COUNT(DISTINCT key) AS v FROM usage_daily WHERE day = ? AND key LIKE 'v:%'").bind(day).first<{ v: number }>();
  return c.json({ day, visitors: all?.v ?? 0, used: Object.fromEntries((rows.results ?? []).map((r) => [r.kind, { count: r.n, visitors: r.visitors }])) });
});

/** Check that Robinhood Chain data sources answer from the Worker (optional ?address=). */
adminApi.get("/chain-probe", async (c) => {
  const { probe } = await import("./chain");
  const address = c.req.query("address");
  return c.json(await probe(c.env, address && /^0x[a-fA-F0-9]{40}$/.test(address) ? address : undefined));
});

// ---------------------------------------------------------------------------------------------
// Public pages: /s/{id}

export const sharePages = new Hono<{ Bindings: Env }>();

sharePages.use("*", async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
});

sharePages.get("/:id", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  if (!row || row.expires_at <= nowS()) return gone();
  if (row.hidden) return html(messagePage("This page is under review", "It was reported by visitors and is hidden until it has been checked."), 451);
  const content = await c.env.DB.prepare("SELECT markdown, image_count FROM share_content WHERE share_id = ?").bind(row.id).first<{ markdown: string; image_count: number }>();
  if (!content) return gone();
  const hasOg = await c.env.DB.prepare("SELECT 1 AS y FROM share_images WHERE share_id = ? AND n = ?").bind(row.id, SHARE_OG_N).first<{ y: number }>();
  const by = await c.env.DB.prepare("SELECT leader, task FROM share_leader WHERE share_id = ?").bind(row.id).first<{ leader: string; task: string | null }>();
  const lead = by && isLeaderId(by.leader) ? LEADERS.find((l) => l.id === by.leader) : undefined;
  const origin = new URL(c.req.url).origin;
  return html(
    sharePage({
      preview: {
        url: `${origin}/s/${row.id}`,
        image: hasOg ? `${origin}/s/${row.id}/og.jpg` : `${origin}/og-image.png`,
        description: excerpt(content.markdown),
      },
      id: row.id,
      kind: row.kind,
      title: row.title,
      html: renderShareMarkdown(content.markdown, row.id, content.image_count),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      reported: c.req.query("reported") === "1",
      leader: lead ? { id: lead.id, name: TEAM_BY_ID[lead.id].name, desk: lead.desk, task: by?.task ?? undefined } : undefined,
    }),
  );
});

// the link preview card: fetched by X, Slack, Discord and the like when the link is posted
sharePages.get("/:id/og.jpg", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  if (!row || row.hidden || row.expires_at <= nowS()) return new Response("Not found", { status: 404, headers: SHARE_HEADERS });
  const img = await c.env.DB.prepare("SELECT mime, data FROM share_images WHERE share_id = ? AND n = ?").bind(row.id, SHARE_OG_N).first<{ mime: string; data: string }>();
  if (!img || img.mime !== "image/jpeg") return new Response("Not found", { status: 404, headers: SHARE_HEADERS });
  const bin = atob(img.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { ...SHARE_HEADERS, "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600", "Content-Security-Policy": "default-src 'none'; sandbox" } });
});

sharePages.get("/:id/img/:n", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  const n = Number(c.req.param("n"));
  if (!row || row.hidden || row.expires_at <= nowS() || !Number.isInteger(n) || n < 0 || n > 99) return new Response("Not found", { status: 404, headers: SHARE_HEADERS });
  const img = await c.env.DB.prepare("SELECT mime, data FROM share_images WHERE share_id = ? AND n = ?").bind(row.id, n).first<{ mime: string; data: string }>();
  if (!img || !/^image\/(png|jpeg|webp)$/.test(img.mime)) return new Response("Not found", { status: 404, headers: SHARE_HEADERS });
  const bin = atob(img.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { ...SHARE_HEADERS, "Content-Type": img.mime, "Content-Security-Policy": "default-src 'none'; sandbox" } });
});

sharePages.post("/:id/report", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  if (!row || row.expires_at <= nowS()) return gone();
  const { ipKey } = await keys(c, "report-visitor");
  // max 10 reports per IP per day, and one report per IP per share
  if (await consume(c.env, "report", `r:${ipKey}`, ipKey)) {
    const ins = await c.env.DB.prepare("INSERT OR IGNORE INTO share_reports (share_id, ip_key, created_at) VALUES (?, ?, ?)").bind(row.id, ipKey, nowS()).run();
    if ((ins.meta.changes ?? 0) === 1) {
      await c.env.DB.prepare(`UPDATE shares SET report_count = report_count + 1, hidden = CASE WHEN report_count + 1 >= ${REPORTS_TO_HIDE} THEN 1 ELSE hidden END WHERE id = ?`)
        .bind(row.id)
        .run();
    }
  }
  return c.redirect(`/s/${row.id}?reported=1`, 303);
});

sharePages.get("/:id/delete", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  const token = c.req.query("t") ?? "";
  if (!row) return html(messagePage("Already deleted", "This shared link no longer exists."), 404);
  if (!/^[0-9a-f]{32}$/.test(token) || !(await tokenMatches(c.env, row, token))) return html(messagePage("Invalid delete link", "This delete link isn't valid for that page."), 403);
  return html(deletePage(row.id, token, row.title));
});

sharePages.post("/:id/delete", async (c) => {
  const row = await getShare(c.env, c.req.param("id"));
  if (!row) return html(messagePage("Already deleted", "This shared link no longer exists."), 404);
  const form = await c.req.parseBody();
  const token = typeof form.t === "string" ? form.t : "";
  if (!/^[0-9a-f]{32}$/.test(token) || !(await tokenMatches(c.env, row, token))) return html(messagePage("Invalid delete link", "This delete link isn't valid for that page."), 403);
  await removeShare(c.env, row.id);
  return html(messagePage("Link deleted", "The shared page has been removed and no longer works for anyone."));
});

/** A share link, when the token is its secret delete token (so only the person who made it can use it). */
export async function ownedShare(env: Env, id: string, token: string): Promise<{ id: string; title: string; expiresAt: number; hidden: boolean } | null> {
  await ensureSchema(env.DB);
  const row = await getShare(env, id);
  if (!row || !(await tokenMatches(env, row, token))) return null;
  return { id: row.id, title: row.title, expiresAt: row.expires_at, hidden: !!row.hidden };
}
