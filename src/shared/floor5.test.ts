import { describe, expect, it } from "vitest";
import { readTable } from "./datadesk";
import { guestList, isEmail, retention } from "./datadesk2";
import { inviteCsv, listenRows, listensCsv, seriesCsv, seriesNights, toCsv } from "./floor5";
import { DESKS, isTaskDesk, ROUTES, TASK_DESK } from "./handoff";
import { TEAM_BY_ID } from "./team";

describe("floor 5 routes", () => {
  it("names real people on the right desks", () => {
    for (const k of ["month-episode", "guests", "series", "listens"] as const) {
      const r = ROUTES[k];
      expect(TEAM_BY_ID[r.by]).toBeTruthy();
      expect(TEAM_BY_ID[r.for]).toBeTruthy();
      expect(isTaskDesk(r.to)).toBe(true);
    }
    expect(ROUTES["month-episode"]).toMatchObject({ from: "data", to: "podcast", by: "oona", for: "jude" });
    expect(ROUTES.guests).toMatchObject({ from: "data", to: "events", by: "tariq", for: "juno" });
    expect(ROUTES.series).toMatchObject({ from: "events", to: "data", by: "ivy", for: "marlow" });
    expect(ROUTES.listens).toMatchObject({ from: "podcast", to: "data", by: "quinn", for: "rhea" });
    expect(TASK_DESK).toEqual({ data: "datadesk", podcast: "podcast", events: "events", legal: "legal" });
    expect(isTaskDesk("finance")).toBe(false);
    expect(DESKS.data.name).toBe("Data Desk");
  });
});

describe("an event series, one row a night", () => {
  const info = {
    events: [
      { id: "b", name: "Night #2", date: "2026-11-12", going: 10, checkedIn: 6 },
      { id: "a", name: "Night #1", date: "2026-10-08", going: 8, checkedIn: 5 },
      { id: "c", name: "Night #3", date: "2026-12-10", going: 12, checkedIn: 9 },
      { id: "x", name: "No date yet", date: "", going: 3, checkedIn: 0 },
    ],
    guests: [
      { name: "Ann", email: "ann@x.test", rsvped: ["a", "b", "c"], came: ["a", "b", "c"] },
      { name: "Ben", email: "ben@x.test", rsvped: ["a", "c"], came: ["a", "c"] },
      { name: "Cat", email: "cat@x.test", rsvped: ["b"], came: ["b"] },
      { name: "Dan", email: "dan@x.test", rsvped: ["c"], came: [] },
    ],
  };
  const s = seriesNights(info);
  it("goes in date order and leaves out nights without a date", () => {
    expect(s.nights.map((n) => n.date)).toEqual(["2026-10-08", "2026-11-12", "2026-12-10"]);
  });
  it("counts first-timers, people who came back and regulars from the guest lists", () => {
    expect(s.nights[0]).toMatchObject({ saidYes: 8, came: 5, showRate: 63, firstTime: 2, cameBack: 0, regulars: 2 });
    expect(s.nights[1]).toMatchObject({ firstTime: 1, cameBack: 1, regulars: 1 });
    expect(s.nights[2]).toMatchObject({ showRate: 75, firstTime: 0, cameBack: 2, regulars: 2 });
    expect(s.regulars).toBe(2);
    expect(s.guests).toBe(3);
    expect(s.showRate).toBe(67); // 20 of 30
  });
  it("names nobody in the CSV", () => {
    const c = seriesCsv(s);
    expect(c.split("\n")[0]).toBe("date,event,said_yes,came,show_rate_pct,first_time,came_back,regulars_there");
    expect(c).not.toMatch(/Ann|ann@|Ben|Cat|Dan/);
    expect(c.trim().split("\n")).toHaveLength(4);
  });
});

describe("a show's listens", () => {
  const l = listenRows({
    episodes: [
      { n: 1, title: "Getting started", total: 0, week: 0 },
      { n: 2, title: "Pricing", total: 0, week: 0 },
    ],
    days: [
      { day: "2026-12-02", n: 2, src: "embed", k: 4 },
      { day: "2026-12-01", n: 1, src: "app", k: 3 },
      { day: "2026-12-01", n: 1, src: "page", k: 2 },
      { day: "bad", n: 1, src: "app", k: 9 },
      { day: "2026-12-03", n: 9, src: "app", k: 1 },
    ],
  });
  it("is one row per day, episode and where, in order, counts only", () => {
    expect(l.rows[0]).toEqual({ date: "2026-12-01", episode: "1. Getting started", where: "Episode page", listens: 2 });
    expect(l.rows.map((r) => r.date)).toEqual(["2026-12-01", "2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(l.rows[3].episode).toBe("Episode 9");
    expect(l.total).toBe(10);
    expect(l.days).toBe(3);
    expect(l.top).toEqual({ episode: "1. Getting started", listens: 5 });
    expect(listensCsv(l).split("\n")[0]).toBe("date,episode,where,listens");
  });
  it("is empty without days", () => {
    expect(listenRows({ episodes: [] })).toMatchObject({ rows: [], total: 0, days: 0, top: null });
  });
});

describe("the best customers as a guest list", () => {
  const rows: (string | number)[][] = [["Date", "Customer", "Revenue"]];
  const ids = ["C1", "C2", "C3", "C4", "C5"];
  ids.forEach((c, i) => {
    for (let k = 0; k <= i; k++) rows.push([`2026-11-${String(1 + k).padStart(2, "0")}`, c, 10 * (i + 1)]);
  });
  it("takes the email from an email column on the same rows when the customer column is an id", () => {
    const withMail = rows.map((r, i) => (i === 0 ? ["Date", "Customer ID", "Revenue", "Email"] : [...r, `${String(r[1]).toLowerCase()}@shop.test`]));
    const t = readTable(withMail, "orders.csv").table;
    const g = guestList(t, 3)!;
    expect(g.customerCol).toBe("Customer ID");
    expect(g.emailCol).toBe("Email");
    expect(g.guests.map((x) => x.who)).toEqual(["C5", "C4", "C3"]);
    expect(g.guests[0]).toMatchObject({ email: "c5@shop.test", orders: 5, total: 250 });
  });
  it("uses the customer column itself when it holds emails, and has no email when there is none", () => {
    const t1 = readTable(rows.map((r, i) => (i === 0 ? ["Date", "Customer email", "Revenue"] : [r[0], `${String(r[1]).toLowerCase()}@shop.test`, r[2]])), "o.csv").table;
    expect(guestList(t1, 2)!.guests.map((x) => x.email)).toEqual(["c5@shop.test", "c4@shop.test"]);
    const t2 = readTable(rows, "o.csv").table;
    expect(guestList(t2, 2)!.guests.every((x) => x.email === null)).toBe(true);
  });
  it("keeps retention's own list at ten by default", () => {
    const t = readTable(rows, "o.csv").table;
    expect(retention(t)!.best).toHaveLength(5);
    expect(retention(t, undefined, 2)!.best).toHaveLength(2);
  });
  it("checks emails and writes the invite list safely", () => {
    expect(isEmail("a@b.co")).toBe(true);
    expect(isEmail("not an email")).toBe(false);
    const c = inviteCsv([{ email: "a@b.co" }, { email: null }], "Thanks!", "Come, \"please\"");
    expect(c).toBe('email,subject,body\na@b.co,Thanks!,"Come, ""please"""\n');
    expect(toCsv([["=SUM(A1)"]])).toBe(`"'=SUM(A1)"\n`);
  });
});
