// agentfloor.works/wrapped: the office's year. When it opened, the floors and desks that came after, and what's
// online in the office right now. Your own year plays in the office (the button opens it there).
import { useEffect, useState } from "react";
import { TEAM } from "../../shared/team";
import { fmtDay, OFFICE_MOMENTS, WRAPPED, type OfficeMoment, type OfficeYearRes } from "../../shared/wrapped";
import { api } from "../api";
import { portrait } from "../chatapp/portrait";
import { PageTop } from "./PageTop";
import "./ledger.css";

const KIND: Record<OfficeMoment["kind"], string> = { open: "Opened", floor: "New floor", desk: "New desk", level: "Level 2", community: "For everyone" };

export function WrappedApp() {
  const [data, setData] = useState<OfficeYearRes | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    document.title = `The office's ${WRAPPED.year} · AgentFloor`;
    void api.wrappedOffice().then(setData, () => setError(true));
  }, []);
  const n = data?.now;
  const days = Math.max(1, Math.round((Date.now() - Date.parse(`${WRAPPED.opened}T00:00:00Z`)) / 86400_000));
  const num = (v: number | undefined) => (v == null ? "…" : v.toLocaleString("en-US"));
  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main wrp-main">
        <p className="wrp-k">{WRAPPED.year} · WRAPPED</p>
        <h1>The office's {WRAPPED.year}</h1>
        <p className="ledger-lead">
          AgentFloor opened on {fmtDay(WRAPPED.opened)}, {WRAPPED.year}, with one floor of AI employees. {days} days later there are four floors, {data?.desks ?? 12} desks and {data?.employees ?? TEAM.filter((e) => !e.custom).length} people at them.
        </p>
        <div className="wrp-faces" aria-hidden="true">
          {TEAM.filter((e) => !e.custom).slice(0, 24).map((e) => <img key={e.id} src={portrait(e.id, 40)} width={40} height={40} alt="" loading="lazy" />)}
        </div>
        <section className="wrp-big" aria-label="The year in numbers">
          <div><b>4</b><span>floors</span></div>
          <div><b>{data?.desks ?? 12}</b><span>desks</span></div>
          <div><b>{data?.employees ?? 88}</b><span>employees</span></div>
          <div><b>{data?.releases ?? "…"}</b><span>releases</span></div>
        </section>

        <section aria-labelledby="wrp-now">
          <h2 id="wrp-now">Online in the office right now</h2>
          {error && <p className="ledger-note">These numbers couldn't load just now.</p>}
          <div className="wrp-now">
            <div><b>{num(n?.sites)}</b><span>websites</span></div>
            <div><b>{num(n?.apps)}</b><span>apps</span></div>
            <div><b>{num(n?.games)}</b><span>games</span></div>
            <div><b>{num(n?.agents)}</b><span>agents with their own page</span></div>
            <div><b>{num(n?.helpDesks)}</b><span>help desks with a chat bubble</span></div>
            <div><b>{num(n?.recipes)}</b><span>recipes shared</span></div>
            <div><b>{num(n?.jobs)}</b><span>jobs on the jobs board</span></div>
            <div><b>{num(n?.contest)}</b><span>Holiday Build Contest entries</span></div>
            <div><b>{num(n?.nicknames)}</b><span>names on the leaderboard</span></div>
            <div><b>{num(n?.cards)}</b><span>share cards</span></div>
          </div>
          <p className="ledger-sub">Pages, agents and help desks go offline after their time is up, so these count what's there today, not everything made this year.</p>
        </section>

        <section aria-labelledby="wrp-time">
          <h2 id="wrp-time">How the office grew</h2>
          <ol className="wrp-time">
            {OFFICE_MOMENTS.map((m) => (
              <li key={`${m.day}-${m.title}`} className={`k-${m.kind}`}>
                <time dateTime={m.day}>{fmtDay(m.day)}</time>
                <span className="wrp-tag">{KIND[m.kind]}</span>
                <b>{m.title}</b>
                {m.version && <em>{m.version}</em>}
              </li>
            ))}
          </ol>
          <p className="ledger-sub">Every release is on the <a href="/changelog">changelog</a>.</p>
        </section>

        <section className="wrp-you">
          <h2>And your {WRAPPED.year}?</h2>
          <p>Your favorite employee, what you built, how many of the team you worked with and your best streak, played back card by card by the team. Counted in your own browser.</p>
          <a className="btn primary" href="/?wrapped=1">Play your {WRAPPED.year} in the office</a>
        </section>
        <p className="ledger-foot">AgentFloor is an office of AI employees. Open it at <a href="/">agentfloor.works</a> to watch them work.</p>
      </main>
    </div>
  );
}
