// Reasons to come back (see shared/rewards.ts): share cards at /r/<id>, points when other people open them,
// last week's top three's prizes, and the daily streak.
//
// Share cards: a published page proves it's yours with its owner token, a poster with the signature Pablo's
// image API put on it, a kit with its share link's secret delete token. The link preview picture is made
// in the browser. Opens are counted from a tiny image on the card's page (link preview bots read the page
// but don't load it), once per network per person a day, never from the network that made the card, and
// only REWARDS.viewsPerDay a day count for points. Three reports hide a card.
//
// Streak: any real use of the office (a task, a chat, a studio, a vote...) marks the day; the streak goes
// on while every day is marked. On day 7, 14, 21... it adds points and an extra task for that day.
//
// Prizes: when last week's top ten is kept (community.ts), its top three are kept here too, by visitor
// code, so the double limits, the badge and the decor follow the person even if they change nickname.
import { Hono, type Context } from "hono";
import type { ApiError } from "../shared/api";
import { hasLink, weekRange } from "../shared/community";
import {
  CARD_LABEL,
  cardDeleteSchema,
  cardIdSchema,
  cardKitSchema,
  cardPageSchema,
  cardPath,
  cardPosterSchema,
  liveStreak,
  liveWeeks,
  refClaimSchema,
  REWARDS,
  toNextBonus,
  type CardKind,
  type CardRes,
  type MyCard,
  type RefClaimRes,
  type RewardsMe,
  weekBonus,
  withArticle,
} from "../shared/rewards";
import type { Env } from "./env";
import { keys, parse } from "./http";
import { humanError, verifyHuman } from "./human";
import { isBlocked } from "./images";
import { getPage, pageUrl, reviewPage, tokenMatches } from "./pages";
import { posterSigOk } from "./posterSig";
import { consume, ensureSchema, refund, utcDay } from "./quota";
import { esc } from "./shareRender";
import { ownedShare } from "./shares";
import { randomId } from "./token";
import { claimInvite, ensureRewardsSchema, inviteOf, prizeRank, streakOf, weekOf } from "./streak";
import { cardWrappedSchema, PERSONALITIES, WRAPPED, type WrappedCardData } from "../shared/wrapped";
import { TEAM_BY_ID } from "../shared/team";

const nowS = () => Math.floor(Date.now() / 1000);
const DAY = 86400;

// ---- the API ------------------------------------------------------------------------------------------

type C = Context<{ Bindings: Env }>;
export const rewardRoutes = new Hono<{ Bindings: Env }>();

const origin = (c: C) => new URL(c.req.url).origin;

interface CardRow {
  id: string;
  kind: CardKind;
  title: string;
  what: string;
  slug: string | null;
  share_id: string | null;
  visitor_key: string;
  ip_key: string;
  created_at: number;
  expires_at: number;
  views: number;
  hidden: number;
}

async function cardsOf(env: Env, visitorKey: string): Promise<CardRow[]> {
  const r = await env.DB.prepare("SELECT id, kind, title, what, slug, share_id, visitor_key, ip_key, created_at, expires_at, views, hidden FROM cards WHERE visitor_key = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 50")
    .bind(visitorKey, nowS())
    .all<CardRow>();
  return r.results ?? [];
}
const toMine = (c: C, r: CardRow): MyCard => ({ id: r.id, kind: r.kind, title: r.title, url: `${origin(c)}${cardPath(r.id)}`, views: r.views, createdAt: r.created_at, expiresAt: r.expires_at });

/** Your streak, prize, today's counted opens and your cards. */
rewardRoutes.get("/me", async (c) => {
  const vid = c.req.query("visitorId") ?? "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(vid)) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  await ensureRewardsSchema(c.env.DB);
  const { visitorKey, ipKey } = await keys(c, vid);
  const today = utcDay();
  const [s, rank, ever, views, cards, nick, wk, invite] = await Promise.all([
    streakOf(c.env, visitorKey),
    prizeRank(c.env, visitorKey),
    c.env.DB.prepare("SELECT 1 AS ok FROM lb_prizes WHERE visitor_key = ? LIMIT 1").bind(visitorKey).first(),
    c.env.DB.prepare("SELECT COUNT(*) AS n FROM card_views WHERE owner_key = ? AND day = ?").bind(visitorKey, today).first<{ n: number }>(),
    cardsOf(c.env, visitorKey),
    c.env.DB.prepare("SELECT nick FROM lb_names WHERE visitor_key = ?").bind(visitorKey).first<{ nick: string }>().catch(() => null),
    weekOf(c.env, visitorKey),
    inviteOf(c.env, visitorKey, ipKey, today),
  ]);
  const days = liveStreak(s, today);
  const w = weekRange();
  const weeks = liveWeeks(wk.row, w.from, weekRange(Date.now(), 1).from);
  const counted = wk.row?.lastWeek === w.from;
  return c.json<RewardsMe>(
    {
      streak: { days, today: s?.lastDay === today, best: s?.best ?? 0, next: toNextBonus(days) },
      // what this week pays: already paid when it counted, else one more week in a row than now
      week: { days: wk.days, need: REWARDS.weekDays, weeks, counted, best: wk.row?.best ?? 0, points: weekBonus(counted ? weeks : weeks + 1) },
      invite,
      prize: rank ? { rank, until: w.to } : null,
      decor: !!ever,
      views: { today: Math.min(views?.n ?? 0, REWARDS.viewsPerDay), cap: REWARDS.viewsPerDay },
      cards: cards.map((r) => toMine(c, r)),
      nick: nick?.nick ?? null,
    },
    200,
    { "Cache-Control": "no-store" },
  );
});

/** Shared by the three ways to make a card: the human check, the daily cap, the stored row. */
/** Someone arrived through an invite link: kept for someone new, with an extra team task today. */
rewardRoutes.post("/ref", async (c) => {
  const body = await parse(c, refClaimSchema);
  if (body instanceof Response) return body;
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const ok = await claimInvite(c.env, body.code, visitorKey, ipKey).catch(() => false);
  return c.json<RefClaimRes>({ ok, welcome: ok ? REWARDS.refWelcomeTasks : 0 });
});

async function makeCard(c: C, visitorId: string, row: { kind: CardKind; title: string; what?: string; slug?: string; shareId?: string; image?: string; og: string; expiresAt: number }): Promise<Response> {
  const { visitorKey, ipKey } = await keys(c, visitorId);
  await ensureRewardsSchema(c.env.DB);
  await ensureSchema(c.env.DB);
  // the same page, poster or kit gets one card: making it again gives the same link
  const same = row.slug
    ? await c.env.DB.prepare("SELECT id FROM cards WHERE visitor_key = ? AND slug = ? AND expires_at > ?").bind(visitorKey, row.slug, nowS()).first<{ id: string }>()
    : row.shareId
      ? await c.env.DB.prepare("SELECT id FROM cards WHERE visitor_key = ? AND share_id = ? AND expires_at > ?").bind(visitorKey, row.shareId, nowS()).first<{ id: string }>()
      : await c.env.DB.prepare("SELECT id FROM cards WHERE visitor_key = ? AND image = ? AND expires_at > ?").bind(visitorKey, row.image ?? "", nowS()).first<{ id: string }>();
  if (same) return c.json<CardRes>({ id: same.id, url: `${origin(c)}${cardPath(same.id)}` });
  if (!(await consume(c.env, "card", visitorKey, ipKey))) return c.json<ApiError>({ error: `You can make ${REWARDS.cardsPerDay} share cards a day. More tomorrow!`, code: "quota" }, 429);
  const id = randomId(6);
  try {
    await c.env.DB.prepare("INSERT INTO cards (id, kind, title, what, slug, share_id, image, og, visitor_key, ip_key, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, row.kind, row.title, row.what ?? "", row.slug ?? null, row.shareId ?? null, row.image ?? null, row.og, visitorKey, ipKey, nowS(), row.expiresAt)
      .run();
  } catch {
    await refund(c.env, "card", visitorKey, ipKey, utcDay());
    return c.json<ApiError>({ error: "Couldn't make the card just now. Please try again.", code: "upstream" }, 502);
  }
  return c.json<CardRes>({ id, url: `${origin(c)}${cardPath(id)}` });
}

const cardEnd = (until = Infinity) => Math.min(nowS() + REWARDS.cardDays * DAY, until);

/** A published website, app or game. */
rewardRoutes.post("/card/page", async (c) => {
  const body = await parse(c, cardPageSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  const page = await getPage(c.env, body.slug);
  if (!page || !(await tokenMatches(c.env, page, body.token))) return c.json<ApiError>({ error: "Only the person who published it can make its card.", code: "invalid" }, 403);
  if (page.hidden || page.expires_at < nowS()) return c.json<ApiError>({ error: "That page isn't online any more.", code: "invalid" }, 409);
  const kind: CardKind = page.kind === "app" ? "app" : page.kind === "game" ? "game" : "site";
  return makeCard(c, body.visitorId, { kind, title: page.title, slug: page.slug, og: body.og, expiresAt: cardEnd(page.expires_at) });
});

/** A poster Pablo painted. */
rewardRoutes.post("/card/poster", async (c) => {
  const body = await parse(c, cardPosterSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  if (!(await posterSigOk(c.env, body.image, body.sig))) return c.json<ApiError>({ error: "Only pictures Pablo painted in the office get a card.", code: "invalid" }, 403);
  const title = body.title.replace(/\s+/g, " ").trim();
  if (hasLink(title) || isBlocked(title)) return c.json<ApiError>({ error: "Pick another title (no links).", code: "invalid" }, 422);
  const review = await reviewPage(c.env, { kind: "site", title, summary: "A poster shared on a public page.", task: "", html: `<p>${esc(title)}</p>` }).catch(() => ({ allowed: false, reason: "The check couldn't run just now. Please try again." }));
  if (!review.allowed) return c.json<ApiError>({ error: review.reason || "That title can't go up.", code: "invalid" }, 422);
  return makeCard(c, body.visitorId, { kind: "poster", title, image: body.image, og: body.og, expiresAt: cardEnd() });
});

/** A kit (or any team result) already shared as a read-only link. */
rewardRoutes.post("/card/kit", async (c) => {
  const body = await parse(c, cardKitSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  const share = await ownedShare(c.env, body.shareId, body.token);
  if (!share) return c.json<ApiError>({ error: "Only the person who shared it can make its card.", code: "invalid" }, 403);
  if (share.hidden || share.expiresAt <= nowS()) return c.json<ApiError>({ error: "That link isn't online any more.", code: "invalid" }, 409);
  const what = body.what.replace(/[^\p{L}\p{N} '-]/gu, "").slice(0, 40) || "kit";
  return makeCard(c, body.visitorId, { kind: "kit", title: share.title, what, shareId: share.id, og: body.og, expiresAt: cardEnd(share.expiresAt) });
});

/** Your year in the office: the numbers you chose to share, with the streaks and nickname from here. One card a
 *  person: making it again updates it (and its picture) under the same link, without using a card. */
rewardRoutes.post("/card/wrapped", async (c) => {
  const body = await parse(c, cardWrappedSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  await ensureRewardsSchema(c.env.DB);
  await ensureSchema(c.env.DB);
  const { visitorKey } = await keys(c, body.visitorId);
  const [s, wk, nick] = await Promise.all([
    streakOf(c.env, visitorKey),
    weekOf(c.env, visitorKey),
    c.env.DB.prepare("SELECT nick FROM lb_names WHERE visitor_key = ?").bind(visitorKey).first<{ nick: string }>().catch(() => null),
  ]);
  const data: WrappedCardData = { ...body.stats, met: Math.min(body.stats.met, body.stats.teamSize), year: WRAPPED.year, streakBest: s?.best ?? 0, weeksBest: wk.row?.best ?? 0 };
  const title = `${nick?.nick ?? "A visitor"}'s ${WRAPPED.year} at AgentFloor`;
  const what = JSON.stringify(data);
  // the card lasts into the new year, then goes
  const end = Math.floor(Date.UTC(WRAPPED.year + 1, 2, 1) / 1000);
  const mine = await c.env.DB.prepare("SELECT id FROM cards WHERE visitor_key = ? AND kind = 'wrapped' AND expires_at > ?").bind(visitorKey, nowS()).first<{ id: string }>();
  if (mine) {
    // updating is free, but not endless: 20 a day
    const up = await c.env.DB.prepare("INSERT INTO usage_daily (key, day, kind, count) VALUES (?, ?, 'wrapupd', 1) ON CONFLICT(key, day, kind) DO UPDATE SET count = count + 1 WHERE count < ?")
      .bind(visitorKey, utcDay(), 20)
      .run();
    if ((up.meta.changes ?? 0) !== 1) return c.json<ApiError>({ error: "Your Wrapped card was updated a lot today. Try again tomorrow.", code: "quota" }, 429);
    await c.env.DB.prepare("UPDATE cards SET title = ?, what = ?, og = ? WHERE id = ?").bind(title, what, body.og, mine.id).run();
    return c.json<CardRes>({ id: mine.id, url: `${origin(c)}${cardPath(mine.id)}` });
  }
  return makeCard(c, body.visitorId, { kind: "wrapped", title, what, og: body.og, expiresAt: end });
});

/** The numbers on a Wrapped card's page (checked again: the row is only ever written by the route above). */
function wrappedOf(what: string): WrappedCardData | null {
  try {
    const d = JSON.parse(what) as WrappedCardData;
    return typeof d?.tasks === "number" && d.personality in PERSONALITIES ? d : null;
  } catch {
    return null;
  }
}

/** Take one of your cards down. */
rewardRoutes.post("/card/delete", async (c) => {
  const body = await parse(c, cardDeleteSchema);
  if (body instanceof Response) return body;
  await ensureRewardsSchema(c.env.DB);
  const { visitorKey } = await keys(c, body.visitorId);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM cards WHERE id = ? AND visitor_key = ?").bind(body.id, visitorKey),
    c.env.DB.prepare("DELETE FROM card_reports WHERE card_id = ? AND NOT EXISTS (SELECT 1 FROM cards WHERE id = ?)").bind(body.id, body.id),
  ]);
  return c.json({ ok: true });
});

// ---- the card's own page: agentfloor.works/r/<id> ---------------------------------------------------------

const PAGE_CSS = `*{box-sizing:border-box}body{margin:0;background:#f4efe6;color:#13203f;font:16px/1.6 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}a{color:#1d4ed8}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 22px;background:#fff;border-bottom:1px solid #eadfcd}
.brand{font:700 19px "Space Grotesk",system-ui,sans-serif;color:#13203f;text-decoration:none}.brand span{color:#e8960c}
main{max-width:760px;margin:28px auto 40px;padding:0 18px}.k{margin:0;font:800 13px Inter,sans-serif;letter-spacing:3px;color:#2563eb}
h1{font:700 36px/1.15 "Space Grotesk",system-ui,sans-serif;margin:6px 0 6px;overflow-wrap:anywhere}.by{color:#5b5346;margin:0 0 18px}
.card{background:#fff;border:1px solid #eadfcd;border-radius:18px;padding:18px;box-shadow:0 14px 30px rgba(60,45,20,.08)}
.card img{display:block;width:100%;border-radius:12px}
.row{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.btn{display:inline-block;padding:11px 18px;border-radius:12px;font-weight:700;text-decoration:none;background:#13203f;color:#fff;border:0;font-size:15px;cursor:pointer}.btn.ghost{background:#fff;color:#13203f;border:1px solid #d6cbb8}
.note{color:#5b5346;font-size:14.5px;margin-top:18px}form{margin:0}.rep{background:none;border:0;color:#8a7f6e;text-decoration:underline;font-size:13px;cursor:pointer;padding:0}
footer{max-width:760px;margin:0 auto 40px;padding:0 18px;color:#8a7f6e;font-size:13px}.px{position:absolute;width:1px;height:1px;opacity:0}
.wgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:16px 0 12px}.ws{background:#fbf8f3;border:1px solid #efe6d8;border-radius:12px;padding:10px 12px}.ws b{display:block;font:800 26px "Space Grotesk",system-ui,sans-serif;color:#13203f}.ws span{display:block;font-size:13px;color:#5b5346}`;

const PAGE_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=120",
};

export const cardPages = new Hono<{ Bindings: Env }>();

async function liveCard(env: Env, id: string): Promise<(CardRow & { nick: string | null }) | null> {
  if (!cardIdSchema.safeParse(id).success) return null;
  await ensureRewardsSchema(env.DB);
  const r = await env.DB.prepare(
    "SELECT c.id, c.kind, c.title, c.what, c.slug, c.share_id, c.visitor_key, c.ip_key, c.created_at, c.expires_at, c.views, c.hidden, l.nick FROM cards c LEFT JOIN lb_names l ON l.visitor_key = c.visitor_key WHERE c.id = ? AND c.expires_at > ?",
  )
    .bind(id, nowS())
    .first<CardRow & { nick: string | null }>()
    .catch(() => null);
  return r;
}

function dataImage(dataUrl: string | null | undefined): Response | null {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? "");
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}

cardPages.get("/:id", async (c) => {
  const id = c.req.param("id");
  const r = await liveCard(c.env, id);
  const o = origin(c);
  const shell = (title: string, desc: string, image: string, body: string, robots = "noindex,follow") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="${robots}">
<meta property="og:type" content="website"><meta property="og:site_name" content="AgentFloor"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(`${o}${cardPath(id)}`)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}">
<link rel="icon" href="/favicon.svg"><style>${PAGE_CSS}</style></head><body><header><a class="brand" href="/">Agent<span>Floor</span></a><a class="btn" href="/office">Open the office</a></header>${body}
<footer>Made by a visitor with the AI team at AgentFloor. AI-generated. Websites, apps and games open on pages.agentfloor.works in a locked sandbox: never enter passwords or payment details on them.</footer></body></html>`;
  if (!r) return c.html(shell("Not here · AgentFloor", "This share card isn't here.", `${o}/og-image.png`, `<main><p class="k">AGENTFLOOR</p><h1>That card isn't here</h1><p class="by">It may have been taken down or reached the end of its time online.</p><div class="row"><a class="btn" href="/">Build your own</a></div></main>`), 404, PAGE_HEADERS);
  if (r.hidden) return c.html(shell("Under review · AgentFloor", "This card was reported and is hidden until it has been checked.", `${o}/og-image.png`, `<main><p class="k">AGENTFLOOR</p><h1>This card is under review</h1><p class="by">It was reported by visitors and is hidden until it has been checked.</p><div class="row"><a class="btn" href="/office">Open the office</a></div></main>`), 451, PAGE_HEADERS);
  const what = r.kind === "kit" ? r.what || "kit" : CARD_LABEL[r.kind];
  const nick = r.nick ?? "a visitor";
  const wd = r.kind === "wrapped" ? wrappedOf(r.what) : null;
  if (r.kind === "wrapped") {
    const reportedW = c.req.query("reported") === "1";
    const stat = (n: number, label: string) => `<div class="ws"><b>${n.toLocaleString("en-US")}</b><span>${esc(label)}</span></div>`;
    const fav = wd?.top[0] ? TEAM_BY_ID[wd.top[0].id] : null;
    const p = wd ? PERSONALITIES[wd.personality] : null;
    const bodyW = `<main><p class="k">${WRAPPED.year} · WRAPPED</p><h1>${esc(r.title)}</h1><p class="by">${p ? `${esc(p.name)}. ${esc(p.line)}` : "A year in the office of AI employees."}</p>
<div class="card"><img src="/r/${esc(r.id)}/card.jpg" alt="${esc(r.title)}">${
      wd
        ? `<div class="wgrid">${stat(wd.tasks, wd.tasks === 1 ? "task" : "tasks")}${stat(wd.made, "things made")}${stat(wd.met, `of ${wd.teamSize} employees worked with`)}${wd.streakBest ? stat(wd.streakBest, "days in a row, the longest") : ""}${stat(wd.level, "level")}</div>${fav ? `<p class="by">Favorite employee: <b>${esc(fav.name)}</b>, ${esc(fav.role)}${wd.top[0].tasks ? `, ${wd.top[0].tasks} ${wd.top[0].tasks === 1 ? "task" : "tasks"} together` : ""}.</p>` : ""}`
        : ""
    }<div class="row"><a class="btn" href="/?wrapped=1&ref=card">Play your own ${WRAPPED.year}</a><a class="btn ghost" href="/wrapped">The office's ${WRAPPED.year}</a></div></div>
<p class="note">Counted in the visitor's own browser; the streak comes from the office. AgentFloor is an office of AI employees that builds websites, apps, games and kits for anyone.</p>
${reportedW ? `<p class="note">Thanks, the report was sent.</p>` : `<form method="post" action="/r/${esc(r.id)}/report"><button class="rep" type="submit">Report this card</button></form>`}
<img class="px" src="/r/${esc(r.id)}/seen.gif" alt=""></main>`;
    return c.html(shell(r.title, `${nick}'s year in the office of AI employees: ${wd ? `${wd.tasks} tasks, ${wd.made} things made` : "played back by the team"}. Play your own.`, `${o}/r/${r.id}/card.jpg`, bodyW), 200, PAGE_HEADERS);
  }
  const open = r.slug ? pageUrl(c, r.slug) : r.share_id ? `${o}/s/${r.share_id}` : null;
  const openLabel = r.kind === "game" ? "Play it" : r.kind === "kit" ? "Read it" : r.kind === "poster" ? null : "Open it";
  const pic = r.kind === "poster" ? `/r/${esc(r.id)}/poster` : `/r/${esc(r.id)}/card.jpg`;
  const reported = c.req.query("reported") === "1";
  const body = `<main><p class="k">MADE AT AGENTFLOOR</p><h1>${esc(r.title)}</h1><p class="by">${esc(withArticle(what).replace(/^a/, "A"))} by ${esc(nick)}, made in the office with the AI team.</p>
<div class="card">${open && openLabel ? `<a href="${esc(open)}" target="_blank" rel="noopener"><img src="${pic}" alt="${esc(r.title)}"></a>` : `<img src="${pic}" alt="${esc(r.title)}">`}<div class="row">${open && openLabel ? `<a class="btn" href="${esc(open)}" target="_blank" rel="noopener">${openLabel}</a>` : ""}<a class="btn ${open && openLabel ? "ghost" : ""}" href="/?ref=card">Build your own, free</a></div></div>
<p class="note">AgentFloor is an office of AI employees that builds websites, apps, games, posters and kits for anyone. No sign-up needed.</p>
${reported ? `<p class="note">Thanks, the report was sent.</p>` : `<form method="post" action="/r/${esc(r.id)}/report"><button class="rep" type="submit">Report this card</button></form>`}
<img class="px" src="/r/${esc(r.id)}/seen.gif" alt=""></main>`;
  return c.html(shell(`${r.title} · made at AgentFloor`, `${withArticle(what).replace(/^a/, "A")} by ${nick}, made with the AI team at AgentFloor. Build your own, free.`, `${o}/r/${r.id}/card.jpg`, body), 200, PAGE_HEADERS);
});

cardPages.get("/:id/card.jpg", async (c) => {
  if (!cardIdSchema.safeParse(c.req.param("id")).success) return c.notFound();
  await ensureRewardsSchema(c.env.DB);
  const row = await c.env.DB.prepare("SELECT og FROM cards WHERE id = ? AND hidden = 0 AND expires_at > ?").bind(c.req.param("id"), nowS()).first<{ og: string }>();
  return dataImage(row?.og) ?? c.notFound();
});

cardPages.get("/:id/poster", async (c) => {
  if (!cardIdSchema.safeParse(c.req.param("id")).success) return c.notFound();
  await ensureRewardsSchema(c.env.DB);
  const row = await c.env.DB.prepare("SELECT image FROM cards WHERE id = ? AND kind = 'poster' AND hidden = 0 AND expires_at > ?").bind(c.req.param("id"), nowS()).first<{ image: string }>();
  return dataImage(row?.image) ?? c.notFound();
});

const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (ch) => ch.charCodeAt(0));
const BOTS = /bot|crawl|spider|preview|slurp|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|curl|wget|python|httpclient|headless|go-http|java\//i;

/** Is this open one that counts? A browser loading the page's image, not a bot, not the maker's own network. */
export function countsAsOpen(h: { ua: string; dest: string | undefined; sameNet: boolean }): boolean {
  if (h.sameNet) return false;
  if (!h.ua || BOTS.test(h.ua)) return false;
  return h.dest === "image";
}

/** The tiny image on the card's page: an open by someone else. */
cardPages.get("/:id/seen.gif", async (c) => {
  const gif = () => new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  try {
    const r = await liveCard(c.env, c.req.param("id"));
    if (!r || r.hidden) return gif();
    const { ipKey } = await keys(c, "card-viewer");
    if (!countsAsOpen({ ua: c.req.header("User-Agent") ?? "", dest: c.req.header("Sec-Fetch-Dest"), sameNet: ipKey === r.ip_key })) return gif();
    const ins = await c.env.DB.prepare("INSERT OR IGNORE INTO card_views (owner_key, ip_key, day, card_id) VALUES (?, ?, ?, ?)").bind(r.visitor_key, ipKey, utcDay(), r.id).run();
    if ((ins.meta.changes ?? 0) === 1) await c.env.DB.prepare("UPDATE cards SET views = views + 1 WHERE id = ?").bind(r.id).run();
  } catch {
    /* counting never breaks the page */
  }
  return gif();
});

/** Report a card (a plain form on the page): three networks hide it. */
cardPages.post("/:id/report", async (c) => {
  const id = c.req.param("id");
  if (!cardIdSchema.safeParse(id).success) return c.redirect("/", 303);
  await ensureRewardsSchema(c.env.DB);
  const { ipKey } = await keys(c, "card-viewer");
  const r = await c.env.DB.prepare("INSERT OR IGNORE INTO card_reports (card_id, ip_key, created_at) VALUES (?, ?, ?)").bind(id, ipKey, nowS()).run();
  if ((r.meta.changes ?? 0) === 1) {
    await c.env.DB.prepare("UPDATE cards SET report_count = report_count + 1, hidden = CASE WHEN report_count + 1 >= ? THEN 1 ELSE hidden END WHERE id = ?").bind(REWARDS.reportsToHide, id).run();
  }
  return c.redirect(`/r/${id}?reported=1`, 303);
});
