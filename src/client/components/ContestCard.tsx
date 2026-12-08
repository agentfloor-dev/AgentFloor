// The Holiday Build Contest under the task box while entries are open: how long is left, today's brief to start
// from, and the way in. It steps aside once you've entered as many as you can.
import { CONTEST, ENTRY_LABEL, ideaOfDay } from "../../shared/contest";
import { contestNudge, useContestMe } from "../contestNudge";
import { localDay } from "../progress/xp";
import { useStore } from "../store";

export function ContestCard() {
  const entries = useContestMe((s) => s.entries);
  const running = useStore((s) => s.running);
  if (!contestNudge.open() || !contestNudge.canEnter()) return null;
  const idea = ideaOfDay(localDay());
  return (
    <div className="contest-card">
      <div className="contest-card-top">
        <span className="contest-card-k">🏆 {CONTEST.title} · {contestNudge.label()}</span>
        <a href="/contest" target="_blank" rel="noopener" className="small">Entries</a>
      </div>
      <p className="small">
        {entries ? `You're in with ${entries}. Room for one more.` : "Build a website, app, game or poster here and enter it. Everyone votes; the top three win prizes at the party on December 19."}
      </p>
      <div className="contest-card-idea">
        <div>
          <span className="muted small">Today's brief · {ENTRY_LABEL[idea.kind]}</span>
          <b>{idea.title}</b>
        </div>
        <button type="button" className="btn small primary" disabled={running} onClick={() => contestNudge.start(idea)} title={idea.brief}>
          Start it
        </button>
      </div>
    </div>
  );
}
