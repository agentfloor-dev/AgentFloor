import { useEffect } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { presentUi, usePresent } from "../present";
import { downloadSlides } from "../send/slides";
import { actions } from "../store";
import { Avatar } from "./bits";

/** The meeting room screen, full size: the slide, who's presenting, and the controls. */
export function Presentation() {
  const { open, slides, at, playing, voices, title, result } = usePresent();
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") presentUi.close();
      else if (e.key === "ArrowRight") presentUi.go(at + 1);
      else if (e.key === "ArrowLeft") presentUi.go(at - 1);
      else if (e.key === " ") (playing ? presentUi.pause() : presentUi.resume());
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open, at, playing]);
  if (!open) return null;
  const s = slides[at];
  if (!s) return null;
  const who = TEAM_BY_ID[s.speaker];
  return (
    <section className="present" role="dialog" aria-label={`Presentation: ${title}`}>
      <div className="present-slide">
        <div className="present-top">
          <span className="present-kicker">{at === 0 ? "Presentation" : `${at} / ${slides.length - 1}`}</span>
          <button type="button" className="icon-btn" aria-label="End the presentation" onClick={presentUi.close}>×</button>
        </div>
        <h2>{s.title}</h2>
        {s.bullets.length > 0 && (
          <ul>
            {s.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        )}
      </div>
      <footer className="present-bar">
        <div className="present-who">
          <span className={`present-av${playing ? " on" : ""}`}><Avatar id={s.speaker} size={40} /></span>
          <div>
            <b>{who?.name ?? "Jason"}</b>
            <span className="muted small">{who?.role ?? "Manager"}{voices ? "" : " · text only"}</span>
          </div>
        </div>
        <div className="present-dots" aria-hidden="true">
          {slides.map((_, i) => (
            <i key={i} className={i === at ? "on" : i < at ? "done" : ""} />
          ))}
        </div>
        <div className="result-actions">
          <button type="button" className="btn small" disabled={at === 0} onClick={() => presentUi.go(at - 1)} aria-label="Previous slide">←</button>
          <button type="button" className="btn small" onClick={() => (playing ? presentUi.pause() : presentUi.resume())}>{playing ? "Pause" : "Play"}</button>
          <button type="button" className="btn small" disabled={at >= slides.length - 1} onClick={() => presentUi.go(at + 1)} aria-label="Next slide">→</button>
          {result && (
            <button
              type="button"
              className="btn small"
              title="Download these slides (.pptx) for PowerPoint, Keynote, Google Slides or Canva"
              onClick={() => void downloadSlides(result).catch(() => actions.toast("The slides didn't build. Please try again."))}
            >
              ⬇ .pptx
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}
