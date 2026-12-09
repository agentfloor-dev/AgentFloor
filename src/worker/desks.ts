// Your own desk (see shared/desks.ts): claim, change or give up a desk end in App Studio, and the desks
// everyone sees. A desk belongs to a browser (its visitor key); names use the leaderboard's nickname rules,
// pins are checked for links and blocked words, and a pinned page must be a live published page.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { cleanNick, hasLink, nickProblem } from "../shared/community";
import {
  cleanPinTitle,
  DESK_LIMITS,
  DESK_SLOTS,
  deskRefSchema,
  deskSaveSchema,
  type DeskCard,
  type DeskPin,
  type DeskThing,
  type DesksRes,
  type PinKind,
} from "../shared/desks";
import { visitorIdSchema } from "../shared/api";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { humanError, verifyHuman } from "./human";
import { isBlocked } from "./images";
import { isOwnerRequest } from "./owner";
import { getPage, pageUrl } from "./pages";
import { ensureSchema, utcDay } from "./quota";
import { randomId } from "./token";

const nowS = () => Math.floor(Date.now() / 1000);

let ready = false;
export async function ensureDeskSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS desks (visitor_key TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, thing TEXT NOT NULL, color TEXT NOT NULL, slot INTEGER NOT NULL, pin_title TEXT, pin_kind TEXT, pin_url TEXT, ip_key TEXT NOT NULL, updated_at INTEGER NOT NULL, report_count INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS desks_recent ON desks (hidden, updated_at DESC)"),
    db.prepare("CREATE TABLE IF NOT EXISTS desk_reports (desk_id TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (desk_id, ip_key))"),
  ]);
  ready = true;
}

interface Row {
  visitor_key: string;
  id: string;
  name: string;
  thing: string;
  color: string;
  slot: number;
  pin_title: string | null;
  pin_kind: string | null;
  pin_url: string | null;
  updated_at: number;
}

const card = (r: Row, mine = false): DeskCard => ({
  id: r.id,
  name: r.name,
  thing: r.thing as DeskThing,
  color: r.color,
  slot: Math.min(DESK_SLOTS.length - 1, Math.max(0, r.slot)),
  ...(r.pin_title ? { pin: { title: r.pin_title, kind: (r.pin_kind ?? "doc") as PinKind, ...(r.pin_url ? { url: r.pin_url } : {}) } } : {}),
  updatedAt: r.updated_at * 1000,
  ...(mine ? { mine: true } : {}),
});

// the desks everyone sees change slowly: a short cache keeps the lift lobby cheap
let cached: { at: number; rows: Row[] } | null = null;
async function recent(env: Env): Promise<Row[]> {
  if (cached && Date.now() - cached.at < 60_000) return cached.rows;
  const since = nowS() - DESK_LIMITS.freshDays * 86400;
  const res = await env.DB.prepare(`SELECT * FROM desks WHERE hidden = 0 AND updated_at > ? ORDER BY updated_at DESC LIMIT ${DESK_LIMITS.shown + 1}`)
    .bind(since)
    .all<Row>();
  cached = { at: Date.now(), rows: res.results ?? [] };
  return cached.rows;
}

export const deskRoutes = new Hono<{ Bindings: Env }>();

/** The desks to draw: yours (when you have one) and the most recently changed others. */
deskRoutes.get("/", async (c) => {
  await ensureDeskSchema(c.env.DB);
  const vid = visitorIdSchema.safeParse(c.req.query("visitorId") ?? "");
  let mine: DeskCard | null = null;
  let myKey = "";
  if (vid.success) {
    myKey = (await keys(c, vid.data)).visitorKey;
    const r = await c.env.DB.prepare("SELECT * FROM desks WHERE visitor_key = ?").bind(myKey).first<Row>();
    if (r) mine = card(r, true);
  }
  const others = (await recent(c.env)).filter((r) => r.visitor_key !== myKey).slice(0, DESK_LIMITS.shown).map((r) => card(r));
  c.header("Cache-Control", "no-store");
  return c.json<DesksRes>({ mine, others });
});

/** Claim or change your desk. */
deskRoutes.post("/", async (c) => {
  const body = await parse(c, deskSaveSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  const name = cleanNick(body.name);
  const problem = nickProblem(name) ?? (isBlocked(name) ? "Pick a friendlier name." : null);
  if (problem) return c.json<ApiError>({ error: problem.replace(/Nickname/g, "Desk name").replace(/nickname/g, "desk name"), code: "invalid" }, 400);

  let pin: DeskPin | null = null;
  if (body.pin) {
    const title = cleanPinTitle(body.pin.title);
    if (!title || hasLink(title) || isBlocked(title)) return c.json<ApiError>({ error: "Pick a different title for your pinned work.", code: "invalid" }, 400);
    pin = { title, kind: body.pin.kind };
    if (body.pin.slug) {
      const page = await getPage(c.env, body.pin.slug);
      if (!page || page.hidden || page.expires_at * 1000 < Date.now()) return c.json<ApiError>({ error: "That page isn't published any more. Pin it without the link, or publish it again.", code: "invalid" }, 400);
      pin.url = pageUrl(c, page.slug);
    }
  }

  await Promise.all([ensureDeskSchema(c.env.DB), ensureSchema(c.env.DB)]);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  // a few saves a day per browser
  const used = await c.env.DB.prepare(
    "INSERT INTO usage_daily (key, day, kind, count) VALUES (?, ?, 'desk', 1) ON CONFLICT(key, day, kind) DO UPDATE SET count = count + 1 WHERE count < ? RETURNING count",
  )
    .bind(visitorKey, utcDay(), DESK_LIMITS.savesPerDay)
    .first<{ count: number }>();
  if (!used) return c.json<ApiError>({ error: "That's a lot of desk changes for one day. Try again tomorrow.", code: "invalid" }, 429);

  const existing = await c.env.DB.prepare("SELECT id FROM desks WHERE visitor_key = ?").bind(visitorKey).first<{ id: string }>();
  const id = existing?.id ?? randomId(10);
  await c.env.DB.prepare(
    `INSERT INTO desks (visitor_key, id, name, thing, color, slot, pin_title, pin_kind, pin_url, ip_key, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(visitor_key) DO UPDATE SET name = excluded.name, thing = excluded.thing, color = excluded.color, slot = excluded.slot,
       pin_title = excluded.pin_title, pin_kind = excluded.pin_kind, pin_url = excluded.pin_url, ip_key = excluded.ip_key, updated_at = excluded.updated_at`,
  )
    .bind(visitorKey, id, name, body.thing, body.color, body.slot, pin?.title ?? null, pin?.kind ?? null, pin?.url ?? null, ipKey, nowS())
    .run();
  cached = null;
  const row = await c.env.DB.prepare("SELECT * FROM desks WHERE visitor_key = ?").bind(visitorKey).first<Row>();
  return c.json<{ desk: DeskCard }>({ desk: card(row!, true) });
});

/** Give your desk up. */
deskRoutes.post("/release", async (c) => {
  const body = await parse(c, deskRefSchema.pick({ visitorId: true }));
  if (body instanceof Response) return body;
  await ensureDeskSchema(c.env.DB);
  const { visitorKey } = await keys(c, body.visitorId);
  await c.env.DB.prepare("DELETE FROM desks WHERE visitor_key = ?").bind(visitorKey).run();
  cached = null;
  return c.json({ ok: true });
});

/** Report a desk: three reports from different networks hide it. */
deskRoutes.post("/report", async (c) => {
  const body = await parse(c, deskRefSchema);
  if (body instanceof Response) return body;
  await ensureDeskSchema(c.env.DB);
  const { ipKey } = await keys(c, body.visitorId);
  const r = await c.env.DB.prepare("INSERT OR IGNORE INTO desk_reports (desk_id, ip_key, created_at) VALUES (?, ?, ?)").bind(body.id, ipKey, nowS()).run();
  if ((r.meta.changes ?? 0) === 1) {
    await c.env.DB.prepare("UPDATE desks SET report_count = report_count + 1, hidden = CASE WHEN report_count + 1 >= ? THEN 1 ELSE hidden END WHERE id = ?")
      .bind(DESK_LIMITS.reportsToHide, body.id)
      .run();
    cached = null;
  }
  return c.json({ ok: true });
});

/** Owner: hide (or show again) a desk. */
deskRoutes.post("/hide/:id", async (c) => {
  if (!isOwnerRequest()) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  await ensureDeskSchema(c.env.DB);
  const hide = c.req.query("show") ? 0 : 1;
  await c.env.DB.prepare("UPDATE desks SET hidden = ? WHERE id = ?").bind(hide, c.req.param("id")).run();
  cached = null;
  return c.json({ ok: true, hidden: !!hide });
});
