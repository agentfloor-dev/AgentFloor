// agentfloor.works/contest: the Office Contest. What to build, how to enter, every entry with a vote
// button, and after the reveal at the year-end party, the winners.
import { useEffect, useState } from "react";
import { CONTEST_IDEAS, CONTEST_LIMITS, TEAM_EXAMPLES, ENTRY_LABEL, entryPath, entryShareText, ideaHref, type ContestClaim, type ContestEntry, type ContestRes } from "../../shared/contest";
import { api, ApiFailure, getVisitorId } from "../api";
import { contestNow } from "../contestClock";
import { PageTop } from "./PageTop";
import "./ledger.css";

const until = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`;
};

const KIND_ICON: Record<ContestEntry["kind"], string> = { site: "🌐", app: "📱", game: "🎮", poster: "🖼️" };

export function ContestApp() {
  const [visitorId] = useState(() => getVisitorId());
  const [data, setData] = useState<ContestRes | null>(null);
  const [error, setError] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [poster, setPoster] = useState<ContestEntry | null>(null);
  const [share, setShare] = useState<ContestEntry | null>(null);
  const [focus] = useState(() => /^#e-([0-9a-f]{12})$/.exec(location.hash)?.[1] ?? null);
  const [, tick] = useState(0);

  const load = () => api.contest(visitorId).then((r) => (setData(r), setError(false)), () => setError(true));
  useEffect(() => {
    document.title = "The Holiday Build Contest · AgentFloor";
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => (window.clearInterval(id), window.clearInterval(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setNote("");
    try {
      await fn();
      setNote(ok);
      await load();
    } catch (err) {
      setNote(err instanceof ApiFailure ? err.message : "That didn't work just now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // a shared link (/contest#e-<id>) scrolls to its entry once the entries are in
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!focus || scrolled || !data) return;
    const el = document.getElementById(`e-${focus}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setScrolled(true);
    }
  }, [data, focus, scrolled]);

  const now = contestNow();
  const c = data?.contest;
  const phase = data?.phase;
  const status = !c
    ? ""
    : phase === "soon"
      ? `Opens December 7 (in ${until(c.opensAt - now)}).`
      : phase === "open"
        ? `Entries and votes are open until December 18, 23:59 UTC (${until(c.closesAt - now)} left).`
        : phase === "judging"
          ? `Voting is closed. Jason names the winner at the year-end party, December 19 at 18:00 UTC (in ${until(c.revealAt - now)}).`
          : "The winner was named at the year-end party.";

  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main ct-main">
        <p className="ct-kicker">🏆 THE OFFICE CONTEST</p>
        <h1>The Holiday Build Contest</h1>
        <p className="ledger-lead">
          Build anything in the office: a website, a game, an app or a poster. Enter it from December 7 to 18, everyone votes, and Jason names the winner live at the year-end party on
          December 19. The top three win ${CONTEST_LIMITS.prizeUsd} in $AGFL each. Open to everyone.
        </p>
        {status && <p className={`ct-status ${phase}`}>{status}</p>}
        {error && <p className="ledger-note">The contest couldn't load just now.</p>}

        {phase === "revealed" && data && (
          <section className="ct-winners" aria-labelledby="win-h">
            <h2 id="win-h">The winners</h2>
            {data.winners.length === 0 ? (
              <p className="ledger-sub">No votes were cast, so there's no winner this time.</p>
            ) : (
              <ol>
                {data.winners.map((e, i) => (
                  <li key={e.id} className={`ct-place p${i + 1}`}>
                    <span className="ct-medal">{["🥇", "🥈", "🥉"][i]}</span>
                    <span>
                      <b>{e.title}</b>
                      <em>
                        {ENTRY_LABEL[e.kind]} by {e.nick} · {e.votes} {e.votes === 1 ? "vote" : "votes"}
                      </em>
                    </span>
                    {e.url ? (
                      <a className="btn small" href={e.url} target="_blank" rel="noopener">
                        Open
                      </a>
                    ) : (
                      <button type="button" className="btn small" onClick={() => setPoster(e)}>
                        See it
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <p className="ledger-sub">
              The top three win ${CONTEST_LIMITS.prizeUsd} in $AGFL each. The winner also gets the spotlight: the lobby screen, the Office Weekly, a badge and {CONTEST_LIMITS.winnerPoints} points on the
              leaderboard.
            </p>
            {data.me.prizes?.map((p) => (
              <PrizeClaim key={p.entryId} prize={p} visitorId={visitorId} onDone={() => void load()} />
            ))}
            <OwnerClaims />
          </section>
        )}

        {phase !== "revealed" && phase !== "judging" && (
          <section className="ct-team" aria-labelledby="team-h">
            <h2 id="team-h">
              Built by the team <span className="ct-not">Not competing</span>
            </h2>
            <p className="ledger-sub">The office made these from the briefs below, to show what one task gets you. They aren't entries and can't be voted on. Make one like it and enter yours.</p>
            <ul>
              {TEAM_EXAMPLES.map((x) => {
                const idea = CONTEST_IDEAS.find((i) => i.title === x.idea);
                return (
                  <li key={x.title}>
                    <img src={x.img} alt={x.title} loading="lazy" style={x.kind === "poster" ? { objectPosition: "center 70%" } : undefined} />
                    <div>
                      <span className="ct-tag">{ENTRY_LABEL[x.kind]}</span>
                      <b>{x.title}</b>
                      <span className="ct-brief">By {x.by}, from the brief “{x.idea}”.</span>
                      {idea && (
                        <a className="btn small" href={ideaHref(idea.brief)}>
                          Make one like this
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {phase !== "revealed" && (
          <section className="ct-how" aria-labelledby="how-h">
            <h2 id="how-h">How to enter</h2>
            <ol>
              <li>
                <b>Build it in the office.</b> A website with Ravi, an app with App Studio, a game with Game Studio, or a poster Pablo paints for you.
              </li>
              <li>
                <b>Publish it.</b> Websites, apps and games: press Publish under the result. Posters: no need, they're ready.
              </li>
              <li>
                <b>Press 🏆 Enter the contest</b> under it (for posters, <b>🏆 Enter as a poster</b>). Pick a nickname if you don't have one.
              </li>
            </ol>
            <p className="ledger-sub">
              Up to {CONTEST_LIMITS.entriesPerVisitor} entries each. One vote each (you can move it, not to your own). Vote counts stay hidden until the party. The top three win{" "}
              {`$${CONTEST_LIMITS.prizeUsd}`} in $AGFL each, claimed from the browser you entered from. Entries with fake votes are taken out.
            </p>
            <a className="btn primary" href="/office">
              Open the office and start building
            </a>
          </section>
        )}

        {phase !== "revealed" && phase !== "judging" && (
          <section className="ct-ideas" aria-labelledby="ideas-h">
            <h2 id="ideas-h">Need an idea?</h2>
            <p className="ledger-sub">Pick one and the office opens with the brief filled in. Change anything you like before you send it.</p>
            <ul>
              {CONTEST_IDEAS.map((i) => (
                <li key={i.title}>
                  <span className="ct-tag">{ENTRY_LABEL[i.kind]}</span>
                  <b>{i.title}</b>
                  <span className="ct-brief">{i.brief}</span>
                  <a className="btn small" href={ideaHref(i.brief)}>
                    Start this
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data && (phase === "open" || phase === "judging" || phase === "revealed") && (
          <section aria-labelledby="entries-h">
            <h2 id="entries-h">
              The entries · {data.entries.length}
              {data.totalVotes > 0 ? ` · ${data.totalVotes} ${data.totalVotes === 1 ? "vote" : "votes"} so far` : ""}
            </h2>
            {note && (
              <p className="ledger-note" role="status">
                {note}
              </p>
            )}
            {data.entries.length === 0 ? (
              <p className="ledger-sub">No entries yet. Be the first!</p>
            ) : (
              <ul className="ct-grid">
                {data.entries.map((e) => {
                  const voted = data.me.vote === e.id;
                  return (
                    <li key={e.id} id={`e-${e.id}`} className={`ct-card ${voted ? "voted" : ""} ${e.mine ? "mine" : ""} ${focus === e.id ? "focus" : ""}`}>
                      {e.image ? (
                        <button type="button" className="ct-thumb" onClick={() => setPoster(e)} aria-label={`See the poster ${e.title}`}>
                          <img src={e.image} alt="" loading="lazy" />
                        </button>
                      ) : (
                        <a className={`ct-thumb ct-${e.kind}`} href={e.url ?? "#"} target="_blank" rel="noopener" aria-label={`Open ${e.title}`}>
                          <span>{KIND_ICON[e.kind]}</span>
                        </a>
                      )}
                      <span className="ct-tag">{ENTRY_LABEL[e.kind]}</span>
                      <b className="ct-title">{e.title}</b>
                      <span className="ct-by">
                        by {e.nick}
                        {e.votes !== undefined ? ` · ${e.votes} ${e.votes === 1 ? "vote" : "votes"}` : ""}
                      </span>
                      <span className="ct-actions">
                        {e.url && (
                          <a className="btn small" href={e.url} target="_blank" rel="noopener">
                            Open
                          </a>
                        )}
                        <button type="button" className="btn small ghost" onClick={() => setShare(e)}>
                          Share
                        </button>
                        {phase === "open" && !e.mine && (
                          <button type="button" className={`btn small ${voted ? "primary" : ""}`} disabled={busy || voted} onClick={() => void act(() => api.contestVote(visitorId, e.id), "Your vote is in. You can move it until December 18.")}>
                            {voted ? "✓ Your vote" : "Vote"}
                          </button>
                        )}
                        {phase === "open" && e.mine && (
                          <>
                            <span className="ct-mine">Your entry</span>
                            <button
                              type="button"
                              className="btn small ghost"
                              disabled={busy}
                              onClick={() => confirm(`Take "${e.title}" out of the contest? Its votes go with it.`) && void act(() => api.contestWithdraw(visitorId, e.id), "Taken out of the contest.")}
                            >
                              Withdraw
                            </button>
                          </>
                        )}
                        {!e.mine && phase !== "revealed" && (
                          <button type="button" className="ct-report" disabled={busy} onClick={() => confirm("Report this entry? Three reports hide it.") && void act(() => api.contestReport(visitorId, e.id), "Thanks, we'll take a look.")}>
                            Report
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {share && <ShareEntry e={share} onClose={() => setShare(null)} />}

        {poster && (
          <div className="modal-backdrop" role="presentation" onClick={(ev) => ev.target === ev.currentTarget && setPoster(null)}>
            <section className="ct-poster" role="dialog" aria-modal="true" aria-label={poster.title}>
              <img src={poster.image ?? ""} alt={poster.title} />
              <div>
                <b>{poster.title}</b>
                <span>
                  Poster by {poster.nick}, painted by Pablo in the office · AI-generated
                </span>
                <button type="button" className="btn small" onClick={() => setPoster(null)}>
                  Close
                </button>
              </div>
            </section>
          </div>
        )}

        <p className="ledger-foot">
          Entries are made by visitors with the AI team in the office. Websites, apps and games open on pages.agentfloor.works in a locked sandbox. Never enter passwords or payment
          details on them.
        </p>
      </main>
    </div>
  );
}

const PLACE = ["1st", "2nd", "3rd"];

/** Share an entry: its own page (with a picture for link previews), on X or Telegram, or the link. */
export function ShareEntry({ e, onClose }: { e: Pick<ContestEntry, "id" | "title" | "kind" | "mine">; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}${entryPath(e.id)}`;
  const text = entryShareText(e, !!e.mine);
  return (
    <div className="modal-backdrop" role="presentation" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <section className="ct-share" role="dialog" aria-modal="true" aria-label={`Share ${e.title}`}>
        <b>Share “{e.title}”</b>
        <span className="small muted">The link opens the entry's own page, with a vote button.</span>
        <code>{url}</code>
        <span className="ct-claim-row">
          <a className="btn small primary" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener">
            Post on X
          </a>
          <a className="btn small" href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">
            Telegram
          </a>
          <button
            type="button"
            className="btn small"
            onClick={() =>
              void navigator.clipboard?.writeText(url).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? "Copied ✓" : "Copy the link"}
          </button>
          <button type="button" className="btn small ghost" onClick={onClose}>
            Close
          </button>
        </span>
      </section>
    </div>
  );
}

/** A top-three entrant gives the wallet for their prize. */
function PrizeClaim({ prize, visitorId, onDone }: { prize: ContestClaim; visitorId: string; onDone: () => void }) {
  const [wallet, setWallet] = useState(prize.wallet ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <form
      className="ct-claim"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setMsg("");
        api.contestClaim(visitorId, prize.entryId, wallet.trim()).then(
          () => (setMsg("Saved. The prize goes to this wallet within a few days."), onDone()),
          (err) => setMsg(err instanceof ApiFailure ? err.message : "Couldn't save it just now."),
        ).finally(() => setBusy(false));
      }}
    >
      <b>
        🎉 “{prize.title}” placed {PLACE[prize.place - 1]}! Your prize: ${CONTEST_LIMITS.prizeUsd} in $AGFL.
      </b>
      <label className="small">
        Your Robinhood Chain wallet address to send it to (0x…)
        <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x…" pattern="^0x[0-9a-fA-F]{40}$" required spellCheck={false} />
      </label>
      <span className="small muted">
        Claim it within {CONTEST_LIMITS.claimDays} days. We will never ask for your seed phrase or a signature, and we never DM you first.
      </span>
      <span className="ct-claim-row">
        <button type="submit" className="btn small primary" disabled={busy}>
          {prize.wallet ? "Update the wallet" : "Claim the prize"}
        </button>
        {msg && <span className="small">{msg}</span>}
      </span>
    </form>
  );
}

/** Owner only: the prizes to pay. */
function OwnerClaims() {
  const [claims, setClaims] = useState<ContestClaim[] | null>(null);
  useEffect(() => {
    api.contestClaims().then((r) => setClaims(r.claims), () => setClaims(null));
  }, []);
  if (!claims?.length) return null;
  return (
    <div className="ct-owner">
      <b>Owner: prizes to pay</b>
      <ul>
        {claims.map((c) => (
          <li key={c.entryId}>
            {PLACE[c.place - 1]} · “{c.title}” by {c.nick} · {c.wallet ? <code>{c.wallet}</code> : <em>no wallet yet</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}
