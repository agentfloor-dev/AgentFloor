// Public read-only share links: request shapes and limits, shared by browser and worker.
import { z } from "zod";
import { visitorIdSchema } from "./api";
import { isLeaderId } from "./frontdesk";

export const SHARE_KINDS = ["text", "minutes", "analysis", "image"] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

export const SHARE_EXPIRY_DAYS = [1, 7, 30] as const;
export type ShareExpiry = (typeof SHARE_EXPIRY_DAYS)[number];

/** Total size of one share (Markdown + decoded images). Stored in D1, so kept small. */
export const MAX_SHARE_BYTES = 1024 * 1024;
/** All live shares together (D1 database space is shared with the rest of the app). */
export const MAX_TOTAL_SHARE_BYTES = 300 * 1024 * 1024;
export const MAX_SHARE_IMAGES = 8;
export const MAX_SHARE_MARKDOWN = 150_000;
/** The link preview card (1200 × 630 JPEG, made in the browser), as a data URL. */
export const MAX_SHARE_OG = 400_000;
/** share_images row that holds the preview card (content images use 0-99). */
export const SHARE_OG_N = 999;

/** Images are referenced from the Markdown as ![alt](share-image:N). */
export const SHARE_IMAGE_REF = /share-image:(\d{1,2})/g;

export const shareCreateSchema = z.object({
  visitorId: visitorIdSchema,
  kind: z.enum(SHARE_KINDS),
  title: z.string().trim().min(1).max(120),
  markdown: z.string().min(1).max(MAX_SHARE_MARKDOWN),
  images: z
    .array(z.string().max(1_500_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/))
    .max(MAX_SHARE_IMAGES)
    .default([]),
  expiresDays: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(30),
  og: z.string().max(MAX_SHARE_OG).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).optional(),
  /** made by a leader's desk on the front page: the page offers to give that leader a task too */
  leader: z.string().refine(isLeaderId).optional(),
  /** with a leader: the task they were given, so "Make your own version" starts from it */
  task: z.string().trim().max(600).optional(),
});
export type ShareCreateReq = z.input<typeof shareCreateSchema>;

export interface ShareCreateRes {
  id: string;
  url: string;
  deleteUrl: string;
  deleteToken: string;
  expiresAt: number;
}

export const shareIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
export const shareDeleteSchema = z.object({ token: z.string().regex(/^[0-9a-f]{32}$/) });
