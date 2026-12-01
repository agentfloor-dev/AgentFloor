import { useEffect, useRef, useState } from "react";
import { clock, MEETING_MINUTES, meetingSecondsFrom, parseTextTemplate, speakerName, type MinutesTemplate } from "../../shared/meeting";
import { downloadBlob, isTaggedDocx, sampleTemplateDocx, sectionsFromDocx } from "../meeting/docx";
import type { MeetingRunner } from "../meeting/flow";
import { MeetingRecorder } from "../meeting/recorder";
import { deleteTemplate, loadTemplates, putFile, saveTemplate } from "../meeting/templates";
import { actions, useStore, type MeetingState } from "../store";
import { Avatar } from "./bits";

export function MeetingModal({ runner }: { runner: MeetingRunner }) {
  const m = useStore((s) => s.meeting);
  if (!m) return null;
  const busy = m.step === "transcribing" || m.step === "writing";
  if (m.minimized) return <MeetingPill m={m} runner={runner} />;
  return (
    <div className="modal-backdrop" role="presentation">
      <section className="card modal meeting-modal" role="dialog" aria-modal="true" aria-label="Meeting recorder">
        <header className="modal-head">
          <Avatar id="grace" size={40} />
          <div>
            <h2>Meeting recorder</h2>
            <p className="muted small">Grace turns your meeting into minutes.</p>
          </div>
          {m.step !== "setup" && (
            <button type="button" className="icon-btn" aria-label="Minimize and watch the office" title="Minimize and watch the office" onClick={() => runner.minimize(true)}>
              –
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={() => runner.close()}>×</button>
        </header>
        <Steps step={m.step} />
        {m.error && <p className="notice error" role="alert">{m.error}</p>}
        <div className="modal-body">
          {m.step === "setup" && <Setup m={m} runner={runner} />}
          {m.step === "recording" && <Recording m={m} runner={runner} />}
          {m.step === "stopped" && <Stopped m={m} runner={runner} />}
          {m.step === "transcribing" && <Working text="Grace is transcribing the meeting and telling the voices apart…" />}
          {m.step === "speakers" && <Speakers m={m} runner={runner} />}
          {m.step === "writing" && <Working text="Grace is writing the minutes and Jason is reviewing them…" />}
        </div>
      </section>
    </div>
  );
}

/** The recorder collapsed to a small card, so the visitor can watch Grace and Jason work. */
function MeetingPill({ m, runner }: { m: MeetingState; runner: MeetingRunner }) {
  const needsYou = m.step === "speakers" || m.step === "stopped" || !!m.error;
  const text =
    m.error
      ? "Needs your attention"
      : m.step === "recording"
        ? `${m.paused ? "Paused" : "Recording"} · ${clock(m.elapsed)}`
        : m.step === "stopped"
          ? "Recording ready to process"
          : m.step === "transcribing"
            ? "Grace is transcribing…"
            : m.step === "speakers"
              ? "Name the speakers to continue"
              : "Writing minutes…";
  return (
    <div className={`card meeting-pill ${needsYou ? "attention" : ""}`} role="status">
      <Avatar id="grace" size={34} />
      <div className="pill-text">
        <b>Meeting</b>
        <span className="muted small">{text}</span>
      </div>
      {(m.step === "transcribing" || m.step === "writing") && <span className="spinner small" aria-hidden="true" />}
      {m.step === "recording" && (
        <button type="button" className="btn small" onClick={() => void runner.stopRecording()}>End</button>
      )}
      <button type="button" className="btn small primary" onClick={() => runner.minimize(false)}>Open</button>
    </div>
  );
}

const STEP_LABELS: [MeetingState["step"][], string][] = [
  [["setup"], "Setup"],
  [["recording", "stopped"], "Record"],
  [["transcribing", "speakers"], "Speakers"],
  [["writing"], "Minutes"],
];

function Steps({ step }: { step: MeetingState["step"] }) {
  const current = STEP_LABELS.findIndex(([s]) => s.includes(step));
  return (
    <ol className="steps" aria-label="Progress">
      {STEP_LABELS.map(([, label], i) => (
        <li key={label} className={i < current ? "done" : i === current ? "active" : ""} aria-current={i === current ? "step" : undefined}>
          <span>{i + 1}</span> {label}
        </li>
      ))}
    </ol>
  );
}

function Working({ text }: { text: string }) {
  return (
    <div className="working">
      <div className="spinner" aria-hidden="true" />
      <p>{text}</p>
      <p className="muted small">You can minimize this window (–) and watch it happen in the office. We'll notify you when it's done.</p>
    </div>
  );
}

function setInfo(field: keyof MeetingState["info"], value: string) {
  useStore.setState((s) => (s.meeting ? { meeting: { ...s.meeting, info: { ...s.meeting.info, [field]: value } } } : {}));
}

function setMeeting(p: Partial<MeetingState>) {
  useStore.setState((s) => (s.meeting ? { meeting: { ...s.meeting, ...p } } : {}));
}

function Setup({ m, runner }: { m: MeetingState; runner: MeetingRunner }) {
  const quota = useStore((s) => s.quota);
  const left = quota ? Math.max(0, quota.limits.meeting - quota.used.meeting) : null;
  const mins = meetingSecondsFrom(quota?.meetingMinutes) / 60;
  const longer =
    mins < MEETING_MINUTES[1]
      ? ` Holders get ${MEETING_MINUTES[1]} min, Supporters ${MEETING_MINUTES[2]}.`
      : mins < MEETING_MINUTES[2]
        ? ` Supporters get ${MEETING_MINUTES[2]} min.`
        : "";
  const [templates, setTemplates] = useState<MinutesTemplate[]>(loadTemplates);
  const [consent, setConsent] = useState(false);
  const [manage, setManage] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tabOk = MeetingRecorder.tabSupported();
  const canStart = consent && left !== 0;

  return (
    <div className="setup">
      <div className="grid2">
        <label>
          <span>Meeting title</span>
          <input value={m.info.title} maxLength={200} onChange={(e) => setInfo("title", e.target.value)} />
        </label>
        <label>
          <span>Date</span>
          <input value={m.info.date} maxLength={40} onChange={(e) => setInfo("date", e.target.value)} />
        </label>
      </div>
      <label>
        <span>Attendees <em className="muted">(optional, helps name the speakers)</em></span>
        <input value={m.info.attendees} maxLength={1000} placeholder="e.g. Maria, Tom, Aisha" onChange={(e) => setInfo("attendees", e.target.value)} />
      </label>
      <label>
        <span>Agenda <em className="muted">(optional)</em></span>
        <textarea rows={2} value={m.info.agenda} maxLength={3000} onChange={(e) => setInfo("agenda", e.target.value)} />
      </label>
      <div className="grid2">
        <label>
          <span>Minutes template</span>
          <select value={m.templateId} onChange={(e) => setMeeting({ templateId: e.target.value })}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.docx ? " (Word)" : t.builtIn ? "" : " (custom)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Minutes language</span>
          <select value={m.language} onChange={(e) => setMeeting({ language: e.target.value })}>
            <option value="">Same as the meeting</option>
            {["English", "Bahasa Indonesia", "Spanish", "French", "German", "Portuguese", "Japanese", "Chinese", "Arabic", "Hindi"].map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="btn ghost small" aria-expanded={manage} onClick={() => setManage((v) => !v)}>
        {manage ? "Hide template manager" : "Manage templates (your own text or Word template)"}
      </button>
      {manage && <TemplateManager onChange={(list, selectId) => { setTemplates(list); if (selectId) setMeeting({ templateId: selectId }); }} />}

      <fieldset className="source">
        <legend>What should Grace listen to?</legend>
        <label className="radio">
          <input type="radio" name="src" checked={m.source === "mic"} onChange={() => setMeeting({ source: "mic" })} />
          <span><b>Microphone</b><em className="muted small">For meetings in the room</em></span>
        </label>
        <label className={`radio ${tabOk ? "" : "disabled"}`}>
          <input type="radio" name="src" disabled={!tabOk} checked={m.source === "mic+tab"} onChange={() => setMeeting({ source: "mic+tab" })} />
          <span>
            <b>Microphone + online meeting tab</b>
            <em className="muted small">
              {tabOk ? "For Google Meet or Zoom in the browser: pick the meeting tab and tick “Share tab audio”." : "Available in desktop Chrome or Edge."}
            </em>
          </span>
        </label>
      </fieldset>

      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Everyone in this meeting agrees to be recorded. The audio is transcribed by our speech-to-text provider and is not stored.</span>
      </label>

      <div className="modal-actions">
        <span className="muted small">
          {left === null ? "" : left > 0 ? `${left} free meeting (up to ${mins} min) left today.${longer}` : "No free meetings left today."}
        </span>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept="audio/*,video/mp4,video/webm,video/quicktime,.mp3,.m4a,.wav,.webm,.ogg,.mp4"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void runner.useUpload(f);
          }}
        />
        <button type="button" className="btn" disabled={!canStart} onClick={() => fileRef.current?.click()}>
          Upload a recording
        </button>
        <button type="button" className="btn primary" disabled={!canStart} onClick={() => void runner.startRecording()}>
          Start recording
        </button>
      </div>
    </div>
  );
}

function Recording({ m, runner }: { m: MeetingState; runner: MeetingRunner }) {
  const quota = useStore((s) => s.quota);
  const max = m.maxSeconds ?? meetingSecondsFrom(quota?.meetingMinutes);
  const remaining = max - m.elapsed;
  const bars = 24;
  return (
    <div className="recording">
      <div className={`rec-dot ${m.paused ? "paused" : ""}`} aria-hidden="true" />
      <p className="rec-time" aria-live="off">
        {clock(m.elapsed)} <span className="muted">/ {clock(max)}</span>
      </p>
      <div className="meter" aria-hidden="true">
        {Array.from({ length: bars }, (_, i) => (
          <span key={i} style={{ height: `${Math.max(6, Math.min(100, m.level * 100 * (0.55 + 0.45 * Math.sin((i / bars) * Math.PI))))}%` }} />
        ))}
      </div>
      <p className="muted small" role="status">
        {m.paused ? "Paused" : remaining <= 60 ? `Less than a minute left (${Math.ceil(remaining)}s)` : "Recording… Grace is listening in the meeting room."}
      </p>
      <div className="modal-actions center">
        {m.paused ? (
          <button type="button" className="btn" onClick={() => runner.resume()}>Resume</button>
        ) : (
          <button type="button" className="btn" onClick={() => runner.pause()}>Pause</button>
        )}
        <button type="button" className="btn primary" onClick={() => void runner.stopRecording()}>End meeting</button>
      </div>
    </div>
  );
}

function Stopped({ m, runner }: { m: MeetingState; runner: MeetingRunner }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!m.audio) return;
    const u = URL.createObjectURL(m.audio);
    setUrl(u);
    return () => {
      setUrl("");
      URL.revokeObjectURL(u);
    };
  }, [m.audio]);
  return (
    <div className="stopped">
      <p>
        <b>{m.audioName}</b>
        {m.elapsed > 0 && <span className="muted"> · {clock(m.elapsed)}</span>}
      </p>
      {url && <audio controls src={url} className="player" />}
      <p className="muted small">Ready? Grace will transcribe it, tell the speakers apart and then write the minutes. This uses your free meeting for today.</p>
      <div className="modal-actions">
        <button type="button" className="btn ghost" onClick={() => runner.discardRecording()}>Discard</button>
        <button type="button" className="btn primary" onClick={() => void runner.transcribe()}>
          {m.token ? "Try again" : "Process meeting"}
        </button>
      </div>
    </div>
  );
}

function Speakers({ m, runner }: { m: MeetingState; runner: MeetingRunner }) {
  const [suggesting, setSuggesting] = useState(false);
  const t = m.transcript!;
  const speakers = [...new Set(t.segments.map((s) => s.speaker))].sort((a, b) => a - b);
  const attendees = m.info.attendees.split(/[,;\n]/).map((a) => a.trim()).filter(Boolean);
  return (
    <div className="speakers">
      <p>
        Grace heard <b>{speakers.length}</b> {speakers.length === 1 ? "voice" : "different voices"} in {clock(t.duration)}. Who is who?
      </p>
      <datalist id="attendee-list">
        {attendees.map((a) => <option key={a} value={a} />)}
      </datalist>
      <ul className="speaker-list">
        {speakers.map((sp) => {
          const samples = t.segments.filter((s) => s.speaker === sp).slice(0, 2);
          return (
            <li key={sp}>
              <label>
                <span className="speaker-tag">Speaker {sp + 1}</span>
                <input
                  list="attendee-list"
                  placeholder={`Name for Speaker ${sp + 1}`}
                  value={m.names[sp] ?? ""}
                  maxLength={60}
                  onChange={(e) => runner.setName(sp, e.target.value)}
                />
              </label>
              {samples.map((s, i) => (
                <p key={i} className="sample">
                  <time>{clock(s.start)}</time> “{s.text.length > 140 ? `${s.text.slice(0, 139)}…` : s.text}”
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      <details className="transcript-preview">
        <summary>Show full transcript</summary>
        <div>
          {t.segments.map((s, i) => (
            <p key={i}>
              <time>{clock(s.start)}</time> <b>{speakerName(m.names, s.speaker)}:</b> {s.text}
            </p>
          ))}
        </div>
      </details>
      <div className="modal-actions">
        <button
          type="button"
          className="btn"
          disabled={suggesting}
          onClick={async () => {
            setSuggesting(true);
            await runner.suggestNames();
            setSuggesting(false);
          }}
        >
          {suggesting ? "Grace is listening for names…" : "Ask Grace to suggest names"}
        </button>
        <button type="button" className="btn primary" onClick={() => void runner.writeMinutes()}>
          Write the minutes
        </button>
      </div>
    </div>
  );
}

function TemplateManager({ onChange }: { onChange: (list: MinutesTemplate[], selectId?: string) => void }) {
  const [list, setList] = useState<MinutesTemplate[]>(loadTemplates);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const custom = list.filter((t) => !t.builtIn);
  const preview = text.trim() ? parseTextTemplate(text) : [];
  const update = (l: MinutesTemplate[], selectId?: string) => {
    setList(l);
    onChange(l, selectId);
  };

  const addText = () => {
    if (!preview.length) return;
    const t: MinutesTemplate = { id: `t-${crypto.randomUUID().slice(0, 8)}`, name: name.trim() || "My template", description: "Custom template", sections: preview };
    update(saveTemplate(t), t.id);
    setName("");
    setText("");
    actions.toast("Template saved in this browser.");
  };

  const addDocx = async (file: File) => {
    if (!/\.docx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      actions.toast("Please choose a .docx file under 5 MB.");
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const tagged = isTaggedDocx(buf);
      const sections = tagged ? loadTemplates()[0].sections : sectionsFromDocx(buf);
      if (!sections.length) {
        actions.toast("We couldn't find headings in that file. Use Heading styles, or tags like {summary} (see the sample).");
        return;
      }
      const id = `w-${crypto.randomUUID().slice(0, 8)}`;
      await putFile(id, buf);
      const t: MinutesTemplate = {
        id,
        name: file.name.replace(/\.docx$/i, "").slice(0, 80),
        description: tagged ? "Word template with tags" : "Word template (layout from your file)",
        sections,
        docx: tagged ? "tagged" : "styled",
      };
      update(saveTemplate(t), id);
      actions.toast(tagged ? "Word template saved. Tags will be filled in." : `Word template saved with ${sections.length} sections from its headings.`);
    } catch {
      actions.toast("That file couldn't be read as a Word document.");
    }
  };

  return (
    <div className="template-manager">
      <div className="tm-col">
        <b>Your own outline</b>
        <p className="muted small">Paste your format. Each heading becomes a section that Grace fills in.</p>
        <input placeholder="Template name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <textarea
          rows={5}
          value={text}
          placeholder={"# Opening\n# Discussion\n# Decisions\n# Action Items\n# Next Meeting"}
          onChange={(e) => setText(e.target.value)}
        />
        {preview.length > 0 && <p className="muted small">Sections: {preview.map((s) => s.title).join(" · ")}</p>}
        <button type="button" className="btn small primary" disabled={!preview.length} onClick={addText}>Save template</button>
      </div>
      <div className="tm-col">
        <b>Word template (.docx)</b>
        <p className="muted small">
          Upload your office's minutes template. If it has tags like <code>{"{title}"}</code>, <code>{"{summary}"}</code> or <code>{"{#decisions}{.}{/decisions}"}</code>, they're filled in exactly. Otherwise
          its headings become sections and the result keeps its styles, header and footer.
        </p>
        <label className="btn small file-btn">
          Upload .docx
          <input type="file" accept=".docx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addDocx(f); }} />
        </label>
        <button type="button" className="btn small ghost" onClick={() => downloadBlob(sampleTemplateDocx(), "agentfloor-sample-template.docx")}>
          Download sample template
        </button>
        {custom.length > 0 && (
          <ul className="tm-list">
            {custom.map((t) => (
              <li key={t.id}>
                <span>{t.name} <em className="muted small">{t.docx ? "Word" : "text"} · {t.sections.length} sections</em></span>
                <button type="button" className="icon-btn" aria-label={`Delete template ${t.name}`} onClick={async () => update(await deleteTemplate(t.id))}>×</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
