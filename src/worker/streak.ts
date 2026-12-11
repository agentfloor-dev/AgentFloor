// The parts of the rewards that the daily limits need (quota.ts): the streak, the weekly prizes and the
// extra leaderboard points. Kept apart from the routes in rewards.ts, so quota.ts doesn't pull them in.
import { BOOSTED_KINDS } from "../shared/holder";
import { weekRange } from "../shared/community";
import { liveStreak, REWARDS, streakStep, viewPoints, weekStep, type StreakRow, type WeekRow } from "../shared/rewards";
import type { Env } from "./env";
import { addBonus, utcDay, type QuotaKind } from "./quota";

const nowS = () => Math.floor(Date.now() / 1000);
const DAY = 86400;
let ready = false;

export async function ensureRewardsSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, what TEXT NOT NULL DEFAULT '', slug TEXT, share_id TEXT, image TEXT, og TEXT NOT NULL, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, views INTEGER NOT NULL DEFAULT 0, report_count INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS cards_by_owner ON cards (visitor_key, created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS cards_expires ON cards (expires_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS card_reports (card_id TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (card_id, ip_key))"),
    // one network counts once per person a day, whichever of their cards it opened
    db.prepare("CREATE TABLE IF NOT EXISTS card_views (owner_key TEXT NOT NULL, ip_key TEXT NOT NULL, day TEXT NOT NULL, card_id TEXT NOT NULL, PRIMARY KEY (owner_key, ip_key, day))"),
    db.prepare("CREATE INDEX IF NOT EXISTS card_views_day ON card_views (day)"),
    db.prepare("CREATE TABLE IF NOT EXISTS streaks (visitor_key TEXT PRIMARY KEY, last_day TEXT NOT NULL, days INTEGER NOT NULL, best INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS streak_bonus (visitor_key TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY (visitor_key, day))"),
    db.prepare("CREATE TABLE IF NOT EXISTS lb_prizes (week TEXT NOT NULL, visitor_key TEXT NOT NULL, rank INTEGER NOT NULL, PRIMARY KEY (week, visitor_key))"),
    // the weekly streak: days used in each week, the weeks in a row, and what each week that counted paid
    db.prepare("CREATE TABLE IF NOT EXISTS week_days (visitor_key TEXT NOT NULL, week TEXT NOT NULL, days INTEGER NOT NULL, PRIMARY KEY (visitor_key, week))"),
    db.prepare("CREATE TABLE IF NOT EXISTS week_streaks (visitor_key TEXT PRIMARY KEY, last_week TEXT NOT NULL, weeks INTEGER NOT NULL, best INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS week_bonus (visitor_key TEXT NOT NULL, week TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY (visitor_key, week))"),
    // invites: each person's code (with the network that made it), and who arrived through one
    db.prepare("CREATE TABLE IF NOT EXISTS ref_codes (code TEXT PRIMARY KEY, visitor_key TEXT NOT NULL UNIQUE, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS referrals (new_key TEXT PRIMARY KEY, owner_key TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, counted_day TEXT, points INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS referrals_owner ON referrals (owner_key, counted_day)"),
    db.prepare("CREATE INDEX IF NOT EXISTS referrals_net ON referrals (ip_key, created_at)"),
  ]);
  ready = true;
}

// ---- the streak -----------------------------------------------------------------------------------

/** The kinds that count as using the office (not checks, sign-ins or reports). */
const STREAK_KINDS = new Set<QuotaKind>(["task", "chat", "meeting", "image", "site", "plan", "app", "launch", "commerce", "creative", "onchain", "agent", "game", "support", "finance", "people", "legal", "podcast", "events", "datadesk", "job", "vote", "pingpong", "recipe", "publish", "voiceover"]);
/** Visitors already marked today in this isolate (saves a read on every request). */
const marked = new Map<string, string>();

/** Mark today for this visitor (called after a unit of a counted kind was used). */
export async function markStreak(env: Env, kind: QuotaKind, visitorKey: string, now = new Date()): Promise<void> {
  if (!STREAK_KINDS.has(kind) || !visitorKey.startsWith("v:")) return;
  const today = utcDay(now);
  // someone who arrived through an invite gives the team their first task: the invite counts
  if (kind === "task" && !refDone.has(visitorKey)) {
    await countReferral(env, visitorKey, today).catch(() => undefined);
    if (refDone.size > 5000) refDone.clear();
    refDone.add(visitorKey);
  }
  if (marked.get(visitorKey) === today) return;
  await ensureRewardsSchema(env.DB);
  const prev = await env.DB.prepare("SELECT last_day AS lastDay, days, best FROM streaks WHERE visitor_key = ?").bind(visitorKey).first<StreakRow>();
  const step = streakStep(prev, today);
  if (step.changed) {
    // only moves forward from the day it read, so two requests at once can't count a day twice
    const moved = await env.DB.prepare(
      "INSERT INTO streaks (visitor_key, last_day, days, best) VALUES (?, ?, ?, ?) ON CONFLICT(visitor_key) DO UPDATE SET last_day = excluded.last_day, days = excluded.days, best = excluded.best WHERE streaks.last_day < excluded.last_day",
    )
      .bind(visitorKey, step.row.lastDay, step.row.days, step.row.best)
      .run();
    // a new day for this visitor (exactly once a day): it counts toward this week
    if ((moved.meta.changes ?? 0) === 1) await markWeek(env, visitorKey, now).catch(() => undefined);
    if (step.bonus) {
      const r = await env.DB.prepare("INSERT OR IGNORE INTO streak_bonus (visitor_key, day, points) VALUES (?, ?, ?)").bind(visitorKey, today, REWARDS.streakPoints).run();
      if ((r.meta.changes ?? 0) === 1) await addBonus(env, visitorKey, "task", REWARDS.streakTasks, today);
    }
  }
  if (marked.size > 5000) marked.clear();
  marked.set(visitorKey, today);
}

/** One more day used this week; on the day the week counts (REWARDS.weekDays), the weekly streak moves on and pays. */
export async function markWeek(env: Env, visitorKey: string, now = new Date()): Promise<void> {
  const week = weekRange(now.getTime()).from;
  const row = await env.DB.prepare("INSERT INTO week_days (visitor_key, week, days) VALUES (?, ?, 1) ON CONFLICT(visitor_key, week) DO UPDATE SET days = days + 1 RETURNING days")
    .bind(visitorKey, week)
    .first<{ days: number }>();
  if (row?.days !== REWARDS.weekDays) return;
  const prev = await env.DB.prepare("SELECT last_week AS lastWeek, weeks, best FROM week_streaks WHERE visitor_key = ?").bind(visitorKey).first<WeekRow>();
  const step = weekStep(prev, week, weekRange(now.getTime(), 1).from);
  if (!step.changed) return;
  const moved = await env.DB.prepare(
    "INSERT INTO week_streaks (visitor_key, last_week, weeks, best) VALUES (?, ?, ?, ?) ON CONFLICT(visitor_key) DO UPDATE SET last_week = excluded.last_week, weeks = excluded.weeks, best = excluded.best WHERE week_streaks.last_week < excluded.last_week",
  )
    .bind(visitorKey, step.row.lastWeek, step.row.weeks, step.row.best)
    .run();
  if ((moved.meta.changes ?? 0) === 1) await env.DB.prepare("INSERT OR IGNORE INTO week_bonus (visitor_key, week, day, points) VALUES (?, ?, ?, ?)").bind(visitorKey, week, utcDay(now), step.points).run();
}

export async function weekOf(env: Env, visitorKey: string, now = Date.now()): Promise<{ days: number; row: WeekRow | null }> {
  const [d, row] = await Promise.all([
    env.DB.prepare("SELECT days FROM week_days WHERE visitor_key = ? AND week = ?").bind(visitorKey, weekRange(now).from).first<{ days: number }>().catch(() => null),
    env.DB.prepare("SELECT last_week AS lastWeek, weeks, best FROM week_streaks WHERE visitor_key = ?").bind(visitorKey).first<WeekRow>().catch(() => null),
  ]);
  return { days: d?.days ?? 0, row };
}

// ---- invites -------------------------------------------------------------------------------------------

/** Visitors whose first task was already checked against the invites in this isolate. */
const refDone = new Set<string>();

/** The invite counts when the person it brought gives the team their first task (points up to REWARDS.refPerDay a day). */
async function countReferral(env: Env, newKey: string, today: string): Promise<void> {
  await ensureRewardsSchema(env.DB);
  const r = await env.DB.prepare("SELECT owner_key FROM referrals WHERE new_key = ? AND counted_day IS NULL").bind(newKey).first<{ owner_key: string }>();
  if (!r) return;
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM referrals WHERE owner_key = ? AND counted_day = ? AND points > 0").bind(r.owner_key, today).first<{ n: number }>();
  const points = (n?.n ?? 0) < REWARDS.refPerDay ? REWARDS.refPoints : 0;
  await env.DB.prepare("UPDATE referrals SET counted_day = ?, points = ? WHERE new_key = ? AND counted_day IS NULL").bind(today, points, newKey).run();
}

/** Your invite code (made the first time it's asked for), and how many came and counted. */
export async function inviteOf(env: Env, visitorKey: string, ipKey: string, today = utcDay()): Promise<{ code: string; joined: number; counted: number; today: number }> {
  await ensureRewardsSchema(env.DB);
  let row = await env.DB.prepare("SELECT code FROM ref_codes WHERE visitor_key = ?").bind(visitorKey).first<{ code: string }>();
  if (!row) {
    const abc = "abcdefghijkmnpqrstuvwxyz23456789";
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => abc[b % abc.length]).join("");
    await env.DB.prepare("INSERT OR IGNORE INTO ref_codes (code, visitor_key, ip_key, created_at) VALUES (?, ?, ?, ?)").bind(code, visitorKey, ipKey, nowS()).run();
    row = await env.DB.prepare("SELECT code FROM ref_codes WHERE visitor_key = ?").bind(visitorKey).first<{ code: string }>();
  }
  const s = await env.DB.prepare("SELECT COUNT(*) AS joined, SUM(CASE WHEN counted_day IS NOT NULL THEN 1 ELSE 0 END) AS counted, SUM(CASE WHEN counted_day = ? AND points > 0 THEN 1 ELSE 0 END) AS today FROM referrals WHERE owner_key = ?")
    .bind(today, visitorKey)
    .first<{ joined: number; counted: number | null; today: number | null }>();
  return { code: row?.code ?? "", joined: s?.joined ?? 0, counted: s?.counted ?? 0, today: s?.today ?? 0 };
}

/**
 * Someone arrived through an invite. It's kept only for someone new (nothing used yet), never from the
 * network that made the code, and only a few a day from one network. Returns whether it was kept.
 */
export async function claimInvite(env: Env, code: string, newKey: string, ipKey: string): Promise<boolean> {
  await ensureRewardsSchema(env.DB);
  const owner = await env.DB.prepare("SELECT visitor_key, ip_key FROM ref_codes WHERE code = ?").bind(code).first<{ visitor_key: string; ip_key: string }>();
  if (!owner || owner.visitor_key === newKey || owner.ip_key === ipKey) return false;
  const [used, streak, net] = await Promise.all([
    env.DB.prepare("SELECT 1 AS ok FROM usage_daily WHERE key = ? AND count > 0 LIMIT 1").bind(newKey).first(),
    env.DB.prepare("SELECT 1 AS ok FROM streaks WHERE visitor_key = ?").bind(newKey).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM referrals WHERE ip_key = ? AND created_at > ?").bind(ipKey, nowS() - DAY).first<{ n: number }>(),
  ]);
  if (used || streak || (net?.n ?? 0) >= REWARDS.refPerNetDay) return false;
  const r = await env.DB.prepare("INSERT OR IGNORE INTO referrals (new_key, owner_key, ip_key, created_at) VALUES (?, ?, ?, ?)").bind(newKey, owner.visitor_key, ipKey, nowS()).run();
  if ((r.meta.changes ?? 0) !== 1) return false;
  await addBonus(env, newKey, "task", REWARDS.refWelcomeTasks);
  return true;
}

export async function streakOf(env: Env, visitorKey: string): Promise<StreakRow | null> {
  return env.DB.prepare("SELECT last_day AS lastDay, days, best FROM streaks WHERE visitor_key = ?").bind(visitorKey).first<StreakRow>().catch(() => null);
}

// ---- prizes -----------------------------------------------------------------------------------------

/** Keep last week's top three (called with the top ten when they're kept). */
export async function keepPrizes(env: Env, week: string, top: { key: string; rank: number; points: number }[]) {
  await ensureRewardsSchema(env.DB);
  const winners = top.filter((r) => r.points > 0 && r.rank >= 1 && r.rank <= REWARDS.prizePlaces);
  if (!winners.length) return;
  await env.DB.batch(winners.map((r) => env.DB.prepare("INSERT OR IGNORE INTO lb_prizes (week, visitor_key, rank) VALUES (?, ?, ?)").bind(week, r.key, r.rank)));
}

/** This week's prize place (1-3) for a visitor, from last week's top three, or 0. */
export async function prizeRank(env: Env, visitorKey: string, now = Date.now()): Promise<number> {
  const row = await env.DB.prepare("SELECT rank FROM lb_prizes WHERE week = ? AND visitor_key = ?").bind(weekRange(now, 1).from, visitorKey).first<{ rank: number }>().catch(() => null);
  return row?.rank ?? 0;
}

/** Has this visitor ever finished a week in the top three? (the prize decor is theirs) */
export async function everTopThree(env: Env, visitorKey: string): Promise<boolean> {
  await ensureRewardsSchema(env.DB);
  return !!(await env.DB.prepare("SELECT 1 AS ok FROM lb_prizes WHERE visitor_key = ? LIMIT 1").bind(visitorKey).first().catch(() => null));
}

/** Double the boosted limits for this week's prize winners (quota.ts calls this). */
export function prizeLimits<T extends Record<string, number>>(l: T, rank: number): T {
  if (rank >= 1 && rank <= REWARDS.prizePlaces) for (const kind of BOOSTED_KINDS) if (kind in l) (l as Record<string, number>)[kind] = Math.round(l[kind] * REWARDS.prizeFactor);
  return l;
}

// ---- for the leaderboard ------------------------------------------------------------------------------

/** Extra points for one week: card opens (capped per day), streak and weekly streak bonuses, and invites that counted. */
export async function rewardPoints(env: Env, from: string, to: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await ensureRewardsSchema(env.DB);
  const [views, bonus, weekly, refs] = await Promise.all([
    env.DB.prepare("SELECT owner_key AS key, day, COUNT(*) AS n FROM card_views WHERE day >= ? AND day < ? GROUP BY owner_key, day").bind(from, to).all<{ key: string; day: string; n: number }>(),
    env.DB.prepare("SELECT visitor_key AS key, SUM(points) AS p FROM streak_bonus WHERE day >= ? AND day < ? GROUP BY visitor_key").bind(from, to).all<{ key: string; p: number }>(),
    env.DB.prepare("SELECT visitor_key AS key, SUM(points) AS p FROM week_bonus WHERE day >= ? AND day < ? GROUP BY visitor_key").bind(from, to).all<{ key: string; p: number }>(),
    env.DB.prepare("SELECT owner_key AS key, SUM(points) AS p FROM referrals WHERE counted_day >= ? AND counted_day < ? GROUP BY owner_key").bind(from, to).all<{ key: string; p: number }>(),
  ]);
  const perDay = new Map<string, number[]>();
  for (const r of views.results ?? []) perDay.set(r.key, [...(perDay.get(r.key) ?? []), r.n]);
  for (const [k, days] of perDay) out.set(k, (out.get(k) ?? 0) + viewPoints(days));
  for (const r of [...(bonus.results ?? []), ...(weekly.results ?? []), ...(refs.results ?? [])]) out.set(r.key, (out.get(r.key) ?? 0) + (r.p ?? 0));
  return out;
}

/** Badges for leaderboard rows: a live streak of a week or more, and this week's prize place. */
export async function rowBadges(env: Env, now = Date.now()): Promise<{ streak: Map<string, number>; prize: Map<string, number> }> {
  await ensureRewardsSchema(env.DB);
  const today = utcDay(new Date(now));
  // a week kept before prizes existed: its top three by nickname (once; later weeks are kept by keepPrizes)
  const last = weekRange(now, 1).from;
  if (!(await env.DB.prepare("SELECT 1 AS ok FROM lb_prizes WHERE week = ? LIMIT 1").bind(last).first())) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO lb_prizes (week, visitor_key, rank) SELECT w.week, l.visitor_key, w.rank FROM lb_weeks w JOIN lb_names l ON l.nick = w.nick WHERE w.week = ? AND w.rank BETWEEN 1 AND ? AND w.points > 0",
    )
      .bind(last, REWARDS.prizePlaces)
      .run()
      .catch(() => undefined);
  }
  const [s, p] = await Promise.all([
    env.DB.prepare("SELECT visitor_key AS key, last_day AS lastDay, days, best FROM streaks WHERE days >= ? AND last_day >= ?").bind(REWARDS.streakDays, new Date(now - DAY * 1000).toISOString().slice(0, 10)).all<StreakRow & { key: string }>(),
    env.DB.prepare("SELECT visitor_key AS key, rank FROM lb_prizes WHERE week = ?").bind(weekRange(now, 1).from).all<{ key: string; rank: number }>(),
  ]);
  const streak = new Map<string, number>();
  for (const r of s.results ?? []) {
    const d = liveStreak(r, today);
    if (d >= REWARDS.streakDays) streak.set(r.key, d);
  }
  return { streak, prize: new Map((p.results ?? []).map((r) => [r.key, r.rank])) };
}

/** Housekeeping: expired cards, and views older than REWARDS.viewDays. */
export async function cleanupRewards(env: Env) {
  await ensureRewardsSchema(env.DB);
  const old = new Date(Date.now() - REWARDS.viewDays * DAY * 1000).toISOString().slice(0, 10);
  const gone = await env.DB.prepare("SELECT id FROM cards WHERE expires_at <= ? LIMIT 200").bind(nowS()).all<{ id: string }>();
  const ids = (gone.results ?? []).map((r) => r.id);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM card_views WHERE day < ?").bind(old),
    env.DB.prepare("DELETE FROM streak_bonus WHERE day < ?").bind(new Date(Date.now() - 30 * DAY * 1000).toISOString().slice(0, 10)),
    env.DB.prepare("DELETE FROM week_bonus WHERE day < ?").bind(new Date(Date.now() - 30 * DAY * 1000).toISOString().slice(0, 10)),
    env.DB.prepare("DELETE FROM week_days WHERE week < ?").bind(new Date(Date.now() - 30 * DAY * 1000).toISOString().slice(0, 10)),
    ...ids.flatMap((id) => [env.DB.prepare("DELETE FROM cards WHERE id = ?").bind(id), env.DB.prepare("DELETE FROM card_reports WHERE card_id = ?").bind(id)]),
  ]);
}

