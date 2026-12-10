// /stats: the private visitor counts, for the owner only. How many people took each step from the front page to a
// first task, for today, the last 7 days and the last 30, and where they stop. Just numbers; nothing about who.
import { useEffect, useState } from "react";
import { HIT_EVENTS, HIT_LABEL, type HitEvent, type HitsRes } from "../../shared/hits";
import { api, ApiFailure } from "../api";

const sum = (days: HitsRes["days"], e: HitEvent) => days.reduce((n, d) => n + (d.counts[e] ?? 0), 0);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

export function StatsApp() {
  const [r, setR] = useState<HitsRes | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    document.title = "Visitor counts · AgentFloor";
    api
      .hits()
      .then(setR)
      .catch((e) => setErr(e instanceof ApiFailure && e.code === "invalid" ? "This page is for the owner." : "Couldn't read the counts."));
  }, []);
  const today = new Date().toISOString().slice(0, 10);
  const since = (n: number) => new Date(Date.now() - (n - 1) * 86400_000).toISOString().slice(0, 10);
  const days = r?.days ?? [];
  const cols: { label: string; days: HitsRes["days"] }[] = [
    { label: "Today", days: days.filter((d) => d.day === today) },
    { label: "7 days", days: days.filter((d) => d.day >= since(7)) },
    { label: "30 days", days },
  ];
  const base = (c: (typeof cols)[number]) => sum(c.days, "landing");
  return (
    <main className="stats-page">
      <h1>Visitor counts</h1>
      <p className="muted">How many times each step happened. No cookies, no ids, no addresses: one number per day and step. Your own visits with the owner token aren't counted.</p>
      {err && <p className="stats-err">{err}</p>}
      {r && (
        <>
          <table className="stats-table">
            <thead>
              <tr>
                <th>Step</th>
                {cols.map((c) => (
                  <th key={c.label}>{c.label}</th>
                ))}
                <th>of the front page, 30 days</th>
              </tr>
            </thead>
            <tbody>
              {HIT_EVENTS.map((e) => (
                <tr key={e}>
                  <td>{HIT_LABEL[e]}</td>
                  {cols.map((c) => (
                    <td key={c.label}>{sum(c.days, e).toLocaleString("en-US")}</td>
                  ))}
                  <td className="muted">{e === "landing" ? "" : pct(sum(cols[2].days, e), base(cols[2]))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Day by day</h2>
          <div className="stats-scroll">
            <table className="stats-table small">
              <thead>
                <tr>
                  <th>Day</th>
                  {HIT_EVENTS.map((e) => (
                    <th key={e} title={HIT_LABEL[e]}>
                      {e.replace("_", " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>{d.day}</td>
                    {HIT_EVENTS.map((e) => (
                      <td key={e}>{d.counts[e] ?? 0}</td>
                    ))}
                  </tr>
                ))}
                {!days.length && (
                  <tr>
                    <td colSpan={HIT_EVENTS.length + 1} className="muted">
                      Nothing counted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="muted small">
        <a href="/">Front page</a> · <a href="/office">The office</a>
      </p>
    </main>
  );
}
