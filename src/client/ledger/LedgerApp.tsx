// agentfloor.works/ledger: what the office did today and this week, and how much of each day's AI
// budget went. Read from the public ledger API, refreshed every minute.
import { useEffect, useState } from "react";
import { LEDGER_ITEMS, totalOf, type Ledger, type LedgerDay, type LedgerKey } from "../../shared/ledger";
import "./ledger.css";

const LABELS: Record<LedgerKey, string> = {
  ...(Object.fromEntries(LEDGER_ITEMS.map((i) => [i.key, i.label])) as Record<(typeof LEDGER_ITEMS)[number]["key"], string>),
  widget: "Chat bubble answers",
  scheduled: "Scheduled jobs",
};
const KEYS = Object.keys(LABELS) as LedgerKey[];

const dayName = (day: string, long = false) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short", timeZone: "UTC" });
const fmt = (n: number) => n.toLocaleString("en-US");

export function LedgerApp() {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    document.title = "The ledger · AgentFloor";
    const load = () =>
      fetch("/api/ledger")
        .then((r) => (r.ok ? (r.json() as Promise<Ledger>) : Promise.reject(new Error(String(r.status)))))
        .then((l) => (setLedger(l), setError(false)))
        .catch(() => setError(true));
    void load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, []);

  const today = ledger?.days[ledger.days.length - 1];
  return (
    <div className="ledger">
      <header className="ledger-top">
        <a className="ledger-brand" href="/">
          <img src="/favicon.svg" width="26" height="26" alt="" />
          <b>
            Agent<span>Floor</span>
          </b>
        </a>
        <a className="btn primary small" href="/office">
          Open the office
        </a>
      </header>
      <main className="ledger-main">
        <h1>The ledger</h1>
        <p className="ledger-lead">
          What the office did today, counted live from the same counters that keep the daily limits. Visitors and agents only; no names and nothing anyone wrote. Days run in UTC.
        </p>
        {error && !ledger && <p className="ledger-note">The ledger couldn't load just now. It tries again every minute.</p>}
        {!ledger && !error && <p className="ledger-note">Counting…</p>}
        {ledger && today && (
          <>
            <Budget day={today} mode={ledger.mode} />
            <section aria-labelledby="today-h">
              <h2 id="today-h">Today, {dayName(today.day, true)}</h2>
              <p className="ledger-sub">
                {fmt(today.visitors)} {today.visitors === 1 ? "visitor" : "visitors"} used the office today.
              </p>
              <div className="ledger-tiles">
                {KEYS.map((k) => (
                  <div key={k} className={`ledger-tile ${today.counts[k] ? "" : "zero"}`}>
                    <b>{fmt(today.counts[k])}</b>
                    <span>{LABELS[k]}</span>
                  </div>
                ))}
              </div>
            </section>
            <Week days={ledger.days} />
            <p className="ledger-foot">
              Updated {new Date(ledger.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}, refreshes every minute. How the counts work: each one is a piece of work a visitor or an agent started (given back if it failed); the owner's own use isn't counted. The code is on{" "}
              <a href="https://github.com/agentfloor-dev/AgentFloor">GitHub</a>.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function Budget({ day, mode }: { day: LedgerDay; mode: Ledger["mode"] }) {
  const used = day.budgetUsed;
  return (
    <section className="ledger-budget" aria-labelledby="budget-h">
      <div className="ledger-budget-head">
        <h2 id="budget-h">Today's AI budget</h2>
        <b>{Math.max(0, 100 - used)}% left</b>
      </div>
      <div className="ledger-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} aria-label={`${used}% of today's AI budget used`}>
        <div style={{ width: `${Math.max(used, used > 0 ? 1.5 : 0)}%` }} />
      </div>
      <p className="ledger-sub">
        {mode === "fallback"
          ? "Today's budget is used up: free models answer until midnight UTC, and the main models are back tomorrow."
          : mode === "demo"
            ? "The AI is offline right now."
            : `${used}% used. The office spends a fixed amount on AI each day; each call's cost is held before it starts, so it can't run over.`}
      </p>
    </section>
  );
}

function useNarrow() {
  const q = "(max-width: 560px)";
  const [narrow, setNarrow] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

function Week({ days }: { days: LedgerDay[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const narrow = useNarrow();
  const totals = days.map(totalOf);
  const max = Math.max(1, ...totals);
  // a phone gets its own, narrower drawing, so the labels stay readable at its size
  const W = narrow ? 360 : 640, H = 190, top = 22, bottom = 30, colW = W / days.length, barW = Math.min(46, colW - (narrow ? 12 : 18));
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const h = hover ?? days.length - 1;
  const d = days[h];
  const topKinds = KEYS.filter((k) => d.counts[k] > 0)
    .sort((a, b) => d.counts[b] - d.counts[a])
    .slice(0, 4);
  return (
    <section aria-labelledby="week-h">
      <h2 id="week-h">The last seven days</h2>
      <p className="ledger-sub">Everything the office did each day, all kinds of work together.</p>
      <div className="ledger-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Work per day: ${days.map((x, i) => `${dayName(x.day)} ${totals[i]}`).join(", ")}`} onMouseLeave={() => setHover(null)}>
          <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} className="axis" />
          {days.map((x, i) => {
            const cx = i * colW + colW / 2, v = totals[i], yy = y(v), bh = H - bottom - yy;
            return (
              <g key={x.day} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${dayName(x.day)}: ${v}`}>
                <rect x={i * colW} y={0} width={colW} height={H} fill="transparent" />
                {v > 0 && <path className={`bar ${i === h ? "on" : ""}`} d={roundedTop(cx - barW / 2, yy, barW, bh, Math.min(4, bh))} />}
                <text x={cx} y={H - 10} className="tick" textAnchor="middle">
                  {narrow ? new Date(`${x.day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }) : dayName(x.day)}
                </text>
                {(i === days.length - 1 || i === hover) && (
                  <text x={cx} y={yy - 7} className="val" textAnchor="middle">
                    {fmt(v)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div className="ledger-tip" aria-live="polite">
          <b>{dayName(d.day, true)}</b>
          <span>
            {fmt(totals[h])} pieces of work · {fmt(d.visitors)} visitors · {d.budgetUsed}% of the AI budget
          </span>
          {topKinds.length > 0 && <span className="muted">{topKinds.map((k) => `${LABELS[k]} ${fmt(d.counts[k])}`).join(" · ")}</span>}
        </div>
      </div>
      <details className="ledger-table">
        <summary>See every number</summary>
        <div className="ledger-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Work</th>
                {days.map((x) => (
                  <th key={x.day} scope="col">
                    {dayName(x.day)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {KEYS.map((k) => (
                <tr key={k}>
                  <th scope="row">{LABELS[k]}</th>
                  {days.map((x) => (
                    <td key={x.day}>{fmt(x.counts[k])}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <th scope="row">Visitors</th>
                {days.map((x) => (
                  <td key={x.day}>{fmt(x.visitors)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">AI budget used</th>
                {days.map((x) => (
                  <td key={x.day}>{x.budgetUsed}%</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

/** A bar with 4px rounded top corners, square on the baseline. */
function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}
