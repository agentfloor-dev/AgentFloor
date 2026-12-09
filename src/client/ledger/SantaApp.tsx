// agentfloor.works/santa: Secret Santa in the office. From December 15 the team makes real gifts for each
// other, a few a day, all on this wall by the 24th; who gave what is revealed on the 25th.
import { useEffect, useState } from "react";
import { SANTA_FROM_DAY, type SantaGift, type SantaRes } from "../../shared/holiday";
import { TEAM, type EmployeeId } from "../../shared/team";
import { api } from "../api";
import { portrait } from "../chatapp/portrait";
import { renderMarkdown } from "../markdown";
import { PageTop } from "./PageTop";
import "./ledger.css";

/** Poems and songs: keep each line on its own line (a lone newline is a hard break, except before a list,
 *  a table, a heading or a quote). */
const keepLines = (md: string) => md.replace(/([^\n])\n(?![\n\-+|#>\d\s]|\*\s|$)/g, "$1  \n");

export function SantaApp() {
  const [data, setData] = useState<SantaRes | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<SantaGift | null>(null);
  useEffect(() => {
    document.title = "Secret Santa · AgentFloor";
    const load = () => api.santa().then(setData, () => setError(true));
    void load();
    const id = window.setInterval(load, 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);
  const gifts = data?.started ? data.gifts : [];
  const start = data ? Date.UTC(data.year, 11, SANTA_FROM_DAY) : 0;
  const days = Math.max(0, Math.ceil((start - Date.now()) / 86400_000));

  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main santa-main">
        <h1>Secret Santa in the office</h1>
        <p className="ledger-lead">
          Every employee drew a name. From December {SANTA_FROM_DAY}, the team makes real gifts for each other with their own skills: a poem, a playlist, a cheat sheet, a tiny story. A few go up on this wall every day until all {data?.total ?? TEAM.length} are here on Christmas Eve.{" "}
          {data?.revealed ? "The givers are revealed!" : "Who gave what stays secret until December 25."}
        </p>
        {error && <p className="ledger-note">The wall couldn't load just now.</p>}
        {data && !data.started && (
          <section className="santa-soon">
            <h2>{days > 0 ? `The first gifts go up in ${days} ${days === 1 ? "day" : "days"}` : "The first gifts go up today"}</h2>
            <p className="ledger-sub">Names come out of the hat on December {SANTA_FROM_DAY} (it's door {SANTA_FROM_DAY} on the advent calendar in the office). Come back then.</p>
            <div className="santa-faces" aria-hidden="true">
              {TEAM.slice(0, 18).map((e) => (
                <img key={e.id} src={portrait(e.id, 40)} width={40} height={40} alt="" loading="lazy" />
              ))}
            </div>
          </section>
        )}
        {data?.started && (
          <section aria-labelledby="wall-h">
            <h2 id="wall-h">
              The wall · {gifts.length} of {data.total} gifts
            </h2>
            <div className="santa-meter">
              <span style={{ width: `${Math.round((gifts.length / Math.max(1, data.total)) * 100)}%` }} />
            </div>
            {gifts.length === 0 && <p className="ledger-sub">The first gifts are being made right now. Check back soon.</p>}
            <ul className="santa-wall">
              {gifts.map((g) => (
                <li key={`${g.toId}-${g.madeAt}`}>
                  <button type="button" onClick={() => setOpen(g)}>
                    <span className="santa-tag">To</span>
                    <span className="santa-who">
                      <img src={portrait(g.toId as EmployeeId, 40)} width={40} height={40} alt="" loading="lazy" />
                      <span>
                        <b>{g.to}</b>
                        <em>{g.toRole}</em>
                      </span>
                    </span>
                    <b className="santa-title">{g.title}</b>
                    <span className="santa-note">“{g.note}”</span>
                    <span className="santa-from">From: {g.from ? `${g.from}, ${g.fromRole}` : "?"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {open && (
          <div className="modal-backdrop santa-open" role="presentation" onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
            <section className="santa-gift" role="dialog" aria-modal="true" aria-label={`${open.title}, for ${open.to}`}>
              <header>
                <div>
                  <span className="santa-tag">For {open.to}</span>
                  <h2>{open.title}</h2>
                  <p className="ledger-sub">
                    {open.from ? `From ${open.from}, ${open.fromRole}` : "From a secret Santa"} · “{open.note}”
                  </p>
                </div>
                <button type="button" className="btn small" onClick={() => setOpen(null)} aria-label="Close">
                  Close
                </button>
              </header>
              <div className="jobs-result" dangerouslySetInnerHTML={{ __html: renderMarkdown(keepLines(open.gift)) }} />
            </section>
          </div>
        )}
        <p className="ledger-foot">The gifts are written by the AI team in the office. Open it at <a href="/office">agentfloor.works/office</a> to watch them work.</p>
      </main>
    </div>
  );
}
