// Published pages and the gallery: a website (Ravi) or an app prototype (App Studio) goes online
// at pages.agentfloor.works/p/<slug>, a separate origin from the app, behind a strict sandbox. The
// owner may also list it in the gallery, where anyone can open it and remix the idea.
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const PAGE_LIMITS = {
  /** The whole HTML document, hero image included (stored in D1). */
  maxBytes: 900_000,
  days: 30,
  reportsToHide: 3,
  galleryPage: 24,
} as const;

export const PAGE_KINDS = ["site", "app", "game"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export const pageSlugSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/);
export const pageTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);

const text = (max: number) => z.string().trim().max(max);

export const pagePublishSchema = z.object({
  visitorId: visitorIdSchema,
  kind: z.enum(PAGE_KINDS),
  title: text(80).min(1),
  summary: text(300).default(""),
  /** the idea it was built from (shown in the gallery, used for Remix) */
  task: text(1000).default(""),
  html: z.string().min(200).max(PAGE_LIMITS.maxBytes),
  gallery: z.boolean().default(false),
  /** the gallery page this one remixes, if any */
  remixOf: pageSlugSchema.optional(),
});
export type PagePublishReq = z.input<typeof pagePublishSchema>;

export const pageUpdateSchema = z.object({
  token: pageTokenSchema,
  html: z.string().min(200).max(PAGE_LIMITS.maxBytes).optional(),
  title: text(80).min(1).optional(),
  summary: text(300).optional(),
  gallery: z.boolean().optional(),
});

export interface PagePublishRes {
  slug: string;
  url: string;
  deleteToken: string;
  expiresAt: number;
  gallery: boolean;
}

export interface GalleryItem {
  slug: string;
  kind: PageKind;
  title: string;
  summary: string;
  task: string;
  createdAt: number;
  remixes: number;
  url: string;
  /** published from a verified $AGFL holder's browser */
  holder?: boolean;
}

/** Turn a title into the readable part of a slug ("Recipe Box!" → "recipe-box"). */
export function slugBase(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36)
      .replace(/-+$/g, "") || "page"
  );
}

/** The page's own scripts, for the safety check (the visitor never sees them, so the text check misses them). */
export function scriptText(html: string, max = 4000): string {
  return [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim()).filter(Boolean).join("\n---\n").slice(0, max);
}

/**
 * Plain red flags that stop a page before the AI check: asking for wallet secrets, or scripts that send
 * the visitor (and whatever they typed) to another site. Returns a friendly reason, or null.
 */
export function pageRedFlags(html: string): string | null {
  const text = html.toLowerCase();
  if (/seed phrase|recovery phrase|secret recovery|mnemonic|private key|wallet phrase|12[- ]word|24[- ]word/.test(text)) {
    return "Pages can't ask for wallet recovery phrases or private keys, even as a demo.";
  }
  const scripts = scriptText(html, 200_000);
  if (/\bwindow\.open\s*\(|\b(?:window\.|document\.|top\.|self\.)?location(?:\.href)?\s*=[^=]|\blocation\.(?:assign|replace)\s*\(|\bnavigator\.sendBeacon\b/.test(scripts)) {
    return "Pages can't send visitors to other sites from a script. Use a normal link instead.";
  }
  return null;
}

/** What a reviewer (and the safety check) reads: the visible text, without markup, scripts or styles. */
export function visibleText(html: string, max = 6000): string {
  return html
    .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(input|textarea|select)\b[^>]*?(placeholder|aria-label|name)\s*=\s*["']([^"']*)["'][^>]*>/gi, " [field: $3] ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
