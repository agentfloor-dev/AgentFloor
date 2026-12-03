// Game Studio's level-up: the arcade board of a published game, a 15-second trailer, a hero of your own,
// the level editor, Part 2 and the ZIP for itch.io. Everything but Part 2 happens in the browser.
import { useEffect, useMemo, useRef, useState } from "react";
import { gameHtml, gameMarkdown, gameSlug, runScore, withHero, type GameKit, type GameLevel, type GameScore } from "../../shared/gamestudio";
import { api } from "../api";
import { pixelHero, type PixelHero } from "../game/hero";
import { gameCover, spriteCanvas, spriteSheet } from "../game/media";
import { runPlaytest } from "../game/playtest";
import { canRecordTrailer, recordTrailer, TRAILER_SECONDS } from "../game/trailer";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type GameEx = Extract<ResultExtra, { kind: "game" }>;

/** Save a new version of the kit (and its Markdown). */
function saveKit(r: Result, ex: GameEx, next: GameKit) {
  actions.updateExtra(r.id, { ...ex, kit: next });
  actions.updateResult(r.id, r.markdown.replace(/\n## [\s\S]*$/, "") + "\n\n" + gameMarkdown(next));
}

// ---- the arcade ------------------------------------------------------------------------------------------

export function GameArcade({ ex }: { ex: GameEx }) {
  const pub = ex.published;
  const [top, setTop] = useState<GameScore[] | null>(null);
  useEffect(() => {
    if (!pub) return;
    let live = true;
    const load = () => api.gameScores(pub.slug).then((r) => live && setTop(r.top), () => live && setTop([]));
    void load();
    const id = window.setInterval(() => void load(), 30_000);
    return () => ((live = false), window.clearInterval(id));
  }, [pub]);
  return (
    <section>
      <h4>🏆 The arcade: high scores online</h4>
      {!pub ? (
        <p className="muted small">Publish the game to give it an online high-score board. Players put their name on it when a round ends, and the best score shows in the game.</p>
      ) : (
        <>
          {top === null ? (
            <p className="muted small">Loading the board…</p>
          ) : top.length === 0 ? (
            <p className="muted small">No scores yet. Share the game and see who gets on the board first.</p>
          ) : (
            <ol className="gx-board">
              {top.map((t, i) => (
                <li key={i}>
                  <span>{t.name}</span>
                  <b>{t.score}</b>
                </li>
              ))}
            </ol>
          )}
          <div className="result-actions">
            <a className="btn small" href={pub.url} target="_blank" rel="noopener">
              Open the game page
            </a>
            {!!top?.length && (
              <button
                type="button"
                className="btn small ghost"
                onClick={() =>
                  confirm("Clear every score on the board?") &&
                  void api.gameScoresClear(pub.slug, pub.token).then(
                    () => (setTop([]), actions.toast("The board is clear.")),
                    () => actions.toast("Couldn't clear it just now."),
                  )
                }
              >
                Clear the board
              </button>
            )}
          </div>
          <p className="muted small">Scores come from players' browsers, so they're for fun, not proof.</p>
        </>
      )}
    </section>
  );
}

// ---- the trailer -----------------------------------------------------------------------------------------

export function GameTrailer({ kit, ex }: { kit: GameKit; ex: GameEx }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [video, setVideo] = useState<{ url: string; blob: Blob; ext: string } | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (video) URL.revokeObjectURL(video.url);
    },
    [video],
  );
  const slug = gameSlug(kit.design.title);
  const make = async () => {
    setBusy(true);
    setProgress(0);
    setVideo(null);
    try {
      const out = await recordTrailer(kit, {
        url: ex.published?.url,
        onProgress: (p, canvas) => {
          setProgress(p);
          const box = preview.current;
          if (box && canvas.parentElement !== box) {
            box.textContent = "";
            box.appendChild(canvas);
          }
        },
      });
      setVideo({ url: URL.createObjectURL(out.blob), blob: out.blob, ext: out.ext });
      services.scene?.cheer(["lena", "ezra"]);
    } catch (err) {
      actions.toast(err instanceof Error && err.message ? err.message : "The trailer couldn't be recorded.");
    } finally {
      setBusy(false);
      if (preview.current) preview.current.textContent = "";
    }
  };
  if (!canRecordTrailer()) return null;
  return (
    <section>
      <h4>🎬 A {TRAILER_SECONDS}-second trailer</h4>
      <p className="muted small">
        Lena plays the first two levels while it records, with a title card, Ezra's tune and the sound effects, and an end card{ex.published ? " with the link to play" : ""}. Ready to post. It takes
        {` ${TRAILER_SECONDS}`} seconds and stays in your browser.
      </p>
      <div ref={preview} className={`gx-trailer${busy ? " on" : ""}`} />
      {busy && (
        <div className="gx-progress" aria-label="Recording">
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {video && <video className="gx-trailer-video" src={video.url} controls playsInline />}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void make()}>
          {busy ? `Recording… ${Math.round(progress * TRAILER_SECONDS)}s` : video ? "Record it again" : "Make the trailer"}
        </button>
        {video && (
          <button type="button" className="btn small" onClick={() => downloadBlob(video.blob, `${slug}-trailer.${video.ext}`)}>
            Download ({video.ext.toUpperCase()})
          </button>
        )}
      </div>
      {video?.ext === "webm" && <p className="muted small">This browser records WebM. For X, record it in Chrome or Safari for an MP4, or convert it first.</p>}
    </section>
  );
}

// ---- a hero of your own ----------------------------------------------------------------------------------

function SpriteImg({ art, name, alt }: { art: GameKit["art"]; name: string; alt: string }) {
  const src = useMemo(() => spriteCanvas(art, name, 10)?.toDataURL("image/png") ?? "", [art, name]);
  return src ? <img className="gx-hero-img" src={src} alt={alt} /> : null;
}

export function GameHero({ r, ex }: { r: Result; ex: GameEx }) {
  const kit = ex.kit;
  const [draft, setDraft] = useState<PixelHero | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const draftArt = useMemo(() => (draft ? withHero(kit.artBase ?? kit.art, draft) : null), [draft, kit]);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\//.test(f.type) || f.size > 15 * 1024 * 1024) return actions.toast("Pick a picture (PNG, JPG or WebP) under 15 MB.");
    setBusy(true);
    try {
      setDraft(await pixelHero(f));
    } catch {
      actions.toast("Celeste couldn't find a hero in that picture. Try one with a clear subject.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };
  return (
    <section>
      <h4>🐱 Your own hero</h4>
      <p className="muted small">Upload a photo or a drawing (your pet, your mascot, a doodle) and Celeste turns it into the game's 12×12 pixel hero. It works best with one clear subject on a plain background. The picture never leaves your browser.</p>
      <div className="gx-hero">
        <figure>
          <SpriteImg art={kit.art} name="player" alt="The hero now" />
          <figcaption className="muted small">{kit.artBase ? "Your hero" : "Celeste's hero"}</figcaption>
        </figure>
        {draftArt && (
          <>
            <span className="gx-arrow">→</span>
            <figure>
              <SpriteImg art={draftArt} name="player" alt="Your new hero" />
              <figcaption className="muted small">The new one</figcaption>
            </figure>
          </>
        )}
      </div>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <div className="result-actions">
        <button type="button" className="btn small" disabled={busy} onClick={() => file.current?.click()}>
          {busy ? "Celeste is drawing…" : draft ? "Try another picture" : "Upload a picture"}
        </button>
        {draftArt && (
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              saveKit(r, ex, { ...kit, art: draftArt, artBase: kit.artBase ?? kit.art });
              setDraft(null);
              services.scene?.setStatus("celeste", "Drew your hero", "work", 4000);
              actions.toast("Your hero is in the game.");
            }}
          >
            Put it in the game
          </button>
        )}
        {kit.artBase && !draft && (
          <button type="button" className="btn small ghost" onClick={() => saveKit(r, ex, { ...kit, art: kit.artBase!, artBase: undefined })}>
            Back to Celeste's hero
          </button>
        )}
      </div>
    </section>
  );
}

// ---- the level editor ------------------------------------------------------------------------------------

const TOOLS: { ch: string; label: string; sprite?: string }[] = [
  { ch: ".", label: "Empty" },
  { ch: "#", label: "Wall", sprite: "tile" },
  { ch: "C", label: "Coin", sprite: "item" },
  { ch: "E", label: "Enemy", sprite: "enemy" },
  { ch: "P", label: "Start", sprite: "player" },
  { ch: "G", label: "Goal", sprite: "goal" },
];

export function GameLevelEditor({ r, ex }: { r: Result; ex: GameEx }) {
  const kit = ex.kit;
  const running = useStore((s) => s.running);
  const [levels, setLevels] = useState<GameLevel[]>(kit.levels);
  const [lv, setLv] = useState(0);
  const [tool, setTool] = useState("#");
  const [busy, setBusy] = useState(false);
  const painting = useRef(false);
  const touchy = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  useEffect(() => setLevels(kit.levels), [kit.levels]);
  useEffect(() => {
    const up = () => (painting.current = false);
    addEventListener("pointerup", up);
    return () => removeEventListener("pointerup", up);
  }, []);
  const icons = useMemo(() => Object.fromEntries(TOOLS.filter((t) => t.sprite).map((t) => [t.ch, spriteCanvas(kit.art, t.sprite!, 2)?.toDataURL("image/png") ?? ""])), [kit.art]);
  const level = levels[lv];
  const changed = JSON.stringify(levels) !== JSON.stringify(kit.levels);
  const map = level?.map;
  const extra = useMemo(() => [...new Set((map ?? []).join("").split(""))].filter((ch) => !TOOLS.some((t) => t.ch === ch) && ch !== " "), [map]);

  const setLevel = (fn: (l: GameLevel) => GameLevel) => setLevels((ls) => ls.map((l, i) => (i === lv ? fn(l) : l)));
  const paint = (y: number, x: number) =>
    setLevel((l) => {
      if (!l.map) return l;
      let rows = l.map;
      // one start per level: painting it moves it
      if (tool === "P") rows = rows.map((row) => row.replace(/P/g, "."));
      rows = rows.map((row, ry) => (ry === y ? row.slice(0, x) + tool + row.slice(x + 1) : row));
      return { ...l, map: rows };
    });

  const save = async () => {
    setBusy(true);
    try {
      const next: GameKit = { ...kit, levels, edited: true };
      services.scene?.setStatus("lena", "Playing your levels…", "work", 8000);
      const checks = await runPlaytest(next);
      next.runs = [...kit.runs, { checks, at: Date.now(), after: "Level editor" }];
      saveKit(r, ex, next);
      const sc = runScore(next.runs[next.runs.length - 1]);
      actions.toast(`Your levels are in. Lena's playtest: ${sc.pass} of ${sc.total} passed.`);
    } finally {
      setBusy(false);
    }
  };

  if (!level) return null;
  return (
    <section>
      <h4>🧱 The level editor</h4>
      <p className="muted small">
        Change Harper's levels: the numbers the game reads (speeds, counts, timers){kit.levels.some((l) => l.map) ? ", and draw the map tile by tile" : ""}. Lena plays them again when you save.
      </p>
      <div className="gx-tabs" role="tablist">
        {levels.map((l, i) => (
          <button key={i} type="button" role="tab" aria-selected={i === lv} className={`btn small${i === lv ? " primary" : ""}`} onClick={() => setLv(i)}>
            {i + 1}. {l.name}
          </button>
        ))}
      </div>
      <div className="gx-params">
        {Object.entries(level.params).map(([k, v]) => (
          <label key={k} className="small">
            {k}
            <input
              type="number"
              step="any"
              value={v}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) setLevel((l) => ({ ...l, params: { ...l.params, [k]: Math.round(n * 1000) / 1000 } }));
              }}
            />
          </label>
        ))}
      </div>
      {map && (
        <>
          <div className="gx-tools">
            {[...TOOLS, ...extra.map((ch) => ({ ch, label: `“${ch}”` }))].map((t) => (
              <button key={t.ch} type="button" className={`gx-tool${tool === t.ch ? " on" : ""}`} onClick={() => setTool(t.ch)} title={t.label}>
                {icons[t.ch] ? <img src={icons[t.ch]} alt="" /> : <span className={`gx-ch c${t.ch === "." ? "e" : ""}`}>{t.ch === "." ? "" : t.ch}</span>}
                {t.label}
              </button>
            ))}
          </div>
          <div className="gx-map-wrap">
            <div className="gx-map" style={{ gridTemplateColumns: `repeat(${Math.max(...map.map((m) => m.length))}, var(--gx-cell, 18px))` }} onPointerLeave={() => (painting.current = false)}>
              {map.flatMap((row, y) =>
                [...row].map((ch, x) => (
                  <span
                    key={`${y}-${x}`}
                    className={`gx-cell${ch === "." || ch === " " ? " e" : ""}`}
                    onPointerDown={(e) => {
                      // on a touch screen a swipe scrolls the map and a tap paints (on click, below)
                      if (e.pointerType === "touch") return;
                      e.preventDefault();
                      painting.current = true;
                      paint(y, x);
                    }}
                    onPointerEnter={() => painting.current && paint(y, x)}
                    onClick={(e) => {
                      // (browsers that leave pointerType off the click: go by the screen)
                      const pt = (e.nativeEvent as PointerEvent).pointerType;
                      if (pt === "touch" || (!pt && touchy)) paint(y, x);
                    }}
                  >
                    {icons[ch] ? <img src={icons[ch]} alt="" draggable={false} /> : ch === "." || ch === " " ? "" : ch}
                  </span>
                )),
              )}
            </div>
          </div>
        </>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={!changed || busy || running} onClick={() => void save()}>
          {busy ? "Lena is playing…" : "Save and playtest"}
        </button>
        {changed && (
          <button type="button" className="btn small ghost" disabled={busy} onClick={() => setLevels(kit.levels)}>
            Undo my changes
          </button>
        )}
      </div>
    </section>
  );
}

// ---- Part 2 and the ZIP ----------------------------------------------------------------------------------

export function GameSequel({ r, kit }: { r: Result; kit: GameKit }) {
  const running = useStore((s) => s.running);
  const part = (kit.part ?? 1) + 1;
  return (
    <section>
      <h4>🎮 Part {part}</h4>
      <p className="muted small">
        Milo makes the next game: the same hero and controls, a new place, new trouble, a new twist and harder levels. Harper, Celeste, Ezra and Lena make it with him. It uses one of today's games.
      </p>
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={running} onClick={() => void services.docs?.gameSequel(r.id)}>
          Make Part {part}
        </button>
      </div>
    </section>
  );
}

const canvasBase64 = (c: HTMLCanvasElement) => c.toDataURL("image/png").split(",")[1] ?? "";

export async function downloadGameZip(kit: GameKit) {
  const { default: PizZip } = await import("pizzip");
  const d = kit.design;
  const slug = gameSlug(d.title);
  const zip = new PizZip();
  zip.file("index.html", gameHtml(kit));
  zip.file("cover.png", canvasBase64(gameCover(d, kit.art)), { base64: true });
  zip.file("sprites.png", canvasBase64(spriteSheet(kit.art)), { base64: true });
  const keys = Object.entries(d.controls).map(([k, v]) => `  ${k}: ${v}`).join("\n");
  zip.file(
    "README.txt",
    `${d.title}
${d.pitch}

Made with Game Studio at AgentFloor (agentfloor.works).

HOW TO PLAY
${keys}
  Keys: arrows or WASD, Space to act. On a phone, use the buttons under the game. Press M to mute.

PUT IT ON ITCH.IO
1. On itch.io, create a new project. Kind of project: HTML.
2. Upload this ZIP and tick "This file will be played in the browser".
3. Embed options: viewport 960 x 540, and tick "Mobile friendly" and "Fullscreen button".
4. Use cover.png (1200 x 675) as the cover image and in the screenshots.

WHAT'S IN HERE
  index.html   the whole game, one file, no internet needed
  cover.png    the cover
  sprites.png  the pixel art
`,
  );
  downloadBlob(zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${slug}.zip`);
}
