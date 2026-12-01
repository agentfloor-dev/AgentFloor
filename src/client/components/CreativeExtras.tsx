import { useEffect, useMemo, useRef, useState } from "react";
import { aspectOf, coldOpen, CREATIVE_CUTS, CREATIVE_SECTIONS, framesBrief, hookTest, scriptCues, scriptToSrt, tables, thumbTitles, VOICEOVER_VOICES, type CreativeRole, type VoiceoverVoice } from "../../shared/creative";
import { TEAM_BY_ID } from "../../shared/team";
import { ApiFailure } from "../api";
import { canRecordVideo, makeColdOpen, makeVoiceOver, renderDraft, THUMB_SIZES, titledThumb, titledThumbBlob, wavBlob, type ThumbSize, type VoiceOver } from "../creative/media";
import { tablesToXlsx } from "../docs/workbook";
import { labeledPng } from "../images/pablo";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { LaunchItButton } from "./LaunchItButton";

type Creative = Extract<ResultExtra, { kind: "creative" }>;

/** Voice-overs made in this visit, per kit (kept out of storage: they're big and quick to remake). */
const voices = new Map<string, { script: string; vo: VoiceOver; url: string }>();
const sectionOf = (kit: Creative, role: CreativeRole) => kit.sections.find((s) => s.role === role);
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");

/** A video kit: the hook test, the studio's media (voice, thumbnails, frames, a draft video), files, cuts and changes. */
export function CreativeExtras({ r, kit }: { r: Result; kit: Creative }) {
  const base = slugify(r.title) || "content-kit";
  const [voiceMade, setVoiceMade] = useState(0);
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
        <VoicePanel r={r} kit={kit} base={base} onMade={() => setVoiceMade((n) => n + 1)} />
        <ThumbTakes kit={kit} base={base} />
        <FramesPanel r={r} kit={kit} base={base} />
        <DraftPanel r={r} kit={kit} base={base} voiceMade={voiceMade} />
        <ColdOpenPanel kit={kit} base={base} />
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
function VoicePanel({ r, kit, base, onMade }: { r: Result; kit: Creative; base: string; onMade: () => void }) {
  const script = sectionOf(kit, "script");
  const cues = useMemo(() => (script ? scriptCues(script.markdown) : []), [script]);
  const [voice, setVoice] = useState<VoiceoverVoice>("thalia");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [, bump] = useState(0);
  if (!script || !cues.length) return null;
  const have = voices.get(r.id);
  const current = have && have.script === script.markdown ? have : null;
  const make = async () => {
    setBusy(true);
    setErr("");
    try {
      const vo = await makeVoiceOver(script.markdown, voice);
      if (have) URL.revokeObjectURL(have.url);
      voices.set(r.id, { script: script.markdown, vo, url: URL.createObjectURL(vo.mp3) });
      actions.log("Hazel recorded the voice-over.", "hazel");
      bump((n) => n + 1);
      onMade();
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

// ---- Valentina's takes with the title on --------------------------------------------------------------
function ThumbTakes({ kit, base }: { kit: Creative; base: string }) {
  const thumb = sectionOf(kit, "thumbnail");
  const titles = useMemo(() => (thumb ? thumbTitles(thumb.markdown) : []), [thumb]);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    if (!kit.thumbnail || !titles.length) return;
    void Promise.all(titles.map((t, i) => titledThumb(kit.thumbnail!, t, i, "wide").then((cv) => cv.toDataURL("image/jpeg", 0.8)))).then((urls) => live && setPreviews(urls));
    return () => {
      live = false;
    };
  }, [kit.thumbnail, titles]);
  if (!kit.thumbnail || !titles.length) return null;
  const save = async (i: number, size: ThumbSize) => downloadBlob(await titledThumbBlob(kit.thumbnail!, titles[i], i, size), `${base}-thumbnail-${i + 1}-${size === "wide" ? "16x9" : "9x16"}.png`);
  return (
    <section className="studio-card">
      <header>
        <b>Thumbnails with the title</b>
        <span className="muted small">Valentina's three title takes on Pablo's picture, the recommended one first</span>
      </header>
      <div className="thumb-takes">
        {titles.map((t, i) => (
          <figure key={i}>
            {previews[i] ? <img src={previews[i]} alt={`Take ${i + 1}: ${t}`} /> : <div className="thumb-wait" />}
            <figcaption className="small">
              <span className="muted">Download</span>
              {(Object.keys(THUMB_SIZES) as ThumbSize[]).map((s) => (
                <button key={s} type="button" className="link-btn small" onClick={() => void save(i, s)} title={THUMB_SIZES[s].label}>
                  {s === "wide" ? "16:9" : "9:16"}
                </button>
              ))}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

// ---- Soren's frames, painted by Pablo -------------------------------------------------------------------
function FramesPanel({ r, kit, base }: { r: Result; kit: Creative; base: string }) {
  const board = sectionOf(kit, "storyboard");
  const running = useStore((s) => s.running || !!s.meeting);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!board) return null;
  const brief = framesBrief(board.markdown);
  if (!kit.frames && !brief) return null;
  const paint = async () => {
    if (!services.docs) return;
    setBusy(true);
    setErr("");
    const problem = await services.docs.creativeFrames(r.id).catch((e) => errText(e));
    if (problem) setErr(problem);
    setBusy(false);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Storyboard frames</b>
        <span className="muted small">Six key frames from Soren's storyboard, painted by Pablo on one sheet</span>
      </header>
      {kit.frames ? (
        <>
          <img className="frames-sheet" src={kit.frames.dataUrl} alt="Six key frames of the video in a 3 by 2 grid" />
          <div className="result-actions">
            <button type="button" className="btn small" onClick={async () => downloadBlob(await labeledPng(kit.frames!), `${base}-frames.png`)}>
              Frames (.png)
            </button>
          </div>
        </>
      ) : (
        <div className="result-actions">
          <button type="button" className="btn primary small" disabled={busy || running} onClick={paint}>
            {busy ? "Pablo is painting…" : "Paint the frames"}
          </button>
          <span className="muted small">Uses one of today's images.</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- the draft video ----------------------------------------------------------------------------------
// voiceMade: re-render when Hazel records a voice-over
function DraftPanel({ r, kit, base }: { r: Result; kit: Creative; base: string; voiceMade: number }) {
  const script = sectionOf(kit, "script");
  const board = sectionOf(kit, "storyboard");
  const concept = sectionOf(kit, "concept");
  const [state, setState] = useState<{ sec: number; total: number } | null>(null);
  const [out, setOut] = useState<{ url: string; name: string; blob: Blob; ext: string } | null>(null);
  const [err, setErr] = useState("");
  const preview = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  if (!script || !scriptCues(script.markdown).length) return null;
  if (!canRecordVideo()) return null;
  const vo = voices.get(r.id);
  const voice = vo && vo.script === script.markdown ? vo.vo : undefined;
  const aspect = concept ? aspectOf(concept.markdown) : "9:16";
  const cut = async () => {
    setErr("");
    if (out) URL.revokeObjectURL(out.url);
    setOut(null);
    stop.current = new AbortController();
    setState({ sec: 0, total: 1 });
    try {
      let shown = false;
      const res = await renderDraft(
        { aspect, scriptMd: script.markdown, storyboardMd: board?.markdown, frames: kit.frames, thumbnail: kit.thumbnail, voice: voice?.timed, title: kit.idea },
        (sec, total, canvas) => {
          if (!shown && preview.current) {
            canvas.className = "draft-canvas";
            preview.current.replaceChildren(canvas);
            shown = true;
          }
          setState({ sec, total });
        },
        stop.current.signal,
      );
      setOut({ url: URL.createObjectURL(res.blob), name: `${base}-draft.${res.ext}`, blob: res.blob, ext: res.ext });
      actions.log("Creative Studio cut the draft video.", "dante");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr(errText(e));
    } finally {
      setState(null);
      preview.current?.replaceChildren();
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Draft video</b>
        <span className="muted small">
          {aspect} · {kit.frames ? "Pablo's frames" : kit.thumbnail ? "the thumbnail" : "colour cards"}, the script's on-screen text, captions{voice ? " and Hazel's voice" : ""}
        </span>
      </header>
      <div ref={preview} className={`draft-preview a${aspect.replace(":", "x")}`} hidden={!state} />
      {state && (
        <div className="draft-progress">
          <span className="hook-bar">
            <i style={{ width: `${(state.sec / state.total) * 100}%` }} />
          </span>
          <span className="muted small">
            Recording {Math.floor(state.sec)} of {Math.round(state.total)} s. Keep this tab open.
          </span>
          <button type="button" className="link-btn small" onClick={() => stop.current?.abort()}>
            Stop
          </button>
        </div>
      )}
      {out && !state && (
        <>
          <video className={`draft-video a${aspect.replace(":", "x")}`} controls src={out.url} />
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => downloadBlob(out.blob, out.name)}>
              Draft video (.{out.ext})
            </button>
          </div>
        </>
      )}
      {!state && (
        <div className="result-actions">
          <button type="button" className={`btn small ${out ? "" : "primary"}`} onClick={cut}>
            {out ? "Cut it again" : "Make the draft video"}
          </button>
          <span className="muted small">{!voice ? "Make the voice-over first to hear it in the video. " : ""}Free, made in your browser.</span>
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
