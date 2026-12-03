// The Office Contest (the Holiday Build Contest first): entries, votes, reports and the winner.
//
// Entering: a published page (website, app or game) proves it's yours with the page's own owner token,
// and goes in the gallery; a poster is a picture Pablo painted, proved by the signature the image API put
// on it (so nobody can enter an outside picture). Every entry is under the entrant's leaderboard
// nickname, and a poster's title gets the same AI check as a page. Voting: one vote per visitor (you can
// change it, not for your own entry), a few per network. Counts stay hidden until the reveal at the
// year-end party, so nobody piles onto the leader. Three reports hide an entry.
import { Hono, type Context } from "hono";
import type { ApiError } from "../shared/api";
import { hasLink } from "../shared/community";
import {
  CONTEST,
  CONTEST_LIMITS,
  contestEnterPageSchema,
  contestEnterPosterSchema,
  contestClaimSchema,
  contestEntrySchema,
  contestPhase,
  dailyOrder,
  rankEntries,
  type ContestClaim,
  type ContestEntry,
  type ContestRes,
  type EntryKind,
} from "../shared/contest";
import { ensureCommunitySchema } from "./community";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { humanError, verifyHuman } from "./human";
import { isBlocked } from "./images";
import { isOwnerRequest } from "./owner";
import { getPage, pageUrl, reviewPage, tokenMatches } from "./pages";
import { posterSigOk } from "./posterSig";
import { ensureSchema, utcDay } from "./quota";
import { randomId } from "./token";

const nowS = () => Math.floor(Date.now() / 1000);
let ready = false;

export async function ensureContestSchema(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS contest_entries (id TEXT PRIMARY KEY, contest TEXT NOT NULL, kind TEXT NOT NULL, slug TEXT, title TEXT NOT NULL, image TEXT, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, report_count INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS contest_entries_by_contest ON contest_entries (contest, hidden)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS contest_entries_page ON contest_entries (contest, slug) WHERE slug IS NOT NULL"),
    db.prepare("CREATE TABLE IF NOT EXISTS contest_votes (contest TEXT NOT NULL, visitor_key TEXT NOT NULL, ip_key TEXT NOT NULL, entry_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (contest, visitor_key))"),
    db.prepare("CREATE TABLE IF NOT EXISTS contest_reports (entry_id TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (entry_id, ip_key))"),
    db.prepare("CREATE TABLE IF NOT EXISTS contest_claims (contest TEXT NOT NULL, entry_id TEXT NOT NULL, visitor_key TEXT NOT NULL, wallet TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (contest, entry_id))"),
  ]);
  ready = true;
}

/** Locally (OWNER_ALL), `?at=<UTC ms>` pretends it's that moment, to try every phase. */
function nowFor(c: Context<{ Bindings: Env }>): number {
  const at = Number(c.req.query("at"));
  return c.env.OWNER_ALL === "1" && at > 0 ? at : Date.now();
}

interface EntryRow {
  id: string;
  kind: EntryKind;
  slug: string | null;
  title: string;
  visitor_key: string;
  created_at: number;
  nick: string | null;
  votes: number;
}

/** Every visible entry, with its votes; pages that were unpublished, hidden or expired drop out. */
async function entryRows(env: Env): Promise<EntryRow[]> {
  await ensureContestSchema(env.DB);
  await ensureCommunitySchema(env.DB);
  await ensureSchema(env.DB);
  const r = await env.DB.prepare(
    `SELECT e.id, e.kind, e.slug, e.title, e.visitor_key, e.created_at, l.nick,
       (SELECT COUNT(*) FROM contest_votes v WHERE v.contest = e.contest AND v.entry_id = e.id) AS votes
     FROM contest_entries e
     LEFT JOIN lb_names l ON l.visitor_key = e.visitor_key
     LEFT JOIN pages p ON p.slug = e.slug
     WHERE e.contest = ? AND e.hidden = 0 AND (e.slug IS NULL OR (p.slug IS NOT NULL AND p.hidden = 0 AND p.expires_at > ?))`,
  )
    .bind(CONTEST.id, nowS())
    .all<EntryRow>();
  return r.results ?? [];
}

const toEntry = (c: Context<{ Bindings: Env }>, r: EntryRow, withVotes: boolean, me: string | null): ContestEntry => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  nick: r.nick ?? "A visitor",
  url: r.slug ? pageUrl(c, r.slug) : null,
  image: r.kind === "poster" ? `/api/contest/image/${r.id}` : null,
  createdAt: r.created_at,
  ...(withVotes ? { votes: r.votes } : {}),
  ...(me && r.visitor_key === me ? { mine: true } : {}),
});

/** The winner, once named: for the Weekly, the leaderboard and the party. */
export async function contestWinner(env: Env, now = Date.now()): Promise<(EntryRow & { at: number }) | null> {
  if (contestPhase(now) !== "revealed") return null;
  const rows = await entryRows(env).catch(() => [] as EntryRow[]);
  const top = rankEntries(rows.map((r) => ({ ...r, createdAt: r.created_at })))[0];
  return top ? { ...top, at: CONTEST.revealAt } : null;
}

/** Leaderboard points for the winner, in the week the winner was named. */
export async function contestBonus(env: Env, fromMs: number, toMs: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (CONTEST.revealAt < fromMs || CONTEST.revealAt >= toMs) return out;
  const w = await contestWinner(env).catch(() => null);
  if (w) out.set(w.visitor_key, CONTEST_LIMITS.winnerPoints);
  return out;
}

/** The winner's nickname, while the badge shows on the leaderboard. */
export async function contestBadgeNick(env: Env, now = Date.now()): Promise<string | null> {
  if (now > CONTEST.revealAt + CONTEST_LIMITS.badgeDays * 86400_000) return null;
  return (await contestWinner(env, now).catch(() => null))?.nick ?? null;
}

let cached: { at: number; key: string; rows: EntryRow[] } | null = null;

export const contestRoutes = new Hono<{ Bindings: Env }>();

contestRoutes.get("/", async (c) => {
  const now = nowFor(c);
  const phase = contestPhase(now);
  const key = `${phase}`;
  if (!cached || cached.key !== key || Date.now() - cached.at > 20_000) cached = { at: Date.now(), key, rows: await entryRows(c.env) };
  const rows = cached.rows;
  let me: ContestRes["me"] = { vote: null, nick: null, entries: 0 };
  let myKey: string | null = null;
  const vid = c.req.query("visitorId");
  if (vid && /^[A-Za-z0-9_-]{8,64}$/.test(vid)) {
    myKey = (await keys(c, vid)).visitorKey;
    const [v, n] = await Promise.all([
      c.env.DB.prepare("SELECT entry_id FROM contest_votes WHERE contest = ? AND visitor_key = ?").bind(CONTEST.id, myKey).first<{ entry_id: string }>(),
      c.env.DB.prepare("SELECT nick FROM lb_names WHERE visitor_key = ?").bind(myKey).first<{ nick: string }>(),
    ]);
    me = { vote: v?.entry_id ?? null, nick: n?.nick ?? null, entries: rows.filter((r) => r.visitor_key === myKey).length };
  }
  const revealed = phase === "revealed";
  const ranked = revealed ? rankEntries(rows.map((r) => ({ ...r, createdAt: r.created_at }))) : [];
  if (revealed && myKey) {
    const mine = ranked.slice(0, CONTEST_LIMITS.prizePlaces).flatMap((r, i) => (r.visitor_key === myKey ? [{ r, place: i + 1 }] : []));
    if (mine.length) {
      const claimed = await c.env.DB.prepare("SELECT entry_id, wallet FROM contest_claims WHERE contest = ? AND visitor_key = ?").bind(CONTEST.id, myKey).all<{ entry_id: string; wallet: string }>();
      const by = new Map((claimed.results ?? []).map((x) => [x.entry_id, x.wallet]));
      me.prizes = mine.map(({ r, place }) => ({ place, entryId: r.id, title: r.title, nick: r.nick ?? "A visitor", wallet: by.get(r.id) ?? null }));
    }
  }
  const placed = new Set(ranked.map((r) => r.id));
  const ordered = revealed ? [...ranked, ...rows.filter((r) => !placed.has(r.id))] : dailyOrder(rows, utcDay(new Date(now)));
  return c.json<ContestRes>(
    {
      contest: CONTEST,
      phase,
      entries: ordered.map((r) => toEntry(c, r, revealed, myKey)),
      totalVotes: rows.reduce((s, r) => s + r.votes, 0),
      winners: ranked.slice(0, 3).map((r) => toEntry(c, r, true, myKey)),
      me,
    },
    200,
    { "Cache-Control": "no-store" },
  );
});

/** Every entry needs a nickname: the same one as on the leaderboard. */
async function entrant(c: Context<{ Bindings: Env }>, visitorId: string): Promise<{ visitorKey: string; ipKey: string } | Response> {
  const phase = contestPhase(nowFor(c));
  if (phase !== "open") return c.json<ApiError>({ error: phase === "soon" ? "The contest opens on December 7." : "Entries are closed. The winner is named at the year-end party.", code: "invalid" }, 409);
  const { visitorKey, ipKey } = await keys(c, visitorId);
  await ensureContestSchema(c.env.DB);
  await ensureCommunitySchema(c.env.DB);
  const nick = await c.env.DB.prepare("SELECT nick FROM lb_names WHERE visitor_key = ?").bind(visitorKey).first<{ nick: string }>();
  if (!nick) return c.json<ApiError>({ error: "Pick a nickname first: your entry goes up under it.", code: "invalid" }, 409);
  const mine = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM contest_entries WHERE contest = ? AND visitor_key = ?").bind(CONTEST.id, visitorKey).first<{ n: number }>();
  if ((mine?.n ?? 0) >= CONTEST_LIMITS.entriesPerVisitor) return c.json<ApiError>({ error: `You can enter ${CONTEST_LIMITS.entriesPerVisitor} things at most. Withdraw one to enter another.`, code: "quota" }, 429);
  return { visitorKey, ipKey };
}

/** Enter a published website, app or game (it also goes in the gallery). */
contestRoutes.post("/enter/page", async (c) => {
  const body = await parse(c, contestEnterPageSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  const who = await entrant(c, body.visitorId);
  if (who instanceof Response) return who;
  const page = await getPage(c.env, body.slug);
  if (!page || !(await tokenMatches(c.env, page, body.token))) return c.json<ApiError>({ error: "Only the person who published it can enter it.", code: "invalid" }, 403);
  if (page.hidden || page.expires_at < nowS()) return c.json<ApiError>({ error: "That page isn't online any more.", code: "invalid" }, 409);
  const id = randomId(6);
  const r = await c.env.DB.prepare("INSERT OR IGNORE INTO contest_entries (id, contest, kind, slug, title, image, visitor_key, ip_key, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)")
    .bind(id, CONTEST.id, page.kind, page.slug, page.title, who.visitorKey, who.ipKey, nowS())
    .run();
  if ((r.meta.changes ?? 0) !== 1) return c.json<ApiError>({ error: "That one is already in the contest.", code: "invalid" }, 409);
  if (!page.gallery) await c.env.DB.prepare("UPDATE pages SET gallery = 1 WHERE slug = ?").bind(page.slug).run();
  cached = null;
  return c.json({ ok: true, id });
});

/** Enter a poster Pablo painted. */
contestRoutes.post("/enter/poster", async (c) => {
  const body = await parse(c, contestEnterPosterSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  if (!(await posterSigOk(c.env, body.image, body.sig))) return c.json<ApiError>({ error: "Only pictures Pablo painted in the office can be entered.", code: "invalid" }, 403);
  const title = body.title.replace(/\s+/g, " ").trim();
  if (hasLink(title) || isBlocked(title)) return c.json<ApiError>({ error: "Pick another title (no links).", code: "invalid" }, 422);
  const who = await entrant(c, body.visitorId);
  if (who instanceof Response) return who;
  const dup = await c.env.DB.prepare("SELECT 1 AS ok FROM contest_entries WHERE contest = ? AND visitor_key = ? AND image = ?").bind(CONTEST.id, who.visitorKey, body.image).first();
  if (dup) return c.json<ApiError>({ error: "That poster is already in the contest.", code: "invalid" }, 409);
  const review = await reviewPage(c.env, { kind: "site", title, summary: "A poster entered in a public contest.", task: "", html: `<p>${title}</p>` }).catch(() => ({ allowed: false, reason: "The check couldn't run just now. Please try again." }));
  if (!review.allowed) return c.json<ApiError>({ error: review.reason || "That title can't go up.", code: "invalid" }, 422);
  const id = randomId(6);
  await c.env.DB.prepare("INSERT INTO contest_entries (id, contest, kind, slug, title, image, visitor_key, ip_key, created_at) VALUES (?, ?, 'poster', NULL, ?, ?, ?, ?, ?)")
    .bind(id, CONTEST.id, title, body.image, who.visitorKey, who.ipKey, nowS())
    .run();
  cached = null;
  return c.json({ ok: true, id });
});

/** A poster's picture. */
contestRoutes.get("/image/:id", async (c) => {
  await ensureContestSchema(c.env.DB);
  const id = c.req.param("id");
  if (!/^[0-9a-f]{12}$/.test(id)) return c.notFound();
  const r = await c.env.DB.prepare("SELECT image FROM contest_entries WHERE id = ? AND kind = 'poster' AND hidden = 0").bind(id).first<{ image: string }>();
  const m = r?.image?.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (!m) return c.notFound();
  const bin = Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0));
  return new Response(bin, {
    headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin" },
  });
});

/** Vote (or move your vote). Not for your own entry. */
contestRoutes.post("/vote", async (c) => {
  const body = await parse(c, contestEntrySchema);
  if (body instanceof Response) return body;
  const phase = contestPhase(nowFor(c));
  if (phase !== "open") return c.json<ApiError>({ error: phase === "soon" ? "Voting opens on December 7." : "Voting is closed.", code: "invalid" }, 409);
  await ensureContestSchema(c.env.DB);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const e = await c.env.DB.prepare("SELECT visitor_key FROM contest_entries WHERE id = ? AND contest = ? AND hidden = 0").bind(body.entryId, CONTEST.id).first<{ visitor_key: string }>();
  if (!e) return c.json<ApiError>({ error: "That entry isn't in the contest any more.", code: "invalid" }, 404);
  if (e.visitor_key === visitorKey) return c.json<ApiError>({ error: "You can't vote for your own entry.", code: "invalid" }, 409);
  const had = await c.env.DB.prepare("SELECT 1 AS ok FROM contest_votes WHERE contest = ? AND visitor_key = ?").bind(CONTEST.id, visitorKey).first();
  if (!had) {
    const net = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM contest_votes WHERE contest = ? AND ip_key = ?").bind(CONTEST.id, ipKey).first<{ n: number }>();
    if ((net?.n ?? 0) >= CONTEST_LIMITS.votesPerNetwork) return c.json<ApiError>({ error: "Your network has already cast all its votes.", code: "invalid" }, 429);
  }
  await c.env.DB.prepare("INSERT INTO contest_votes (contest, visitor_key, ip_key, entry_id, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(contest, visitor_key) DO UPDATE SET entry_id = excluded.entry_id, created_at = excluded.created_at")
    .bind(CONTEST.id, visitorKey, ipKey, body.entryId, nowS())
    .run();
  cached = null;
  return c.json({ ok: true, vote: body.entryId });
});

/** Take your own entry out (its votes go with it). */
contestRoutes.post("/withdraw", async (c) => {
  const body = await parse(c, contestEntrySchema);
  if (body instanceof Response) return body;
  if (contestPhase(nowFor(c)) !== "open") return c.json<ApiError>({ error: "Entries are final once the contest closes.", code: "invalid" }, 409);
  await ensureContestSchema(c.env.DB);
  const { visitorKey } = await keys(c, body.visitorId);
  const r = await c.env.DB.prepare("DELETE FROM contest_entries WHERE id = ? AND contest = ? AND visitor_key = ?").bind(body.entryId, CONTEST.id, visitorKey).run();
  if ((r.meta.changes ?? 0) !== 1) return c.json<ApiError>({ error: "That isn't your entry.", code: "invalid" }, 403);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM contest_votes WHERE contest = ? AND entry_id = ?").bind(CONTEST.id, body.entryId),
    c.env.DB.prepare("DELETE FROM contest_reports WHERE entry_id = ?").bind(body.entryId),
  ]);
  cached = null;
  return c.json({ ok: true });
});

/** Report an entry: three reports from different networks hide it. */
contestRoutes.post("/report", async (c) => {
  const body = await parse(c, contestEntrySchema);
  if (body instanceof Response) return body;
  await ensureContestSchema(c.env.DB);
  const { ipKey } = await keys(c, body.visitorId);
  const r = await c.env.DB.prepare("INSERT OR IGNORE INTO contest_reports (entry_id, ip_key, created_at) VALUES (?, ?, ?)").bind(body.entryId, ipKey, nowS()).run();
  if ((r.meta.changes ?? 0) === 1) {
    await c.env.DB.prepare("UPDATE contest_entries SET report_count = report_count + 1, hidden = CASE WHEN report_count + 1 >= ? THEN 1 ELSE hidden END WHERE id = ?")
      .bind(CONTEST_LIMITS.reportsToHide, body.entryId)
      .run();
    cached = null;
  }
  return c.json({ ok: true });
});

/** Owner: hide (or show again) an entry. */
contestRoutes.post("/hide/:id", async (c) => {
  if (!isOwnerRequest()) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  await ensureContestSchema(c.env.DB);
  const hide = c.req.query("show") ? 0 : 1;
  await c.env.DB.prepare("UPDATE contest_entries SET hidden = ? WHERE id = ?").bind(hide, c.req.param("id")).run();
  cached = null;
  return c.json({ ok: true, hidden: !!hide });
});

/** A top-three entrant gives the wallet for their prize (only from the browser that entered it). */
contestRoutes.post("/claim", async (c) => {
  const body = await parse(c, contestClaimSchema);
  if (body instanceof Response) return body;
  const now = nowFor(c);
  if (contestPhase(now) !== "revealed") return c.json<ApiError>({ error: "Prizes can be claimed after the winners are named.", code: "invalid" }, 409);
  if (now > CONTEST.revealAt + CONTEST_LIMITS.claimDays * 86400_000) return c.json<ApiError>({ error: "The time to claim a prize has passed.", code: "invalid" }, 409);
  const { visitorKey } = await keys(c, body.visitorId);
  const ranked = rankEntries((await entryRows(c.env)).map((r) => ({ ...r, createdAt: r.created_at }))).slice(0, CONTEST_LIMITS.prizePlaces);
  const hit = ranked.find((r) => r.id === body.entryId);
  if (!hit || hit.visitor_key !== visitorKey) return c.json<ApiError>({ error: "Only a top-three entry can claim a prize, from the browser that entered it.", code: "invalid" }, 403);
  await c.env.DB.prepare("INSERT INTO contest_claims (contest, entry_id, visitor_key, wallet, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(contest, entry_id) DO UPDATE SET wallet = excluded.wallet, created_at = excluded.created_at")
    .bind(CONTEST.id, body.entryId, visitorKey, body.wallet, nowS())
    .run();
  return c.json({ ok: true, wallet: body.wallet });
});

/** Owner: the prizes to pay (place, entry, nickname, wallet). */
contestRoutes.get("/claims", async (c) => {
  if (!isOwnerRequest()) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  const now = nowFor(c);
  if (contestPhase(now) !== "revealed") return c.json<{ claims: ContestClaim[] }>({ claims: [] });
  await ensureContestSchema(c.env.DB);
  const ranked = rankEntries((await entryRows(c.env)).map((r) => ({ ...r, createdAt: r.created_at }))).slice(0, CONTEST_LIMITS.prizePlaces);
  const claimed = await c.env.DB.prepare("SELECT entry_id, wallet FROM contest_claims WHERE contest = ?").bind(CONTEST.id).all<{ entry_id: string; wallet: string }>();
  const by = new Map((claimed.results ?? []).map((x) => [x.entry_id, x.wallet]));
  return c.json<{ claims: ContestClaim[] }>({ claims: ranked.map((r, i) => ({ place: i + 1, entryId: r.id, title: r.title, nick: r.nick ?? "A visitor", wallet: by.get(r.id) ?? null })) }, 200, { "Cache-Control": "no-store" });
});
