// ERC-8004 agent identities on Robinhood Chain, for the Onchain Desk: an agent id read from the
// identity registry (who owns it, its agent wallet, its registration file), how many ids a wallet
// holds, and, as a labelled outside source, Tokyo Futuro's Bureau page for that id (its public record
// of work on their job board). Read-only, like everything the desk does.
import type { Env } from "./env";
import { decodeString, rhCall } from "./chain";

export const ERC8004_IDENTITY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const BUREAU = "https://agents.tokyofuturo.xyz/api/site/bureau";

const SEL = { ownerOf: "6352211e", tokenURI: "c87b56dd", getAgentWallet: "00339509", balanceOf: "70a08231" };
const uint = (n: number | bigint) => BigInt(n).toString(16).padStart(64, "0");
const addr = (a: string) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const asAddress = (hex: string | null) => (hex && hex.length >= 66 && !/^0x0*$/.test(hex) ? `0x${hex.slice(-40)}` : null);

/** "agent #8811", "agent id 42", "ERC-8004 id 7", "8004 agent 12": the ids someone asks about (3 at most). */
export function findAgentIds(text: string, max = 3): number[] {
  const re = /\b(?:erc-?8004\s+(?:agent\s+)?(?:id\s*)?#?|8004\s+agent\s+#?|agent\s+(?:id\s*)?#)\s*(\d{1,9})\b|\bagent\s+id\s+(\d{1,9})\b/gi;
  const ids = new Set<number>();
  for (const m of text.matchAll(re)) {
    const n = Number(m[1] ?? m[2]);
    if (Number.isSafeInteger(n) && n > 0) ids.add(n);
    if (ids.size >= max) break;
  }
  return [...ids];
}

/** The Bureau's public lines for an id: each is a contract read or a labelled read of another service. */
async function bureau(id: number) {
  try {
    // their API can take several seconds: keep each answer for an hour
    const url = `${BUREAU}?id=${id}`;
    const cache = (globalThis as unknown as { caches?: { default: Cache } }).caches?.default;
    let r = (await cache?.match(url).catch(() => undefined)) ?? null;
    if (!r) {
      r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
      if (!r.ok) return null;
      const keep = new Response(r.clone().body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } });
      await cache?.put(url, keep).catch(() => {});
    }
    const d = (await r.json()) as { found?: boolean; registered?: string; ownerHoldsIds?: number; bulkOwner?: boolean; lines?: { text?: string; source?: string }[] };
    if (!d.found) return { found: false };
    return {
      found: true,
      registered: d.registered ?? null,
      ownerHoldsIds: d.ownerHoldsIds ?? null,
      ownerHoldsMany: d.bulkOwner === true,
      lines: (d.lines ?? []).slice(0, 12).map((l) => ({ text: String(l.text ?? "").slice(0, 300), source: String(l.source ?? "").slice(0, 120) })),
      page: `${BUREAU}?id=${id}`,
    };
  } catch {
    return null;
  }
}

/** One agent id, read from the registry, with the Bureau record beside it. */
export async function agentRecord(env: Env, id: number) {
  const [owner, wallet, uri, tokyo] = await Promise.all([
    rhCall(env, ERC8004_IDENTITY, `0x${SEL.ownerOf}${uint(id)}`),
    rhCall(env, ERC8004_IDENTITY, `0x${SEL.getAgentWallet}${uint(id)}`),
    rhCall(env, ERC8004_IDENTITY, `0x${SEL.tokenURI}${uint(id)}`),
    bureau(id),
  ]);
  const exists = !!asAddress(owner);
  const agentURI = uri && uri.length > 2 ? decodeString(uri) : null;
  return {
    kind: "ERC-8004 agent",
    chain: "Robinhood Chain",
    id,
    registry: ERC8004_IDENTITY,
    exists,
    owner: asAddress(owner),
    agentWallet: asAddress(wallet),
    // the registration file can say anything about itself: it is the agent's own word
    registrationFile: agentURI ? (agentURI.startsWith("data:") ? `${agentURI.slice(0, 120)}… (inline)` : agentURI.slice(0, 300)) : null,
    tokyoFuturoBureau: tokyo ? { ...tokyo, note: "Outside source: Tokyo Futuro's public Bureau record (their job board and the reputation registry), read over their public API." } : { note: "Tokyo Futuro's Bureau didn't answer." },
    explorer: `https://robinhoodchain.blockscout.com/token/${ERC8004_IDENTITY}/instance/${id}`,
  };
}

/** How many ERC-8004 agent ids a wallet holds on Robinhood Chain (null when the read failed). */
export async function agentIdsHeld(env: Env, address: string): Promise<number | null> {
  const r = await rhCall(env, ERC8004_IDENTITY, `0x${SEL.balanceOf}${addr(address)}`);
  if (!r || r === "0x") return null;
  try {
    return Number(BigInt(r));
  } catch {
    return null;
  }
}
