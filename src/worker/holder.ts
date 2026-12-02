// $AGFL holder verification and perks. A visitor signs a plain message with their wallet (no
// transaction, no approval); we recover the address, read its $AGFL balance now and about 24 hours
// ago, and link the lower of the two to this browser as a tier. Perks are inside the office only.
import { Hono } from "hono";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import type { ApiError } from "../shared/api";
import { BURN_DEFAULTS, HOLDER_HOLD_HOURS, HOLDER_RECHECK_HOURS, HOLDER_VALID_HOURS, PARTNERS, partnerById, partnerMinimum, holderBurnSchema, holderNonceSchema, holderVerifySchema, holderVoteSchema, streakLevel, type BurnClaimRes, type HolderStatus, type HolderTier, type Poll, type StreakLevel } from "../shared/holder";
import { balanceAt, blockHoursAgo, burnReceipt, tokenMeta } from "./chain";
import { num, type Env } from "./env";
import { keys, parse, secret } from "./http";
import { addBonus, consume, utcDay } from "./quota";
import { hmac, randomId, sha256Hex } from "./token";

const NONCE_TTL = 10 * 60;
/** A verification keeps its perks this long without a fresh chain check (then it must re-check). */
const VALID_FOR = HOLDER_VALID_HOURS * 3600;
/** One wallet unlocks a person's browsers (phone, laptop, the wallet app's own browser…), not an office. */
const MAX_BROWSERS_PER_WALLET = 5;
const PASS_TTL = 12 * 3600;
const nowS = () => Math.floor(Date.now() / 1000);

const holdHours = (env: Env) => num(env.HOLDER_HOLD_HOURS, HOLDER_HOLD_HOURS);
const mins = (env: Env) => ({ holder: num(env.HOLDER_MIN, 100_000), supporter: num(env.SUPPORTER_MIN, 1_000_000) });

function tierFor(env: Env, balance: bigint, decimals: number): HolderTier {
  const m = mins(env);
  const unit = 10n ** BigInt(decimals);
  if (balance >= BigInt(m.supporter) * unit) return 2;
  if (balance >= BigInt(m.holder) * unit) return 1;
  return 0;
}

const whole = (v: bigint, decimals: number) => (v / 10n ** BigInt(decimals)).toString();

/** The exact text the wallet signs. Rebuilt on verify, so nothing else can be slipped in. */
function messageFor(browser: string, nonce: string, exp: number) {
  return [
    "AgentFloor: verify that this wallet holds $AGFL.",
    "",
    "This is free. It is not a transaction and it gives no access to your funds.",
    "",
    `Browser: ${browser}`,
    `Nonce: ${nonce}`,
    `Expires: ${new Date(exp * 1000).toISOString()}`,
  ].join("\n");
}

/** Recover the signing address of an EIP-191 personal message. */
export function recoverAddress(message: string, signature: string): string | null {
  try {
    const msg = new TextEncoder().encode(message);
    const prefix = new TextEncoder().encode(`\x19Ethereum Signed Message:\n${msg.length}`);
    const all = new Uint8Array(prefix.length + msg.length);
    all.set(prefix);
    all.set(msg, prefix.length);
    const hash = keccak_256(all);
    const hex = signature.replace(/^0x/, "");
    const bytes = new Uint8Array(65);
    for (let i = 0; i < 65; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    let v = bytes[64];
    if (v >= 27) v -= 27;
    if (v !== 0 && v !== 1) return null;
    const rec = new Uint8Array(65);
    rec[0] = v;
    rec.set(bytes.slice(0, 64), 1);
    const pub = secp256k1.Signature.fromBytes(rec, "recovered").recoverPublicKey(hash).toBytes(false);
    const addr = keccak_256(pub.slice(1)).slice(-20);
    return `0x${[...addr].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return null;
  }
}

/** The partner column came after the table: add it once per worker (an error means it's already there). */
let partnerColumn = false;
async function ensurePartnerColumn(db: D1Database) {
  if (partnerColumn) return;
  await db.prepare("ALTER TABLE holder_links ADD COLUMN partner TEXT").run().catch(() => {});
  partnerColumn = true;
}

interface LinkRow {
  visitor_key: string;
  address: string;
  tier: number;
  balance: string;
  balance_now: string;
  checked_at: number;
  linked_at: number;
  partner?: string | null;
}

/**
 * A signed, short-lived proof of the tier and the hold-streak level, for the presence room (which has no
 * database) and for every API call (X-Holder-Pass). Format: tier.exp.random.sig[.streak]
 */
export async function makePass(env: Env, tier: HolderTier, streak: StreakLevel = 0): Promise<string> {
  const exp = nowS() + PASS_TTL;
  const r = randomId(8);
  const s = streak ? `.s${streak}` : "";
  return `${tier}.${exp}.${r}.${await hmac(secret(env), `pass:${tier}.${exp}.${r}${s}`)}${streak ? `.${streak}` : ""}`;
}

export async function readPassInfo(env: Env, pass: unknown): Promise<{ tier: HolderTier; streak: StreakLevel }> {
  const none = { tier: 0 as HolderTier, streak: 0 as StreakLevel };
  if (typeof pass !== "string" || pass.length > 200) return none;
  const [t, e, r, sig, st] = pass.split(".");
  const tier = Number(t), exp = Number(e), streak = st === undefined ? 0 : Number(st);
  if (!(tier === 1 || tier === 2) || !(exp > nowS()) || !r || !sig || !(streak >= 0 && streak <= 3 && Number.isInteger(streak))) return none;
  const want = await hmac(secret(env), `pass:${tier}.${exp}.${r}${streak ? `.s${streak}` : ""}`);
  if (want.length !== sig.length) return none;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? { tier: tier as HolderTier, streak: streak as StreakLevel } : none;
}

export async function readPass(env: Env, pass: unknown): Promise<HolderTier> {
  return (await readPassInfo(env, pass)).tier;
}

// ---- hold streak: since when a wallet has kept a holder tier without a break -------------------------
let sinceReady = false;
async function ensureSince(db: D1Database) {
  if (sinceReady) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS holder_since (address TEXT PRIMARY KEY, since INTEGER NOT NULL)").run();
  sinceReady = true;
}
/** Record a fresh check: a tier keeps (or starts) the streak, no tier ends it. */
async function noteStreak(env: Env, address: string, tier: number) {
  await ensureSince(env.DB);
  if (tier > 0) await env.DB.prepare("INSERT OR IGNORE INTO holder_since (address, since) VALUES (?, ?)").bind(address, nowS()).run();
  else await env.DB.prepare("DELETE FROM holder_since WHERE address = ?").bind(address).run();
}
async function streakDays(env: Env, address: string | null | undefined): Promise<number | null> {
  if (!address) return null;
  await ensureSince(env.DB);
  const r = await env.DB.prepare("SELECT since FROM holder_since WHERE address = ?").bind(address).first<{ since: number }>().catch(() => null);
  return r ? Math.floor((nowS() - r.since) / 86400) : null;
}

/** The tier a browser holds right now (0 when not verified or the check is too old). */
export async function holderTier(env: Env, visitorKey: string): Promise<HolderTier> {
  const row = await env.DB.prepare("SELECT tier, checked_at FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<{ tier: number; checked_at: number }>().catch(() => null);
  if (!row || row.checked_at < nowS() - VALID_FOR) return 0;
  return (row.tier === 2 ? 2 : row.tier === 1 ? 1 : 0) as HolderTier;
}

/** The holder tier of the visitor who started a task (by task session id). */
export async function taskHolderTier(env: Env, taskId: string): Promise<HolderTier> {
  const row = await env.DB.prepare("SELECT visitor_key FROM task_sessions WHERE id = ?").bind(taskId).first<{ visitor_key: string }>().catch(() => null);
  return row ? holderTier(env, row.visitor_key) : 0;
}

/** Balance now and HOLDER_HOLD_HOURS ago; the tier uses the lower one. */
async function readHolding(env: Env, token: string, address: string) {
  const meta = await tokenMeta(env, token);
  if (!meta) throw new Error("token unreadable");
  const hours = holdHours(env);
  const past = hours > 0 ? await blockHoursAgo(env, hours) : "latest";
  const [now, then] = await Promise.all([balanceAt(env, token, address, "latest"), balanceAt(env, token, address, past)]);
  if (now === null || then === null) throw new Error("balance unreadable");
  const held = now < then ? now : then;
  const own = tierFor(env, held, meta.decimals);
  // partner tokens, read the same way (now and the hold window ago); a failed read never costs a tier
  let partner: string | null = null;
  let tier = own;
  for (const p of PARTNERS) {
    try {
      const pm = await tokenMeta(env, p.address);
      if (!pm || pm.totalSupply <= 0n) continue;
      const [pn, pt] = await Promise.all([balanceAt(env, p.address, address, "latest"), balanceAt(env, p.address, address, past)]);
      if (pn === null || pt === null) continue;
      const ph = pn < pt ? pn : pt;
      if (ph / 10n ** BigInt(pm.decimals) >= partnerMinimum(pm.totalSupply, p.minBps, pm.decimals)) {
        partner = p.id;
        if (p.tier > tier) tier = p.tier;
        break;
      }
    } catch (err) {
      console.error(`[holder] partner ${p.id} read failed:`, (err as Error).message);
    }
  }
  return { now, held, tier, partner, decimals: meta.decimals };
}

function partnerView(id: string | null | undefined): HolderStatus["partner"] {
  const p = partnerById(id);
  return p ? { id: p.id, name: p.name, symbol: p.symbol, url: p.url } : null;
}

async function status(env: Env, row: LinkRow | null): Promise<HolderStatus> {
  const live = !!env.AGFL_ADDRESS?.trim();
  const fresh = !!row && row.checked_at >= nowS() - VALID_FOR;
  const tier = (fresh ? row!.tier : 0) as HolderTier;
  const days = tier > 0 ? await streakDays(env, row?.address) : null;
  const level = streakLevel(days);
  return {
    tier,
    address: row?.address ?? null,
    balance: row?.balance ?? null,
    balanceNow: row?.balance_now ?? null,
    holdHours: holdHours(env),
    mins: mins(env),
    checkedAt: row ? row.checked_at * 1000 : null,
    pass: tier > 0 ? await makePass(env, tier, level) : null,
    live,
    partner: fresh ? partnerView(row?.partner) : null,
    streakDays: days,
    streakLevel: level,
    burn: burnPack(env),
  };
}

/** Link a wallet's tier to a browser; the oldest browsers beyond MAX_BROWSERS_PER_WALLET drop off. */
async function linkBrowser(env: Env, visitorKey: string, address: string, h: Awaited<ReturnType<typeof readHolding>>) {
  await ensurePartnerColumn(env.DB);
  const t = nowS();
  const others = await env.DB.prepare("SELECT visitor_key FROM holder_links WHERE address = ? AND visitor_key != ? ORDER BY linked_at ASC").bind(address, visitorKey).all<{ visitor_key: string }>();
  const extra = (others.results ?? []).slice(0, Math.max(0, (others.results?.length ?? 0) - (MAX_BROWSERS_PER_WALLET - 1)));
  await env.DB.batch([
    ...extra.map((o) => env.DB.prepare("DELETE FROM holder_links WHERE visitor_key = ?").bind(o.visitor_key)),
    env.DB.prepare(
      "INSERT INTO holder_links (visitor_key, address, tier, balance, balance_now, checked_at, linked_at, partner) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(visitor_key) DO UPDATE SET address = excluded.address, tier = excluded.tier, balance = excluded.balance, balance_now = excluded.balance_now, checked_at = excluded.checked_at, linked_at = excluded.linked_at, partner = excluded.partner",
    ).bind(visitorKey, address, h.tier, whole(h.held, h.decimals), whole(h.now, h.decimals), t, t, h.partner),
  ]);
  await noteStreak(env, address, h.tier);
}

/** The wallet linked to the signed-in account (X-Account), if there is one. */
async function accountWallet(env: Env, token: string | undefined): Promise<string | null> {
  if (!token || !/^[0-9a-f]{48}$/.test(token)) return null;
  const hash = await sha256Hex(`${secret(env)}:session:${token}`);
  const r = await env.DB.prepare("SELECT a.address FROM account_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND s.expires_at > ?")
    .bind(hash, nowS())
    .first<{ address: string | null }>()
    .catch(() => null);
  return r?.address ?? null;
}

export const holderRoutes = new Hono<{ Bindings: Env }>();

// 1. a message to sign (bound to this browser, valid 10 minutes)
holderRoutes.post("/nonce", async (c) => {
  const body = await parse(c, holderNonceSchema);
  if (body instanceof Response) return body;
  if (!c.env.AGFL_ADDRESS?.trim()) return c.json<ApiError>({ error: "Holder verification opens once $AGFL is live.", code: "invalid" }, 503);
  const { visitorKey } = await keys(c, body.visitorId);
  const exp = nowS() + NONCE_TTL;
  const r = randomId(8);
  const nonce = `${r}.${exp}.${(await hmac(secret(c.env), `nonce:${visitorKey}:${r}.${exp}`)).slice(0, 24)}`;
  return c.json({ message: messageFor(visitorKey.slice(2, 10), nonce, exp) });
});

// 2. the signed message: recover the wallet, read its balance, link the tier to this browser
holderRoutes.post("/verify", async (c) => {
  const body = await parse(c, holderVerifySchema);
  if (body instanceof Response) return body;
  const token = c.env.AGFL_ADDRESS?.trim();
  if (!token) return c.json<ApiError>({ error: "Holder verification opens once $AGFL is live.", code: "invalid" }, 503);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  // the message must be exactly ours, for this browser, unexpired
  const m = /^Nonce: ([0-9a-f]+)\.(\d+)\.([A-Za-z0-9_-]{24})$/m.exec(body.message);
  if (!m) return c.json<ApiError>({ error: "That isn't the AgentFloor message. Please try again.", code: "invalid" }, 400);
  const [, r, expStr, sig] = m;
  const exp = Number(expStr);
  const want = (await hmac(secret(c.env), `nonce:${visitorKey}:${r}.${exp}`)).slice(0, 24);
  if (want !== sig) return c.json<ApiError>({ error: "That message was made for another browser. Please try again.", code: "invalid" }, 400);
  if (body.message !== messageFor(visitorKey.slice(2, 10), `${r}.${exp}.${sig}`, exp)) return c.json<ApiError>({ error: "The message was changed. Please sign it as it is.", code: "invalid" }, 400);
  if (exp < nowS()) return c.json<ApiError>({ error: "The message expired. Please sign again.", code: "invalid" }, 400);
  if (!(await consume(c.env, "verify", visitorKey, ipKey))) return c.json<ApiError>({ error: "Too many checks today. Try again tomorrow.", code: "quota" }, 429);

  const address = recoverAddress(body.message, body.signature);
  if (!address) return c.json<ApiError>({ error: "The signature couldn't be read. Please try again.", code: "invalid" }, 400);
  let h: Awaited<ReturnType<typeof readHolding>>;
  try {
    h = await readHolding(c.env, token, address);
  } catch (err) {
    console.error("[holder] balance read failed:", (err as Error).message);
    return c.json<ApiError>({ error: "We couldn't read the chain right now. Please try again in a minute.", code: "upstream" }, 502);
  }
  await linkBrowser(c.env, visitorKey, address, h);
  const row = await c.env.DB.prepare("SELECT * FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<LinkRow>();
  return c.json(await status(c.env, row));
});

// 3. this browser's status; re-checks the chain when the last check is a few hours old
holderRoutes.get("/status", async (c) => {
  const v = c.req.query("v") ?? "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  const { visitorKey } = await keys(c, v);
  let row = await c.env.DB.prepare("SELECT * FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<LinkRow>();
  const token = c.env.AGFL_ADDRESS?.trim();
  // signed in to an account with a linked wallet: this browser gets that wallet's tier, no signature needed
  // (the wallet signed once when it was linked to the account)
  const linked = !row && token ? await accountWallet(c.env, c.req.header("X-Account")) : null;
  if (linked && token) {
    try {
      await linkBrowser(c.env, visitorKey, linked, await readHolding(c.env, token, linked));
      row = await c.env.DB.prepare("SELECT * FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<LinkRow>();
    } catch (err) {
      console.error("[holder] account wallet read failed:", (err as Error).message);
    }
  }
  const maturing = row && row.balance !== row.balance_now;
  if (row && token && row.checked_at < nowS() - (maturing ? 1800 : HOLDER_RECHECK_HOURS * 3600)) {
    try {
      const h = await readHolding(c.env, token, row.address);
      await ensurePartnerColumn(c.env.DB);
      await c.env.DB.prepare("UPDATE holder_links SET tier = ?, balance = ?, balance_now = ?, checked_at = ?, partner = ? WHERE visitor_key = ?").bind(h.tier, whole(h.held, h.decimals), whole(h.now, h.decimals), nowS(), h.partner, visitorKey).run();
      await noteStreak(c.env, row.address, h.tier);
      row = { ...row, tier: h.tier, balance: whole(h.held, h.decimals), balance_now: whole(h.now, h.decimals), checked_at: nowS(), partner: h.partner };
    } catch (err) {
      console.error("[holder] re-check failed:", (err as Error).message); // keep the last result until it runs out
    }
  }
  return c.json(await status(c.env, row ?? null));
});

// ---- burn for more: $AGFL burned from the verified wallet buys extra tasks for today ----------------

const burnPack = (env: Env) => ({ packAgfl: num(env.BURN_PACK_AGFL, BURN_DEFAULTS.packAgfl), packTasks: num(env.BURN_PACK_TASKS, BURN_DEFAULTS.packTasks), maxPacks: BURN_DEFAULTS.maxPacks });

let burnReady = false;
async function ensureBurnClaims(db: D1Database) {
  if (burnReady) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS burn_claims (tx TEXT PRIMARY KEY, visitor_key TEXT NOT NULL, address TEXT NOT NULL, packs INTEGER NOT NULL, burned TEXT NOT NULL, day TEXT NOT NULL, claimed_at INTEGER NOT NULL)").run();
  burnReady = true;
}

/**
 * The visitor burned $AGFL themselves, from their own wallet, to the burn address, and pastes the
 * transaction. We never ask anyone to sign a transaction: we only read it from the chain. It must come
 * from the wallet verified in this browser, be recent, and be claimed once.
 */
holderRoutes.post("/burn", async (c) => {
  const body = await parse(c, holderBurnSchema);
  if (body instanceof Response) return body;
  const token = c.env.AGFL_ADDRESS?.trim();
  if (!token) return c.json<ApiError>({ error: "$AGFL isn't live yet.", code: "invalid" }, 503);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  const link = await c.env.DB.prepare("SELECT address FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<{ address: string }>();
  if (!link) return c.json<ApiError>({ error: "Verify your wallet first (Connect wallet above), then burn from that wallet.", code: "invalid" }, 403);
  if (!(await consume(c.env, "verify", visitorKey, ipKey))) return c.json<ApiError>({ error: "Too many checks today. Try again tomorrow.", code: "quota" }, 429);
  await ensureBurnClaims(c.env.DB);
  const tx = body.tx.toLowerCase();
  const done = await c.env.DB.prepare("SELECT 1 AS x FROM burn_claims WHERE tx = ?").bind(tx).first();
  if (done) return c.json<ApiError>({ error: "That burn was already used.", code: "invalid" }, 409);
  let r: Awaited<ReturnType<typeof burnReceipt>>;
  try {
    r = await burnReceipt(c.env, tx, token);
  } catch (err) {
    console.error("[holder] burn read failed:", (err as Error).message);
    return c.json<ApiError>({ error: "We couldn't read the chain right now. Please try again in a minute.", code: "upstream" }, 502);
  }
  if (!r) return c.json<ApiError>({ error: "That transaction isn't on Robinhood Chain yet. Wait until it's confirmed, then try again.", code: "invalid" }, 404);
  if (!r.success) return c.json<ApiError>({ error: "That transaction failed on the chain, so nothing was burned.", code: "invalid" }, 400);
  if (r.from !== link.address.toLowerCase()) return c.json<ApiError>({ error: "That burn came from another wallet. Burn from the wallet you verified here.", code: "invalid" }, 403);
  if (r.time && r.time < nowS() - BURN_DEFAULTS.maxAgeHours * 3600) return c.json<ApiError>({ error: `That burn is older than ${BURN_DEFAULTS.maxAgeHours} hours. Burns count once, soon after they happen.`, code: "invalid" }, 400);
  const meta = await tokenMeta(c.env, token);
  const unit = 10n ** BigInt(meta?.decimals ?? 18);
  const pack = burnPack(c.env);
  const packs = Math.min(pack.maxPacks, Number(r.burned / (BigInt(pack.packAgfl) * unit)));
  if (packs < 1) return c.json<ApiError>({ error: `That transaction burned ${whole(r.burned, meta?.decimals ?? 18)} $AGFL. One pack is ${pack.packAgfl.toLocaleString("en-US")} $AGFL sent to the burn address.`, code: "invalid" }, 400);
  const day = utcDay();
  const ins = await c.env.DB.prepare("INSERT OR IGNORE INTO burn_claims (tx, visitor_key, address, packs, burned, day, claimed_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(tx, visitorKey, link.address, packs, whole(r.burned, meta?.decimals ?? 18), day, nowS())
    .run();
  if ((ins.meta.changes ?? 0) !== 1) return c.json<ApiError>({ error: "That burn was already used.", code: "invalid" }, 409);
  await addBonus(c.env, visitorKey, "task", packs * pack.packTasks, day);
  return c.json<BurnClaimRes>({ packs, tasks: packs * pack.packTasks, burned: whole(r.burned, meta?.decimals ?? 18), day });
});

holderRoutes.post("/unlink", async (c) => {
  const body = await parse(c, holderNonceSchema);
  if (body instanceof Response) return body;
  const { visitorKey } = await keys(c, body.visitorId);
  await c.env.DB.prepare("DELETE FROM holder_links WHERE visitor_key = ?").bind(visitorKey).run();
  return c.json(await status(c.env, null));
});

// ---- votes: one wallet, one vote ----------------------------------------------------------------

async function pollView(env: Env, address: string | null): Promise<Poll | null> {
  const p =
    (await env.DB.prepare("SELECT * FROM polls WHERE closed = 0 AND (closes_at IS NULL OR closes_at > ?) ORDER BY id DESC LIMIT 1").bind(nowS()).first<{ id: number; question: string; options: string; closes_at: number | null; closed: number }>()) ??
    (await env.DB.prepare("SELECT * FROM polls ORDER BY id DESC LIMIT 1").first<{ id: number; question: string; options: string; closes_at: number | null; closed: number }>());
  if (!p) return null;
  const options = JSON.parse(p.options) as string[];
  const counts = options.map(() => 0);
  const rows = await env.DB.prepare("SELECT option, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? GROUP BY option").bind(p.id).all<{ option: number; n: number }>();
  for (const r of rows.results ?? []) if (r.option < counts.length) counts[r.option] = r.n;
  const mine = address ? (await env.DB.prepare("SELECT option FROM poll_votes WHERE poll_id = ? AND address = ?").bind(p.id, address).first<{ option: number }>())?.option ?? null : null;
  const closed = !!p.closed || (p.closes_at !== null && p.closes_at <= nowS());
  return { id: p.id, question: p.question, options, counts, closesAt: p.closes_at ? p.closes_at * 1000 : null, closed, mine };
}

holderRoutes.get("/poll", async (c) => {
  const v = c.req.query("v") ?? "";
  let address: string | null = null;
  if (/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
    const { visitorKey } = await keys(c, v);
    address = (await c.env.DB.prepare("SELECT address FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<{ address: string }>())?.address ?? null;
  }
  return c.json({ poll: await pollView(c.env, address) });
});

holderRoutes.post("/vote", async (c) => {
  const body = await parse(c, holderVoteSchema);
  if (body instanceof Response) return body;
  const { visitorKey } = await keys(c, body.visitorId);
  const tier = await holderTier(c.env, visitorKey);
  const link = await c.env.DB.prepare("SELECT address FROM holder_links WHERE visitor_key = ?").bind(visitorKey).first<{ address: string }>();
  if (!tier || !link) return c.json<ApiError>({ error: "Verify that you hold $AGFL to vote.", code: "invalid" }, 403);
  const poll = await pollView(c.env, link.address);
  if (!poll || poll.id !== body.pollId || poll.closed) return c.json<ApiError>({ error: "This vote is closed.", code: "invalid" }, 409);
  if (body.option >= poll.options.length) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  await c.env.DB.prepare("INSERT INTO poll_votes (poll_id, address, option, voted_at) VALUES (?, ?, ?, ?) ON CONFLICT(poll_id, address) DO UPDATE SET option = excluded.option, voted_at = excluded.voted_at")
    .bind(poll.id, link.address, body.option, nowS())
    .run();
  return c.json({ poll: await pollView(c.env, link.address) });
});

/** Admin: open a vote, or close one. Mounted under /api/admin (bearer ADMIN_TOKEN). */
export function pollAdmin(admin: Hono<{ Bindings: Env }>) {
  admin.post("/polls", async (c) => {
    const b = (await c.req.json().catch(() => null)) as { question?: unknown; options?: unknown; days?: unknown } | null;
    const question = typeof b?.question === "string" ? b.question.trim().slice(0, 200) : "";
    const options = Array.isArray(b?.options) ? b!.options.filter((o): o is string => typeof o === "string" && !!o.trim()).map((o) => o.trim().slice(0, 80)).slice(0, 10) : [];
    if (!question || options.length < 2) return c.json<ApiError>({ error: "A question and 2-10 options are needed.", code: "invalid" }, 400);
    const days = Number(b?.days);
    const closes = Number.isFinite(days) && days > 0 ? nowS() + Math.round(days * 86400) : null;
    await c.env.DB.prepare("UPDATE polls SET closed = 1 WHERE closed = 0").run();
    const r = await c.env.DB.prepare("INSERT INTO polls (question, options, created_at, closes_at, closed) VALUES (?, ?, ?, ?, 0)").bind(question, JSON.stringify(options), nowS(), closes).run();
    return c.json({ id: r.meta.last_row_id });
  });
  admin.post("/polls/:id/close", async (c) => {
    await c.env.DB.prepare("UPDATE polls SET closed = 1 WHERE id = ?").bind(Number(c.req.param("id"))).run();
    return c.json({ ok: true });
  });
}
