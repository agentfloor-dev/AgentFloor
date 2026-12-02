// The watchlist schedule: Viktor takes a compact snapshot of up to three addresses on every run and
// writes what changed since the last one. Read-only facts from the chain, no LLM.
import { watchDiff, type WatchSnap } from "../shared/onchain";
import type { Env } from "./env";
import { inspectAddress } from "./chain";
import { EVM_CHAINS, evmAddress, evmToken, whereIs } from "./multichain";

let ready = false;
export async function ensureWatchSchema(db: D1Database) {
  if (ready) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS watch_snapshots (schedule_id TEXT NOT NULL, address TEXT NOT NULL, data TEXT NOT NULL, taken_at INTEGER NOT NULL, PRIMARY KEY (schedule_id, address))").run();
  ready = true;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A compact snapshot of an address: where it lives and the facts worth watching. `hint` lists chain keys to try first. */
export async function watchSnapshot(env: Env, address: string, hint: string[] = []): Promise<WatchSnap> {
  const a = address.toLowerCase();
  const takenAt = Date.now();
  const places = await whereIs(a, hint);
  if (!places.length) return { address: a, chain: null, kind: "empty", takenAt };
  const contract = places.find((p) => p.code);
  if (contract) {
    const c = contract.chain;
    if (c.key === "robinhood") {
      const t = (await inspectAddress(env, a, env.AGFL_ADDRESS?.trim() || undefined)).token;
      if (!t) return { address: a, chain: c.name, kind: "contract", takenAt };
      return {
        address: a,
        chain: c.name,
        kind: "token",
        symbol: t.symbol ?? null,
        name: t.name ?? null,
        owner: t.owner,
        renounced: t.ownershipRenounced,
        supply: t.totalSupply,
        holders: t.holders ?? null,
        top10: t.topHolders?.length ? round2(t.topHolders.slice(0, 10).reduce((s, h) => s + h.share, 0)) : null,
        liquidityUsd: t.market?.liquidityUsd != null ? Math.round(t.market.liquidityUsd) : null,
        takenAt,
      };
    }
    const t = await evmToken(c, a);
    if (!t) return { address: a, chain: c.name, kind: "contract", takenAt };
    return {
      address: a,
      chain: c.name,
      kind: "token",
      symbol: t.symbol ?? null,
      name: t.name ?? null,
      owner: t.owner,
      renounced: t.ownershipRenounced,
      supply: t.totalSupply,
      holders: t.holders,
      top10: t.topHolders?.length ? round2(t.topHolders.reduce((s, h) => s + h.sharePercent, 0)) : null,
      liquidityUsd: t.pools?.totalLiquidityUsd ?? null,
      ...(t.riskFlags ? { flags: t.riskFlags } : {}),
      takenAt,
    };
  }
  // a wallet can be on many chains: the hinted one (or the last run's chain) first, then the busiest
  const p = places.find((x) => hint.includes(x.chain.key)) ?? [...places].sort((x, y) => y.nonce - x.nonce || (y.balance > x.balance ? 1 : y.balance < x.balance ? -1 : 0))[0];
  const w = await evmAddress(p.chain, a, p);
  if (w.kind !== "wallet") return { address: a, chain: p.chain.name, kind: "contract", takenAt };
  return {
    address: a,
    chain: p.chain.name,
    kind: "wallet",
    native: w.nativeBalance,
    ...(w.openApprovals ? { approvals: w.openApprovals.map((x) => ({ spender: x.spender.toLowerCase(), token: x.token && x.token !== x.tokenAddress ? `${x.token} (${x.tokenAddress.slice(0, 6)}…${x.tokenAddress.slice(-4)})` : x.tokenAddress, unlimited: x.amount === "unlimited" })) } : {}),
    takenAt,
  };
}

/** The last snapshots of a schedule, by address. */
export async function loadSnapshots(db: D1Database, scheduleId: string): Promise<Map<string, WatchSnap>> {
  const rows = await db.prepare("SELECT address, data FROM watch_snapshots WHERE schedule_id = ?").bind(scheduleId).all<{ address: string; data: string }>();
  const out = new Map<string, WatchSnap>();
  for (const r of rows.results ?? []) {
    try {
      out.set(r.address, JSON.parse(r.data) as WatchSnap);
    } catch {
      /* a broken row is a fresh baseline */
    }
  }
  return out;
}

/** Keep these snapshots as the schedule's baseline, and forget addresses no longer on its list. */
export async function saveSnapshots(db: D1Database, scheduleId: string, snaps: WatchSnap[], keep: string[]) {
  const list = keep.map((a) => a.toLowerCase());
  await db.batch([
    ...snaps.map((s) =>
      db
        .prepare("INSERT INTO watch_snapshots (schedule_id, address, data, taken_at) VALUES (?, ?, ?, ?) ON CONFLICT(schedule_id, address) DO UPDATE SET data = excluded.data, taken_at = excluded.taken_at")
        .bind(scheduleId, s.address, JSON.stringify(s), s.takenAt),
    ),
    db.prepare(`DELETE FROM watch_snapshots WHERE schedule_id = ?${list.length ? ` AND address NOT IN (${list.map(() => "?").join(", ")})` : ""}`).bind(scheduleId, ...list),
  ]);
}

const keyOfChain = (name: string | null) => EVM_CHAINS.find((c) => c.name === name)?.key;

/**
 * Check one address against its last snapshot. A read that finds nothing where something was before is
 * treated as a failed read (public RPCs miss calls): the old snapshot stays and the next run checks again.
 */
export async function checkAddress(env: Env, address: string, prev: WatchSnap | null, hint: string[]): Promise<{ snap: WatchSnap; changes: string[]; save: boolean }> {
  const last = keyOfChain(prev?.chain ?? null);
  const snap = await watchSnapshot(env, address, last ? [last, ...hint.filter((h) => h !== last)] : hint);
  if (prev && prev.kind !== "empty" && snap.kind === "empty") {
    return { snap: { ...prev }, changes: ["Couldn't read it this time (a public RPC may not have answered). The last snapshot is kept and checked again next time."], save: false };
  }
  return { snap, changes: watchDiff(prev, snap), save: true };
}
