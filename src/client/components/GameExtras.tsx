import { useEffect, useMemo, useRef, useState } from "react";
import { GAME_LIMITS, gameHtml, gameSlug, runScore, type GameSfx, type GameSound } from "../../shared/gamestudio";
import { gameCover, spriteSheet } from "../game/media";
import { playtestChange } from "../game/playtest";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { PublishBox } from "./PublishBox";
import { downloadGameZip, GameArcade, GameHero, GameLevelEditor, GameSequel, GameTrailer } from "./GameLevelUp";

type GameEx = Extract<ResultExtra, { kind: "game" }>;

const pngOf = (c: HTMLCanvasElement) => new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));

// ---- Ezra's sound board: the same synth as the game's own runtime ------------------------------------------
let AC: AudioContext | null = null;
function ac() {
  if (!AC) {
    try {
      AC = new AudioContext();
    } catch {
      return null;
    }
  }
  if (AC.state === "suspended") void AC.resume();
  return AC;
}
function playSfx(s: GameSfx) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime, d = s.ms / 1000, g = a.createGain();
  g.gain.setValueAtTime(s.vol * 0.5, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  g.connect(a.destination);
  if (s.wave === "noise") {
    const b = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * d)), a.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const n = a.createBufferSource();
    n.buffer = b;
    n.connect(g);
    n.start(t);
    return;
  }
  const o = a.createOscillator();
  o.type = s.wave;
  o.frequency.setValueAtTime(s.from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(40, s.to), t + d);
  o.connect(g);
  o.start(t);
  o.stop(t + d + 0.02);
}
function noteHz(n: string) {
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  if (!m) return 0;
  const i = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[m[1]] + (m[2] ? 1 : 0);
  return 440 * Math.pow(2, (i + (Number(m[3]) + 1) * 12 - 69) / 12);
}
function playTune(m: GameSound["music"]) {
  const a = ac();
  if (!a) return 0;
  const beat = 60 / m.tempo / 2;
  m.notes.forEach((n, i) => {
    const hz = noteHz(n);
    if (!hz) return;
    const t = a.currentTime + i * beat, o = a.createOscillator(), g = a.createGain();
    o.type = m.wave;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + beat * 0.9);
    o.connect(g);
    g.connect(a.destination);
    o.start(t);
    o.stop(t + beat);
  });
  return m.notes.length * beat;
}

export function GameExtras({ r, kit: ex }: { r: Result; kit: GameEx }) {
  const kit = ex.kit;
  const d = kit.design;
  const run = kit.runs[kit.runs.length - 1];
  const sc = runScore(run);
  const running = useStore((s) => s.running);
  const owner = useStore((s) => s.quota?.owner ?? false);
  const html = useMemo(() => gameHtml(kit), [kit]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [remix, setRemix] = useState("");
  const [sheet, setSheet] = useState("");
  const [cover, setCover] = useState("");
  useEffect(() => {
    setSheet(spriteSheet(kit.art).toDataURL("image/png"));
    setCover(gameCover(d, kit.art).toDataURL("image/png"));
  }, [kit.art, d]);
  const slug = gameSlug(d.title);
  const live = !!ex.token && (ex.tokenExp ?? 0) > Date.now();
  const fixesUsed = kit.runs.filter((x) => x.after.startsWith("Fix")).length;
  const fixesLeft = owner ? 99 : GAME_LIMITS.fixes - fixesUsed;
  const remixesLeft = owner ? 99 : GAME_LIMITS.remixes - kit.remixes;
  const failed = run ? run.checks.filter((c) => !c.pass) : [];

  const download = async (c: HTMLCanvasElement, name: string) => {
    const b = await pngOf(c);
    if (b) downloadBlob(b, name);
  };

  return (
    <div className="doc-extras game-extras">
      <section className="gx-play">
        <iframe ref={frame} title={`Play ${d.title}`} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={html} allow="fullscreen" />
        <div className="result-actions">
          <button type="button" className="btn small primary" onClick={() => frame.current?.focus()}>
            {typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? "Play (tap the game)" : "Play (click the game, then Space)"}
          </button>
          <button type="button" className="btn small" onClick={() => void frame.current?.requestFullscreen?.().catch(() => actions.toast("Full screen isn't available here."))}>
            Full screen
          </button>
          <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([html], { type: "text/html" }), `${slug}.html`)}>
            Download the game (.html)
          </button>
          <button type="button" className="btn small" onClick={() => void downloadGameZip(kit).catch(() => actions.toast("Couldn't make the ZIP just now."))}>
            Export as a ZIP (for itch.io)
          </button>
        </div>
        <PublishBox r={r} defaultSummary={d.pitch} />
      </section>

      <section>
        <h4>
          Lena's playtest {run ? <span className={`ax-score${sc.pass === sc.total ? " ok" : ""}`}>{sc.pass} of {sc.total} passed</span> : null}
          {kit.runs.length > 1 && <span className="muted small"> · run {kit.runs.length}</span>}
        </h4>
        <p className="muted small">She opens the game in a locked sandbox and plays it through its controls: it loads, starts, moves, can be lost and scored, every level opens, it's fast and nothing errors. Pass or fail, nothing invented.</p>
        {run && (
          <ul className="zoe-results">
            {run.checks.map((c, i) => (
              <li key={i} className={c.pass ? "pass" : "fail"}>
                <b>{c.pass ? "PASS" : "FAIL"}</b> {c.name}
                {c.detail && <span className="muted small"> · {c.detail}</span>}
              </li>
            ))}
          </ul>
        )}
        {failed.length > 0 && (
          <div className="result-actions">
            <button type="button" className="btn small primary" disabled={running || !live || fixesLeft <= 0} onClick={() => void services.docs?.gameChange(r.id, playtestChange(run!.checks), "fix")}>
              Send {failed.length} failure{failed.length > 1 ? "s" : ""} to Milo
            </button>
            <span className="muted small">{!live ? "This session has ended." : fixesLeft > 0 ? `He fixes the game and Lena plays it again (${fixesLeft} fix${fixesLeft === 1 ? "" : "es"} left).` : "No fixes left for this game."}</span>
          </div>
        )}
      </section>

      <GameArcade ex={ex} />
      <GameTrailer kit={kit} ex={ex} />
      <GameHero r={r} ex={ex} />
      <GameLevelEditor r={r} ex={ex} />

      <section>
        <h4>Remix the rules</h4>
        <form
          className="ax-input"
          onSubmit={(e) => {
            e.preventDefault();
            const c = remix.trim();
            if (c.length < 3) return;
            void services.docs?.gameChange(r.id, c.slice(0, 1500), "remix");
            setRemix("");
          }}
        >
          <input value={remix} maxLength={300} placeholder="e.g. “Enemies get faster every 10 points” or “Add a double jump”" onChange={(e) => setRemix(e.target.value)} aria-label="What to change" disabled={!live || remixesLeft <= 0} />
          <button type="submit" className="btn small primary" disabled={running || !live || remixesLeft <= 0 || remix.trim().length < 3}>
            Remix
          </button>
        </form>
        <p className="muted small">{!live ? "This session has ended. Download the game to keep it." : `Milo changes the game, then Lena plays it again. ${remixesLeft > 0 ? `${remixesLeft} remix${remixesLeft === 1 ? "" : "es"} left.` : "No remixes left for this game."}`}</p>
      </section>

      <GameSequel r={r} kit={kit} />

      <section>
        <h4>Celeste's pixel art</h4>
        {sheet && <img className="gx-sheet" src={sheet} alt={`The sprites of ${d.title}`} />}
        {cover && <img className="gx-cover" src={cover} alt={`The cover of ${d.title}`} />}
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => void download(spriteSheet(kit.art), `${slug}-sprites.png`)}>Sprite sheet (PNG)</button>
          <button type="button" className="btn small" onClick={() => void download(gameCover(d, kit.art), `${slug}-cover.png`)}>Cover for a post (PNG)</button>
        </div>
      </section>

      <section>
        <h4>Ezra's sound</h4>
        <div className="result-actions">
          {Object.entries(kit.sound.sfx).map(([n, s]) => (
            <button key={n} type="button" className="btn small" onClick={() => playSfx(s)}>
              ▶ {n}
            </button>
          ))}
          <button type="button" className="btn small" onClick={() => playTune(kit.sound.music)}>
            ▶ the tune
          </button>
        </div>
      </section>
    </div>
  );
}
