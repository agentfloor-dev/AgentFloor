// The weekly streak and invites against a real SQLite (node:sqlite behind a small D1-shaped adapter), so the
// upserts, RETURNING and the daily caps run as they do in D1.
import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it } from "vitest";
import { REWARDS } from "../shared/rewards";
import type { Env } from "./env";
import { claimInvite, inviteOf, markStreak, rewardPoints, weekOf } from "./streak";

function fakeD1() {
  const db = new DatabaseSync(":memory:");
  type Arg = string | number | null;
  const stmt = (sql: string, args: Arg[] = []) => ({
    bind: (...a: Arg[]) => stmt(sql, a),
    first: async () => (db.prepare(sql).get(...args) as Record<string, unknown> | undefined) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: ReturnType<typeof stmt>[]) => {
      const out = [];
      for (const s of list) out.push(await s.run());
      return out;
    },
    exec: (sql: string) => db.exec(sql),
  };
}

const D = fakeD1();
const env = { DB: D as unknown as D1Database } as Env;
const at = (day: string) => new Date(`${day}T12:00:00Z`);
const day = (key: string, d: string) => markStreak(env, "task", key, at(d));

beforeAll(() => {
  D.exec("CREATE TABLE usage_daily (key TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (key, day, kind))");
});

describe("the weekly streak, in the database", () => {
  it("counts a week on its third day, once, and pays more the week after", async () => {
    await day("v:a", "2026-12-07"); // Monday
    await day("v:a", "2026-12-07"); // same day again: no new day
    await day("v:a", "2026-12-08");
    expect((await weekOf(env, "v:a", at("2026-12-08").getTime())).days).toBe(2);
    await day("v:a", "2026-12-10");
    await day("v:a", "2026-12-11"); // a fourth day pays nothing more
    const w = await weekOf(env, "v:a", at("2026-12-11").getTime());
    expect(w.days).toBe(4);
    expect(w.row).toMatchObject({ lastWeek: "2026-12-07", weeks: 1 });
    expect((await rewardPoints(env, "2026-12-07", "2026-12-14")).get("v:a")).toBe(REWARDS.weekPoints);

    for (const d of ["2026-12-14", "2026-12-16", "2026-12-18"]) await day("v:a", d);
    expect((await weekOf(env, "v:a", at("2026-12-18").getTime())).row).toMatchObject({ weeks: 2, best: 2 });
    expect((await rewardPoints(env, "2026-12-14", "2026-12-21")).get("v:a")).toBe(REWARDS.weekPoints * 2);
  });

  it("only counts visitors, not accounts or agents", async () => {
    for (const d of ["2026-12-07", "2026-12-08", "2026-12-09"]) await markStreak(env, "task", "mcp:acc1", at(d));
    expect((await weekOf(env, "mcp:acc1", at("2026-12-09").getTime())).days).toBe(0);
  });
});

describe("invites, in the database", () => {
  let code = "";
  it("makes one code per person and keeps it", async () => {
    const a = await inviteOf(env, "v:owner", "ip:home", "2026-12-07");
    expect(a.code).toMatch(/^[a-z0-9]{8}$/);
    expect((await inviteOf(env, "v:owner", "ip:home", "2026-12-07")).code).toBe(a.code);
    code = a.code;
  });

  it("refuses the owner's own network, someone not new, and an unknown code", async () => {
    expect(await claimInvite(env, code, "v:roommate", "ip:home")).toBe(false);
    expect(await claimInvite(env, code, "v:owner", "ip:cafe")).toBe(false);
    D.prepare("INSERT INTO usage_daily (key, day, kind, count) VALUES ('v:old', '2026-12-01', 'task', 1)").run();
    expect(await claimInvite(env, code, "v:old", "ip:old")).toBe(false);
    expect(await claimInvite(env, "zzzzzzzz", "v:new0", "ip:new0")).toBe(false);
  });

  it("keeps a new person once, with a welcome task, and counts it at their first task", async () => {
    expect(await claimInvite(env, code, "v:friend", "ip:friend")).toBe(true);
    expect(await claimInvite(env, code, "v:friend", "ip:friend")).toBe(false);
    const bonus = await D.prepare("SELECT extra FROM bonus_daily WHERE key = 'v:friend' AND kind = 'task'").first();
    expect(bonus?.extra).toBe(REWARDS.refWelcomeTasks);
    // a chat doesn't count it, a task does
    await markStreak(env, "chat", "v:friend", at("2026-12-07"));
    expect((await inviteOf(env, "v:owner", "ip:home", "2026-12-07")).counted).toBe(0);
    await markStreak(env, "task", "v:friend", at("2026-12-07"));
    const inv = await inviteOf(env, "v:owner", "ip:home", "2026-12-07");
    expect(inv).toMatchObject({ joined: 1, counted: 1, today: 1 });
    expect((await rewardPoints(env, "2026-12-07", "2026-12-14")).get("v:owner")).toBe(REWARDS.refPoints);
  });

  it("caps one network's invites a day, and the points a day", async () => {
    // one network: only refPerNetDay a day
    const net = [];
    for (let i = 0; i < REWARDS.refPerNetDay + 1; i++) net.push(await claimInvite(env, code, `v:net${i}`, "ip:shared"));
    expect(net.filter(Boolean).length).toBe(REWARDS.refPerNetDay);
    // points: only refPerDay a day (the friend above already counted one)
    for (let i = 0; i < REWARDS.refPerDay + 2; i++) {
      expect(await claimInvite(env, code, `v:p${i}`, `ip:p${i}`)).toBe(true);
      await markStreak(env, "task", `v:p${i}`, at("2026-12-07"));
    }
    const pts = (await rewardPoints(env, "2026-12-07", "2026-12-14")).get("v:owner");
    expect(pts).toBe(REWARDS.refPoints * REWARDS.refPerDay);
  });
});
