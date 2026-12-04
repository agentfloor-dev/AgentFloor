// Onchain Desk level 2: five more tools, all read-only.
// - Check before you sign (Tobias): a signature request (EIP-712 JSON, a message) or a transaction's data, decoded
//   by code into what it would let someone do, with red flags. Nothing is ever signed or sent.
// - Read the contract (Nadia): the verified contract's functions, sorted into what anyone can do and what only an
//   owner or admin can, then explained in plain words.
// - Linked holders (Ines): top holders that got their first tokens in the same block, or from the same sender.
// - 30 days of price and volume (Viktor): daily candles of the token's biggest pool.
// - Holder snapshot (Ines): up to 500 holders as a CSV, for an airdrop or a record.
import { z } from "zod";
import { visitorIdSchema } from "./api";

const ADDR = /^0x[a-fA-F0-9]{40}$/;
export const CHAIN_KEYS_PLUS = ["ethereum", "base", "arbitrum", "optimism", "polygon", "bsc", "avalanche", "gnosis", "robinhood"] as const;
const chainKey = z.enum(CHAIN_KEYS_PLUS).optional();

export const signCheckSchema = z.object({ visitorId: visitorIdSchema, input: z.string().trim().min(4).max(60_000), to: z.string().trim().regex(ADDR).optional(), chain: chainKey });
export const contractReadSchema = z.object({ visitorId: visitorIdSchema, address: z.string().trim().regex(ADDR), chain: chainKey });
export const tokenToolSchema = z.object({ visitorId: visitorIdSchema, token: z.string().trim().regex(ADDR), chain: z.enum(CHAIN_KEYS_PLUS) });

// ---- check before you sign ------------------------------------------------------------------------------------

export type Level = "danger" | "warn" | "ok" | "info";
export interface SignFinding {
  level: Level;
  text: string;
}
export interface SignCheck {
  kind: "typed" | "calldata" | "message" | "hash";
  /** what it is, in a few words */
  title: string;
  /** what it would let someone do, in one or two plain sentences */
  summary: string;
  fields: [string, string][];
  findings: SignFinding[];
  /** who would get the power (for the server's address checks) */
  spender?: string;
  /** the token or collection it's about */
  token?: string;
  chainId?: number;
  /** a function selector the desk didn't know (the server looks it up) */
  selector?: string;
}

/** Amounts this big mean "everything, forever". */
export const UNLIMITED = 2n ** 200n;

const KNOWN: Record<string, { name: string; args: ("address" | "uint" | "bool")[] }> = {
  "095ea7b3": { name: "approve(address spender, uint256 amount)", args: ["address", "uint"] },
  "39509351": { name: "increaseAllowance(address spender, uint256 added)", args: ["address", "uint"] },
  a22cb465: { name: "setApprovalForAll(address operator, bool approved)", args: ["address", "bool"] },
  a9059cbb: { name: "transfer(address to, uint256 amount)", args: ["address", "uint"] },
  "23b872dd": { name: "transferFrom(address from, address to, uint256 amount)", args: ["address", "address", "uint"] },
  "42842e0e": { name: "safeTransferFrom(address from, address to, uint256 id)", args: ["address", "address", "uint"] },
  d505accf: { name: "permit(address owner, address spender, uint256 value, uint256 deadline, …)", args: ["address", "address", "uint", "uint"] },
  "87517c45": { name: "Permit2 approve(address token, address spender, uint160 amount, uint48 expiration)", args: ["address", "address", "uint", "uint"] },
  f2fde38b: { name: "transferOwnership(address newOwner)", args: ["address"] },
  "715018a6": { name: "renounceOwnership()", args: [] },
  "40c10f19": { name: "mint(address to, uint256 amount)", args: ["address", "uint"] },
  d0e30db0: { name: "deposit()", args: [] },
  "2e1a7d4d": { name: "withdraw(uint256 amount)", args: ["uint"] },
  ac9650d8: { name: "multicall(bytes[] calls)", args: [] },
  "5ae401dc": { name: "multicall(uint256 deadline, bytes[] calls)", args: [] },
  "3593564c": { name: "execute(bytes commands, bytes[] inputs, uint256 deadline) on a swap router", args: [] },
};

export const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/** A raw token amount in plain numbers ("everything" for unlimited ones). */
export function amountText(raw: bigint, decimals: number | null, symbol: string | null): string {
  if (raw >= UNLIMITED) return `unlimited ${symbol ?? "tokens"}`;
  if (decimals == null) return `${raw.toString()} (raw units${symbol ? ` of ${symbol}` : ""})`;
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = (raw % base).toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
  return `${whole.toLocaleString("en-US")}${frac ? `.${frac}` : ""} ${symbol ?? "tokens"}`;
}

const big = (v: unknown): bigint | null => {
  try {
    if (typeof v === "number") return BigInt(Math.trunc(v));
    if (typeof v === "string" && /^(0x[0-9a-fA-F]+|\d+)$/.test(v.trim())) return BigInt(v.trim());
  } catch {
    /* not a number */
  }
  return null;
};

const when = (secs: bigint | null): string => {
  if (secs == null) return "not set";
  if (secs === 0n) return "no expiry";
  if (secs > 4_000_000_000n) return "never (far in the future)";
  return new Date(Number(secs) * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
};

const farOff = (secs: bigint | null, nowS: number) => secs == null || secs === 0n || Number(secs) - nowS > 60 * 86400;

type Meta = Record<string, { symbol: string | null; decimals: number | null }>;

/** What the text is: a typed-data JSON, a transaction's data, a hash or a plain message. */
export function signKind(input: string): SignCheck["kind"] {
  const t = input.trim();
  if (t.startsWith("{")) return "typed";
  if (/^0x[0-9a-fA-F]{64}$/.test(t)) return "hash";
  if (/^0x[0-9a-fA-F]{8,}$/.test(t) && (t.length - 2) % 2 === 0 && (t.length - 10) % 64 === 0) return "calldata";
  return "message";
}

/** The tokens a request mentions (to look up their symbols and decimals). */
export function signTokens(input: string, to?: string): string[] {
  const out = new Set<string>();
  const k = signKind(input);
  if (k === "calldata" && to) out.add(to.toLowerCase());
  if (k === "typed") {
    try {
      const d = JSON.parse(input) as { domain?: { verifyingContract?: string }; message?: Record<string, unknown> };
      const walk = (v: unknown, key = "") => {
        if (typeof v === "string" && ADDR.test(v) && /token|verifyingContract/i.test(key)) out.add(v.toLowerCase());
        else if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) walk(vv, kk);
      };
      walk(d.domain?.verifyingContract, "verifyingContract");
      walk(d.message);
    } catch {
      /* not JSON */
    }
  }
  return [...out].slice(0, 6);
}

/** Decode a signature request or transaction data into plain words and red flags. `meta`: token symbols and decimals. */
export function decodeSign(input: string, opts: { to?: string; meta?: Meta; nowS?: number } = {}): SignCheck {
  const nowS = opts.nowS ?? Math.floor(Date.now() / 1000);
  const meta = opts.meta ?? {};
  const m = (a?: string) => (a ? meta[a.toLowerCase()] ?? { symbol: null, decimals: null } : { symbol: null, decimals: null });
  const t = input.trim();
  const kind = signKind(t);

  if (kind === "hash") {
    return {
      kind,
      title: "A blind signature (a raw hash)",
      summary: "You'd be signing a 32-byte hash without seeing what it stands for. It could be anything, including a transaction that moves your funds.",
      fields: [["Hash", short(t)]],
      findings: [{ level: "danger", text: "Never sign a raw hash for a website. Legitimate apps show you readable text or a structured request." }],
    };
  }

  if (kind === "message") {
    const login = /sign[ -]?in|log ?in|nonce|issued at|wants you to sign in/i.test(t);
    const findings: SignFinding[] = login
      ? [{ level: "ok", text: "This reads like a sign-in message. Signing it proves you own the wallet and moves nothing." }, { level: "info", text: "Check that the website named in the message is the one you're on." }]
      : [{ level: "info", text: "A plain text message moves nothing by itself. Read it all: it should say exactly what you're agreeing to." }];
    if (/seed|private key|recovery phrase|mnemonic/i.test(t)) findings.unshift({ level: "danger", text: "It mentions a seed phrase or private key. Nobody legitimate asks for those. Stop here." });
    return { kind, title: login ? "A sign-in message" : "A text message to sign", summary: login ? "Proves you own this wallet to a website. No tokens can move." : "A message signed with your wallet. On its own it can't move tokens.", fields: [["Message", t.slice(0, 300) + (t.length > 300 ? "…" : "")]], findings };
  }

  if (kind === "calldata") {
    const sel = t.slice(2, 10).toLowerCase();
    const words = (t.slice(10).match(/.{64}/g) ?? []).map((w) => BigInt(`0x${w}`));
    const addr = (i: number) => (words[i] != null ? `0x${words[i].toString(16).padStart(40, "0").slice(-40)}` : "");
    const k = KNOWN[sel];
    const token = opts.to?.toLowerCase();
    const tm = m(token);
    const fields: [string, string][] = [["Function", k?.name ?? `unknown (0x${sel})`]];
    if (token) fields.push(["Sent to (contract)", short(token)]);
    const out = (title: string, summary: string, findings: SignFinding[], extra: Partial<SignCheck> = {}): SignCheck => ({ kind, title, summary, fields, findings, ...extra });
    if (!k) return out("A contract call the desk doesn't know", "The desk couldn't decode this function. Check what the website says it does, and only go on if you trust it.", [{ level: "warn", text: "Unknown function: the desk can't tell what it does." }], { selector: sel });
    if (sel === "095ea7b3" || sel === "39509351") {
      const spender = addr(0), amt = words[1] ?? 0n;
      fields.push(["Spender", short(spender)], ["Amount", amountText(amt, tm.decimals, tm.symbol)]);
      const f: SignFinding[] = [];
      if (amt === 0n) f.push({ level: "ok", text: "An amount of 0 takes an approval away (a revoke)." });
      else if (amt >= UNLIMITED) f.push({ level: "danger", text: `Unlimited: ${short(spender)} could take all of this token from your wallet, now and later, until you revoke it.` });
      else f.push({ level: "info", text: "A set amount: the spender can take up to this much." });
      return out(amt === 0n ? "A revoke" : "A token approval", amt === 0n ? `Removes ${short(spender)}'s permission to spend this token.` : `Lets ${short(spender)} spend ${amountText(amt, tm.decimals, tm.symbol)} from your wallet.`, f, { spender, token });
    }
    if (sel === "a22cb465") {
      const op = addr(0), on = (words[1] ?? 0n) !== 0n;
      fields.push(["Operator", short(op)], ["Approved", on ? "yes" : "no"]);
      return out(
        on ? "Approval for a whole collection" : "Removing a collection approval",
        on ? `Lets ${short(op)} move every NFT (or token) you hold in this collection, now and later.` : `Removes ${short(op)}'s access to this collection.`,
        on ? [{ level: "danger", text: "setApprovalForAll covers everything in the collection. Drainers ask for exactly this. Only approve a marketplace you went to yourself." }] : [{ level: "ok", text: "This takes a permission away." }],
        { spender: op, token },
      );
    }
    if (sel === "a9059cbb") {
      fields.push(["To", short(addr(0))], ["Amount", amountText(words[1] ?? 0n, tm.decimals, tm.symbol)]);
      return out("A token transfer", `Sends ${amountText(words[1] ?? 0n, tm.decimals, tm.symbol)} to ${short(addr(0))}.`, [{ level: "info", text: "Check the address character by character: copycat addresses look alike at the start and end." }], { token });
    }
    if (sel === "23b872dd" || sel === "42842e0e") {
      fields.push(["From", short(addr(0))], ["To", short(addr(1))], [sel === "42842e0e" ? "Token id" : "Amount", sel === "42842e0e" ? (words[2] ?? 0n).toString() : amountText(words[2] ?? 0n, tm.decimals, tm.symbol)]);
      return out("A transfer from a wallet", `Moves tokens from ${short(addr(0))} to ${short(addr(1))}.`, [{ level: "warn", text: "If the 'from' wallet is yours and you didn't start this transfer, don't send it." }], { token });
    }
    if (sel === "87517c45") {
      const tok = addr(0), spender = addr(1), amt = words[2] ?? 0n;
      const tm2 = m(tok);
      fields.push(["Token", tm2.symbol ?? short(tok)], ["Spender", short(spender)], ["Amount", amountText(amt, tm2.decimals, tm2.symbol)], ["Expires", when(words[3] ?? null)]);
      return out("A Permit2 approval", `Lets ${short(spender)} spend ${amountText(amt, tm2.decimals, tm2.symbol)} through Permit2 until ${when(words[3] ?? null)}.`, amt >= (2n ** 160n - 1n) / 2n ? [{ level: "danger", text: "Unlimited amount through Permit2." }] : [{ level: "info", text: "A set amount through Permit2." }], { spender, token: tok });
    }
    if (sel === "f2fde38b" || sel === "715018a6") return out(sel === "715018a6" ? "Giving up ownership of a contract" : "Handing a contract to a new owner", sel === "715018a6" ? "Removes the owner of this contract for good." : `Makes ${short(addr(0))} the owner of this contract.`, [{ level: "warn", text: "Only a contract's owner can do this, and it can't be undone." }]);
    if (sel === "40c10f19") return out("Minting new tokens", `Creates ${amountText(words[1] ?? 0n, tm.decimals, tm.symbol)} for ${short(addr(0))}.`, [{ level: "info", text: "Only works if you're allowed to mint on this contract." }], { token });
    if (sel === "d0e30db0" || sel === "2e1a7d4d") return out(sel === "d0e30db0" ? "Wrapping ETH" : "Unwrapping", sel === "d0e30db0" ? "Turns the ETH you send into wrapped ETH." : "Turns wrapped tokens back into the chain's coin.", [{ level: "ok", text: "A routine wrap or unwrap." }]);
    return out("A batch of calls (a swap or a multicall)", "Several actions in one transaction, usually a swap through a router. Your wallet's own preview shows what goes in and out.", [{ level: "info", text: "The desk doesn't open batches. Check that the router is the official one for the app you're using." }]);
  }

  // typed data (EIP-712)
  let d: { domain?: { name?: string; chainId?: unknown; verifyingContract?: string }; primaryType?: string; message?: Record<string, unknown> };
  try {
    d = JSON.parse(t);
  } catch {
    return { kind: "typed", title: "Not readable JSON", summary: "This looks like a signature request but isn't complete JSON. Paste the whole request.", fields: [], findings: [{ level: "warn", text: "Couldn't read it." }] };
  }
  const msg = d.message ?? {};
  const chainId = Number(big(d.domain?.chainId) ?? 0) || undefined;
  const pt = d.primaryType ?? "";
  const fields: [string, string][] = [["Type", pt || "unknown"], ["App", d.domain?.name ?? "not named"]];
  if (d.domain?.verifyingContract) fields.push(["Contract", short(d.domain.verifyingContract)]);
  const out = (title: string, summary: string, findings: SignFinding[], extra: Partial<SignCheck> = {}): SignCheck => ({ kind: "typed", title, summary, fields, findings, chainId, ...extra });

  if (pt === "Permit") {
    const token = d.domain?.verifyingContract?.toLowerCase();
    const tm = m(token);
    const spender = String(msg.spender ?? ""), value = big(msg.value) ?? 0n, deadline = big(msg.deadline);
    fields.push(["Token", tm.symbol ?? (token ? short(token) : "?")], ["Spender", short(spender)], ["Amount", amountText(value, tm.decimals, tm.symbol)], ["Valid until", when(deadline)]);
    const f: SignFinding[] = [{ level: "warn", text: "A permit costs no gas to sign, but it works like an approval: whoever holds the signature can use it." }];
    if (value >= UNLIMITED) f.unshift({ level: "danger", text: `Unlimited permit: ${short(spender)} could take all of this token.` });
    if (farOff(deadline, nowS)) f.push({ level: "warn", text: "It stays valid for a long time (or forever)." });
    return out("A token permit (a gasless approval)", `Lets ${short(spender)} spend ${amountText(value, tm.decimals, tm.symbol)} from your wallet, until ${when(deadline)}.`, f, { spender, token });
  }
  if (pt === "PermitSingle" || pt === "PermitBatch") {
    const list = (pt === "PermitSingle" ? [msg.details] : ((msg.details as unknown[]) ?? [])) as { token?: string; amount?: unknown; expiration?: unknown }[];
    const spender = String(msg.spender ?? "");
    const f: SignFinding[] = [];
    list.slice(0, 6).forEach((x, i) => {
      const tm = m(x?.token);
      const amt = big(x?.amount) ?? 0n;
      fields.push([`Token ${i + 1}`, `${tm.symbol ?? short(x?.token ?? "?")}: ${amt >= (2n ** 160n - 1n) / 2n ? "unlimited" : amountText(amt, tm.decimals, tm.symbol)}, until ${when(big(x?.expiration))}`]);
      if (amt >= (2n ** 160n - 1n) / 2n) f.push({ level: "danger", text: `Unlimited ${tm.symbol ?? "token"} through Permit2.` });
      if (farOff(big(x?.expiration), nowS)) f.push({ level: "warn", text: `The ${tm.symbol ?? "token"} permission lasts a long time.` });
    });
    fields.push(["Spender", short(spender)]);
    if (list.length > 1) f.unshift({ level: "danger", text: `${list.length} tokens at once. Batch permits are a favourite of drainers.` });
    return out(`A Permit2 approval for ${list.length} token${list.length === 1 ? "" : "s"}`, `Lets ${short(spender)} spend the tokens below through Permit2, without another prompt.`, f.length ? f : [{ level: "info", text: "Set amounts with an expiry." }], { spender, token: list[0]?.token });
  }
  if (pt === "PermitTransferFrom" || pt === "PermitBatchTransferFrom" || pt === "PermitWitnessTransferFrom") {
    const perm = (Array.isArray(msg.permitted) ? msg.permitted : [msg.permitted]) as { token?: string; amount?: unknown }[];
    const spender = String(msg.spender ?? "");
    perm.slice(0, 6).forEach((x, i) => {
      const tm = m(x?.token);
      fields.push([`Token ${i + 1}`, `${tm.symbol ?? short(x?.token ?? "?")}: ${amountText(big(x?.amount) ?? 0n, tm.decimals, tm.symbol)}`]);
    });
    fields.push(["Spender", short(spender)], ["Valid until", when(big(msg.deadline))]);
    return out("A one-time Permit2 transfer", `Lets ${short(spender)} take the tokens below from your wallet once.`, [{ level: "warn", text: "This moves tokens as soon as the spender uses it. Only sign it for a swap or payment you started yourself." }], { spender, token: perm[0]?.token });
  }
  if (pt === "OrderComponents" || pt === "Order") {
    const offerer = String(msg.offerer ?? "").toLowerCase();
    const offer = (msg.offer as { token?: string; identifierOrCriteria?: unknown; startAmount?: unknown }[]) ?? [];
    const cons = (msg.consideration as { token?: string; startAmount?: unknown; recipient?: string; itemType?: unknown }[]) ?? [];
    const toYou = cons.filter((c) => String(c.recipient ?? "").toLowerCase() === offerer);
    const toYouAmt = toYou.reduce((s, c) => s + (big(c.startAmount) ?? 0n), 0n);
    fields.push(["You give", `${offer.length} item${offer.length === 1 ? "" : "s"}${offer[0]?.token ? ` (${short(offer[0].token)}…)` : ""}`], ["You get", toYou.length ? `${toYou.length} payment${toYou.length === 1 ? "" : "s"} back to you` : "nothing back to you"], ["Valid until", when(big(msg.endTime))]);
    const f: SignFinding[] = [];
    if (!toYou.length || toYouAmt === 0n) f.push({ level: "danger", text: "You'd be listing these for nothing: no payment comes back to you. This is how NFT drainers work." });
    else f.push({ level: "info", text: "A listing: check the price in your marketplace before signing." });
    if (farOff(big(msg.endTime), nowS)) f.push({ level: "warn", text: "The listing stays valid for a long time." });
    return out("A marketplace listing (Seaport)", toYou.length ? "Lists your items for sale; the buyer's payment goes to you." : "Gives your items away: nothing comes back to you.", f);
  }
  // anything else: show its fields
  const flat: [string, string][] = [];
  const walk = (v: unknown, k: string) => {
    if (flat.length >= 10) return;
    if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) walk(vv, k ? `${k}.${kk}` : kk);
    else flat.push([k, typeof v === "string" && ADDR.test(v) ? short(v) : String(v).slice(0, 80)]);
  };
  walk(msg, "");
  fields.push(...flat);
  return out(`A "${pt || "typed"}" request`, "A structured request the desk doesn't have a rule for. Its fields are below: make sure you know why the app needs each one.", [{ level: "warn", text: "Not a type the desk recognises. Only sign it on an app you trust and went to yourself." }]);
}

/** The worst level in a check (for its badge). */
export const worstLevel = (f: SignFinding[]): Level => (f.some((x) => x.level === "danger") ? "danger" : f.some((x) => x.level === "warn") ? "warn" : f.some((x) => x.level === "ok") ? "ok" : "info");

// ---- read the contract ------------------------------------------------------------------------------------------

export interface ContractFn {
  name: string;
  signature: string;
  /** read: view/pure; write: anyone can call; admin: an owner or role check, or an admin-type name */
  kind: "read" | "write" | "admin";
  payable: boolean;
  /** the access check found in the source (onlyOwner, onlyRole…) */
  guard?: string;
}
export interface ContractRead {
  address: string;
  chain: string;
  name: string | null;
  verified: boolean;
  /** the implementation behind a proxy, when there is one */
  implementation?: string;
  /** owner() right now: null when the contract has no owner function */
  owner?: string | null;
  /** the owner is the zero address (given up) */
  renounced?: boolean;
  functions: ContractFn[];
  /** Nadia's explanation (Markdown) */
  explanation: string;
  source: "sourcify" | "blockscout" | null;
  readAt: string;
}

const ADMIN_WORDS = /^(set|update|change|configure|mint|pause|unpause|blacklist|whitelist|exclude|include|withdraw|rescue|sweep|recover|upgrade|transferOwnership|renounceOwnership|grantRole|revokeRole|enable|disable|lock|unlock|airdrop|launch|open|close|toggle)/i;
const GUARDS = /\b(onlyOwner|onlyRole\([^)]*\)|onlyAdmin|onlyOperator|onlyMinter|onlyGovernance|onlyAuthorized|auth|requiresAuth|ownerOnly|isOwner)\b/;

/** Sort an ABI's functions: reads, writes anyone can call, and admin powers (from the source's guards, or the name). */
export function sortFunctions(abi: { type?: string; name?: string; inputs?: { type: string; name?: string }[]; stateMutability?: string }[], source = ""): ContractFn[] {
  const out: ContractFn[] = [];
  for (const f of abi) {
    if (f.type !== "function" || !f.name) continue;
    const signature = `${f.name}(${(f.inputs ?? []).map((i) => `${i.type}${i.name ? ` ${i.name}` : ""}`).join(", ")})`;
    const read = f.stateMutability === "view" || f.stateMutability === "pure";
    let guard: string | undefined;
    if (!read && source) {
      const re = new RegExp(`function\\s+${f.name}\\s*\\([^)]*\\)([^{;]*)[{;]`, "g");
      for (const m of source.matchAll(re)) {
        const g = GUARDS.exec(m[1]);
        if (g) {
          guard = g[1];
          break;
        }
      }
    }
    const admin = !read && (!!guard || ADMIN_WORDS.test(f.name));
    out.push({ name: f.name, signature, kind: read ? "read" : admin ? "admin" : "write", payable: f.stateMutability === "payable", ...(guard ? { guard } : {}) });
  }
  const order = { admin: 0, write: 1, read: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
}

// ---- linked holders -------------------------------------------------------------------------------------------

export interface LinkedHolder {
  address: string;
  /** percent of supply */
  share: number;
  contract: boolean;
  label?: string | null;
  /** the first time this wallet got the token, as far as the explorer's first page shows */
  firstIn?: { block: number; from: string; at: string } | null;
}
export interface LinkedGroup {
  why: "same block" | "same sender";
  key: string;
  holders: string[];
  /** percent of supply, together */
  share: number;
}
export interface LinkedRes {
  chain: string;
  token: string;
  symbol: string | null;
  holders: LinkedHolder[];
  groups: LinkedGroup[];
  readAt: string;
}

/** Wallets (not contracts) that got their first tokens in the same block, or from the same non-pool sender. */
export function linkedGroups(holders: LinkedHolder[], pools: string[] = []): LinkedGroup[] {
  const skip = new Set(pools.map((p) => p.toLowerCase()));
  const wallets = holders.filter((h) => !h.contract && h.firstIn);
  const groups: LinkedGroup[] = [];
  const by = (key: (h: LinkedHolder) => string | null, why: LinkedGroup["why"]) => {
    const m = new Map<string, LinkedHolder[]>();
    for (const h of wallets) {
      const k = key(h);
      if (k) m.set(k, [...(m.get(k) ?? []), h]);
    }
    for (const [k, list] of m) if (list.length >= 2) groups.push({ why, key: k, holders: list.map((h) => h.address), share: Math.round(list.reduce((s, h) => s + h.share, 0) * 100) / 100 });
  };
  by((h) => String(h.firstIn!.block), "same block");
  by((h) => {
    const f = h.firstIn!.from.toLowerCase();
    return skip.has(f) || /^0x0{40}$/.test(f) ? null : f;
  }, "same sender");
  return groups.sort((a, b) => b.share - a.share);
}

// ---- 30 days of price and volume ----------------------------------------------------------------------------

/** GeckoTerminal's ids for the chains the desk reads. */
export const GT_NETWORK: Record<(typeof CHAIN_KEYS_PLUS)[number], string> = { ethereum: "eth", base: "base", arbitrum: "arbitrum", optimism: "optimism", polygon: "polygon_pos", bsc: "bsc", avalanche: "avax", gnosis: "xdai", robinhood: "robinhood" };

export interface ChartRes {
  chain: string;
  token: string;
  pool: { name: string; address: string; dex: string | null; url: string };
  /** daily candles, oldest first: [unix seconds, open, high, low, close, volume in USD] */
  candles: [number, number, number, number, number, number][];
  readAt: string;
}

// ---- holder snapshot ----------------------------------------------------------------------------------------

export interface SnapshotRes {
  chain: string;
  token: string;
  symbol: string | null;
  decimals: number;
  holders: { address: string; balance: string; share: number; contract: boolean; label: string | null }[];
  /** true when there were more holders than the snapshot could read */
  partial: boolean;
  readAt: string;
}

/** The chains whose public explorer the desk can page through (holders and transfers). */
export const EXPLORER_CHAINS: (typeof CHAIN_KEYS_PLUS)[number][] = ["ethereum", "robinhood"];

export const CHAIN_NAMES_PLUS: Record<(typeof CHAIN_KEYS_PLUS)[number], string> = { ethereum: "Ethereum", base: "Base", arbitrum: "Arbitrum", optimism: "Optimism", polygon: "Polygon", bsc: "BNB Chain", avalanche: "Avalanche", gnosis: "Gnosis", robinhood: "Robinhood Chain" };

type GtPools = { data?: { attributes?: { address?: string; name?: string; reserve_in_usd?: string }; relationships?: { dex?: { data?: { id?: string } } } }[] };
type GtOhlcv = { data?: { attributes?: { ohlcv_list?: number[][] } } };

/**
 * The 30-day chart from GeckoTerminal: the token's biggest pool, then its daily candles. Run in the visitor's browser
 * first (GeckoTerminal limits the shared addresses servers ask from), with the server as the fallback; `get` returns
 * the parsed JSON or null.
 */
export async function chartFromGecko(get: (url: string) => Promise<unknown>, chainKey: (typeof CHAIN_KEYS_PLUS)[number], token: string): Promise<ChartRes | { error: string; code: "invalid" | "upstream" }> {
  const net = GT_NETWORK[chainKey];
  const t = token.toLowerCase();
  const pools = (await get(`https://api.geckoterminal.com/api/v2/networks/${net}/tokens/${t}/pools?page=1`)) as GtPools | null;
  if (!pools) return { error: "GeckoTerminal didn't answer just now. Try again in a minute.", code: "upstream" };
  const best = [...(pools.data ?? [])].sort((x, y) => Number(y.attributes?.reserve_in_usd ?? 0) - Number(x.attributes?.reserve_in_usd ?? 0))[0];
  const pool = best?.attributes?.address;
  if (!pool) return { error: "No trading pool found for that token on GeckoTerminal.", code: "invalid" };
  const o = (await get(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/day?limit=30&currency=usd&token=${t}`)) as GtOhlcv | null;
  const list = (o?.data?.attributes?.ohlcv_list ?? []).filter((r) => r.length >= 6).map((r) => r.slice(0, 6) as ChartRes["candles"][number]);
  if (!list.length) return { error: "GeckoTerminal has no daily candles for that pool yet.", code: "upstream" };
  return {
    chain: CHAIN_NAMES_PLUS[chainKey],
    token: t,
    pool: { name: best.attributes?.name ?? short(pool), address: pool, dex: best.relationships?.dex?.data?.id ?? null, url: `https://www.geckoterminal.com/${net}/pools/${pool}` },
    candles: list.sort((x, y) => x[0] - y[0]),
    readAt: new Date().toISOString(),
  };
}
