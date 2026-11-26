// Pablo's images: request shapes and sizes, shared by browser and worker.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const IMAGE_SIZES = {
  square: { width: 1024, height: 1024, label: "Square (feed post)" },
  portrait: { width: 768, height: 1344, label: "Portrait (story)" },
  landscape: { width: 1344, height: 768, label: "Landscape (banner, slide)" },
} as const;

export type ImageSize = keyof typeof IMAGE_SIZES;
export type ImageQuality = "fast" | "high";

export const imageReqSchema = z.object({
  visitorId: visitorIdSchema,
  prompt: z.string().trim().min(3).max(1500),
  size: z.enum(["square", "portrait", "landscape"]).default("square"),
  quality: z.enum(["fast", "high"]).default("fast"),
});

export const imageBriefReqSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(4000).optional(),
});

export interface GeneratedImage {
  dataUrl: string;
  width: number;
  height: number;
  prompt: string;
  provider: "cloudflare" | "openrouter" | "demo";
  model: string;
  caption?: string;
}

export type ImageRes = ({ refused: false } & GeneratedImage) | { refused: true; message: string };

export interface ImageBrief {
  prompt: string;
  caption: string;
  size: ImageSize;
}

const PORTRAIT_RE = /\b(story|stories|reels?|poster|flyer|pamflet|brosur|portrait|vertical|tiktok|phone wallpaper)\b/i;
const LANDSCAPE_RE = /\b(banner|header|cover photo|thumbnail|youtube|slide|landscape|wide|horizontal|website hero|wallpaper)\b/i;

/** Best size for a request when nobody chose one. */
export function guessSize(text: string): ImageSize {
  if (PORTRAIT_RE.test(text)) return "portrait";
  if (LANDSCAPE_RE.test(text)) return "landscape";
  return "square";
}
