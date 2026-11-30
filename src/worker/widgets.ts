// "Ask the office, anywhere": an account owner puts one employee on their own website. The employee
// answers visitors' questions from what the owner wrote about their business, says it's an AI, and
// sends anything it can't answer back to the business. Each widget has a daily cap, and so does each
// visitor's IP. The bubble runs in an iframe on agentfloor.works, so its requests are same-origin.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { TEAM_BY_ID } from "../shared/team";
import { defaultGreeting, WIDGET_LIMITS, widgetAskSchema, widgetIdSchema, widgetPrompt, widgetSchema, type WidgetPublic, type WidgetView } from "../shared/widget";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { accountFrom } from "./account";
import { callLLM, DemoModeError } from "./llm";
import { currentMode, utcDay } from "./quota";
import { randomId } from "./token";

export const widgetRoutes = new Hono<{ Bindings: Env }>();
const nowS = () => Math.floor(Date.now() / 1000);
let ready = false;

export async function ensureWidgetSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS widgets (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL, employee TEXT NOT NULL, about TEXT NOT NULL, greeting TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS widgets_account ON widgets (account_id)"),
  ]);
  ready = true;
}

type Row = { id: string; account_id: string; name: string; employee: string; about: string; greeting: string; color: string; created_at: number };
const dayKey = (id: string) => `w:${id}`;
const ipDayKey = (ipKey: string, id: string) => `wip:${ipKey.slice(3, 19)}:${id}`;

async function countToday(db: D1Database, key: string): Promise<number> {
  const r = await db.prepare("SELECT count FROM usage_daily WHERE key = ? AND day = ? AND kind = 'widget'").bind(key, utcDay()).first<{ count: number }>();
  return r?.count ?? 0;
}
/**
 * Take one answer from each counter, each only while it's under its limit (one statement per counter,
 * so a burst of parallel questions can't all slip through). Returns which counter was full, if any;
 * nothing is kept from a refused or failed question.
 */
async function claim(db: D1Database, counters: [key: string, limit: number][]): Promise<number> {
  const day = utcDay();
  const sql = "INSERT INTO usage_daily (key, day, kind, count) VALUES (?, ?, 'widget', 1) ON CONFLICT(key, day, kind) DO UPDATE SET count = count + 1 WHERE count < ?";
  const res = await db.batch(counters.map(([k, limit]) => db.prepare(sql).bind(k, day, limit)));
  const full = res.findIndex((r) => (r.meta.changes ?? 0) !== 1);
  if (full >= 0) await giveBack(db, counters.filter((_, i) => (res[i].meta.changes ?? 0) === 1).map(([k]) => k));
  return full;
}
async function giveBack(db: D1Database, ks: string[]) {
  if (!ks.length) return;
  const sql = "UPDATE usage_daily SET count = MAX(count - 1, 0) WHERE key = ? AND day = ? AND kind = 'widget'";
  await db.batch(ks.map((k) => db.prepare(sql).bind(k, utcDay())));
}

const view = async (db: D1Database, r: Row): Promise<WidgetView> => ({
  id: r.id,
  name: r.name,
  employee: r.employee as WidgetView["employee"],
  about: r.about,
  greeting: r.greeting,
  color: r.color as WidgetView["color"],
  createdAt: r.created_at,
  today: await countToday(db, dayKey(r.id)),
});

// ---- the owner's side (signed in) ---------------------------------------------------------------------

widgetRoutes.get("/", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to set up a chat bubble.", code: "token" }, 401);
  await ensureWidgetSchema(c.env.DB);
  const { results } = await c.env.DB.prepare("SELECT * FROM widgets WHERE account_id = ? ORDER BY created_at").bind(acc.id).all<Row>();
  return c.json<{ widgets: WidgetView[] }>({ widgets: await Promise.all(results.map((r) => view(c.env.DB, r))) });
});

widgetRoutes.post("/", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to set up a chat bubble.", code: "token" }, 401);
  const body = await parse(c, widgetSchema);
  if (body instanceof Response) return body;
  await ensureWidgetSchema(c.env.DB);
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM widgets WHERE account_id = ?").bind(acc.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= WIDGET_LIMITS.perAccount) return c.json<ApiError>({ error: `You can have ${WIDGET_LIMITS.perAccount} chat bubbles. Remove one first.`, code: "invalid" }, 400);
  const id = randomId(6);
  await c.env.DB.prepare("INSERT INTO widgets (id, account_id, name, employee, about, greeting, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, acc.id, body.name, body.employee, body.about, body.greeting, body.color, nowS(), nowS())
    .run();
  return c.json({ id });
});

widgetRoutes.put("/:id", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to change it.", code: "token" }, 401);
  const body = await parse(c, widgetSchema);
  if (body instanceof Response) return body;
  await ensureWidgetSchema(c.env.DB);
  const r = await c.env.DB.prepare("UPDATE widgets SET name = ?, employee = ?, about = ?, greeting = ?, color = ?, updated_at = ? WHERE id = ? AND account_id = ?")
    .bind(body.name, body.employee, body.about, body.greeting, body.color, nowS(), c.req.param("id"), acc.id)
    .run();
  if (!r.meta.changes) return c.json<ApiError>({ error: "That chat bubble isn't yours or no longer exists.", code: "invalid" }, 404);
  return c.json({ ok: true });
});

widgetRoutes.delete("/:id", async (c) => {
  const acc = await accountFrom(c);
  if (!acc) return c.json<ApiError>({ error: "Sign in to change it.", code: "token" }, 401);
  await ensureWidgetSchema(c.env.DB);
  await c.env.DB.prepare("DELETE FROM widgets WHERE id = ? AND account_id = ?").bind(c.req.param("id"), acc.id).run();
  return c.json({ ok: true });
});

// ---- the bubble on someone's site (public) --------------------------------------------------------------

widgetRoutes.get("/public/:id", async (c) => {
  if (!widgetIdSchema.safeParse(c.req.param("id")).success) return c.json<ApiError>({ error: "This chat bubble isn't set up.", code: "invalid" }, 404);
  await ensureWidgetSchema(c.env.DB);
  const r = await c.env.DB.prepare("SELECT * FROM widgets WHERE id = ?").bind(c.req.param("id")).first<Row>();
  if (!r) return c.json<ApiError>({ error: "This chat bubble isn't set up.", code: "invalid" }, 404);
  const e = TEAM_BY_ID[r.employee as WidgetView["employee"]];
  c.header("Cache-Control", "public, max-age=60");
  return c.json<WidgetPublic>({
    name: r.name,
    greeting: r.greeting || defaultGreeting(r.name, e.name),
    color: r.color,
    person: { name: e.name, role: e.role, shirt: e.shirt, hair: e.hair, skin: e.skin },
  });
});

widgetRoutes.post("/ask", async (c) => {
  const body = await parse(c, widgetAskSchema);
  if (body instanceof Response) return body;
  await ensureWidgetSchema(c.env.DB);
  const r = await c.env.DB.prepare("SELECT * FROM widgets WHERE id = ?").bind(body.id).first<Row>();
  if (!r) return c.json<ApiError>({ error: "This chat bubble isn't set up.", code: "invalid" }, 404);
  const { ipKey } = await keys(c, "widget");
  const counters: [string, number][] = [
    [dayKey(r.id), WIDGET_LIMITS.perDay],
    [ipDayKey(ipKey, r.id), WIDGET_LIMITS.perIpPerDay],
    ["w:all", WIDGET_LIMITS.allPerDay],
  ];
  const full = await claim(c.env.DB, counters);
  if (full === 1) return c.json<ApiError>({ error: `That's all the questions I can take from you today. Please contact ${r.name} directly.`, code: "quota" }, 429);
  if (full >= 0) return c.json<ApiError>({ error: `I've answered a lot of questions today. Please contact ${r.name} directly, or try again tomorrow.`, code: "quota" }, 429);
  const e = TEAM_BY_ID[r.employee as WidgetView["employee"]];
  let answer: string;
  try {
    const res = await callLLM(c.env, {
      tier: "staff",
      mode: await currentMode(c.env),
      maxTokens: 700,
      reasoning: false,
      timeoutMs: 40_000,
      build: () => ({
        messages: [
          { role: "system", content: widgetPrompt({ name: r.name, employee: r.employee as WidgetView["employee"], about: r.about }) },
          { role: "user", content: `<business>\n${r.about}\n</business>` },
          { role: "assistant", content: "Understood. I'll answer from that text only." },
          ...body.history.map((h) => ({ role: h.from === "visitor" ? ("user" as const) : ("assistant" as const), content: h.text })),
          { role: "user", content: body.question },
        ],
      }),
    });
    answer = res.content.replace(/^#+\s*/gm, "").trim().slice(0, 1500);
  } catch (err) {
    if (err instanceof DemoModeError) answer = `Hi, I'm ${e.name}. (This is a demo reply: the AI isn't connected right now.) Please contact ${r.name} directly for now.`;
    else {
      await giveBack(c.env.DB, counters.map(([k]) => k));
      return c.json<ApiError>({ error: "I couldn't answer just now. Please try again in a moment.", code: "internal" }, 502);
    }
  }
  return c.json({ answer: answer || `Sorry, I don't know that one. Please contact ${r.name} directly.` });
});
