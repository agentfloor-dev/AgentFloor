// The "try it" stop in a leader's world: give the task right here, watch each step tick on the stage, and read the
// result without leaving the page. The run itself lives in stageTask.ts.
import { useState } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { portrait } from "../chatapp/portrait";
import { renderMarkdown } from "../markdown";
import type { Leader } from "./leaders";
import { stageTask, useStage } from "./stageTask";
import { AskPanel } from "./AskPanel";
import { useDraft } from "./Today";

/** The office with Podcast Studio picked and the topic typed in. */
const episodeLink = (topic: string) => `/office?task=${encodeURIComponent(topic.slice(0, 1500))}&out=podcast&from=meet`;

export function StagePanel({ L, onShareResult, onGoTo }: { L: Leader; onShareResult: (resultId: string) => void; onGoTo: (id: string) => void }) {
  const s = useStage();
  const name = TEAM_BY_ID[L.id].name;
  const [text, setText] = useState(() => {
    // "Try your own version" of today's task brings it here typed in
    const d = useDraft.getState();
    if (d.leader === L.id && d.text) {
      useDraft.setState({ leader: null, text: "" });
      return d.text;
    }
    return s.leader === L.id && s.status === "failed" ? s.task : "";
  });
  const [tab, setTab] = useState<"task" | "ask">("task");
  const mine = s.leader === L.id;
  const busyElsewhere = s.status === "running" && !mine;

  if (mine && s.status === "running") {
    const done = s.steps.filter((x) => x.state !== "now").length;
    return (
      <>
        <p className="mt-no">
          <b>04</b> · ON IT
        </p>
        <h1 className="mt-h-sm">The team is on it</h1>
        <p className="mt-sub mt-quote">“{s.task.length > 120 ? `${s.task.slice(0, 118)}…` : s.task}”</p>
        <ol className="mt-stage-steps mt-scroll" aria-live="polite">
          {s.steps.map((x, k) => (
            <li key={k} className={x.state}>
              <img src={portrait(x.who, 48)} alt="" width={30} height={30} />
              <span>
                <b>{TEAM_BY_ID[x.who]?.name ?? x.who}</b> {x.label}
              </span>
              <i aria-hidden="true">{x.state === "done" ? "✓" : x.state === "failed" ? "!" : ""}</i>
            </li>
          ))}
        </ol>
        <div className="mt-stage-foot">
          <span className="mt-sub">
            {done} of {s.steps.length} done · usually a minute or two
          </span>
          <button type="button" className="mt-ghost mt-small" onClick={() => stageTask.reset()}>
            Stop
          </button>
        </div>
      </>
    );
  }

  if (mine && s.status === "done") {
    return (
      <>
        <p className="mt-no">
          <b>04</b> · DONE
        </p>
        <h1 className="mt-h-sm">Here it is</h1>
        <div className="mt-result mt-scroll" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.markdown) }} />
        <div className="mt-cta mt-stage-actions">
          {L.id === "quinn" && (
            <a className="mt-btn" href={episodeLink(s.task)}>
              Make the whole episode in the office
            </a>
          )}
          <a className={L.id === "quinn" ? "mt-ghost" : "mt-btn"} href={`/office?show=${encodeURIComponent(s.resultId ?? "")}`}>
            Open it in the office
          </a>
          <button type="button" className="mt-ghost" onClick={() => s.resultId && onShareResult(s.resultId)}>
            Share this result
          </button>
          <button type="button" className="mt-link" onClick={() => stageTask.reset()}>
            Another task
          </button>
        </div>
        <p className="mt-sub">{L.id === "quinn" ? "Kept in this browser, in My work. The whole episode (Nina and Max's voices, a cover, chapters and a feed for your show) is made in the office, on floor 5." : "Kept in this browser, in My work. The office can turn it into more: a site, an app, a file."}</p>
      </>
    );
  }

  return (
    <>
      <p className="mt-no">
        <b>04</b> · TRY IT
      </p>
      <h1 className="mt-h-sm">{tab === "task" ? `Give ${name} a task` : `Ask ${name}`}</h1>
      <div className="mt-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "task"} className={tab === "task" ? "on" : ""} onClick={() => setTab("task")}>
          Give a task
        </button>
        <button type="button" role="tab" aria-selected={tab === "ask"} className={tab === "ask" ? "on" : ""} onClick={() => setTab("ask")}>
          Ask a question
        </button>
      </div>
      {tab === "ask" ? (
        <AskPanel L={L} />
      ) : (
        <>
      {mine && s.status === "failed" && <p className="mt-stage-err">{s.error}</p>}
      {busyElsewhere ? (
        <p className="mt-sub">
          Your task is with {TEAM_BY_ID[s.leader as keyof typeof TEAM_BY_ID]?.name ?? "the team"} right now.{" "}
          <button type="button" className="mt-link" onClick={() => onGoTo(s.leader!)}>
            Watch it
          </button>
        </p>
      ) : (
        <form
          className="mt-stage-form"
          onSubmit={(ev) => {
            ev.preventDefault();
            void stageTask.run(L, text);
          }}
        >
          <textarea
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            placeholder={`e.g. ${L.tries[0]}`}
            rows={2}
            maxLength={4000}
            aria-label={`Your task for ${name}`}
          />
          <div className="mt-chips">
            {L.tries.map((q) => (
              <button type="button" key={q} onClick={() => setText(q)}>
                {q}
              </button>
            ))}
          </div>
          <div className="mt-stage-foot">
            <button type="submit" className="mt-btn" disabled={text.trim().length < 3}>
              Give it to {name}
            </button>
            {mine && s.quota && (
              <a className="mt-link" href="/office">
                Open the office
              </a>
            )}
          </div>
        </form>
      )}
      <p className="mt-sub">
        Free, no sign-up. You watch it happen here.
        {L.id === "quinn" && (
          <>
            {" "}Want the whole episode, recorded?{" "}
            <a className="mt-link" href={episodeLink(text.trim() || L.tries[0])}>
              Make it in the office
            </a>
          </>
        )}
      </p>
        </>
      )}
    </>
  );
}
