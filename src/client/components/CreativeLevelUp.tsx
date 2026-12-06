// Creative Studio level 2, in the kit: the painted storyboard (Soren's shots on Pablo's frames), the
// animatic with Hazel's voice and Kwame's music, Valentina's three thumbnails to test, Hazel's three
// Shorts, and one ZIP with all of it.
import { useEffect, useMemo, useRef, useState } from "react";
import { aspectOf, imageBriefs, scriptCues, VOICEOVER_VOICES, type VoiceoverVoice } from "../../shared/creative";
import { ApiFailure } from "../api";
import { currentVoice, kitShorts, kitTitle, kitZip, makeAll, makeAnimatic, makeShorts, paintConcepts, recordVoice, sectionOf, stopJob, thumbTakes, useMedia, videoKey, zipPlan, type Creative, type Take } from "../creative/level2";
import { canRecordVideo, sheetPng, storyboardSheet, thumbJpeg } from "../creative/media";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result } from "../store";

const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function saveKit(id: string, patch: Partial<Creative>) {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  if (cur?.kind === "creative") actions.updateExtra(id, { ...cur, ...patch });
}

/** The live preview and progress of whatever the studio is recording for this kit. */
function JobBar({ id }: { id: string }) {
  const job = useMedia((s) => (s.job?.id === id ? s.job : null));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (job?.canvas && box.current && box.current.firstChild !== job.canvas) {
      job.canvas.className = "draft-canvas";
      box.current.replaceChildren(job.canvas);
    }
    if (!job) box.current?.replaceChildren();
  }, [job]);
  if (!job) return null;
  const tall = job.canvas && job.canvas.height > job.canvas.width;
  return (
    <div className="cl2-job">
      <div ref={box} className={`draft-preview ${tall ? "a9x16" : "a16x9"}`} />
      <div className="draft-progress">
        <span className="hook-bar">
          <i style={{ width: `${(job.sec / Math.max(1, job.total)) * 100}%` }} />
        </span>
        <span className="muted small">
          {job.what}: {Math.floor(job.sec)} of {Math.round(job.total)} s. Keep this tab open.
        </span>
        <button type="button" className="link-btn small" onClick={stopJob}>
          Stop
        </button>
      </div>
    </div>
  );
}

// ---- 1. the painted storyboard -------------------------------------------------------------------

export function StoryboardBox({ r, kit, base }: { r: Result; kit: Creative; base: string }) {
  const board = sectionOf(kit, "storyboard");
  const script = sectionOf(kit, "script");
  const running = useStore((s) => s.running || !!s.meeting);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    if (!board) return;
    storyboardSheet({ title: kitTitle(kit), storyboardMd: board.markdown, scriptMd: script?.markdown, frames: kit.frames })
      .then((cv) => live && setUrl(cv.toDataURL("image/jpeg", 0.85)))
      .catch(() => live && setUrl(""));
    return () => {
      live = false;
    };
  }, [board, script, kit]);
  if (!board || !url) return null;
  const paintFrames = async () => {
    if (!services.docs) return;
    setBusy(true);
    setErr("");
    const problem = await services.docs.creativeFrames(r.id).catch((e) => errText(e));
    if (problem) setErr(problem);
    setBusy(false);
  };
  return (
    <section className="studio-card cl2-board">
      <header>
        <b>Painted storyboard</b>
        <span className="muted small">{kit.frames ? "Every shot of Soren's storyboard on Pablo's painted frames, with the camera, the transition, the words on screen and the line heard" : "Soren's shots as cards; Pablo hasn't painted the frames yet"}</span>
      </header>
      <img className="cl2-sheet" src={url} alt="The storyboard: one card per shot with its frame" />
      {kit.framesNote && !kit.frames && <p className="muted small">{kit.framesNote}</p>}
      <div className="result-actions">
        <button type="button" className="btn small" onClick={async () => downloadBlob(await sheetPng(await storyboardSheet({ title: kitTitle(kit), storyboardMd: board.markdown, scriptMd: script?.markdown, frames: kit.frames })), `${base}-storyboard.png`)}>
          Storyboard (.png)
        </button>
        {!kit.frames && (
          <>
            <button type="button" className="btn primary small" disabled={busy || running} onClick={paintFrames}>
              {busy ? "Pablo is painting…" : "Paint the frames"}
            </button>
            <span className="muted small">Uses one of today's images.</span>
          </>
        )}
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 2. the animatic ------------------------------------------------------------------------------

function VoicePick({ value, onChange }: { value: VoiceoverVoice; onChange: (v: VoiceoverVoice) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as VoiceoverVoice)} aria-label="Voice">
      {VOICEOVER_VOICES.map((v) => (
        <option key={v.id} value={v.id}>
          {v.label}
        </option>
      ))}
    </select>
  );
}

export function AnimaticBox({ r, kit, base }: { r: Result; kit: Creative; base: string }) {
  const script = sectionOf(kit, "script");
  const concept = sectionOf(kit, "concept");
  const media = useMedia((s) => s.media[r.id]);
  const job = useMedia((s) => s.job);
  const [voice, setVoice] = useState<VoiceoverVoice>("thalia");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!script || !scriptCues(script.markdown).length || !canRecordVideo()) return null;
  const aspect = concept ? aspectOf(concept.markdown) : "9:16";
  const vo = currentVoice(r.id, kit);
  const made = media?.animatic?.key === videoKey(kit) ? media.animatic : undefined;
  const go = async (withVoice: boolean) => {
    setErr("");
    setBusy(true);
    try {
      if (withVoice && !vo) await recordVoice(r.id, kit, voice);
      await makeAnimatic(r.id, kit);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Animatic</b>
        <span className="muted small">
          {aspect} · {kit.frames ? "Pablo's frames" : kit.thumbnail ? "the thumbnail" : "colour cards"} with Soren's camera moves and transitions, captions word by word{vo ? ", Hazel's voice" : ""} and Kwame's music
        </span>
      </header>
      <JobBar id={r.id} />
      {made && job?.id !== r.id && (
        <>
          <video className={`draft-video a${aspect.replace(":", "x")}`} controls src={made.url} />
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => downloadBlob(made.blob, `${base}-animatic.${made.ext}`)}>
              Animatic (.{made.ext}, {clock(made.seconds)})
            </button>
            <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([made.srt], { type: "application/x-subrip" }), `${base}-animatic.srt`)} title="Timed to the voice you hear">
              Its captions (.srt)
            </button>
          </div>
        </>
      )}
      {job?.id !== r.id && (
        <div className="result-actions">
          {!vo && <VoicePick value={voice} onChange={setVoice} />}
          <button type="button" className={`btn small ${made ? "" : "primary"}`} disabled={busy || !!job} onClick={() => void go(true)}>
            {busy ? "Working…" : made ? "Cut it again" : vo ? "Make the animatic" : "Record the voice and make the animatic"}
          </button>
          {!vo && !made && (
            <button type="button" className="btn small ghost" disabled={busy || !!job} onClick={() => void go(false)}>
              Music only, no voice
            </button>
          )}
          <span className="muted small">{vo ? "" : "The voice uses one of today's voice-overs. "}Made in your browser, in real time.</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 3. three thumbnails to test ------------------------------------------------------------------

export function ThumbTestBox({ r, kit, base }: { r: Result; kit: Creative; base: string }) {
  const running = useStore((s) => s.running || !!s.meeting);
  const [takes, setTakes] = useState<(Take & { url: string })[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const thumb = sectionOf(kit, "thumbnail");
  const more = useMemo(() => (thumb ? imageBriefs(thumb.markdown).length - 1 : 0), [thumb]);
  useEffect(() => {
    let live = true;
    void thumbTakes(kit).then((t) => live && setTakes(t.map((x) => ({ ...x, url: x.canvas.toDataURL("image/jpeg", 0.82) }))));
    return () => {
      live = false;
    };
  }, [kit]);
  if (!kit.thumbnail || takes.length < 2) return null;
  const best = takes.reduce((b, t, i) => (t.check.score > takes[b].check.score ? i : b), 0);
  const lead = Math.min(takes.length - 1, kit.thumbPick ?? 0);
  const painted = takes.filter((t) => t.own).length;
  const paintMore = async () => {
    setBusy(true);
    setErr("");
    const problem = await paintConcepts(r.id).catch((e) => errText(e));
    if (problem) setErr(problem);
    setBusy(false);
  };
  return (
    <section className="studio-card cl2-thumbs">
      <header>
        <b>Three thumbnails to test</b>
        <span className="muted small">Valentina's three concepts, checked by code at phone size. Pick one to lead, then test all three</span>
      </header>
      <div className="cl2-takes">
        {takes.map((t, i) => (
          <figure key={i} className={i === lead ? "lead" : ""}>
            <img src={t.url} alt={`Thumbnail ${i + 1}: ${t.title}`} />
            <div className="cl2-small" aria-hidden>
              <img src={t.url} alt="" />
              <span className="muted small">at phone size</span>
            </div>
            <figcaption>
              <b className="cl2-score">
                {t.check.score}
                <small>/100</small>
                {i === best && <em>Best on paper</em>}
              </b>
              <ul className="small">
                <li className={t.check.contrast >= 4.5 ? "ok" : t.check.contrast >= 3 ? "meh" : "bad"}>Contrast {t.check.contrast}:1</li>
                <li className={t.check.smallPx >= 9 ? "ok" : t.check.smallPx >= 6 ? "meh" : "bad"}>Title {t.check.smallPx} px tall on a phone</li>
                <li className={t.check.words <= 3 ? "ok" : t.check.words === 4 ? "meh" : "bad"}>{t.check.words} words</li>
                <li className={t.check.punch >= 55 ? "ok" : t.check.punch >= 35 ? "meh" : "bad"}>Stands out {t.check.punch}/100</li>
              </ul>
              <div className="result-actions">
                <label className="small">
                  <input type="radio" name={`lead-${r.id}`} checked={i === lead} onChange={() => saveKit(r.id, { thumbPick: i })} /> Lead
                </label>
                <button type="button" className="link-btn small" onClick={async () => downloadBlob(await thumbJpeg(t.canvas), `${base}-thumbnail-${i + 1}.jpg`)}>
                  .jpg
                </button>
              </div>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="result-actions">
        {painted < takes.length && more >= 2 && (
          <>
            <button type="button" className="btn primary small" disabled={busy || running} onClick={paintMore}>
              {busy ? "Pablo is painting…" : "Paint the other two concepts"}
            </button>
            <span className="muted small">Uses two of today's images. Until then all three share one picture.</span>
          </>
        )}
        <span className="muted small">Each .jpg is 1280 × 720 and under 2 MB, ready for YouTube's Test & compare.</span>
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 4. three Shorts --------------------------------------------------------------------------------

export function ShortsBox({ r, kit, base }: { r: Result; kit: Creative; base: string }) {
  const script = sectionOf(kit, "script");
  const media = useMedia((s) => s.media[r.id]);
  const job = useMedia((s) => s.job);
  const [err, setErr] = useState("");
  const { list, byHazel } = useMemo(() => kitShorts(kit), [kit]);
  if (!script || !list.length || !canRecordVideo()) return null;
  const made = media?.shorts?.key === videoKey(kit) ? media.shorts.list : undefined;
  const vo = currentVoice(r.id, kit);
  const cut = async () => {
    setErr("");
    try {
      await makeShorts(r.id, kit);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr(errText(e));
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      actions.toast("Caption copied.");
    } catch {
      actions.toast("Select the caption and copy it.");
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Three Shorts</b>
        <span className="muted small">{byHazel ? "Hazel cut three vertical Shorts from the script, each standing on its own" : "Three stretches of the script, picked by code"}: hook up front, captions, a closing card</span>
      </header>
      <div className="cl2-shorts">
        {list.map((s, k) => {
          const m = made?.[k];
          return (
            <figure key={k}>
              {m ? <video controls src={m.url} /> : <div className="cl2-short-wait">{s.hook.toUpperCase()}</div>}
              <figcaption className="small">
                <b>
                  Short {k + 1} · {clock(s.a)}–{clock(s.b)}
                </b>
                <span className="muted">Hook: {s.hook}</span>
                {s.caption && (
                  <span>
                    {s.caption}{" "}
                    <button type="button" className="link-btn small" onClick={() => void copy(s.caption)}>
                      Copy
                    </button>
                  </span>
                )}
                {m && (
                  <span>
                    <button type="button" className="link-btn small" onClick={() => downloadBlob(m.blob, `${base}-short-${k + 1}.${m.ext}`)}>
                      .{m.ext}
                    </button>{" "}
                    <button type="button" className="link-btn small" onClick={() => downloadBlob(new Blob([m.srt], { type: "application/x-subrip" }), `${base}-short-${k + 1}.srt`)}>
                      .srt
                    </button>
                  </span>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>
      {job?.id === r.id && /Short/.test(job.what) && <JobBar id={r.id} />}
      {job?.id !== r.id && (
        <div className="result-actions">
          <button type="button" className={`btn small ${made ? "" : "primary"}`} disabled={!!job} onClick={() => void cut()}>
            {made ? "Cut them again" : "Cut the three Shorts"}
          </button>
          <span className="muted small">{vo ? "With Hazel's voice and Kwame's music." : "Make the animatic with a voice first to hear it in the Shorts."} Free, made in your browser.</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 5. one ZIP ------------------------------------------------------------------------------------

export function ZipBox({ r, kit }: { r: Result; kit: Creative }) {
  useMedia((s) => s.media[r.id]);
  const job = useMedia((s) => s.job);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [voice, setVoice] = useState<VoiceoverVoice>("thalia");
  const plan = zipPlan(r.id, kit);
  const script = sectionOf(kit, "script");
  const canVideo = !!script && scriptCues(script.markdown).length > 0 && canRecordVideo();
  const missing = canVideo && (!plan.animatic || !plan.shorts);
  const download = async () => {
    const z = await kitZip(r, kit);
    downloadBlob(z.blob, z.name);
    actions.log(`Dante packed the video kit: ${z.files.length} files in one ZIP.`, "dante");
  };
  const all = async () => {
    setErr("");
    try {
      setBusy("Making the videos…");
      await makeAll(r.id, kit, voice, true);
      setBusy("Packing the ZIP…");
      await download();
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr(errText(e));
    } finally {
      setBusy("");
    }
  };
  const items: [string, boolean][] = [
    ["Animatic", !!plan.animatic],
    ["Captions (.srt)", plan.srt],
    ["Three Shorts", !!plan.shorts?.length],
    ["Three thumbnails", plan.thumbs],
    ["Storyboard", plan.storyboard],
    ["Voice and music", !!plan.voice],
  ];
  return (
    <section className="studio-card cl2-zip">
      <header>
        <b>One ZIP</b>
        <span className="muted small">The whole video kit in one file: videos, captions, thumbnails, storyboard, audio, the script sheet and the kit</span>
      </header>
      <ul className="cl2-zip-list small">
        {items.map(([label, ok]) => (
          <li key={label} className={ok ? "ok" : ""}>
            {label}
          </li>
        ))}
      </ul>
      <div className="result-actions">
        {missing && !plan.voice && <VoicePick value={voice} onChange={setVoice} />}
        {missing && (
          <button type="button" className="btn primary small" disabled={!!busy || !!job} onClick={() => void all()}>
            {busy || "Make the rest and download the ZIP"}
          </button>
        )}
        <button type="button" className={`btn small ${missing ? "" : "primary"}`} disabled={!!busy} onClick={() => void download().catch((e) => setErr(errText(e)))}>
          {missing ? "ZIP with what's ready" : "Download the ZIP"}
        </button>
      </div>
      {missing && <p className="muted small">The rest is the voice-over (one of today's voice-overs), the animatic and the Shorts, recorded in real time: keep this tab open.</p>}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}
