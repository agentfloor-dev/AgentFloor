import { useState } from "react";
import { SHARE_EXPIRY_DAYS, type ShareExpiry } from "../../shared/share";
import { ApiFailure } from "../api";
import { createShare, deleteShare, forgetShare, shareKindOf, useShares, type MyLink } from "../share/share";
import { actions, useStore } from "../store";

const copy = (text: string, what: string) => void navigator.clipboard.writeText(text).then(() => actions.toast(`${what} copied.`));
const day = (s: number) => new Date(s * 1000).toLocaleDateString();

export function ShareDialog() {
  const dialog = useShares((s) => s.dialog);
  const links = useShares((s) => s.links);
  const results = useStore((s) => s.results);
  const [days, setDays] = useState<ShareExpiry>(30);
  const [transcript, setTranscript] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<MyLink | null>(null);
  if (!dialog) return null;
  const r = dialog.resultId ? results.find((x) => x.id === dialog.resultId) : undefined;
  const close = () => {
    useShares.setState({ dialog: null });
    setMade(null);
    setError(null);
  };

  const create = async () => {
    if (!r) return;
    setBusy(true);
    setError(null);
    try {
      setMade(await createShare(r, days, transcript));
    } catch (err) {
      setError(err instanceof ApiFailure || err instanceof Error ? err.message : "Couldn't create the link. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (l: MyLink) => {
    if (!confirm(`Delete the shared link for “${l.title}”? It stops working for everyone.`)) return;
    try {
      await deleteShare(l);
      if (made?.id === l.id) setMade(null);
      actions.toast("Shared link deleted.");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "invalid") forgetShare(l.id);
      actions.toast(err instanceof Error ? err.message : "Couldn't delete the link.");
    }
  };

  const kind = r ? shareKindOf(r) : null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal share-modal" role="dialog" aria-modal="true" aria-label="Share a result">
        <header className="modal-head">
          <div>
            <h2>{r ? "Share this result" : "My shared links"}</h2>
            <p className="muted small">{r ? r.title : "Links you created in this browser."}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>×</button>
        </header>
        <div className="modal-body">
          {r && !made && (
            <div className="setup">
              <p className="notice small">
                This creates a <b>public, read-only page</b>. Anyone with the link can open it. It isn't listed or indexed by search engines.
              </p>
              {kind === "minutes" && (
                <p className="notice warn small">
                  Meeting minutes can contain names and details of the people in the meeting. Only share them if everyone is fine with that.
                </p>
              )}
              <label>
                <span>Link expires after</span>
                <select value={days} onChange={(e) => setDays(Number(e.target.value) as ShareExpiry)}>
                  {SHARE_EXPIRY_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d === 1 ? "1 day" : `${d} days`}
                    </option>
                  ))}
                </select>
              </label>
              {kind === "minutes" && (
                <label className="check">
                  <input type="checkbox" checked={transcript} onChange={(e) => setTranscript(e.target.checked)} /> Include the full transcript
                </label>
              )}
              {error && <p className="notice error small" role="alert">{error}</p>}
              <div className="result-actions">
                <button type="button" className="btn primary" disabled={busy} onClick={() => void create()}>
                  {busy ? "Creating link…" : "Create public link"}
                </button>
              </div>
            </div>
          )}

          {made && (
            <div className="share-made">
              <label>
                <span>Public link</span>
                <div className="copy-row">
                  <input readOnly value={made.url} onFocus={(e) => e.target.select()} />
                  <button type="button" className="btn small primary" onClick={() => copy(made.url, "Link")}>Copy</button>
                  <a className="btn small" href={made.url} target="_blank" rel="noopener noreferrer">Open</a>
                </div>
              </label>
              <label>
                <span>Secret delete link (keep this private)</span>
                <div className="copy-row">
                  <input readOnly value={made.deleteUrl} onFocus={(e) => e.target.select()} />
                  <button type="button" className="btn small" onClick={() => copy(made.deleteUrl, "Delete link")}>Copy</button>
                </div>
              </label>
              <p className="muted small">Expires {day(made.expiresAt)}. The delete link is also saved below under “My shared links” in this browser.</p>
            </div>
          )}

          <h3 className="section-title">My shared links</h3>
          {links.length ? (
            <ul className="my-links">
              {links.map((l) => (
                <li key={l.id}>
                  <div>
                    <a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a>
                    <span className="muted small">Expires {day(l.expiresAt)}</span>
                  </div>
                  <button type="button" className="btn small" onClick={() => copy(l.url, "Link")}>Copy</button>
                  <button type="button" className="btn small danger" onClick={() => void remove(l)}>Delete</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No shared links yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
