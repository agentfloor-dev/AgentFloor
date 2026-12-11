import type { AiMode, QuotaInfo } from "../shared/api";
import { num, type Env } from "./env";
import { isOwnerRequest } from "./owner";
import { BOOSTED_KINDS, HOLDER_VALID_HOURS, TIER_FACTOR, type HolderTier } from "../shared/holder";
import { requestHolderTier } from "./holderctx";
import { meetingMaxSeconds } from "../shared/meeting";
import { PINGPONG } from "../shared/pingpong";
import { REWARDS } from "../shared/rewards";
import { markStreak, prizeLimits, prizeRank } from "./streak";

export type QuotaKind = "task" | "chat" | "meeting" | "image" | "imgcheck" | "share" | "report" | "site" | "voice" | "verify" | "plan" | "tts" | "app" | "publish" | "launch" | "commerce" | "mail" | "notion" | "recipe" | "creative" | "onchain" | "voiceover" | "agent" | "game" | "support" | "finance" | "people" | "legal" | "podcast" | "events" | "datadesk" | "job" | "vote" | "nick" | "pingpong" | "card";
const KINDS: QuotaKind[] = ["task", "chat", "meeting", "image", "imgcheck", "share", "report", "site", "voice", "verify", "plan", "tts", "app", "publish", "launch", "commerce", "mail", "notion", "recipe", "creative", "onchain", "voiceover", "agent", "game", "support", "finance", "people", "legal", "podcast", "events", "datadesk", "job", "vote", "nick", "pingpong", "card"];

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function nextUtcMidnight(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return d.toISOString();
}

export function limitsFrom(env: Env): Record<QuotaKind, number> {
  return {
    task: num(env.QUOTA_TASKS, 3),
    chat: num(env.QUOTA_CHATS, 15),
    meeting: num(env.QUOTA_MEETINGS, 1),
    image: num(env.QUOTA_IMAGES, 2),
    // safety checks of image prompts (refused prompts don't use an image, but are capped)
    imgcheck: num(env.QUOTA_IMAGES, 2) * 4,
    // public share links created, and abuse reports filed (per visitor / IP, per day)
    share: num(env.QUOTA_SHARES, 10),
    report: 10,
    site: num(env.QUOTA_SITES, 1),
    // spoken requests turned into text (short clips)
    voice: num(env.QUOTA_VOICE, 20),
    // holder verifications (each one reads the chain)
    verify: 12,
    // Jason's project plans, and read-alouds (Deepgram voices)
    plan: num(env.QUOTA_PLANS, 6),
    tts: num(env.QUOTA_TTS, 30),
    // apps built by App Studio (ten roles each)
    app: num(env.QUOTA_APPS, 1),
    // pages put online (and their updates); each one gets a safety check
    publish: num(env.QUOTA_PUBLISH, 5),
    // launch kits from Launch Studio (eight sections each)
    launch: num(env.QUOTA_LAUNCH, 1),
    // store kits from Commerce Desk (six sections each)
    commerce: num(env.QUOTA_COMMERCE, 1),
    // recipes shared to the public gallery
    recipe: num(env.QUOTA_RECIPES, 5),
    // video kits from Creative Studio (five sections each)
    creative: num(env.QUOTA_CREATIVE, 1),
    // chain kits from Onchain Desk (six sections each)
    onchain: num(env.QUOTA_ONCHAIN, 1),
    // agent kits from Agent Studio (five steps, a real test run, up to four versions and three Agent vs Agent rounds each)
    agent: num(env.QUOTA_AGENT, 1),
    // games from Game Studio (five steps, a playtest, up to two fixes and three remixes each)
    game: num(env.QUOTA_GAME, 1),
    // support kits from Support Desk (five sections each)
    support: num(env.QUOTA_SUPPORT, 1),
    // finance kits from Finance Desk (six sections each)
    finance: num(env.QUOTA_FINANCE, 1),
    // people kits from People Desk (seven sections, plus CV screening on the same session)
    people: num(env.QUOTA_PEOPLE, 1),
    // legal kits from Legal Desk (five sections, plus contract review on the same session)
    legal: num(env.QUOTA_LEGAL, 1),
    // podcast episodes from Podcast Studio (script, two voices, cover, published to the visitor's show)
    podcast: num(env.QUOTA_PODCAST, 1),
    // event kits from Events Desk (the plan and what goes out; the event page uses a publish)
    events: num(env.QUOTA_EVENTS, 1),
    // data kits from Data Desk (the file is read in the browser; questions afterwards use the same session)
    datadesk: num(env.QUOTA_DATADESK, 1),
    // Creative Studio voice-overs and two-voice cold opens (Deepgram voices, one script each)
    voiceover: num(env.QUOTA_VOICEOVER, 3),
    // jobs posted to the jobs board (each one gets a safety check), votes on jobs, and leaderboard nicknames set
    job: num(env.QUOTA_JOBS, 2),
    vote: 20,
    nick: 3,
    // ping pong wins in the break room that count on the leaderboard
    pingpong: PINGPONG.winsPerDay,
    // share cards made (agentfloor.works/r/<id>)
    card: REWARDS.cardsPerDay,
    // sign-in emails
    mail: 4,
    // results sent to Notion (passed on with the visitor's own token)
    notion: 30,
  };
}

/** Pure check used by consume(): may this visitor (and their IP) use one more unit? */
export function canConsume(
  visitorUsed: number,
  ipUsed: number,
  limit: number,
  ipMultiplier: number,
): boolean {
  return visitorUsed < limit && ipUsed < limit * ipMultiplier;
}

export function decideMode(hasKey: boolean, mockFlag: boolean, spend: number, budget: number): AiMode {
  if (!hasKey || mockFlag) return "demo";
  if (spend >= budget) return "fallback";
  return "normal";
}

let schemaReady = false;
export async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS usage_daily (key TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (key, day, kind))",
    ),
    db.prepare("CREATE TABLE IF NOT EXISTS budget_daily (day TEXT PRIMARY KEY, spend_usd REAL NOT NULL DEFAULT 0)"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS task_sessions (id TEXT PRIMARY KEY, visitor_key TEXT NOT NULL, steps_used INTEGER NOT NULL DEFAULT 0, max_steps INTEGER NOT NULL, expires_at INTEGER NOT NULL)",
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, delete_token_hash TEXT NOT NULL, report_count INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS shares_expires ON shares (expires_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS share_content (share_id TEXT PRIMARY KEY, markdown TEXT NOT NULL, image_count INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE TABLE IF NOT EXISTS share_leader (share_id TEXT PRIMARY KEY, leader TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS share_images (share_id TEXT NOT NULL, n INTEGER NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (share_id, n))"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS share_reports (share_id TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (share_id, ip_key))",
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS pages (slug TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', task TEXT NOT NULL DEFAULT '', html TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, delete_token_hash TEXT NOT NULL, report_count INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, gallery INTEGER NOT NULL DEFAULT 0, remixes INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS pages_gallery ON pages (gallery, hidden, created_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS page_reports (slug TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (slug, ip_key))"),
    db.prepare("CREATE TABLE IF NOT EXISTS search_cache (query TEXT PRIMARY KEY, created_at INTEGER NOT NULL, json TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS search_usage (month TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE TABLE IF NOT EXISTS task_searches (task_id TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0)"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS meeting_sessions (id TEXT PRIMARY KEY, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, day TEXT NOT NULL, steps_used INTEGER NOT NULL DEFAULT 0, max_steps INTEGER NOT NULL, expires_at INTEGER NOT NULL, transcribed INTEGER NOT NULL DEFAULT 0, refunded INTEGER NOT NULL DEFAULT 0, max_seconds INTEGER NOT NULL DEFAULT 900)",
    ),
  ]);
  // the task behind a front-page share, for "Make your own version" (added after the table)
  await db.prepare("ALTER TABLE share_leader ADD COLUMN task TEXT").run().catch(() => {});
  schemaReady = true;
}

async function usageFor(db: D1Database, key: string, day: string): Promise<Record<QuotaKind, number>> {
  const rows = await db
    .prepare("SELECT kind, count FROM usage_daily WHERE key = ? AND day = ?")
    .bind(key, day)
    .all<{ kind: QuotaKind; count: number }>();
  const used: Record<QuotaKind, number> = { task: 0, chat: 0, meeting: 0, image: 0, imgcheck: 0, share: 0, report: 0, site: 0, voice: 0, verify: 0, plan: 0, tts: 0, app: 0, publish: 0, launch: 0, commerce: 0, mail: 0, notion: 0, recipe: 0, creative: 0, onchain: 0, voiceover: 0, agent: 0, game: 0, support: 0, finance: 0, people: 0, legal: 0, podcast: 0, events: 0, datadesk: 0, job: 0, vote: 0, nick: 0, pingpong: 0, card: 0 };
  for (const r of rows.results ?? []) if (KINDS.includes(r.kind)) used[r.kind] = r.count;
  return used;
}

export async function getSpend(db: D1Database, day = utcDay()): Promise<number> {
  const row = await db.prepare("SELECT spend_usd FROM budget_daily WHERE day = ?").bind(day).first<{ spend_usd: number }>();
  return row?.spend_usd ?? 0;
}

export async function addSpend(db: D1Database, usd: number, day = utcDay()): Promise<void> {
  if (!(usd > 0)) return;
  await db
    .prepare(
      "INSERT INTO budget_daily (day, spend_usd) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET spend_usd = spend_usd + excluded.spend_usd",
    )
    .bind(day, usd)
    .run();
}

/**
 * Hold an estimate of a call's cost against today's budget before making it, in one statement, so a
 * burst of parallel calls can't all start under the limit and overshoot it. False: the budget is used
 * up (the caller goes to the free models). The owner's calls always pass and still count.
 */
export async function reserveSpend(env: Env, usd: number, day = utcDay()): Promise<boolean> {
  if (!(usd > 0)) return true;
  // verified holders may go on into a small reserve after the public budget is used up
  const budget = isOwnerRequest() ? Number.MAX_SAFE_INTEGER : num(env.DAILY_BUDGET_USD, 1) + (requestHolderTier() > 0 ? holderReserve(env) : 0);
  const row = await env.DB.prepare(
    "INSERT INTO budget_daily (day, spend_usd) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET spend_usd = spend_usd + excluded.spend_usd WHERE spend_usd < ? RETURNING spend_usd",
  )
    .bind(day, usd, budget)
    .first<{ spend_usd: number }>();
  return !!row;
}

/** Correct a reservation once the real cost is known (the difference may be negative). */
export async function adjustSpend(db: D1Database, delta: number, day = utcDay()): Promise<void> {
  if (!delta) return;
  await db.prepare("UPDATE budget_daily SET spend_usd = MAX(spend_usd + ?, 0) WHERE day = ?").bind(delta, day).run();
}

/** Extra AI budget a day that only verified holders can use once the public budget is gone. */
export const holderReserve = (env: Env) => num(env.HOLDER_RESERVE_USD, 2);

export async function currentMode(env: Env): Promise<AiMode> {
  // the owner always gets the main models; their spend still counts in the daily total
  const spend = isOwnerRequest() ? 0 : await getSpend(env.DB);
  // verified holders keep the main models in light mode, until their own reserve is used up too
  const budget = num(env.DAILY_BUDGET_USD, 1) + (requestHolderTier() > 0 ? holderReserve(env) : 0);
  return decideMode(Boolean(env.OPENROUTER_API_KEY), env.MOCK_AI === "1", spend, budget);
}

/** An MCP key's account: the holder tier of the wallet linked to that account (its freshest check). */
export async function accountTier(env: Env, accountId: string): Promise<HolderTier> {
  const row = await env.DB.prepare(
    "SELECT MAX(h.tier) AS tier FROM accounts a JOIN holder_links h ON h.address = a.address WHERE a.id = ? AND a.address IS NOT NULL AND h.checked_at >= ?",
  )
    .bind(accountId, Math.floor(Date.now() / 1000) - HOLDER_VALID_HOURS * 3600)
    .first<{ tier: number | null }>()
    .catch(() => null);
  return (row?.tier === 2 ? 2 : row?.tier === 1 ? 1 : 0) as HolderTier;
}

/** The visitor's verified $AGFL holder tier (0 when not verified or the check is too old). */
async function tierOf(env: Env, visitorKey: string): Promise<HolderTier> {
  if (visitorKey.startsWith("mcp:")) return accountTier(env, visitorKey.slice(4));
  const row = await env.DB.prepare("SELECT tier, checked_at FROM holder_links WHERE visitor_key = ?")
    .bind(visitorKey)
    .first<{ tier: number; checked_at: number }>()
    .catch(() => null);
  if (!row || row.checked_at < Date.now() / 1000 - HOLDER_VALID_HOURS * 3600) return 0;
  return (row.tier === 2 ? 2 : row.tier === 1 ? 1 : 0) as HolderTier;
}

/** Verified $AGFL holders get bigger limits for some kinds (see shared/holder.ts); a holder's MCP key also gets more questions. */
function limitsForTier(env: Env, tier: HolderTier, mcp = false): Record<QuotaKind, number> {
  const l = limitsFrom(env);
  const k = TIER_FACTOR[tier];
  if (k > 1) for (const kind of BOOSTED_KINDS) l[kind] = Math.round(l[kind] * k);
  if (k > 1 && mcp) l.chat = Math.round(l.chat * k);
  return l;
}

let bonusReady = false;
/** Extra units for today, bought by burning $AGFL (see holder.ts /burn). */
export async function ensureBonusSchema(db: D1Database) {
  if (bonusReady) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS bonus_daily (key TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, extra INTEGER NOT NULL, PRIMARY KEY (key, day, kind))").run();
  bonusReady = true;
}
async function bonusFor(env: Env, visitorKey: string, day: string): Promise<Partial<Record<QuotaKind, number>>> {
  await ensureBonusSchema(env.DB);
  const rows = await env.DB.prepare("SELECT kind, extra FROM bonus_daily WHERE key = ? AND day = ?").bind(visitorKey, day).all<{ kind: QuotaKind; extra: number }>().catch(() => null);
  const out: Partial<Record<QuotaKind, number>> = {};
  for (const r of rows?.results ?? []) out[r.kind] = (out[r.kind] ?? 0) + r.extra;
  return out;
}
export async function addBonus(env: Env, visitorKey: string, kind: QuotaKind, extra: number, day = utcDay()) {
  await ensureBonusSchema(env.DB);
  await env.DB.prepare("INSERT INTO bonus_daily (key, day, kind, extra) VALUES (?, ?, ?, ?) ON CONFLICT(key, day, kind) DO UPDATE SET extra = extra + excluded.extra").bind(visitorKey, day, kind, extra).run();
}

async function limitsFor(env: Env, visitorKey: string): Promise<Record<QuotaKind, number>> {
  const [tier, bonus, prize] = await Promise.all([tierOf(env, visitorKey), bonusFor(env, visitorKey, utcDay()), prizeRank(env, visitorKey)]);
  // last week's top three get double limits all this week (on top of a holder's)
  const l = prizeLimits(limitsForTier(env, tier, visitorKey.startsWith("mcp:")), prize);
  for (const [k, n] of Object.entries(bonus)) l[k as QuotaKind] += n ?? 0;
  return l;
}

export async function quotaInfo(env: Env, visitorKey: string): Promise<QuotaInfo> {
  const day = utcDay();
  const [u, mode, tier, l] = await Promise.all([usageFor(env.DB, visitorKey, day), currentMode(env), tierOf(env, visitorKey), limitsFor(env, visitorKey)]);
  if (isOwnerRequest()) for (const k of KINDS) l[k] = 9999;
  return {
    day,
    resetsAt: nextUtcMidnight(),
    used: { task: u.task, chat: u.chat, meeting: u.meeting, image: u.image, site: u.site, app: u.app, launch: u.launch, commerce: u.commerce, creative: u.creative, onchain: u.onchain, agent: u.agent, game: u.game, support: u.support, finance: u.finance, people: u.people, legal: u.legal, podcast: u.podcast, events: u.events, datadesk: u.datadesk },
    limits: { task: l.task, chat: l.chat, meeting: l.meeting, image: l.image, site: l.site, app: l.app, launch: l.launch, commerce: l.commerce, creative: l.creative, onchain: l.onchain, agent: l.agent, game: l.game, support: l.support, finance: l.finance, people: l.people, legal: l.legal, podcast: l.podcast, events: l.events, datadesk: l.datadesk },
    mode,
    // decided the same way as the meeting routes do (worker/meeting.ts)
    meetingMinutes: meetingMaxSeconds(isOwnerRequest() ? 2 : tier) / 60,
    ...(isOwnerRequest() ? { owner: true } : {}),
  };
}

/** Would one more unit fit? (no change) */
export async function hasQuota(env: Env, kind: QuotaKind, visitorKey: string, ipKey: string): Promise<boolean> {
  if (isOwnerRequest()) return true;
  const day = utcDay();
  const [v, ip, l] = await Promise.all([usageFor(env.DB, visitorKey, day), usageFor(env.DB, ipKey, day), limitsFor(env, visitorKey)]);
  return canConsume(v[kind], ip[kind], l[kind], num(env.IP_QUOTA_MULTIPLIER, 3));
}

/** Give back one unit (e.g. when transcription failed). */
export async function refund(env: Env, kind: QuotaKind, visitorKey: string, ipKey: string, day: string): Promise<void> {
  if (isOwnerRequest()) return;
  const sql = "UPDATE usage_daily SET count = MAX(count - 1, 0) WHERE key = ? AND day = ? AND kind = ?";
  await env.DB.batch([env.DB.prepare(sql).bind(visitorKey, day, kind), env.DB.prepare(sql).bind(ipKey, day, kind)]);
}

/**
 * Try to consume one unit for both the visitor key and the IP key. Returns false when over quota.
 * Each count goes up only while it's under its limit, in one statement, so parallel requests can't all
 * read the old count and slip through; if one key is full, the other key's unit is given back.
 */
export async function consume(env: Env, kind: QuotaKind, visitorKey: string, ipKey: string): Promise<boolean> {
  if (isOwnerRequest()) return true;
  const day = utcDay();
  const limit = (await limitsFor(env, visitorKey))[kind];
  const ipLimit = limit * num(env.IP_QUOTA_MULTIPLIER, 3);
  if (!(limit >= 1)) return false;
  const upsert =
    "INSERT INTO usage_daily (key, day, kind, count) VALUES (?, ?, ?, 1) ON CONFLICT(key, day, kind) DO UPDATE SET count = count + 1 WHERE count < ?";
  const [v, ip] = await env.DB.batch([
    env.DB.prepare(upsert).bind(visitorKey, day, kind, limit),
    env.DB.prepare(upsert).bind(ipKey, day, kind, ipLimit),
  ]);
  const vOk = (v.meta.changes ?? 0) === 1, ipOk = (ip.meta.changes ?? 0) === 1;
  if (vOk && ipOk) {
    // today counts for the visitor's streak (never fails the request)
    await markStreak(env, kind, visitorKey).catch(() => undefined);
    return true;
  }
  const back = "UPDATE usage_daily SET count = MAX(count - 1, 0) WHERE key = ? AND day = ? AND kind = ?";
  if (vOk) await env.DB.prepare(back).bind(visitorKey, day, kind).run();
  if (ipOk) await env.DB.prepare(back).bind(ipKey, day, kind).run();
  return false;
}
