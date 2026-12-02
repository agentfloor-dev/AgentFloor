import { useEffect, useState } from "react";
import { approval } from "../trust/approval";
import { api, ApiFailure } from "../api";
import { googleClientId, sendToDrive } from "../send/drive";
import { CANVA_URL, canMakeSlides, downloadSlides, sendToGoogleSlides } from "../send/slides";
import { actions, useStore, type Result } from "../store";

const NKEY = "agentfloor.notion";
const saved = (): { token: string; parent: string } => {
  try {
    return JSON.parse(localStorage.getItem(NKEY) || sessionStorage.getItem(NKEY) || "null") ?? { token: "", parent: "" };
  } catch {
    return { token: "", parent: "" };
  }
};

/** Send a result to Google Drive, Google Slides, Canva or Notion. */
export function SendTo({ r }: { r: Result }) {
  const [open, setOpen] = useState<"" | "menu" | "notion" | "canva">("");
  const [drive, setDrive] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(saved);
  const [remember, setRemember] = useState(!!localStorage.getItem(NKEY));
  useEffect(() => {
    if (open && drive === null) void googleClientId().then((id) => setDrive(!!id));
  }, [open, drive]);

  const toDrive = async () => {
    setBusy(true);
    try {
      const url = await sendToDrive(r);
      setOpen("");
      actions.toast("It's in your Google Drive.");
      window.open(url, "_blank", "noopener");
    } catch (err) {
      actions.toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toSlides = async () => {
    setBusy(true);
    try {
      const url = await sendToGoogleSlides(r);
      setOpen("");
      actions.toast("Your slides are in Google Slides.");
      window.open(url, "_blank", "noopener");
    } catch (err) {
      actions.toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toCanva = async () => {
    setBusy(true);
    try {
      await downloadSlides(r);
      setOpen("canva");
    } catch {
      actions.toast("The slides didn't build. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const slides = canMakeSlides(r);

  return (
    <>
      <button type="button" className={`btn small ${open ? "primary" : ""}`} onClick={() => (open ? setOpen("") : approval.gate(r, "send it out", () => setOpen("menu")))} title="Put it in Google Drive, Google Slides, Canva or Notion">
        Send to…
      </button>
      {open === "menu" && (
        <div className="send-menu">
          <button type="button" className="btn small" disabled={busy || drive === false} onClick={() => void toDrive()} title={drive === false ? "Google Drive isn't set up yet" : "Docs, Sheets or Slides in your Drive"}>
            {busy ? "Sending…" : "Google Drive"}
          </button>
          {slides && (
            <button type="button" className="btn small" disabled={busy || drive === false} onClick={() => void toSlides()} title="As slides in Google Slides">
              Google Slides
            </button>
          )}
          {slides && (
            <button type="button" className="btn small" disabled={busy} onClick={() => void toCanva()} title="Download the slides and import them in Canva">
              Canva
            </button>
          )}
          <button type="button" className="btn small" onClick={() => setOpen("notion")}>Notion</button>
          {drive === false && <span className="muted small">Google Drive is coming soon.</span>}
        </div>
      )}
      {open === "canva" && (
        <div className="publish-box canva-box">
          <p className="small">
            <b>Your slides downloaded</b> as a .pptx file. In Canva, press <b>Create</b>, then <b>Import file</b>, and pick it. Every slide comes in editable, with the presenter's words in the notes.
          </p>
          <div className="result-actions">
            <a className="btn small primary" href={CANVA_URL} target="_blank" rel="noopener" onClick={() => setOpen("")}>Open Canva</a>
            <button type="button" className="btn small" onClick={() => void downloadSlides(r)}>Download again</button>
            <button type="button" className="btn small ghost" onClick={() => setOpen("")}>Done</button>
          </div>
        </div>
      )}
      {open === "notion" && (
        <form
          className="publish-box"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const { url } = await api.notionPage({ visitorId: useStore.getState().visitorId, token: n.token.trim(), parent: n.parent.trim(), title: r.title, markdown: r.markdown });
              const s = JSON.stringify(n);
              localStorage.removeItem(NKEY);
              sessionStorage.removeItem(NKEY);
              (remember ? localStorage : sessionStorage).setItem(NKEY, s);
              setOpen("");
              actions.toast("It's in your Notion.");
              window.open(url, "_blank", "noopener");
            } catch (err) {
              actions.toast(err instanceof ApiFailure ? err.message : "That didn't reach Notion. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="small">
            Integration token{" "}
            <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noopener">(create an internal integration)</a>
            <input type="password" value={n.token} autoComplete="off" placeholder="ntn_…" onChange={(e) => setN({ ...n, token: e.target.value })} required />
          </label>
          <label className="small">
            The Notion page to put it under (its link)
            <input value={n.parent} placeholder="https://www.notion.so/…" onChange={(e) => setN({ ...n, parent: e.target.value })} required />
          </label>
          <p className="muted small">In Notion, open that page, then ••• → Connections → add your integration. The token passes through AgentFloor to Notion and isn't stored on our side.</p>
          <label className="check small">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember in this browser
          </label>
          <div className="result-actions">
            <button type="submit" className="btn small primary" disabled={busy}>{busy ? "Sending…" : "Send to Notion"}</button>
            <button type="button" className="btn small" onClick={() => setOpen("")}>Cancel</button>
          </div>
        </form>
      )}
    </>
  );
}
