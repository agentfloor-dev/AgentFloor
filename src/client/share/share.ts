// Share a result as a public read-only page. Links (with their secret delete token) are
// remembered in this browser under "My shared links".
import { create } from "zustand";
import { MAX_SHARE_BYTES, type ShareExpiry, type ShareKind } from "../../shared/share";
import { api } from "../api";
import { transcriptToText } from "../meeting/outputs";
import { useStore, type Result } from "../store";
import { makeOgCard } from "./ogcard";

export interface MyLink {
  id: string;
  url: string;
  deleteUrl: string;
  token: string;
  title: string;
  kind: ShareKind;
  createdAt: number;
  /** Seconds since epoch. */
  expiresAt: number;
}

const KEY = "agentfloor.shares";

function load(): MyLink[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as MyLink[];
    const now = Date.now() / 1000;
    return Array.isArray(raw) ? raw.filter((l) => l && typeof l.id === "string" && l.expiresAt > now) : [];
  } catch {
    return [];
  }
}

export const useShares = create<{ links: MyLink[]; dialog: { resultId: string | null } | null }>(() => ({ links: load(), dialog: null }));

function saveLinks(links: MyLink[]) {
  useShares.setState({ links });
  localStorage.setItem(KEY, JSON.stringify(links.slice(0, 100)));
}

export function shareKindOf(r: Result): ShareKind {
  if (r.meeting) return "minutes";
  if (r.extra?.kind === "analysis") return "analysis";
  if (r.extra?.kind === "images") return "image";
  return "text";
}

const approxBytes = (dataUrl: string) => Math.ceil(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

async function recompress(dataUrl: string, maxSide: number, quality: number): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement("canvas");
  cv.width = Math.round(img.naturalWidth * k);
  cv.height = Math.round(img.naturalHeight * k);
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", quality);
}

/** Chart canvases of the result on screen, flattened onto white. */
function chartImages(): { url: string; title: string }[] {
  return [...document.querySelectorAll<HTMLCanvasElement>(".result .chart-card canvas")].map((c) => {
    const cv = document.createElement("canvas");
    cv.width = c.width;
    cv.height = c.height;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(c, 0, 0);
    return { url: cv.toDataURL("image/png"), title: c.getAttribute("aria-label") ?? "Chart" };
  });
}

const alt = (s: string) => s.replace(/[[\]\n]/g, " ").slice(0, 140);

/** Markdown + images for a result, kept under the share size limit. */
export async function buildShare(r: Result, includeTranscript: boolean) {
  const kind = shareKindOf(r);
  const images: string[] = [];
  let md = r.markdown;
  const ex = r.extra;
  if (ex?.kind === "images") {
    const refs = ex.images.map((img, i) => {
      images.push(img.dataUrl);
      return `![${alt(img.caption ?? "AI-generated image by Pablo")}](share-image:${i})`;
    });
    md = `${refs.join("\n\n")}\n\n${md}`;
  } else if (ex?.kind === "analysis") {
    const charts = chartImages();
    if (charts.length) {
      md += `\n\n## Charts\n\n${charts
        .map((c) => {
          images.push(c.url);
          return `![${alt(c.title)}](share-image:${images.length - 1})`;
        })
        .join("\n\n")}`;
    }
  } else if (ex?.kind === "deck" && ex.images) {
    const pics = Object.entries(ex.images).slice(0, 6);
    if (pics.length) {
      md += `\n\n## Slide images\n\n${pics
        .map(([i, img]) => {
          images.push(img.dataUrl);
          return `![Slide ${Number(i) + 1} (AI-generated)](share-image:${images.length - 1})`;
        })
        .join("\n\n")}`;
    }
  }
  if (r.meeting && includeTranscript) {
    const text = transcriptToText(r.meeting.transcript, r.meeting.names, r.meeting.info);
    md += `\n\n## Transcript\n\n${text.split("\n\n").slice(1).join("\n\n")}`;
  }
  if (ex?.kind === "workbook" || ex?.kind === "files" || ex?.kind === "deck") {
    md += "\n\n*Files (spreadsheets, slides, documents) aren't included in shared pages.*";
  }
  if (ex?.kind === "site") md += "\n\n*The website itself isn't hosted on shared pages. Download it from AgentFloor and put it online anywhere.*";
  if (ex?.kind === "app") md += "\n\n*The app's prototype and code aren't included in shared pages. Download the project from AgentFloor.*";
  md = md.slice(0, 140_000);

  // shrink images until everything fits
  const fits = (list: string[]) => list.reduce((a, u) => a + approxBytes(u), 0) + md.length * 1.2 < MAX_SHARE_BYTES * 0.95;
  let list = images;
  for (const [side, q] of [
    [1600, 0.85],
    [1280, 0.78],
    [1024, 0.7],
    [800, 0.62],
  ] as const) {
    if (fits(list)) break;
    list = await Promise.all(images.map((u) => recompress(u, side, q)));
  }
  if (!fits(list)) throw new Error("This result is too large to share (1 MB max).");
  return { kind, title: r.title.slice(0, 120) || "AgentFloor result", markdown: md, images: list };
}

export async function createShare(r: Result, expiresDays: ShareExpiry, includeTranscript: boolean, leader?: string): Promise<MyLink> {
  // a front-page share keeps the task, so whoever opens it can make their own version
  const payload = await buildShare(r, includeTranscript);
  const og = await makeOgCard({ kind: payload.kind, title: payload.title, markdown: payload.markdown, picture: payload.images[0] });
  const res = await api.createShare({ visitorId: useStore.getState().visitorId, ...payload, expiresDays, og, ...(leader ? { leader, ...(r.task ? { task: r.task.slice(0, 600) } : {}) } : {}) });
  const link: MyLink = { id: res.id, url: res.url, deleteUrl: res.deleteUrl, token: res.deleteToken, title: payload.title, kind: payload.kind, createdAt: Date.now(), expiresAt: res.expiresAt };
  saveLinks([link, ...useShares.getState().links]);
  return link;
}

export async function deleteShare(link: MyLink) {
  await api.deleteShare(link.id, link.token);
  saveLinks(useShares.getState().links.filter((l) => l.id !== link.id));
}

export function forgetShare(id: string) {
  saveLinks(useShares.getState().links.filter((l) => l.id !== id));
}
