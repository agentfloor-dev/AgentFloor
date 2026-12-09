// Rosa's first-day quests, under the task box until all five are done (or you put them away).
import { QUESTS, doneCount } from "../../shared/quests";
import { portrait } from "../chatapp/portrait";
import { useHandoffs } from "../handoffs";
import { useProgress } from "../progress/progress";
import { useStore } from "../store";
import { useWrapped } from "../wrapped/wrapped";
import { currentQuests, questsUi, useQuests } from "./quests";

export function QuestCard() {
  // what the quests read: re-render when any of it changes
  useProgress((s) => s.p.counts);
  useHandoffs((s) => s.list.length);
  useWrapped((s) => s.open);
  const { floors, hidden } = useQuests();
  const running = useStore((s) => s.running);
  void floors;
  const d = currentQuests();
  const n = doneCount(d);
  if (hidden || n >= QUESTS.length) return null;
  return (
    <div className="quest-card">
      <div className="quest-top">
        <img src={portrait("rosa", 30)} width={30} height={30} alt="" />
        <span className="quest-k">Rosa's first-day quests · {n} of {QUESTS.length}</span>
        <button type="button" className="link-btn small" onClick={questsUi.hide} aria-label="Put the quests away">Hide</button>
      </div>
      <div className="quest-bar"><i style={{ width: `${(n / QUESTS.length) * 100}%` }} /></div>
      <ul>
        {QUESTS.map((q) => (
          <li key={q.id} className={d[q.id] ? "done" : ""}>
            <span className="quest-box" aria-hidden="true">{d[q.id] ? "✓" : ""}</span>
            <span className="quest-t" title={q.hint}>{q.title}</span>
            {!d[q.id] && (
              <button type="button" className="btn small" disabled={running} onClick={() => questsUi.start(q.id)}>
                Show me
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
