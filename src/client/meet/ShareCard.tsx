// "Share who you picked": the leader's card (made ahead of time, the same image link previews show) and the ways to
// pass it on. The link is /l/<id>, which previews as the card and opens that leader's world.
import { useEffect } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { hit } from "../hits";
import type { Leader } from "./leaders";

export function ShareCard({ L, onClose }: { L: Leader; onClose: () => void }) {
  const name = TEAM_BY_ID[L.id].name;
  const url = `${location.origin}/l/${L.id}`;
  const text = `My first task goes to ${name}${L.id === "jason" ? ", who runs the whole office" : ` at ${L.desk}`}. Who would you pick?`;
  useEffect(() => {
    hit("share");
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [L.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      const b = document.querySelector<HTMLButtonElement>(".mt-share .copy");
      if (b) {
        b.textContent = "Copied";
        window.setTimeout(() => (b.textContent = "Copy the link"), 1600);
      }
    } catch {
      window.prompt("Copy the link:", url);
    }
  };
  const native = typeof navigator.share === "function";
  return (
    <div className="mt-modal" role="dialog" aria-modal="true" aria-label={`Share: my first task goes to ${name}`} onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="mt-share">
        <button type="button" className="mt-x" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <img src={`/meet/cards/${L.id}.jpg`} alt={`My first task goes to ${name}`} width={1200} height={630} />
        <p className="mt-share-text">{text}</p>
        <div className="mt-cta">
          <a className="mt-btn" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
            Post it on X
          </a>
          {native && (
            <button type="button" className="mt-ghost" onClick={() => void navigator.share({ title: `My first task goes to ${name}`, text, url }).catch(() => {})}>
              Share…
            </button>
          )}
          <button type="button" className="mt-ghost copy" onClick={() => void copy()}>
            Copy the link
          </button>
          <a className="mt-link" href={`/meet/cards/${L.id}.jpg`} download={`agentfloor-${L.id}.jpg`}>
            Save the image
          </a>
        </div>
      </div>
    </div>
  );
}
