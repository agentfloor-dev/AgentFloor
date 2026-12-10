// "Share this result": a link to the result itself (the same /s/<id> pages the office makes, for 30 days), with a
// preview card. The page says which leader's desk made it and offers to give them a task too.
import { useEffect, useState } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { hit } from "../hits";
import { createShare, type MyLink } from "../share/share";
import { useStore } from "../store";
import type { Leader } from "./leaders";

/** one link per result, so opening this again doesn't make another */
const made = new Map<string, MyLink>();

export function ResultShare({ L, resultId, onClose }: { L: Leader; resultId: string; onClose: () => void }) {
  const name = TEAM_BY_ID[L.id].name;
  const [link, setLink] = useState<MyLink | null>(() => made.get(resultId) ?? null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (link) return;
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r) {
      setError("This result isn't in this browser any more.");
      return;
    }
    let live = true;
    createShare(r, 30, false, L.id)
      .then((l) => {
        made.set(resultId, l);
        hit("result_share");
        if (live) setLink(l);
      })
      .catch((err: Error) => live && setError(err.message || "The link couldn't be made. Please try again."));
    return () => {
      live = false;
    };
  }, [resultId]); // eslint-disable-line react-hooks/exhaustive-deps

  const text = `${name}'s desk made this for me on AgentFloor: ${link?.title ?? ""}`;
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt("Copy the link:", link.url);
    }
  };
  return (
    <div className="mt-modal" role="dialog" aria-modal="true" aria-label="Share this result" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="mt-share mt-share-result">
        <button type="button" className="mt-x" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <p className="mt-no">SHARE THE RESULT</p>
        {error ? (
          <p className="mt-stage-err">{error}</p>
        ) : !link ? (
          <p className="mt-sub">Making a link to it…</p>
        ) : (
          <>
            <h2 className="mt-share-title">{link.title}</h2>
            <p className="mt-share-url">{link.url.replace(/^https?:\/\//, "")}</p>
            <div className="mt-cta">
              <a className="mt-btn" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link.url)}`} target="_blank" rel="noopener noreferrer">
                Post it on X
              </a>
              {typeof navigator.share === "function" && (
                <button type="button" className="mt-ghost" onClick={() => void navigator.share({ title: link.title, text, url: link.url }).catch(() => {})}>
                  Share…
                </button>
              )}
              <button type="button" className="mt-ghost" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy the link"}
              </button>
              <a className="mt-link" href={link.url} target="_blank" rel="noopener noreferrer">
                See the page
              </a>
            </div>
            <p className="mt-sub">
              Anyone with the link can read it for 30 days, and give {name} a task of their own from it.{" "}
              <a className="mt-link" href={link.deleteUrl} target="_blank" rel="noopener noreferrer">
                Delete the link
              </a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
