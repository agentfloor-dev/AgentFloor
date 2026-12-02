import { describe, expect, it } from "vitest";
import { runAsHolder } from "./holderctx";
import { currentMode, reserveSpend } from "./quota";
import type { Env } from "./env";

/** a D1 stand-in that only knows today's spend */
function envWith(spend: number): Env {
  const db = {
    prepare: (sql: string) => ({
      bind: (...a: unknown[]) => ({
        first: async () => (/SELECT spend_usd/.test(sql) ? { spend_usd: spend } : /RETURNING spend_usd/.test(sql) ? (spend + Number(a[1]) <= Number(a[2]) || spend < Number(a[2]) ? { spend_usd: spend + Number(a[1]) } : null) : null),
        run: async () => ({}),
      }),
    }),
  };
  return { DB: db, OPENROUTER_API_KEY: "x", DAILY_BUDGET_USD: "5", HOLDER_RESERVE_USD: "2" } as unknown as Env;
}

describe("light mode and holders", () => {
  it("everyone gets the main models under the budget", async () => {
    expect(await currentMode(envWith(3))).toBe("normal");
  });
  it("past the budget, visitors are in light mode but holders are not", async () => {
    expect(await currentMode(envWith(5.5))).toBe("fallback");
    expect(await runAsHolder(1, () => currentMode(envWith(5.5)))).toBe("normal");
  });
  it("holders fall back too once their reserve is used up", async () => {
    expect(await runAsHolder(2, () => currentMode(envWith(7.2)))).toBe("fallback");
  });
  it("only holders may reserve spend past the public budget", async () => {
    expect(await reserveSpend(envWith(5.5), 0.1)).toBe(false);
    expect(await runAsHolder(1, () => reserveSpend(envWith(5.5), 0.1))).toBe(true);
  });
});
