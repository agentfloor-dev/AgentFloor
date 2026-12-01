// Felipe's tokenomics you can move: allocation buckets with an unlock at launch, a cliff and linear
// vesting, the unlock schedule month by month, and the sheet and calendar built from it. All maths here,
// in code; no prices, no returns.
import { tablesIn } from "./launch";

export interface Bucket {
  name: string;
  /** share of the total supply, percent */
  pct: number;
  /** share of this bucket unlocked at launch (TGE), percent */
  tgePct: number;
  cliffMonths: number;
  /** months of linear vesting after the cliff (0: the rest unlocks at the end of the cliff) */
  vestMonths: number;
}

export const DEFAULT_BUCKETS: Bucket[] = [
  { name: "Community and rewards", pct: 40, tgePct: 10, cliffMonths: 0, vestMonths: 36 },
  { name: "Liquidity", pct: 15, tgePct: 100, cliffMonths: 0, vestMonths: 0 },
  { name: "Team", pct: 15, tgePct: 0, cliffMonths: 12, vestMonths: 24 },
  { name: "Treasury", pct: 20, tgePct: 5, cliffMonths: 6, vestMonths: 36 },
  { name: "Early supporters", pct: 10, tgePct: 0, cliffMonths: 6, vestMonths: 18 },
];

export const MAX_BUCKETS = 8;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (s: string | undefined) => {
  const m = /-?\d+(?:[.,]\d+)?/.exec((s ?? "").replace(/,(?=\d{3}\b)/g, ""));
  return m ? Number(m[0].replace(",", ".")) : NaN;
};
/** "12 months", "1 year", "6 mo" → months */
const months = (s: string | undefined) => {
  const n = num(s);
  if (!Number.isFinite(n)) return NaN;
  return /year|yr/i.test(s ?? "") ? n * 12 : n;
};

/**
 * Felipe's allocation table, when his section has one: a name column and a share (%) column, and
 * cliff / vesting / at-launch columns when he wrote them. Null when the shares don't add up to ~100%.
 */
export function parseAllocation(md: string): Bucket[] | null {
  for (const t of tablesIn(md)) {
    const col = (re: RegExp) => t.columns.findIndex((c) => re.test(c));
    const name = col(/allocation|bucket|category|group|recipient|holder|item|who|pool/i);
    let share = col(/share|percent|%|allocation\s*\(%\)/i);
    if (share === name) share = t.columns.findIndex((c, i) => i !== name && /%|share|percent/i.test(c));
    if (name < 0 || share < 0) continue;
    const tge = col(/tge|launch|unlocked at|upfront|immediate/i);
    const cliff = col(/cliff/i);
    const vest = col(/vest/i);
    const buckets = t.rows
      .map((r) => {
        const pct = num(r[share]);
        return {
          name: (r[name] ?? "").replace(/[*_`]/g, "").trim().slice(0, 40),
          pct: Number.isFinite(pct) ? pct : NaN,
          tgePct: tge < 0 ? 0 : clamp(num(r[tge]) || 0, 0, 100),
          cliffMonths: cliff < 0 ? 0 : clamp(months(r[cliff]) || 0, 0, 60),
          vestMonths: vest < 0 ? 0 : clamp(months(r[vest]) || 0, 0, 120),
        };
      })
      .filter((b) => b.name && Number.isFinite(b.pct) && b.pct > 0 && !/^total/i.test(b.name))
      .slice(0, MAX_BUCKETS);
    const sum = buckets.reduce((a, b) => a + b.pct, 0);
    if (buckets.length >= 2 && sum >= 90 && sum <= 110) return buckets;
  }
  return null;
}

/** Tokens of a bucket unlocked by the end of month m (m = 0 is launch day). */
export function unlockedAt(b: Bucket, supply: number, m: number): number {
  const total = (supply * b.pct) / 100;
  const atTge = (total * clamp(b.tgePct, 0, 100)) / 100;
  const rest = total - atTge;
  if (m < b.cliffMonths || (m === 0 && b.cliffMonths > 0)) return atTge;
  if (b.vestMonths <= 0) return m >= b.cliffMonths ? total : atTge;
  return atTge + rest * clamp((m - b.cliffMonths) / b.vestMonths, 0, 1);
}

export interface UnlockRow {
  month: number;
  byBucket: number[];
  total: number;
  /** percent of the supply unlocked by then */
  pct: number;
}

export function unlockSchedule(buckets: Bucket[], supply: number, monthsOut = 48): UnlockRow[] {
  const rows: UnlockRow[] = [];
  for (let m = 0; m <= monthsOut; m++) {
    const byBucket = buckets.map((b) => unlockedAt(b, supply, m));
    const total = byBucket.reduce((a, b) => a + b, 0);
    rows.push({ month: m, byBucket, total, pct: supply > 0 ? (total / supply) * 100 : 0 });
  }
  return rows;
}

/** The month everything is unlocked (or null if not within the schedule). */
export function fullyUnlockedMonth(buckets: Bucket[]): number {
  return buckets.reduce((a, b) => Math.max(a, b.cliffMonths + Math.max(0, b.vestMonths)), 0);
}

export const totalPct = (buckets: Bucket[]) => Math.round(buckets.reduce((a, b) => a + b.pct, 0) * 100) / 100;

/** YYYY-MM-DD plus whole months (UTC; the 31st becomes the month's last day). */
export function addMonths(iso: string, n: number): string {
  const [y, mo, d] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

/** Calendar events: the launch, each bucket's cliff ending, and each bucket's last unlock. */
export function unlockEvents(buckets: Bucket[], launch: string, supply: number, symbol = "tokens"): { date: string; title: string; description: string; uid: string }[] {
  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const out = [{ date: launch, title: `Launch: ${buckets.filter((b) => b.tgePct > 0).map((b) => b.name).join(", ") || "no buckets"} unlock at launch`, description: `${fmt(unlockSchedule(buckets, supply, 0)[0].total)} ${symbol} unlocked at launch.`, uid: "launch" }];
  buckets.forEach((b, i) => {
    if (b.cliffMonths > 0) {
      const next = unlockedAt(b, supply, b.cliffMonths) - unlockedAt(b, supply, b.cliffMonths - 1);
      out.push({ date: addMonths(launch, b.cliffMonths), title: `${b.name}: cliff ends`, description: `${b.name} starts unlocking: ${fmt(next)} ${symbol} this month${b.vestMonths > 0 ? `, then monthly for ${b.vestMonths} months` : ""}.`, uid: `cliff-${i}` });
    }
    const end = b.cliffMonths + b.vestMonths;
    if (b.vestMonths > 0 && end > 0) out.push({ date: addMonths(launch, end), title: `${b.name}: fully unlocked`, description: `All ${fmt((supply * b.pct) / 100)} ${symbol} of ${b.name} are unlocked.`, uid: `end-${i}` });
  });
  return out;
}
