// Enter something in the Office Contest: a published website, app or game, or a poster Pablo painted.
// Entries go up under your leaderboard nickname, so the dialog asks for one if you don't have it yet.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { CONTEST, CONTEST_LIMITS, entryPath, entryShareText } from "../../shared/contest";
import { api, ApiFailure } from "../api";
import { contestPhaseNow } from "../contestClock";
import { contestNudge } from "../contestNudge";
import { actions, useStore } from "../store";

type Target = { kind: "page"; slug: string; token: string; title: string } | { kind: "poster"; image: string; sig: string; title: string };

interface ContestEnterState {
  target: Target | null;
}
export const useContestEnter = create<ContestEnterState>(() => ({ target: null }));

export const contestUi = {
  /** Is the contest taking entries right now? (Buttons only show then.) */
  open: () => contestPhaseNow() === "open",
  enterPage: (slug: string, token: string, title: string) => useContestEnter.setState({ target: { kind: "page", slug, token, title } }),
  enterPoster: (image: string, sig: string, title: string) => useContestEnter.setState({ target: { kind: "poster", image, sig, title: title.slice(0, 80) } }),
  close: () => useContestEnter.setState({ target: null }),
};
// local testing only (like window.__scene)
if (import.meta.env.DEV) (window as unknown as { __contestUi?: typeof contestUi }).__contestUi = contestUi;

export function ContestEnterDialog() {
  const target = useContestEnter((s) => s.target);
  const visitorId = useStore((s) => s.visitorId);
  const [nick, setNick] = useState<string | null | undefined>(undefined);
  const [nickIn, setNickIn] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | false>(false);

  useEffect(() => {
    if (!target) return;
    setTitle(target.title);
    setError("");
    setDone(false);
    setNick(undefined);
    api.contest(visitorId).then(
      (r) => setNick(r.me.nick),
      () => setNick(null),
    );
  }, [target, visitorId]);

  if (!target) return null;

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      if (!nick) {
        const r = await api.joinBoard(visitorId, nickIn.trim());
        setNick(r.nick);
      }
      const r = target.kind === "page" ? await api.contestEnterPage({ visitorId, slug: target.slug, token: target.token }) : await api.contestEnterPoster({ visitorId, title: title.trim(), image: target.image, sig: target.sig });
      setDone(r.id);
      contestNudge.entered();
      actions.toast("You're in the contest!");
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : "Couldn't enter it just now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && contestUi.close()}>
      <section className="card modal contest-enter" role="dialog" aria-modal="true" aria-label={`Enter ${CONTEST.title}`}>
        <header className="modal-head">
          <div>
            <h2>🏆 Enter the contest</h2>
            <p className="muted small">
              {CONTEST.title}: entries and votes until December 18. Jason names the winner at the year-end party on December 19, 18:00 UTC.
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={contestUi.close}>
            ×
          </button>
        </header>
        <div className="modal-body">
          {done ? (
            <>
              <p>
                <b>{target.kind === "poster" ? title : target.title}</b> is in. Share its page so people can vote for it.
              </p>
              <div className="result-actions">
                <a
                  className="btn small primary"
                  href={`https://x.com/intent/post?text=${encodeURIComponent(entryShareText({ title: target.kind === "poster" ? title : target.title, kind: target.kind === "poster" ? "poster" : undefined }, true))}&url=${encodeURIComponent(`${location.origin}${entryPath(done)}`)}`}
                  target="_blank"
                  rel="noopener"
                >
                  Post it on X
                </a>
                <a className="btn small" href={`${entryPath(done)}`} target="_blank" rel="noopener">
                  Open its page
                </a>
                <button type="button" className="btn small" onClick={contestUi.close}>
                  Close
                </button>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {target.kind === "poster" ? (
                <>
                  <img className="contest-enter-img" src={target.image} alt="Your poster" />
                  <label className="small">
                    Title
                    <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} required />
                  </label>
                </>
              ) : (
                <p>
                  <b>{target.title}</b> goes in the contest, and in the gallery so everyone can open it.
                </p>
              )}
              {nick === undefined ? (
                <p className="muted small">Checking your nickname…</p>
              ) : nick ? (
                <p className="muted small">
                  It goes up under your nickname <b>{nick}</b>.
                </p>
              ) : (
                <label className="small">
                  Your nickname (3 to 20 characters; it also puts you on the leaderboard)
                  <input value={nickIn} minLength={3} maxLength={20} onChange={(e) => setNickIn(e.target.value)} required />
                </label>
              )}
              <p className="muted small">
                Up to {CONTEST_LIMITS.entriesPerVisitor} entries each. Everyone gets one vote, and you can't vote for your own. The top three win ${CONTEST_LIMITS.prizeUsd} in $AGFL each, claimed
                later from this browser. The winner also gets the spotlight on the lobby screen, in the Office Weekly and on the leaderboard.
              </p>
              {error && <p className="error small">{error}</p>}
              <div className="result-actions">
                <button type="submit" className="btn small primary" disabled={busy || nick === undefined || (target.kind === "poster" && !title.trim())}>
                  {busy ? "Entering…" : "Enter it"}
                </button>
                <button type="button" className="btn small" onClick={contestUi.close}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
