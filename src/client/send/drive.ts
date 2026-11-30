// Send a result to Google Drive, straight from the browser: Google's sign-in gives a short-lived
// token for files this app creates (drive.file), and the file goes to the visitor's Drive.
// Documents become Google Docs, spreadsheets Google Sheets, decks Google Slides.
import { buildDeck } from "../docs/deck";
import { renderMarkdown } from "../markdown";
import type { Result } from "../store";

let clientId: Promise<string | null> | null = null;
export const googleClientId = () =>
  (clientId ??= fetch("/api/config")
    .then((r) => r.json() as Promise<{ googleClientId?: string | null }>)
    .then((c) => c.googleClientId ?? null)
    .catch(() => null));

interface TokenClient {
  requestAccessToken: (o?: { prompt?: string }) => void;
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: { initTokenClient: (o: { client_id: string; scope: string; callback: (r: { access_token?: string; error?: string }) => void }) => TokenClient } } };
  }
}

let script: Promise<void> | null = null;
const loadGis = () =>
  (script ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      script = null;
      reject(new Error("Google sign-in didn't load."));
    };
    document.head.appendChild(s);
  }));

let token: { value: string; until: number } | null = null;
async function accessToken(): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const id = await googleClientId();
  if (!id) throw new Error("Google Drive isn't set up yet.");
  await loadGis();
  return new Promise((resolve, reject) => {
    const tc = window.google!.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: "https://www.googleapis.com/auth/drive.file",
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error === "access_denied" ? "You didn't allow Google Drive." : "Google didn't sign you in."));
        token = { value: r.access_token, until: Date.now() + 50 * 60_000 };
        resolve(r.access_token);
      },
    });
    tc.requestAccessToken({ prompt: token ? "" : "consent" });
  });
}

async function upload(at: string, name: string, blob: Blob, googleType: string): Promise<string> {
  const meta = { name, mimeType: googleType };
  const body = new FormData();
  body.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  body.append("file", blob);
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", { method: "POST", headers: { Authorization: `Bearer ${at}` }, body });
  if (r.status === 401) {
    token = null;
    throw new Error("Google signed you out. Try again.");
  }
  if (!r.ok) throw new Error(`Google Drive said no (${r.status}).`);
  return ((await r.json()) as { webViewLink: string }).webViewLink;
}

/** A deck (.pptx) into your Drive as Google Slides; resolves with the link to open it. */
export async function sendDeckToSlides(title: string, pptx: Blob): Promise<string> {
  return upload(await accessToken(), title, pptx, "application/vnd.google-apps.presentation");
}

/** Put this result in your Google Drive; resolves with the link to open it. */
export async function sendToDrive(r: Result): Promise<string> {
  const at = await accessToken();
  const ex = r.extra;
  if (ex?.kind === "workbook") return upload(at, r.title, ex.blob, "application/vnd.google-apps.spreadsheet");
  if (ex?.kind === "deck") return upload(at, r.title, await buildDeck(ex.spec, ex.spec.theme, ex.images ?? {}), "application/vnd.google-apps.presentation");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${r.title.replace(/</g, "&lt;")}</title></head><body>${renderMarkdown(r.markdown)}</body></html>`;
  return upload(at, r.title, new Blob([html], { type: "text/html" }), "application/vnd.google-apps.document");
}
