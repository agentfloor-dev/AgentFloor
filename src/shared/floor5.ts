// Floor 5 passes work (Data Desk, Podcast Studio, Events Desk): what one desk made, as the next desk's input. An
// event series becomes one row per night for Data Desk (who came, who came back, the regulars, no names); a show's
// listens become one row per day, episode and where for Data Desk (counts only). Worked out in code, in the browser.
import type { SeriesOwnerRes } from "./eventslive";
import type { PlaySource, PodcastStats } from "./podcast";

export const FLOOR5 = { csvChars: 400_000, guests: [10, 20, 30] as const } as const;

const cell = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";

export interface SeriesNight {
  date: string;
  event: string;
  saidYes: number;
  came: number;
  showRate: number | null;
  firstTime: number;
  cameBack: number;
  regulars: number;
}
export interface SeriesSummary {
  nights: SeriesNight[];
  /** guests who came to two or more nights */
  regulars: number;
  /** guests who came at least once */
  guests: number;
  from: string;
  to: string;
  showRate: number | null;
}

/** Every night of a series, in date order: said yes, came, the show rate, first-timers, people who came back and
 *  regulars in the room. From the guest lists, with nobody named. Nights without a date are left out. */
export function seriesNights(info: Pick<SeriesOwnerRes, "events" | "guests">): SeriesSummary {
  const evs = info.events.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date)).slice().sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const order = new Map(evs.map((e, i) => [e.id, i]));
  const firstCame = info.guests.map((g) => Math.min(...g.came.map((id) => order.get(id) ?? Infinity)));
  const nights: SeriesNight[] = evs.map((e, i) => {
    const here = info.guests.map((g, k) => ({ g, k })).filter(({ g }) => g.came.includes(e.id));
    const firstTime = here.filter(({ k }) => firstCame[k] === i).length;
    return {
      date: e.date,
      event: e.name,
      saidYes: e.going,
      came: e.checkedIn,
      showRate: e.going > 0 ? Math.round((e.checkedIn / e.going) * 100) : null,
      firstTime,
      cameBack: here.length - firstTime,
      regulars: here.filter(({ g }) => g.came.filter((id) => order.has(id)).length >= 2).length,
    };
  });
  const yes = nights.reduce((s, n) => s + n.saidYes, 0), came = nights.reduce((s, n) => s + n.came, 0);
  return {
    nights,
    regulars: info.guests.filter((g) => g.came.filter((id) => order.has(id)).length >= 2).length,
    guests: info.guests.filter((g) => g.came.some((id) => order.has(id))).length,
    from: nights[0]?.date ?? "",
    to: nights[nights.length - 1]?.date ?? "",
    showRate: yes > 0 ? Math.round((came / yes) * 100) : null,
  };
}
export const seriesCsv = (s: SeriesSummary) =>
  toCsv([["date", "event", "said_yes", "came", "show_rate_pct", "first_time", "came_back", "regulars_there"], ...s.nights.map((n) => [n.date, n.event, n.saidYes, n.came, n.showRate, n.firstTime, n.cameBack, n.regulars])]);

const WHERE: Record<PlaySource, string> = { embed: "On your site", page: "Episode page", app: "Podcast apps" };
export interface ListenSummary {
  rows: { date: string; episode: string; where: string; listens: number }[];
  total: number;
  days: number;
  from: string;
  to: string;
  top: { episode: string; listens: number } | null;
}
/** A show's listens, one row per day, episode and where they played it. Counts only. */
export function listenRows(stats: Pick<PodcastStats, "episodes" | "days">): ListenSummary {
  const title = new Map(stats.episodes.map((e) => [e.n, `${e.n}. ${e.title}`]));
  const rows = (stats.days ?? [])
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day) && d.k > 0)
    .map((d) => ({ date: d.day, episode: title.get(d.n) ?? `Episode ${d.n}`, where: WHERE[d.src] ?? WHERE.app, listens: d.k }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.episode.localeCompare(b.episode, "en", { numeric: true }) || a.where.localeCompare(b.where));
  const byEp = new Map<string, number>();
  for (const r of rows) byEp.set(r.episode, (byEp.get(r.episode) ?? 0) + r.listens);
  const top = [...byEp.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en", { numeric: true }))[0];
  return {
    rows,
    total: rows.reduce((s, r) => s + r.listens, 0),
    days: new Set(rows.map((r) => r.date)).size,
    from: rows[0]?.date ?? "",
    to: rows[rows.length - 1]?.date ?? "",
    top: top ? { episode: top[0], listens: top[1] } : null,
  };
}
export const listensCsv = (l: ListenSummary) => toCsv([["date", "episode", "where", "listens"], ...l.rows.map((r) => [r.date, r.episode, r.where, r.listens])]);

/** The invite list for a thank-you night: one row per guest with an email, the invite written out for each. */
export function inviteCsv(guests: { email: string | null }[], subject: string, body: string): string {
  return toCsv([["email", "subject", "body"], ...guests.filter((g) => g.email).map((g) => [g.email, subject, body])]);
}
