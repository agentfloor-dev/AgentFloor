import { useEffect, useMemo, useState } from "react";
import { coldOpen, CREATIVE_CUTS, CREATIVE_SECTIONS, hookTest, scriptCues, scriptToSrt, tables, VOICEOVER_VOICES, type CreativeRole, type VoiceoverVoice } from "../../shared/creative";
import { TEAM_BY_ID } from "../../shared/team";
import { ApiFailure } from "../api";
import { currentVoice, recordVoice, useMedia } from "../creative/level2";
import { SendTrailer } from "./FloorsUpPass";
import { makeColdOpen, wavBlob } from "../creative/media";
import { tablesToXlsx } from "../docs/workbook";
import { labeledPng } from "../images/pablo";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { AnimaticBox, ShortsBox, StoryboardBox, ThumbTestBox, ZipBox } from "./CreativeLevelUp";
import { LaunchItButton } from "./LaunchItButton";

type Creative = Extract<ResultExtra, { kind: "creative" }>;

const sectionOf = (kit: Creative, role: CreativeRole) => kit.sections.find((s) => s.role === role);
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");

/** A video kit: the hook test, the studio's media (storyboard, voice, animatic, thumbnails, Shorts, cold open), one ZIP, cuts and changes. */
export function CreativeExtras({ r, kit }: { r: Result; kit: Creative }) {
  const base = slugify(r.title) || "content-kit";
  const script = sectionOf(kit, "script");
  const board = sectionOf(kit, "storyboard");
  const srt = script ? scriptToSrt(script.markdown) : null;
  const sheets = [
    script && tables(script.markdown)[0] ? { title: "Script", ...tables(script.markdown)[0] } : null,
    board && tables(board.markdown)[0] ? { title: "Storyboard", ...tables(board.markdown)[0] } : null,
  ].filter((s): s is { title: string; columns: string[]; rows: string[][] } => !!s);
  return (
    <div className="doc-extras launch-extras creative-extras">
      {kit.thumbnail && (
        <figure className="creative-thumb">
          <img src={kit.thumbnail.dataUrl} alt="The thumbnail Pablo painted from Valentina's brief" />
          <figcaption className="muted small">Thumbnail by Pablo, from Valentina's brief. Takes with the title on are below.</figcaption>
        </figure>
      )}
      {kit.thumbnailNote && <p className="muted small">{kit.thumbnailNote}</p>}
      <div className="launch-chips">
        {kit.sections.map((s) => (
          <button
            key={s.role}
            type="button"
            className="btn small ghost"
            onClick={() => {
              const first = /^##\s+(.+)$/m.exec(s.markdown)?.[1]?.trim() ?? s.title;
              const h = [...document.querySelectorAll("article.markdown h2")].find((x) => (x.textContent || "").trim() === first.replace(/[*_`]/g, ""));
              h?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            title={`By ${TEAM_BY_ID[s.who].name}`}
          >
            {s.title}
          </button>
        ))}
      </div>
      <HookTestCard kit={kit} />
      <div className="studio-media">
        <StoryboardBox r={r} kit={kit} base={base} />
        <VoicePanel r={r} kit={kit} base={base} />
        <AnimaticBox r={r} kit={kit} base={base} />
        <ThumbTestBox r={r} kit={kit} base={base} />
        <ShortsBox r={r} kit={kit} base={base} />
        <ColdOpenPanel kit={kit} base={base} />
        <ZipBox r={r} kit={kit} />
        <SendTrailer kit={kit} />
      </div>
      <div className="result-actions">
        {srt && (
          <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([srt], { type: "application/x-subrip" }), `${base}-captions.srt`)}>
            Captions (.srt)
          </button>
        )}
        {sheets.length > 0 && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx(sheets), `${base}-storyboard.xlsx`)}>
            Script and storyboard (.xlsx)
          </button>
        )}
        {kit.thumbnail && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await labeledPng(kit.thumbnail!), `${base}-thumbnail.png`)}>
            Thumbnail (.png)
          </button>
        )}
      </div>
      <CutsAndChanges r={r} kit={kit} />
      <LaunchItButton r={r} what={`the video: ${kit.idea}`} context={`<video>\n${r.markdown.slice(0, 6000)}\n</video>`} />
      <p className="muted small">Use PDF or Word above to download the whole kit. The captions open in CapCut, Premiere, DaVinci Resolve and YouTube. AI-generated: check facts and claims before you publish.</p>
    </div>
  );
}

// ---- Dante's hook test ---------------------------------------------------------------------------
function HookTestCard({ kit }: { kit: Creative }) {
  const concept = sectionOf(kit, "concept");
  const test = useMemo(() => (concept ? hookTest(concept.markdown) : null), [concept]);
  if (!test) return null;
  const max = test.columns.length * 5;
  return (
    <section className="studio-card hook-test" aria-label="Dante's hook test">
      <header>
        <b>Hook test</b>
        <span className="muted small">Dante scored the openings on {test.columns.join(", ").toLowerCase()}</span>
      </header>
      <ol>
        {test.hooks.map((h, i) => (
          <li key={i} className={i === test.winner ? "win" : ""}>
            <span className="hook-line">
              {i === test.winner && <em>Winner</em>}
              {h.hook}
            </span>
            <span className="hook-bar" aria-label={`${h.total} of ${max}`}>
              <i style={{ width: `${(h.total / max) * 100}%` }} />
            </span>
            <b className="hook-total">
              {h.total}/{max}
            </b>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---- Hazel's voice-over -----------------------------------------------------------------------------
function VoicePanel({ r, kit, base }: { r: Result; kit: Creative; base: string }) {
  const script = sectionOf(kit, "script");
  const cues = useMemo(() => (script ? scriptCues(script.markdown) : []), [script]);
  const [voice, setVoice] = useState<VoiceoverVoice>("thalia");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useMedia((s) => s.media[r.id]?.voice);
  if (!script || !cues.length) return null;
  const current = currentVoice(r.id, kit);
  const make = async () => {
    setBusy(true);
    setErr("");
    try {
      await recordVoice(r.id, kit, voice);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Voice-over</b>
        <span className="muted small">
          Hazel's {cues.length} {cues.length === 1 ? "line" : "lines"}, read aloud at their times in the script
        </span>
      </header>
      {current ? (
        <>
          <audio controls src={current.url} />
          {current.vo.overruns > 0 && <p className="muted small">{current.vo.overruns === 1 ? "One line runs" : `${current.vo.overruns} lines run`} longer than its time in the script; the next line waits for it.</p>}
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => downloadBlob(current.vo.mp3, `${base}-voice-over.mp3`)}>
              Voice-over (.mp3)
            </button>
            <button type="button" className="btn small" onClick={() => downloadBlob(wavBlob(current.vo.timed), `${base}-voice-track-timed.wav`)} title="Each line starts at its time in the script: drop it on the timeline at 0:00">
              Timed voice track (.wav)
            </button>
          </div>
        </>
      ) : (
        <div className="result-actions">
          <select value={voice} onChange={(e) => setVoice(e.target.value as VoiceoverVoice)} aria-label="Voice">
            {VOICEOVER_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn primary small" disabled={busy} onClick={make}>
            {busy ? "Hazel is recording…" : "Make the voice-over"}
          </button>
          <span className="muted small">Uses one of today's voice-overs. The voices speak English.</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Kwame's two-voice cold open ----------------------------------------------------------------------
function ColdOpenPanel({ kit, base }: { kit: Creative; base: string }) {
  const audio = sectionOf(kit, "audio");
  const lines = useMemo(() => (audio ? coldOpen(audio.markdown) : []), [audio]);
  const [clip, setClip] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  if (lines.length < 2) return null;
  const make = async () => {
    setBusy(true);
    setErr("");
    try {
      const blob = await makeColdOpen(audio!.markdown);
      setClip({ url: URL.createObjectURL(blob), blob });
      actions.log("Kwame recorded the cold open in two voices.", "kwame");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Podcast cold open</b>
        <span className="muted small">Kwame's {lines.length} lines for two voices</span>
      </header>
      {clip ? (
        <>
          <audio controls src={clip.url} />
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => downloadBlob(clip.blob, `${base}-cold-open.mp3`)}>
              Cold open (.mp3)
            </button>
          </div>
        </>
      ) : (
        <div className="result-actions">
          <button type="button" className="btn primary small" disabled={busy} onClick={make}>
            {busy ? "Kwame is recording…" : "Record the cold open"}
          </button>
          <span className="muted small">Uses one of today's voice-overs.</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- cuts and changes --------------------------------------------------------------------------------
function CutsAndChanges({ r, kit }: { r: Result; kit: Creative }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const [role, setRole] = useState<CreativeRole>("script");
  const [change, setChange] = useState("");
  const hasScript = !!sectionOf(kit, "script");
  return (
    <section className="studio-card">
      <header>
        <b>Cuts and changes</b>
        <span className="muted small">Each one is a team task and makes a new version of the kit; captions, sheet and video follow</span>
      </header>
      {hasScript && (
        <div className="launch-chips">
          <span className="muted small">Dante's cuts:</span>
          {CREATIVE_CUTS.map((c) => (
            <button key={c.id} type="button" className="btn small ghost" disabled={busy} onClick={() => void services.docs?.creativeChange(r.id, "script", c.change, c.label)}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      <form
        className="result-actions change-part"
        onSubmit={(e) => {
          e.preventDefault();
          if (!change.trim()) return;
          void services.docs?.creativeChange(r.id, role, change.trim().slice(0, 800));
          setChange("");
        }}
      >
        <select value={role} onChange={(e) => setRole(e.target.value as CreativeRole)} aria-label="Part to change">
          {CREATIVE_SECTIONS.filter((s) => kit.sections.some((k) => k.role === s.role)).map((s) => (
            <option key={s.role} value={s.role}>
              {s.title} ({TEAM_BY_ID[s.who].name})
            </option>
          ))}
        </select>
        <input value={change} maxLength={800} onChange={(e) => setChange(e.target.value)} placeholder={role === "script" ? "e.g. Friendlier, and mention the free delivery" : "What should change?"} aria-label="What to change" />
        <button type="submit" className="btn small" disabled={busy || !change.trim()}>
          Change
        </button>
      </form>
    </section>
  );
}
