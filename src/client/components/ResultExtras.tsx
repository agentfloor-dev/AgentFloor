import { useState } from "react";
import { workersOf } from "../trust/approval";
import { memory } from "../trust/memory";
import { services } from "../services";
import { speak, useSpeech } from "../speech";
import { actions, useStore, type Result } from "../store";
import { SendTo } from "./SendTo";
import { presentUi } from "../present";

const CONTEXT_MAX = 10_500;

/** The previous result as reference material for a follow-up task. */
function asContext(tag: string, r: Result, note: string): string {
  const body = r.markdown.length > CONTEXT_MAX ? `${r.markdown.slice(0, CONTEXT_MAX)}\n\n[…shortened]` : r.markdown;
  return `<${tag} title="${r.title.replace(/"/g, "'")}">\n${body}\n</${tag}>\n\n${note}`;
}

const REVISE_PRESETS = ["Make it shorter", "Add more detail", "Make it friendlier", "Make it more formal", "Turn it into bullet points", "Fix the grammar and spelling"];

/** Ask the team to change a result (Leo for a plain document, the whole team for a kit). Your words are remembered by everyone who worked on it. */
export function askForChanges(r: Result, text: string) {
  const f = text.trim();
  if (f.length < 3 || !services.tasks) return;
  for (const id of workersOf(r)) memory.add(id, f, "feedback");
  if (!r.extra && services.docs) {
    void services.docs.reviseResult(r.id, f.slice(0, 800));
    actions.toast("Leo is on it. The new version shows up as a new result.");
    return;
  }
  const note = `The visitor asked for changes to the previous result above: "${f}". Rework it: keep what works, change what was asked, and deliver the complete revised version (not only the changes). Start with a level-1 heading: the original title followed by "(revised)". End with one short italic line crediting who revised it.`;
  void services.tasks.run(`Revise "${r.title}": ${f}`.slice(0, 3900), asContext("previous_result", r, note));
}

/** Follow-ups on a result: ask for changes, make a content kit, hear it read out loud. */
export function ResultExtras({ r }: { r: Result }) {
  const running = useStore((s) => s.running);
  const meeting = useStore((s) => s.meeting !== null);
  const speech = useSpeech();
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState("");
  const isSite = r.extra?.kind === "site" || r.extra?.kind === "app";
  const busy = running || meeting || !services.tasks;
  const key = `result:${r.id}`;
  const voice = r.markdown.includes("Handled by Lucia") ? "lucia" : "jason";

  // a plain document: Leo revises it in one step (quick); a kit or anything with extras goes to the whole team
  const quick = !r.extra;
  const revise = (text = feedback) => {
    const f = text.trim();
    if (f.length < 3 || busy) return;
    askForChanges(r, f);
    setRevising(false);
    setFeedback("");
  };

  const contentKit = () => {
    if (busy) return;
    const note =
      "Create a ready-to-post content kit from the source result above: 1) an X thread of 5 to 7 posts, each under 280 characters, the first one a strong hook; 2) one LinkedIn post of 150 to 250 words; 3) an Instagram caption with up to 8 relevant hashtags; 4) ONE image to go with it (Pablo paints it, Kenji may brief him). Keep the facts of the source, write in its language, and put each piece under its own heading so it's easy to copy.";
    void services.tasks!.run(`Turn "${r.title}" into a social media content kit`.slice(0, 3900), asContext("source_result", r, note));
    actions.toast("Chloe and Pablo are on your content kit (it uses one task and one image).");
  };

  return (
    <div className="result-extras">
      <div className="result-actions">
        {!isSite && (
          <button type="button" className={`btn small ${revising ? "primary" : ""}`} disabled={busy} onClick={() => setRevising((v) => !v)} title={quick ? "Shorter, friendlier, as bullets, or in your own words: Leo revises it" : "Tell Jason what to change and the team reworks it"}>
            ✏️ Ask for changes
          </button>
        )}
        {!isSite && r.extra?.kind !== "images" && (
          <button type="button" className="btn small" disabled={busy} onClick={contentKit} title="An X thread, a LinkedIn post, an Instagram caption and an image">
            📣 Content kit
          </button>
        )}
        <button type="button" className={`btn small ${speech.playing === key ? "primary" : ""}`} onClick={() => void speak(key, `${r.title}. ${r.markdown}`, voice, 700)} title="Hear the start of this result">
          {speech.loading === key ? "Loading…" : speech.playing === key ? "■ Stop" : "🔊 Read aloud"}
        </button>
        {!isSite && r.extra?.kind !== "images" && (
          <button type="button" className="btn small" disabled={busy} onClick={() => presentUi.start(r)} title="The people who made it present it in the meeting room, slide by slide, out loud (one read-aloud per slide)">
            ▶ Present it
          </button>
        )}
        <SendTo r={r} />
      </div>
      {revising && (
        <div className="revise-box">
          {quick && (
            <div className="revise-chips">
              {REVISE_PRESETS.map((p) => (
                <button key={p} type="button" className="chip" disabled={busy} onClick={() => revise(p)}>
                  {p}
                </button>
              ))}
            </div>
          )}
          <label htmlFor="revise-text" className="small muted">
            {quick ? "Or say what to change" : "What should the team change?"}
          </label>
          <textarea
            id="revise-text"
            rows={2}
            maxLength={1500}
            value={feedback}
            placeholder="e.g. Make it shorter and friendlier, and add a pricing table"
            onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                revise();
              }
            }}
          />
          <div className="revise-row">
            <span className="small muted">Uses one task. The revised version arrives as a new result.</span>
            <button type="button" className="btn small primary" disabled={busy || feedback.trim().length < 3} onClick={() => revise()}>
              {quick ? "Revise" : "Send to Jason"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
