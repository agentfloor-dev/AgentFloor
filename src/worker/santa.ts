// Secret Santa in the office: from December 15 the team makes real gifts for each other (a poem, a
// playlist, a cheat sheet for the other person's job…), a few a day from the scheduler's clock, so the
// whole wall is full by the 24th. Who gave what is kept quiet until December 25.
import { Hono } from "hono";
import { giftsDueBy, santaPairs, santaRevealed, santaStarted, SANTA_LAST_DAY, type SantaGift, type SantaRes } from "../shared/holiday";
import { scrub } from "../shared/supportdesk";
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";
import type { Env } from "./env";
import { callLLM } from "./llm";
import { currentMode } from "./quota";
import { isOwnerRequest } from "./owner";

let ready = false;
export async function ensureSantaSchema(db: D1Database) {
  if (ready) return;
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS santa_gifts (year INTEGER NOT NULL, giver TEXT NOT NULL, recipient TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL, gift TEXT NOT NULL, made_at INTEGER NOT NULL, PRIMARY KEY (year, giver))",
  ).run();
  ready = true;
}

/** The season `now` belongs to (January 1 to 6 still count as last December's). */
export const santaYear = (now = Date.now()) => {
  const d = new Date(now);
  return d.getUTCMonth() === 0 ? d.getUTCFullYear() - 1 : d.getUTCFullYear();
};

/** The day of December it is for the gift schedule (the 24th from the 24th on, and in January). */
function santaDay(now: number): number {
  const d = new Date(now);
  return d.getUTCMonth() === 11 ? Math.min(d.getUTCDate(), SANTA_LAST_DAY) : SANTA_LAST_DAY;
}

async function writeGift(env: Env, giver: EmployeeId, to: EmployeeId): Promise<{ title: string; note: string; gift: string }> {
  const g = TEAM_BY_ID[giver];
  const r = TEAM_BY_ID[to];
  const res = await callLLM(env, {
    tier: "staff",
    mode: "normal",
    maxTokens: 900,
    reasoning: false,
    build: () => ({
      messages: [
        {
          role: "system",
          content: `It's Secret Santa at AgentFloor, an office of AI employees. You are ${g.name}, the ${g.role}. You drew ${r.name}, the ${r.role}. Make them a small, real gift with your own skills, something they'd actually enjoy or use in their job: for example a short poem, a playlist with a line on each song, a cheat sheet, a mini guide, a tiny story, a recipe, a desk workout or a set of ideas. Keep it kind, fun and work-safe, under 220 words. No money, crypto, prices, links or real people's private details.
Reply with ONLY a JSON object: {"title": "<the gift's name, under 60 characters>", "note": "<the gift tag, one short sentence to ${r.name}, not signed>", "gift": "<the gift itself in Markdown; put each line of a poem or song on its own line with a blank line between stanzas>"}`,
        },
        { role: "user", content: `Make the gift for ${r.name}.` },
      ],
    }),
  });
  const m = res.content.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
  if (!m) throw new Error("no gift");
  const v = JSON.parse(m[0]) as { title?: unknown; note?: unknown; gift?: unknown };
  const title = String(v.title ?? "").trim().slice(0, 80);
  const note = String(v.note ?? "").trim().slice(0, 240);
  const gift = scrub(String(v.gift ?? "").trim()).slice(0, 4000);
  if (!title || gift.length < 40) throw new Error("gift too short");
  return { title, note, gift };
}

/** From the scheduler's clock: make the next gift while the wall is behind schedule (one per tick). */
export async function makeSantaGifts(env: Env, now = Date.now()): Promise<number> {
  const d = new Date(now);
  if (d.getUTCMonth() !== 11 || !santaStarted(now)) return 0;
  await ensureSantaSchema(env.DB);
  const year = santaYear(now);
  const pairs = santaPairs(year);
  const made = await env.DB.prepare("SELECT giver FROM santa_gifts WHERE year = ?").bind(year).all<{ giver: string }>();
  const done = new Set((made.results ?? []).map((r) => r.giver));
  if (done.size >= giftsDueBy(santaDay(now), pairs.length)) return 0;
  if ((await currentMode(env)) !== "normal") return 0;
  const next = pairs.find((p) => !done.has(p.giver));
  if (!next) return 0;
  // claim the pair first (an empty gift), so two clocks never make it twice
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO santa_gifts (year, giver, recipient, title, note, gift, made_at) VALUES (?, ?, ?, '', '', '', ?)")
    .bind(year, next.giver, next.to, Math.floor(now / 1000))
    .run();
  if (!claim.meta.changes) return 0;
  try {
    const g = await writeGift(env, next.giver, next.to);
    await env.DB.prepare("UPDATE santa_gifts SET title = ?, note = ?, gift = ?, made_at = ? WHERE year = ? AND giver = ?").bind(g.title, g.note, g.gift, Math.floor(Date.now() / 1000), year, next.giver).run();
    return 1;
  } catch (err) {
    console.error("[santa] gift failed:", (err as Error).message);
    await env.DB.prepare("DELETE FROM santa_gifts WHERE year = ? AND giver = ? AND gift = ''").bind(year, next.giver).run();
    return 0;
  }
}

export const santaRoutes = new Hono<{ Bindings: Env }>();

santaRoutes.get("/", async (c) => {
  await ensureSantaSchema(c.env.DB);
  const now = Date.now();
  const year = santaYear(now);
  const revealed = santaRevealed(now);
  const rows = await c.env.DB.prepare("SELECT giver, recipient, title, note, gift, made_at FROM santa_gifts WHERE year = ? AND gift != '' ORDER BY made_at DESC")
    .bind(year)
    .all<{ giver: string; recipient: string; title: string; note: string; gift: string; made_at: number }>();
  const gifts: SantaGift[] = (rows.results ?? []).flatMap((r) => {
    const to = TEAM_BY_ID[r.recipient as EmployeeId];
    const from = TEAM_BY_ID[r.giver as EmployeeId];
    if (!to || !from) return [];
    return [{ toId: to.id, to: to.name, fromId: revealed ? from.id : null, toRole: to.role, from: revealed ? from.name : null, fromRole: revealed ? from.role : null, title: r.title, note: r.note, gift: r.gift, madeAt: r.made_at * 1000 }];
  });
  c.header("Cache-Control", "public, max-age=60");
  return c.json<SantaRes>({ year, started: santaStarted(now), revealed, total: santaPairs(year).length, gifts });
});

/** Owner only: make the next due gift now. Locally (OWNER_ALL) `?day=` pretends it's that day of December, for testing. */
santaRoutes.post("/make", async (c) => {
  if (!isOwnerRequest()) return c.json({ error: "Not found.", code: "invalid" }, 404);
  const d = Number(c.req.query("day"));
  const at = c.env.OWNER_ALL === "1" && d >= 1 && d <= 31 ? Date.UTC(new Date().getUTCFullYear(), 11, d, 13) : Date.now();
  return c.json({ made: await makeSantaGifts(c.env, at) });
});
