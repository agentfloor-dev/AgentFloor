import { useState } from "react";
import { api, ApiFailure } from "../api";
import { slugify } from "../markdown";
import { downloadBlob, fillTaggedDocx, markdownToDocx, tagData } from "../meeting/docx";
import { actionItemsXlsx, transcriptToText } from "../meeting/outputs";
import { getFile } from "../meeting/templates";
import { services } from "../services";
import { actions, useStore, type Result } from "../store";
import type { ActionItem } from "../../shared/meeting";
import { board } from "../board/board";

export function MeetingActions({ r }: { r: Result & { meeting: NonNullable<Result["meeting"]> } }) {
  const mt = r.meeting;
  const running = useStore((s) => s.running);
  const quota = useStore((s) => s.quota);
  const [email, setEmail] = useState<{ subject: string; body: string } | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [showTeam, setShowTeam] = useState(false);
  const aiItems = mt.minutes.actionItems.filter((a) => a.aiCanHelp && a.aiTask.trim());
  const humanItems = mt.minutes.actionItems.filter((a) => !(a.aiCanHelp && a.aiTask.trim()));
  const [picked, setPicked] = useState<Set<number>>(() => new Set(aiItems.map((_, i) => i)));
  const base = slugify(r.title);
  const tasksLeft = quota ? quota.limits.task - quota.used.task : 1;

  const docx = async () => {
    try {
      let blob: Blob;
      const file = mt.template.docx ? await getFile(mt.template.id) : undefined;
      if (file && mt.template.docx === "tagged") blob = fillTaggedDocx(file, tagData(mt.minutes, mt.info, r.markdown));
      else blob = markdownToDocx(r.markdown, file);
      downloadBlob(blob, `${base}.docx`);
    } catch (err) {
      console.error(err);
      actions.toast("Couldn't build the Word file from that template. Downloading a standard version instead.");
      downloadBlob(markdownToDocx(r.markdown), `${base}.docx`);
    }
  };

  const draftEmail = async () => {
    setEmailBusy(true);
    try {
      const res = await api.followUpEmail(mt.token, r.markdown.slice(0, 30000), mt.info);
      setEmail({ subject: res.subject, body: res.body });
      actions.log("Leo drafted a follow-up email for the meeting.", "leo");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Couldn't draft the email.");
    } finally {
      setEmailBusy(false);
    }
  };

  const canGive = !running && tasksLeft > 0;

  /** One team task for these items, with the minutes as context. */
  const giveToTeam = (chosen: ActionItem[]) => {
    if (!chosen.length || !services.tasks) return;
    const head = chosen.length === 1 ? "Work on this action item" : "Work on these action items";
    const task = `${head} from our meeting "${mt.info.title}":\n${chosen
      .map((a, i) => `${i + 1}. ${a.aiTask}${a.due && a.due !== "Not set" ? ` (needed by ${a.due})` : ""}`)
      .join("\n")}`.slice(0, 3900);
    setShowTeam(false);
    void services.tasks.run(task, r.markdown, { source: "meeting" });
  };

  const startTeam = () => giveToTeam(aiItems.filter((_, i) => picked.has(i)));

  return (
    <div className="meeting-actions">
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => void docx()}>
          Minutes .docx{mt.template.docx ? " (your template)" : ""}
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => downloadBlob(new Blob([transcriptToText(mt.transcript, mt.names, mt.info)], { type: "text/plain;charset=utf-8" }), `${base}-transcript.txt`)}
        >
          Transcript .txt
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!mt.minutes.actionItems.length}
          onClick={async () => downloadBlob(await actionItemsXlsx(mt.minutes.actionItems, r.title), `${base}-action-items.xlsx`)}
        >
          Action items .xlsx
        </button>
        <button type="button" className="btn small" disabled={emailBusy} onClick={() => void draftEmail()}>
          {emailBusy ? "Leo is writing…" : "Follow-up email"}
        </button>
      </div>
      {mt.template.docx === "tagged" && <p className="muted small">Word download fills your template's tags. Edits made here appear in the Markdown version.</p>}

      {email && (
        <div className="email-draft">
          <p><b>Subject:</b> {email.subject}</p>
          <pre>{email.body}</pre>
          <div className="result-actions">
            <a className="btn small primary" href={`mailto:?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body.slice(0, 1800))}`}>
              Open in email
            </a>
            <button type="button" className="btn small" onClick={() => void navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`).then(() => actions.toast("Email copied."))}>
              Copy
            </button>
          </div>
        </div>
      )}

      {mt.minutes.actionItems.length > 0 && (
        <div className="team-offer">
          <div className="offer-head">
            <span><b>Jason:</b> Want the team to start on these action items?</span>
            <button type="button" className="btn small" aria-expanded={showTeam} onClick={() => setShowTeam((v) => !v)}>
              {showTeam ? "Hide" : "Choose items"}
            </button>
          </div>
          {showTeam && (
            <>
              {aiItems.length > 0 ? (
                <ul className="offer-list">
                  {aiItems.map((a, i) => (
                    <li key={i} className="offer-item">
                      <label>
                        <input
                          type="checkbox"
                          checked={picked.has(i)}
                          onChange={() =>
                            setPicked((p) => {
                              const n = new Set(p);
                              if (n.has(i)) n.delete(i);
                              else n.add(i);
                              return n;
                            })
                          }
                        />
                        <span>
                          {a.task} <em className="muted small">({a.owner}{a.due && a.due !== "Not set" ? `, ${a.due}` : ""})</em>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="btn small"
                        disabled={!canGive}
                        title={running ? "The team is busy with a task." : tasksLeft <= 0 ? "No team tasks left today." : "Start a team task for just this item."}
                        onClick={() => giveToTeam([a])}
                      >
                        Give to the team
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">None of these look like work the AI team can do.</p>
              )}
              {humanItems.length > 0 && (
                <>
                  <p className="label">For your team</p>
                  <ul className="offer-list human">
                    {humanItems.map((a, i) => (
                      <li key={i}>{a.task} <em className="muted small">({a.owner})</em></li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      for (const a of humanItems) board.add(`${a.task}${a.owner && a.owner !== "Not set" ? ` (${a.owner})` : ""}`, "meeting");
                      actions.toast(`Added ${humanItems.length} item${humanItems.length > 1 ? "s" : ""} to the task board.`);
                    }}
                  >
                    Add these to the task board
                  </button>
                </>
              )}
              <div className="result-actions">
                <button type="button" className="btn small primary" disabled={!canGive || picked.size === 0} onClick={startTeam}>
                  Start team work ({picked.size})
                </button>
                <span className="muted small">Uses 1 team task{tasksLeft <= 0 ? ": none left today" : ""}.</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
