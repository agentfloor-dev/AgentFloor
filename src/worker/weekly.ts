// The Office Weekly, the Employee of the Week vote and the vote for a second office pet.
//
// Employee of the Week: one vote per visitor per week (it can be changed), a few per network. Last week's
// winner gets a trophy on their desk and a page on the lobby screen. The pet vote: what kind (until
// December 9), then its name (10th to 14th); it moves in on the 15th. The Office Weekly is made on Monday
// from the scheduler's clock, while last week's counters are still there: the jobs the team did, the top
// of the leaderboard, the Employee of the Week, the office events, the week's numbers and a note from Jason.
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { weekRange } from "../shared/community";
import { TEAM, TEAM_BY_ID, type EmployeeId } from "../shared/team";
import {
  EOTW_PER_NETWORK,
  eotwVoteSchema,
  isEmployee,
  PET_DATES,
  PET_KINDS,
  PET_NAMES,
  PET_PER_NETWORK,
  PET_YEAR,
  petPhase,
  petVoteSchema,
  pollWinner,
  workSlug,
  type EotwRes,
  type EotwStanding,
  type PetKind,
  type PetPoll,
  type PetRes,
  type WeeklyIssue,
  type WeeklyRes,
} from "../shared/weekly";
import { weekEvents } from "./weekEvents";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { callLLM } from "./llm";
import { currentMode } from "./quota";
import { ensureCommunitySchema } from "./community";
import { isOwnerRequest } from "./owner";
import { contestWinner } from "./contest";
import { CONTEST } from "../shared/contest";

const nowS = () => Math.floor(Date.now() / 1000);
const okVisitor = (v: string | undefined): v is string => !!v && /^[A-Za-z0-9_-]{8,64}$/.test(v);
let ready = false;

export async function ensureWeeklySchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS eotw_votes (week TEXT NOT NULL, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, employee TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (week, visitor_key))"),
    db.prepare("CREATE INDEX IF NOT EXISTS eotw_votes_ip ON eotw_votes (week, ip_key)"),
    db.prepare("CREATE TABLE IF NOT EXISTS pet_votes (poll TEXT NOT NULL, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, choice TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (poll, visitor_key))"),
    db.prepare("CREATE INDEX IF NOT EXISTS pet_votes_ip ON pet_votes (poll, ip_key)"),
    db.prepare("CREATE TABLE IF NOT EXISTS weekly_issues (week TEXT PRIMARY KEY, number INTEGER NOT NULL, data TEXT NOT NULL, made_at INTEGER NOT NULL)"),
  ]);
  ready = true;
}

// ---- Employee of the Week ----------------------------------------------------------------------

async function standings(env: Env, week: string): Promise<{ top: EotwStanding[]; total: number }> {
  const r = await env.DB.prepare("SELECT employee, COUNT(*) AS n FROM eotw_votes WHERE week = ? GROUP BY employee").bind(week).all<{ employee: string; n: number }>();
  const order = new Map(TEAM.map((e, i) => [e.id as string, i]));
  const rows = (r.results ?? [])
    .filter((x) => isEmployee(x.employee))
    .sort((a, b) => b.n - a.n || (order.get(a.employee) ?? 0) - (order.get(b.employee) ?? 0))
    .map((x) => {
      const e = TEAM_BY_ID[x.employee as EmployeeId];
      return { id: e.id, name: e.name, role: e.role, votes: x.n };
    });
  return { top: rows, total: rows.reduce((s, x) => s + x.votes, 0) };
}

/** Last week's winner (most votes; ties go to whoever is listed first on the team), or null if nobody voted. */
export async function eotwWinner(env: Env, now = Date.now()): Promise<(EotwStanding & { week: string }) | null> {
  await ensureWeeklySchema(env.DB);
  const w = weekRange(now, 1);
  const s = await standings(env, w.from);
  return s.top[0] ? { ...s.top[0], week: w.from } : null;
}

export const eotwRoutes = new Hono<{ Bindings: Env }>();

eotwRoutes.get("/", async (c) => {
  await ensureWeeklySchema(c.env.DB);
  const w = weekRange();
  const [s, winner] = await Promise.all([standings(c.env, w.from), eotwWinner(c.env)]);
  let mine: EmployeeId | null = null;
  const vid = c.req.query("visitorId");
  if (okVisitor(vid)) {
    const { visitorKey } = await keys(c, vid);
    const r = await c.env.DB.prepare("SELECT employee FROM eotw_votes WHERE week = ? AND visitor_key = ?").bind(w.from, visitorKey).first<{ employee: string }>();
    mine = r && isEmployee(r.employee) ? r.employee : null;
  }
  return c.json<EotwRes>({ week: { from: w.from, to: w.to }, top: s.top.slice(0, 10), total: s.total, mine, winner });
});

eotwRoutes.post("/vote", async (c) => {
  const body = await parse(c, eotwVoteSchema);
  if (body instanceof Response) return body;
  if (!isEmployee(body.employee)) return c.json<ApiError>({ error: "That's not someone on the team.", code: "invalid" }, 422);
  await ensureWeeklySchema(c.env.DB);
  const w = weekRange();
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const had = await c.env.DB.prepare("SELECT 1 AS ok FROM eotw_votes WHERE week = ? AND visitor_key = ?").bind(w.from, visitorKey).first();
  if (!had) {
    const net = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM eotw_votes WHERE week = ? AND ip_key = ?").bind(w.from, ipKey).first<{ n: number }>();
    if ((net?.n ?? 0) >= EOTW_PER_NETWORK) return c.json<ApiError>({ error: "Your network has already cast all its votes this week.", code: "invalid" }, 429);
  }
  await c.env.DB.prepare("INSERT INTO eotw_votes (week, visitor_key, ip_key, employee, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(week, visitor_key) DO UPDATE SET employee = excluded.employee")
    .bind(w.from, visitorKey, ipKey, body.employee, nowS())
    .run();
  return c.json({ ok: true, employee: body.employee });
});

// ---- the second office pet ---------------------------------------------------------------------

const ymd = (dd: number) => `${PET_YEAR}-12-${String(dd).padStart(2, "0")}`;

async function poll(env: Env, name: "kind" | "name", options: { id: string; label: string }[], visitorKey: string | null): Promise<PetPoll> {
  const r = await env.DB.prepare("SELECT choice, COUNT(*) AS n FROM pet_votes WHERE poll = ? GROUP BY choice").bind(name).all<{ choice: string; n: number }>();
  const by = new Map((r.results ?? []).map((x) => [x.choice, x.n]));
  const opts = options.map((o) => ({ ...o, votes: by.get(o.id) ?? 0 }));
  const mine = visitorKey ? (await env.DB.prepare("SELECT choice FROM pet_votes WHERE poll = ? AND visitor_key = ?").bind(name, visitorKey).first<{ choice: string }>())?.choice ?? null : null;
  return { options: opts, mine, total: opts.reduce((s, o) => s + o.votes, 0), winner: pollWinner(opts) };
}

/** Where the pet vote stands (and the pet, once it has moved in). */
export async function petState(env: Env, visitorKey: string | null = null, now = Date.now()): Promise<PetRes> {
  await ensureWeeklySchema(env.DB);
  const phase = petPhase(now);
  const kind = await poll(env, "kind", PET_KINDS, visitorKey);
  const winKind = (phase === "kind" ? null : (kind.winner as PetKind | null)) ?? null;
  const name = winKind ? await poll(env, "name", PET_NAMES[winKind].map((n) => ({ id: n, label: n })), visitorKey) : null;
  const pet = phase === "arrived" && winKind && name?.winner ? { kind: winKind, name: name.winner } : null;
  return {
    phase,
    kind,
    name,
    pet,
    dates: { kindUntil: ymd(PET_DATES.kindUntil), nameFrom: ymd(PET_DATES.nameFrom), nameUntil: ymd(PET_DATES.nameUntil), arrives: ymd(PET_DATES.arrives) },
  };
}

export const petRoutes = new Hono<{ Bindings: Env }>();

petRoutes.get("/", async (c) => {
  const vid = c.req.query("visitorId");
  const visitorKey = okVisitor(vid) ? (await keys(c, vid)).visitorKey : null;
  return c.json<PetRes>(await petState(c.env, visitorKey));
});

petRoutes.post("/vote", async (c) => {
  const body = await parse(c, petVoteSchema);
  if (body instanceof Response) return body;
  const phase = petPhase();
  if (phase === "arrived" || phase !== body.poll) return c.json<ApiError>({ error: phase === "arrived" ? "The vote is over: the pet has moved in!" : "That part of the vote isn't open right now.", code: "invalid" }, 409);
  await ensureWeeklySchema(c.env.DB);
  const state = await petState(c.env);
  const options = body.poll === "kind" ? state.kind.options : (state.name?.options ?? []);
  if (!options.some((o) => o.id === body.choice)) return c.json<ApiError>({ error: "That's not one of the choices.", code: "invalid" }, 422);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const had = await c.env.DB.prepare("SELECT 1 AS ok FROM pet_votes WHERE poll = ? AND visitor_key = ?").bind(body.poll, visitorKey).first();
  if (!had) {
    const net = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM pet_votes WHERE poll = ? AND ip_key = ?").bind(body.poll, ipKey).first<{ n: number }>();
    if ((net?.n ?? 0) >= PET_PER_NETWORK) return c.json<ApiError>({ error: "Your network has already cast all its votes in this poll.", code: "invalid" }, 429);
  }
  await c.env.DB.prepare("INSERT INTO pet_votes (poll, visitor_key, ip_key, choice, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(poll, visitor_key) DO UPDATE SET choice = excluded.choice")
    .bind(body.poll, visitorKey, ipKey, body.choice, nowS())
    .run();
  return c.json({ ok: true, choice: body.choice });
});

// ---- the Office Weekly -------------------------------------------------------------------------

const KIT_KINDS = ["launch", "commerce", "creative", "onchain", "agent", "game", "support"];

/** Everything in one week's issue except Jason's note (also the "this week so far" preview). */
async function gather(env: Env, w: { from: string; to: string; fromMs: number; toMs: number }, now = Date.now()): Promise<WeeklyRes["live"]> {
  await ensureCommunitySchema(env.DB);
  const toMs = Math.min(w.toMs, now);
  const [jobs, board, usage, visitors, eotw] = await Promise.all([
    env.DB.prepare("SELECT id, title, team, votes FROM jobs WHERE hidden = 0 AND status = 'done' AND done_at >= ? AND done_at < ? ORDER BY votes DESC, done_at ASC LIMIT 20")
      .bind(Math.floor(w.fromMs / 1000), Math.floor(w.toMs / 1000))
      .all<{ id: string; title: string; team: string; votes: number }>(),
    env.DB.prepare("SELECT rank, nick, points FROM lb_weeks WHERE week = ? AND rank > 0 ORDER BY rank ASC LIMIT 3").bind(w.from).all<{ rank: number; nick: string; points: number }>(),
    env.DB.prepare("SELECT kind, SUM(count) AS n FROM usage_daily WHERE day >= ? AND day < ? AND key LIKE 'v:%' GROUP BY kind").bind(w.from, w.to).all<{ kind: string; n: number }>(),
    env.DB.prepare("SELECT COUNT(DISTINCT key) AS n FROM usage_daily WHERE day >= ? AND day < ? AND key LIKE 'v:%'").bind(w.from, w.to).first<{ n: number }>(),
    standings(env, w.from),
  ]);
  const by = Object.fromEntries((usage.results ?? []).map((r) => [r.kind, r.n]));
  const list = (jobs.results ?? []).map((j) => {
    let team: string[] = [];
    try {
      team = (JSON.parse(j.team) as string[]).filter((x) => typeof x === "string").slice(0, 6);
    } catch {
      team = [];
    }
    return { id: j.id, title: j.title, team, votes: j.votes, slug: workSlug(j.title, j.id) };
  });
  const ev = weekEvents(w.fromMs, toMs);
  const top = eotw.top[0];
  // the contest winner, in the week they were named
  const cw = CONTEST.revealAt >= w.fromMs && CONTEST.revealAt < w.toMs && now >= CONTEST.revealAt ? await contestWinner(env, now).catch(() => null) : null;
  return {
    week: w.from,
    to: w.to,
    jobs: list,
    topJob: list[0] ? { id: list[0].id, title: list[0].title, votes: list[0].votes, slug: list[0].slug } : null,
    board: board.results ?? [],
    eotw: top ? { id: top.id, name: top.name, role: top.role, votes: top.votes } : null,
    events: ev.counts,
    moment: ev.moment,
    contest: cw ? { title: cw.title, nick: cw.nick ?? "A visitor", kind: cw.kind, votes: cw.votes, entryId: cw.id } : null,
    totals: {
      tasks: by.task ?? 0,
      sites: by.site ?? 0,
      kits: KIT_KINDS.reduce((s, k) => s + (by[k] ?? 0), 0),
      images: by.image ?? 0,
      meetings: by.meeting ?? 0,
      chats: by.chat ?? 0,
      visitors: visitors?.n ?? 0,
    },
  };
}

/** Jason's short note at the top of the issue (a plain one if the AI can't write it). */
async function jasonNote(env: Env, d: WeeklyRes["live"], number: number): Promise<string> {
  const plain = `Issue ${number} of the Office Weekly. ${d.jobs.length ? `The team finished ${d.jobs.length} ${d.jobs.length === 1 ? "job" : "jobs"} from the jobs board` : "A quiet week on the jobs board"}${d.eotw ? `, and ${d.eotw.name} is your Employee of the Week` : ""}. Thanks for stopping by the office. Same time next Monday.`;
  try {
    if ((await currentMode(env)) !== "normal") return plain;
    const facts = {
      issue: number,
      jobsDone: d.jobs.map((j) => j.title).slice(0, 5),
      employeeOfTheWeek: d.eotw ? `${d.eotw.name} (${d.eotw.role})` : null,
      events: d.events.slice(0, 4).map((e) => `${e.title} x${e.count}`),
      totals: d.totals,
    };
    const r = await callLLM(env, {
      tier: "staff",
      mode: "normal",
      maxTokens: 260,
      reasoning: false,
      build: () => ({
        messages: [
          {
            role: "system",
            content:
              "You are Jason, the manager of AgentFloor, an office of AI employees that visitors watch and give work to. Write the 2 to 3 sentence note at the top of this week's issue of the Office Weekly, the office newsletter. Warm, plain and a little playful. Use only the facts given; no prices, tokens, money or promises. No emoji, no hashtags, no greeting line, no signature. Reply with the note only.",
          },
          { role: "user", content: JSON.stringify(facts) },
        ],
      }),
    });
    const note = r.content.replace(/^["'\s]+|["'\s]+$/g, "").replace(/\s+/g, " ").slice(0, 600);
    return note.length > 40 ? note : plain;
  } catch {
    return plain;
  }
}

/** From the scheduler's clock: on Monday (or Tuesday, if the clock missed Monday), make last week's issue once. */
export async function makeWeeklyIssue(env: Env, now = Date.now()): Promise<boolean> {
  const weekday = (new Date(now).getUTCDay() + 6) % 7;
  if (weekday > 1) return false;
  await ensureWeeklySchema(env.DB);
  const w = weekRange(now, 1);
  if (await env.DB.prepare("SELECT 1 AS ok FROM weekly_issues WHERE week = ?").bind(w.from).first()) return false;
  // claim the week first, so two clocks never write it twice
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM weekly_issues").first<{ n: number }>())?.n ?? 0;
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO weekly_issues (week, number, data, made_at) VALUES (?, ?, '', ?)").bind(w.from, n + 1, nowS()).run();
  if (!claim.meta.changes) return false;
  try {
    const d = await gather(env, w, now);
    const issue: WeeklyIssue = { ...d, number: n + 1, intro: await jasonNote(env, d, n + 1), madeAt: Date.now() };
    await env.DB.prepare("UPDATE weekly_issues SET data = ?, made_at = ? WHERE week = ?").bind(JSON.stringify(issue), nowS(), w.from).run();
    return true;
  } catch (err) {
    await env.DB.prepare("DELETE FROM weekly_issues WHERE week = ? AND data = ''").bind(w.from).run();
    throw err;
  }
}

const parseIssue = (s: string | null | undefined): WeeklyIssue | null => {
  if (!s) return null;
  try {
    return JSON.parse(s) as WeeklyIssue;
  } catch {
    return null;
  }
};

export const weeklyRoutes = new Hono<{ Bindings: Env }>();

let liveCache: { at: number; week: string; live: WeeklyRes["live"] } | null = null;

weeklyRoutes.get("/", async (c) => {
  await ensureWeeklySchema(c.env.DB);
  const w = weekRange();
  const [latest, archive] = await Promise.all([
    c.env.DB.prepare("SELECT data FROM weekly_issues WHERE data != '' ORDER BY week DESC LIMIT 1").first<{ data: string }>(),
    c.env.DB.prepare("SELECT week, number FROM weekly_issues WHERE data != '' ORDER BY week DESC LIMIT 60").all<{ week: string; number: number }>(),
  ]);
  if (!liveCache || liveCache.week !== w.from || Date.now() - liveCache.at > 60_000) liveCache = { at: Date.now(), week: w.from, live: await gather(c.env, w) };
  c.header("Cache-Control", "public, max-age=60");
  return c.json<WeeklyRes>({ latest: parseIssue(latest?.data), archive: archive.results ?? [], live: liveCache.live, nextAt: w.toMs });
});

weeklyRoutes.get("/:week", async (c) => {
  const week = c.req.param("week");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return c.json<ApiError>({ error: "No such issue.", code: "invalid" }, 404);
  await ensureWeeklySchema(c.env.DB);
  const r = await c.env.DB.prepare("SELECT data FROM weekly_issues WHERE week = ? AND data != ''").bind(week).first<{ data: string }>();
  const issue = parseIssue(r?.data);
  if (!issue) return c.json<ApiError>({ error: "No such issue.", code: "invalid" }, 404);
  c.header("Cache-Control", "public, max-age=3600");
  return c.json(issue);
});

/** Owner only: make last week's issue now (if it isn't made yet). */
weeklyRoutes.post("/make", async (c) => {
  if (!isOwnerRequest()) return c.json<ApiError>({ error: "Not found.", code: "invalid" }, 404);
  const w = weekRange(Date.now(), 1);
  await ensureWeeklySchema(c.env.DB);
  if (await c.env.DB.prepare("SELECT 1 AS ok FROM weekly_issues WHERE week = ?").bind(w.from).first()) return c.json({ ok: false, note: "already made" });
  const monday = w.toMs + 60_000; // pretend it's Monday just after midnight
  return c.json({ ok: await makeWeeklyIssue(c.env, monday) });
});
