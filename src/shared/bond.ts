// How well an employee knows you: a level from the tasks you've done together (from the cost meter's count
// per employee), with a name for each level. It goes up as you keep working with someone; nothing is sent.

export const BOND_LEVELS = [
  { at: 1, name: "Just met" },
  { at: 3, name: "Getting to know you" },
  { at: 6, name: "Knows your style" },
  { at: 10, name: "Trusted" },
  { at: 16, name: "Your right hand" },
  { at: 25, name: "Old friends" },
] as const;

export interface Bond {
  level: number;
  name: string;
  tasks: number;
  /** tasks needed for the next level (null at the top) */
  next: number | null;
  /** 0..1 of the way to the next level */
  progress: number;
}

export function bondOf(tasks: number): Bond {
  const t = Number.isFinite(tasks) && tasks > 0 ? Math.floor(tasks) : 0;
  let i = -1;
  for (let k = 0; k < BOND_LEVELS.length; k++) if (t >= BOND_LEVELS[k].at) i = k;
  if (i < 0) return { level: 0, name: "Not met yet", tasks: t, next: BOND_LEVELS[0].at, progress: 0 };
  const cur = BOND_LEVELS[i], nxt = BOND_LEVELS[i + 1];
  return { level: i + 1, name: cur.name, tasks: t, next: nxt ? nxt.at : null, progress: nxt ? (t - cur.at) / (nxt.at - cur.at) : 1 };
}

/** The employees whose level went up between two counts (for a word when it happens). */
export function levelUps(before: Record<string, number>, after: Record<string, number>): { id: string; bond: Bond }[] {
  const out: { id: string; bond: Bond }[] = [];
  for (const [id, n] of Object.entries(after)) {
    const a = bondOf(n), b = bondOf(before[id] ?? 0);
    if (a.level > b.level && a.level >= 2) out.push({ id, bond: a });
  }
  return out;
}
