// Pablo's image helpers: call the image API, pick a size, and label downloads as AI-generated.
import type { GeneratedImage, ImageQuality, ImageSize } from "../../shared/images";
export { guessSize } from "../../shared/images";
import { api, ApiFailure } from "../api";
import { actions, useStore } from "../store";

export type PaintOutcome =
  | { ok: true; image: GeneratedImage }
  | { ok: false; reason: "refused" | "quota" | "error"; message: string };

export function imagesLeft(): number | null {
  const q = useStore.getState().quota;
  return q ? Math.max(0, q.limits.image - q.used.image) : null;
}

export async function paint(prompt: string, size: ImageSize, quality: ImageQuality = "fast", signal?: AbortSignal): Promise<PaintOutcome> {
  const { visitorId } = useStore.getState();
  try {
    const res = await api.generateImage({ visitorId, prompt: prompt.slice(0, 1500), size, quality }, signal);
    if (res.refused) return { ok: false, reason: "refused", message: res.message };
    const { refused: _r, ...image } = res;
    return { ok: true, image };
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    if (err instanceof ApiFailure) {
      actions.setQuota(err.quota);
      return { ok: false, reason: err.code === "quota" ? "quota" : "error", message: err.message };
    }
    return { ok: false, reason: "error", message: "Pablo couldn't finish this one. Please try again." };
  } finally {
    api.quota(visitorId).then(actions.setQuota).catch(() => {});
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = src;
  });
}

/** PNG with a small "AI-generated" label in the corner (for downloads). */
export async function labeledPng(image: GeneratedImage): Promise<Blob> {
  const img = await loadImage(image.dataUrl);
  const w = img.naturalWidth || image.width;
  const h = img.naturalHeight || image.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const fs = Math.max(12, Math.round(Math.min(w, h) * 0.022));
  const label = "AI-generated · AgentFloor";
  ctx.font = `600 ${fs}px "Space Grotesk", system-ui, sans-serif`;
  const tw = ctx.measureText(label).width;
  const pad = fs * 0.55;
  const bw = tw + pad * 2;
  const bh = fs + pad * 1.4;
  const x = w - bw - fs * 0.8;
  const y = h - bh - fs * 0.8;
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, bh / 3);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + pad, y + bh / 2 + 1);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}

/** Plain data URL → bytes, for embedding in .pptx. */
export function dataUrlParts(url: string): { mime: string; base64: string } {
  const [head, base64] = url.split(",");
  return { mime: head.match(/:(.*?);/)?.[1] ?? "image/png", base64 };
}
