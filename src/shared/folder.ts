// "Ask the team to check this folder": request shapes and limits, shared by browser and worker.
import { z } from "zod";

export const FOLDER_LIMITS = {
  files: 30,
  /** Total characters of file text sent in one check (~300 KB). */
  chars: 300_000,
  /** Per file, longer files are cut. */
  fileChars: 60_000,
  fixFiles: 8,
} as const;

export const FOLDER_MODES = ["review", "fix", "summarize", "data"] as const;
export type FolderMode = (typeof FOLDER_MODES)[number];

export const folderCheckSchema = z.object({
  token: z.string().min(10).max(300),
  mode: z.enum(FOLDER_MODES),
  folder: z.string().max(300),
  instruction: z.string().max(1500).default(""),
  files: z
    .array(z.object({ path: z.string().max(400), text: z.string().max(FOLDER_LIMITS.fileChars + 200) }))
    .min(1)
    .max(FOLDER_LIMITS.files),
  skipped: z.array(z.string().max(400)).max(500).default([]),
});
export type FolderCheckReq = z.input<typeof folderCheckSchema>;

export interface FixedFile {
  path: string;
  content: string;
  summary: string;
}

export interface FolderCheckRes {
  markdown: string;
  fixes: FixedFile[];
  mode: "normal" | "fallback" | "demo";
}

/** Who leads each kind of check. */
export const FOLDER_LEAD: Record<FolderMode, "omar" | "hana" | "sofia"> = { review: "omar", fix: "omar", summarize: "hana", data: "sofia" };

const TEXT_EXT = /\.(md|markdown|txt|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|vue|svelte|json|ya?ml|toml|ini|env\.example|xml|svg|py|rb|php|java|kt|swift|go|rs|c|h|cpp|hpp|cs|sh|bash|zsh|sql|graphql|gql|astro|liquid|njk|hbs|ejs|twig|r|lua|dart|ex|exs|csv|tsv|log)$/i;
const DOC_EXT = /\.(pdf|docx)$/i;
const SHEET_EXT = /\.(xlsx|csv)$/i;
const NEVER = /(^|\/)(node_modules|\.git|dist|build|\.next|vendor|__pycache__)(\/|$)|(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|\.min\.(js|css)|\.map)$/i;

export type FileRole = "text" | "doc" | "sheet" | "skip";

/** How a file can be read for a check. */
export function fileRole(path: string, size = 0): FileRole {
  if (NEVER.test(path)) return "skip";
  if (SHEET_EXT.test(path) && size <= 5 * 1024 * 1024) return /\.csv$/i.test(path) ? "text" : "sheet";
  if (DOC_EXT.test(path) && size <= 5 * 1024 * 1024) return "doc";
  if (TEXT_EXT.test(path) && size <= 2 * 1024 * 1024) return "text";
  return "skip";
}

/** Pick the best mode for a set of files. */
export function suggestMode(paths: string[]): FolderMode {
  let code = 0;
  let docs = 0;
  let sheets = 0;
  for (const p of paths) {
    if (/\.(xlsx|csv|tsv)$/i.test(p)) sheets++;
    else if (/\.(pdf|docx|md|txt)$/i.test(p)) docs++;
    else if (fileRole(p) === "text") code++;
  }
  if (code >= docs && code >= sheets && code > 0) return "review";
  if (sheets > docs) return "data";
  return "summarize";
}
