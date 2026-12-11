// Pablo's images: request shapes and sizes, shared by browser and worker.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const IMAGE_SIZES = {
  square: { width: 1024, height: 1024, label: "Square (feed post)" },
  portrait: { width: 768, height: 1344, label: "Portrait (story)" },
  landscape: { width: 1344, height: 768, label: "Landscape (banner, slide)" },
  cover: { width: 1440, height: 1440, label: "Podcast cover (1440 square)" },
} as const;

export type ImageSize = keyof typeof IMAGE_SIZES;

/** Styles to pick for Pablo; each adds a few words to the prompt. "auto" lets the request decide. */
export const IMAGE_STYLES = {
  auto: { label: "Any style", words: "" },
  photo: { label: "Photo", words: "photorealistic photograph, natural light, shallow depth of field" },
  illustration: { label: "Illustration", words: "clean modern digital illustration, soft shading" },
  flat: { label: "Flat vector", words: "flat vector illustration, simple shapes, limited palette, no gradients" },
  isometric: { label: "Isometric", words: "isometric 3D illustration, tidy miniature scene, soft colors" },
  render3d: { label: "3D render", words: "soft 3D render, clay-like materials, studio lighting" },
  watercolour: { label: "Watercolour", words: "watercolour painting, soft washes, paper texture" },
  sketch: { label: "Pencil sketch", words: "pencil sketch, hand-drawn lines, light hatching" },
  pixel: { label: "Pixel art", words: "pixel art, crisp pixels, limited palette" },
} as const;
export type ImageStyle = keyof typeof IMAGE_STYLES;
/** The prompt with the chosen style's words added. */
export const withStyle = (prompt: string, style: ImageStyle = "auto") => (IMAGE_STYLES[style]?.words ? `${prompt.trim().replace(/[.\s]+$/, "")}. Style: ${IMAGE_STYLES[style].words}.` : prompt).slice(0, 1500);
export type ImageQuality = "fast" | "high";

export const imageReqSchema = z.object({
  visitorId: visitorIdSchema,
  prompt: z.string().trim().min(3).max(1500),
  size: z.enum(["square", "portrait", "landscape", "cover"]).default("square"),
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
  /** the server's signature: lets the picture be entered in the contest as a poster */
  sig?: string;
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
