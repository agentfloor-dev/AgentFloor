// The daily standup (agentfloor.works/standup): once a UTC day, from yesterday's numbers in the office, Jason and
// a few of the team say what happened. Made from the scheduler's clock just after midnight, or on the first visit
// of the day (claimed first, so it's written once). Kept for 30 days.
import { Hono } from "hono";
import { CONTEST, contestPhase } from "../shared/contest";
import { parseStandup, plainStandup, STANDUP_LIMITS, standupPrompt, type Standup, type StandupFacts, type StandupRes } from "../shared/standup";
import { TEAM_BY_ID } from "../shared/team";
import { battleOfWeek } from "./battle";
import { ensureCommunitySchema } from "./community";
import { ensureContestSchema } from "./contest";
import type { Env } from "./env";
import { callLLM } from "./llm";
import { currentMode, ensureSchema, utcDay } from "./quota";
import { telegramPost } from "./telegram";
import { weekEvents } from "./weekEvents";

const nowS = () => Math.floor(Date.now() / 1000);
let ready = false;

export async function ensureStandupSchema(db: D1Database) {
  if (ready) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS standups (day TEXT PRIMARY KEY, data TEXT NOT NULL, made_at INTEGER NOT NULL)").run();
  ready = true;
}

const KITS = ["launch", "commerce", "creative", "onchain", "agent", "game", "support", "app"];

/** What we shipped on a day, from the changelog feed (titles only). */
async function shippedOn(env: Env, about: string): Promise<string[]> {
  try {
    if (!env.ASSETS) return [];
    const r = await env.ASSETS.fetch(new Request("https://agentfloor.works/changelog.xml"));
    if (!r.ok) return [];
    const xml = await r.text();
    const out: string[] = [];
    for (const m of xml.matchAll(/<item>\s*<title>([^<]+)<\/title>[\s\S]*?<pubDate>([^<]+)<\/pubDate>/g)) {
      const d = new Date(m[2]);
      if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === about) out.push(m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim());
    }
    return out.slice(0, 3);
  } catch {
    return [];
  }
}

/** Yesterday in the office, counted by code. */
export async function standupFacts(env: Env, now = Date.now()): Promise<StandupFacts> {
  await Promise.all([ensureSchema(env.DB), ensureCommunitySchema(env.DB), ensureContestSchema(env.DB)]);
  const todayMs = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const fromMs = todayMs - 86400_000;
  const about = utcDay(new Date(fromMs));
  const [usage, visitors, jobs, pub, entries] = await Promise.all([
    env.DB.prepare("SELECT kind, SUM(count) AS n FROM usage_daily WHERE day = ? AND key LIKE 'v:%' GROUP BY kind").bind(about).all<{ kind: string; n: number }>(),
    env.DB.prepare("SELECT COUNT(DISTINCT key) AS n FROM usage_daily WHERE day = ? AND key LIKE 'v:%'").bind(about).first<{ n: number }>(),
    env.DB.prepare("SELECT title FROM jobs WHERE hidden = 0 AND status = 'done' AND done_at >= ? AND done_at < ? ORDER BY votes DESC LIMIT 5")
      .bind(fromMs / 1000, todayMs / 1000)
      .all<{ title: string }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM pages WHERE created_at >= ? AND created_at < ? AND hidden = 0").bind(fromMs / 1000, todayMs / 1000).first<{ n: number }>(),
    env.DB.prepare("SELECT title, created_at FROM contest_entries WHERE contest = ? AND hidden = 0 ORDER BY created_at DESC").bind(CONTEST.id).all<{ title: string; created_at: number }>(),
  ]);
  const by = Object.fromEntries((usage.results ?? []).map((r) => [r.kind, r.n]));
  const list = entries.results ?? [];
  const ev = weekEvents(fromMs, todayMs).moment;
  const battle = await battleOfWeek(env, now, false).catch(() => null);
  const phase = contestPhase(now);
  return {
    about,
    visitors: visitors?.n ?? 0,
    tasks: by.task ?? 0,
    sites: by.site ?? 0,
    kits: KITS.reduce((s, k) => s + (by[k] ?? 0), 0),
    images: by.image ?? 0,
    meetings: by.meeting ?? 0,
    jobsDone: (jobs.results ?? []).map((j) => j.title),
    published: pub?.n ?? 0,
    contest: phase === "revealed" ? null : { phase, entries: list.length, newYesterday: list.filter((e) => e.created_at >= fromMs / 1000 && e.created_at < todayMs / 1000).length, newest: list[0]?.title ?? null },
    shipped: await shippedOn(env, about),
    event: ev?.title ?? null,
    battle: battle ? { brief: battle.brief, a: battle.a.name, b: battle.b.name } : null,
  };
}

async function writeLines(env: Env, facts: StandupFacts) {
  const mode = await currentMode(env);
  if (mode === "demo") return plainStandup(facts);
  try {
    const r = await callLLM(env, {
      tier: "staff",
      mode,
      maxTokens: 700,
      reasoning: false,
      build: () => ({ messages: [{ role: "system", content: standupPrompt() }, { role: "user", content: JSON.stringify(facts) }] }),
    });
    return parseStandup(r.content) ?? plainStandup(facts);
  } catch {
    return plainStandup(facts);
  }
}

/** Today's standup: written now if it isn't yet (null while someone else is writing it). */
export async function makeStandup(env: Env, now = Date.now()): Promise<Standup | null> {
  await ensureStandupSchema(env.DB);
  const day = utcDay(new Date(now));
  const row = await env.DB.prepare("SELECT data, made_at FROM standups WHERE day = ?").bind(day).first<{ data: string; made_at: number }>();
  if (row?.data) return JSON.parse(row.data) as Standup;
  if (row && nowS() - row.made_at < 180) return null;
  if (row) await env.DB.prepare("DELETE FROM standups WHERE day = ? AND data = ''").bind(day).run();
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO standups (day, data, made_at) VALUES (?, '', ?)").bind(day, nowS()).run();
  if (!claim.meta.changes) return null;
  try {
    const facts = await standupFacts(env, now);
    const s: Standup = { day, lines: await writeLines(env, facts), facts, at: now };
    await env.DB.batch([
      env.DB.prepare("UPDATE standups SET data = ?, made_at = ? WHERE day = ?").bind(JSON.stringify(s), nowS(), day),
      env.DB.prepare("DELETE FROM standups WHERE day < ?").bind(utcDay(new Date(now - STANDUP_LIMITS.keepDays * 86400_000))),
    ]);
    await telegramPost(env, `Today's standup at the office:\n\n${s.lines.map((l) => `${TEAM_BY_ID[l.who].name}: ${l.text}`).join("\n")}\n\nWatch it: https://agentfloor.works/standup`);
    return s;
  } catch (err) {
    console.error("[standup] failed:", (err as Error).message);
    await env.DB.prepare("DELETE FROM standups WHERE day = ? AND data = ''").bind(day).run();
    return null;
  }
}

export const standupRoutes = new Hono<{ Bindings: Env }>();

standupRoutes.get("/", async (c) => {
  await ensureStandupSchema(c.env.DB);
  const today = utcDay();
  const want = c.req.query("day");
  const day = want && /^\d{4}-\d{2}-\d{2}$/.test(want) && want <= today ? want : today;
  let standup: Standup | null = null;
  if (day === today) standup = await makeStandup(c.env);
  else {
    const row = await c.env.DB.prepare("SELECT data FROM standups WHERE day = ? AND data != ''").bind(day).first<{ data: string }>();
    standup = row ? (JSON.parse(row.data) as Standup) : null;
  }
  const days = await c.env.DB.prepare("SELECT day FROM standups WHERE data != '' ORDER BY day DESC LIMIT 14").all<{ day: string }>();
  return c.json<StandupRes>({ standup, days: (days.results ?? []).map((d) => d.day), ...(day === today && !standup ? { writing: true } : {}) }, 200, { "Cache-Control": "no-store" });
});
