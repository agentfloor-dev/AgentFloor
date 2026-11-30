import { challengeFor, challengeUi, streakOf, useChallenge } from "../challenge";
import { localDay } from "../progress/xp";
import { useStore } from "../store";

/** Today's challenge, under the task box: one small task a day, and the streak. */
export function DailyChallenge() {
  const done = useChallenge((s) => s.done);
  const running = useStore((s) => s.running);
  const today = localDay();
  const c = challengeFor(today);
  const finished = done.includes(today);
  const streak = streakOf(done, today);
  return (
    <div className={`challenge${finished ? " done" : ""}`}>
      <div>
        <span className="challenge-k">Today's challenge{streak > 0 ? ` · ${streak}-day streak` : ""}</span>
        <b>{c.title}</b>
      </div>
      {finished ? (
        <span className="challenge-ok">Done ✓</span>
      ) : (
        <button type="button" className="btn small" disabled={running} onClick={challengeUi.start} title={c.task}>
          Try it
        </button>
      )}
    </div>
  );
}
