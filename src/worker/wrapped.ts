// /api/wrapped: the office's year, for agentfloor.works/wrapped. The floors, desks and releases are fixed; the rest
// is what's online right now, counted from the office's own tables (pages expire, so these are today's numbers,
// not the year's totals, and the page says so). Kept for ten minutes in each worker.
import { Hono } from "hono";
import { TEAM } from "../shared/team";
import { DESK_COUNT, OFFICE_MOMENTS, RELEASES_2026, WRAPPED, type OfficeYearRes } from "../shared/wrapped";
import type { Env } from "./env";

export const wrappedRoutes = new Hono<{ Bindings: Env }>();

let cached: { at: number; res: OfficeYearRes } | null = null;
const TTL = 10 * 60_000;

wrappedRoutes.get("/", async (c) => {
  if (cached && Date.now() - cached.at < TTL) return c.json(cached.res, 200, { "Cache-Control": "public, max-age=300" });
  const now = Math.floor(Date.now() / 1000);
  const db = c.env.DB;
  const one = async (sql: string, ...bind: unknown[]): Promise<number> => {
    try {
      const r = await db.prepare(sql).bind(...bind).first<{ n: number }>();
      return r?.n ?? 0;
    } catch {
      return 0; // a table that isn't there yet counts as none
    }
  };
  const kinds = await db
    .prepare("SELECT kind, COUNT(*) AS n FROM pages WHERE hidden = 0 AND expires_at > ? GROUP BY kind")
    .bind(now)
    .all<{ kind: string; n: number }>()
    .then((r) => r.results ?? [])
    .catch(() => []);
  const k = (name: string) => kinds.find((x) => x.kind === name)?.n ?? 0;
  const [agents, helpDesks, recipes, jobs, contest, nicknames, cards, santa, issues] = await Promise.all([
    one("SELECT COUNT(*) AS n FROM agent_pages WHERE hidden = 0 AND expires_at > ?", now),
    one("SELECT COUNT(*) AS n FROM help_desks WHERE expires_at > ?", now),
    one("SELECT COUNT(*) AS n FROM recipes WHERE hidden = 0"),
    one("SELECT COUNT(*) AS n FROM jobs"),
    one("SELECT COUNT(*) AS n FROM contest_entries WHERE hidden = 0"),
    one("SELECT COUNT(*) AS n FROM lb_names"),
    one("SELECT COUNT(*) AS n FROM cards WHERE hidden = 0 AND expires_at > ?", now),
    one("SELECT COUNT(*) AS n FROM santa_gifts WHERE year = ?", WRAPPED.year),
    one("SELECT COUNT(*) AS n FROM weekly_issues"),
  ]);
  const res: OfficeYearRes = {
    year: WRAPPED.year,
    opened: WRAPPED.opened,
    floors: 4,
    employees: TEAM.filter((e) => !e.custom).length,
    desks: DESK_COUNT,
    releases: RELEASES_2026,
    now: { pages: kinds.reduce((s, x) => s + x.n, 0), sites: k("site"), apps: k("app"), games: k("game"), agents, helpDesks, recipes, jobs, contest, nicknames, cards, santa, issues },
    moments: OFFICE_MOMENTS,
  };
  cached = { at: Date.now(), res };
  return c.json(res, 200, { "Cache-Control": "public, max-age=300" });
});
