// Shared offices (your own decor): a read-only copy of where you put your plants, lamps, shelves, rugs
// and bean bags, opened with a link. Kept for 90 days; uses the share allowance.
import { Hono } from "hono";
import { z } from "zod";
import { requestHolderTier } from "./holderctx";
import type { ApiError } from "../shared/api";
import { visitorIdSchema } from "../shared/api";
import { GRID_W, FLOOR2_Y, FLOOR3_Y, FLOOR3_W, FLOOR4_Y, FLOOR5_Y, GRID_H } from "../shared/grid";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { consume, quotaInfo } from "./quota";
import { everTopThree } from "./streak";
import { randomId } from "./token";

export const officeRoutes = new Hono<{ Bindings: Env }>();
const nowS = () => Math.floor(Date.now() / 1000);
const KEEP_DAYS = 90;
let ready = false;
async function ensure(db: D1Database) {
  if (ready) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS office_layouts (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)").run();
  ready = true;
}

const okY = (y: number) => (y >= 0 && y < GRID_H) || (y >= FLOOR2_Y && y < FLOOR2_Y + GRID_H) || (y >= FLOOR3_Y && y < FLOOR3_Y + GRID_H) || (y >= FLOOR4_Y && y < FLOOR4_Y + GRID_H) || (y >= FLOOR5_Y && y < FLOOR5_Y + GRID_H);
/** floors 3 to 5 are narrower than the floors under them */
const okXY = (x: number, y: number) => okY(y) && (y < FLOOR3_Y || x < FLOOR3_W);
const HOLDER_DECOR: string[] = ["armchair", "brassLamp", "trophy"];
/** only people who finished a week in the leaderboard's top three */
const PRIZE_DECOR: string[] = ["podium", "goldTree"];
const itemSchema = z.object({
  kind: z.enum(["plant", "bigPlant", "lamp", "shelf", "beanbag", "rug", "armchair", "brassLamp", "trophy", "podium", "goldTree"]),
  x: z.number().int().min(0).max(GRID_W - 1),
  y: z.number().int().refine(okY),
}).refine((i) => okXY(i.x, i.y), "off the floor");
const shareSchema = z.object({ visitorId: visitorIdSchema, items: z.array(itemSchema).min(1).max(40) });

officeRoutes.post("/", async (c) => {
  const body = await parse(c, shareSchema);
  if (body instanceof Response) return body;
  // holder-only pieces: only a verified holder's browser can share a layout with them
  if (body.items.some((i) => HOLDER_DECOR.includes(i.kind)) && !requestHolderTier()) {
    return c.json<ApiError>({ error: "This layout has holder-only pieces (velvet armchair, brass lamp, holder trophy). Verify your $AGFL wallet to share it, or take them out.", code: "invalid" }, 403);
  }
  await ensure(c.env.DB);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (body.items.some((i) => PRIZE_DECOR.includes(i.kind)) && !(await everTopThree(c.env, visitorKey))) {
    return c.json<ApiError>({ error: "This layout has prize pieces (winner's podium, gold tree) for the leaderboard's weekly top three. Take them out to share it.", code: "invalid" }, 403);
  }
  if (!(await consume(c.env, "share", visitorKey, ipKey))) return c.json<ApiError>({ error: "That's enough sharing for today. Try again tomorrow.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  const id = randomId(6);
  await c.env.DB.prepare("INSERT INTO office_layouts (id, data, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(id, JSON.stringify(body.items), nowS(), nowS() + KEEP_DAYS * 86400).run();
  return c.json({ id });
});

officeRoutes.get("/:id", async (c) => {
  await ensure(c.env.DB);
  const id = c.req.param("id");
  if (!/^[0-9a-f]{12}$/.test(id)) return c.json<ApiError>({ error: "That office link isn't valid.", code: "invalid" }, 404);
  const row = await c.env.DB.prepare("SELECT data FROM office_layouts WHERE id = ? AND expires_at > ?").bind(id, nowS()).first<{ data: string }>();
  if (!row) return c.json<ApiError>({ error: "That office link has expired.", code: "invalid" }, 404);
  c.header("Cache-Control", "public, max-age=300");
  return c.json({ items: JSON.parse(row.data) });
});
