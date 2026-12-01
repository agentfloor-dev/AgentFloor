// Phase 3 — office documents: spreadsheet analysis plans, workbook specs, deck specs, document reading, translation.
import { z } from "zod";

export const DOC_LIMITS = {
  fileBytes: 5 * 1024 * 1024,
  sheetRows: 5000,
  docPages: 20,
  docChars: 80_000,
  profileChars: 20_000,
  resultsChars: 30_000,
  translateBatchChars: 6_000,
  translateBatchItems: 40,
} as const;

// ---------------------------------------------------------------------------------------------
// Spreadsheet profile (what the model sees instead of the raw data)

export type ColumnType = "number" | "date" | "text" | "category";

export interface ColumnProfile {
  name: string;
  type: ColumnType;
  nonEmpty: number;
  distinct: number;
  min?: number | string;
  max?: number | string;
  mean?: number;
  sum?: number;
  top?: { value: string; count: number }[];
}

export interface SheetProfile {
  file: string;
  sheet: string;
  rowCount: number;
  columns: ColumnProfile[];
  sample: Record<string, string | number | null>[];
}

// ---------------------------------------------------------------------------------------------
// Analysis plan DSL — executed deterministically in the browser, never with eval

const col = z.string().min(1).max(120);
const asName = z.string().min(1).max(60);

export const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("filter"), column: col, cmp: z.enum(["=", "!=", ">", "<", ">=", "<=", "contains"]), value: z.union([z.string(), z.number()]) }),
  z.object({ op: z.literal("dateBucket"), column: col, unit: z.enum(["day", "week", "month", "quarter", "year"]), as: asName }),
  z.object({
    op: z.literal("groupBy"),
    by: z.array(col).max(3),
    metrics: z
      .array(z.object({ fn: z.enum(["sum", "avg", "min", "max", "count", "distinctCount"]), column: col.optional(), as: asName }))
      .min(1)
      .max(6),
  }),
  z.object({ op: z.literal("sort"), column: col, dir: z.enum(["asc", "desc"]) }),
  z.object({ op: z.literal("topN"), n: z.number().int().min(1).max(100) }),
  z.object({ op: z.literal("percentChange"), column: col, as: asName }),
  z.object({ op: z.literal("pivot"), row: col, col: col, value: col, fn: z.enum(["sum", "avg", "count"]) }),
]);

export const chartSchema = z.object({
  query: z.number().int().min(0).max(7),
  type: z.enum(["bar", "line", "pie", "table"]),
  x: col,
  y: z.array(col).min(1).max(4),
  title: z.string().max(120),
});

export const analysisPlanSchema = z.object({
  queries: z.array(z.object({ title: z.string().max(120), ops: z.array(opSchema).max(8) })).min(1).max(8),
  charts: z.array(chartSchema).max(4).default([]),
});

export type Op = z.infer<typeof opSchema>;
export type ChartSpec = z.infer<typeof chartSchema>;
export type AnalysisPlan = z.infer<typeof analysisPlanSchema>;

/** Keep every valid op; drop invalid ones instead of failing the whole plan. */
export function cleanPlan(raw: unknown): AnalysisPlan | null {
  const obj = (raw ?? {}) as { queries?: unknown; charts?: unknown };
  const queries = (Array.isArray(obj.queries) ? obj.queries : [])
    .slice(0, 8)
    .map((q) => {
      const qq = (q ?? {}) as { title?: unknown; ops?: unknown };
      const ops = (Array.isArray(qq.ops) ? qq.ops : []).map((o) => opSchema.safeParse(o)).filter((r) => r.success).map((r) => r.data!);
      return { title: typeof qq.title === "string" ? qq.title.slice(0, 120) : "Result", ops: ops.slice(0, 8) };
    });
  const parsed = analysisPlanSchema.safeParse({
    queries,
    charts: (Array.isArray(obj.charts) ? obj.charts : []).filter((ch) => chartSchema.safeParse(ch).success),
  });
  return parsed.success ? parsed.data : null;
}

export interface QueryResult {
  title: string;
  columns: string[];
  rows: (string | number | null)[][];
  error?: string;
}

// ---------------------------------------------------------------------------------------------
// Workbook spec (Sofia builds new spreadsheets)

export const workbookSchema = z.object({
  title: z.string().max(120),
  sheets: z
    .array(
      z.object({
        name: z.string().min(1).max(31),
        columns: z
          .array(
            z.object({
              header: z.string().max(60),
              width: z.number().min(4).max(80).optional(),
              format: z.enum(["text", "number", "currency", "percent", "date"]).optional(),
            }),
          )
          .min(1)
          .max(20),
        /** Cell values as strings; numbers as numeric strings; formulas start with "=". */
        rows: z.array(z.array(z.string().max(500)).max(20)).max(300),
        totalsRow: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(6),
  notes: z.string().max(1500).optional(),
});

export type WorkbookSpec = z.infer<typeof workbookSchema>;

// ---------------------------------------------------------------------------------------------
// Deck spec (Leo writes, Kenji designs)

export const slideSchema = z.object({
  layout: z.enum(["title", "section", "bullets", "two-column", "quote", "stats", "image-placeholder"]),
  title: z.string().max(140),
  subtitle: z.string().max(240).optional(),
  bullets: z.array(z.string().max(240)).max(8).optional(),
  left: z.array(z.string().max(200)).max(6).optional(),
  right: z.array(z.string().max(200)).max(6).optional(),
  leftTitle: z.string().max(60).optional(),
  rightTitle: z.string().max(60).optional(),
  quote: z.string().max(300).optional(),
  author: z.string().max(80).optional(),
  stats: z.array(z.object({ value: z.string().max(24), label: z.string().max(80) })).max(4).optional(),
  imageBrief: z.string().max(300).optional(),
  notes: z.string().max(1200).optional(),
});

export const deckSchema = z.object({
  title: z.string().max(140),
  theme: z.enum(["agentfloor", "midnight", "sunrise"]).default("agentfloor"),
  slides: z.array(slideSchema).min(1).max(15),
});

export type Slide = z.infer<typeof slideSchema>;
export type DeckSpec = z.infer<typeof deckSchema>;

// ---------------------------------------------------------------------------------------------
// API requests (all use a team-task token: one quota unit per job)

const token = z.string().min(10).max(300);
const taskText = z.string().trim().min(3).max(4000);

export const sheetPlanReqSchema = z.object({ token, question: taskText, profile: z.string().min(2).max(DOC_LIMITS.profileChars) });
export const sheetReportReqSchema = z.object({
  token,
  question: taskText,
  profile: z.string().min(2).max(DOC_LIMITS.profileChars),
  results: z.string().min(2).max(DOC_LIMITS.resultsChars),
});
export const workbookReqSchema = z.object({ token, task: taskText, context: z.string().max(12000).optional() });
export const deckOutlineReqSchema = z.object({ token, task: taskText, context: z.string().max(20000).optional() });
export const deckDesignReqSchema = z.object({ token, task: taskText, outline: z.string().min(10).max(20000) });
export const readReqSchema = z.object({
  token,
  task: taskText,
  name: z.string().max(200),
  document: z.string().min(1).max(DOC_LIMITS.docChars),
});
export const translateReqSchema = z.object({
  token,
  target: z.string().min(2).max(40),
  /** Each item is one paragraph, split into its formatting runs. */
  items: z.array(z.array(z.string().max(4000)).min(1).max(60)).min(1).max(DOC_LIMITS.translateBatchItems),
});
/** "Revise this": a change in plain words, applied to a finished result. */
export const reviseTextReqSchema = z.object({ token, markdown: z.string().min(1).max(30000), change: z.string().trim().min(3).max(800) });
export const translateTextReqSchema = z.object({ token, target: z.string().min(2).max(40), markdown: z.string().min(1).max(30000) });

export interface TextRes {
  markdown: string;
  mode: "normal" | "fallback" | "demo";
}

export const LANGUAGES: { name: string; code: string; aliases: string[] }[] = [
  { name: "English", code: "en", aliases: ["english", "inggris"] },
  { name: "Bahasa Indonesia", code: "id", aliases: ["indonesian", "indonesia", "bahasa"] },
  { name: "Japanese", code: "ja", aliases: ["japanese", "jepang", "nihongo"] },
  { name: "Spanish", code: "es", aliases: ["spanish", "spanyol", "español"] },
  { name: "French", code: "fr", aliases: ["french", "prancis", "perancis", "français"] },
  { name: "German", code: "de", aliases: ["german", "jerman", "deutsch"] },
  { name: "Chinese (Simplified)", code: "zh", aliases: ["chinese", "mandarin", "china", "tionghoa"] },
  { name: "Korean", code: "ko", aliases: ["korean", "korea"] },
  { name: "Arabic", code: "ar", aliases: ["arabic", "arab"] },
  { name: "Portuguese", code: "pt", aliases: ["portuguese", "portugis"] },
  { name: "Italian", code: "it", aliases: ["italian", "italia"] },
  { name: "Dutch", code: "nl", aliases: ["dutch", "belanda"] },
  { name: "Thai", code: "th", aliases: ["thai", "thailand"] },
  { name: "Vietnamese", code: "vi", aliases: ["vietnamese", "vietnam"] },
  { name: "Hindi", code: "hi", aliases: ["hindi"] },
  { name: "Malay", code: "ms", aliases: ["malay", "melayu", "malaysia"] },
];

/** Languages mentioned in a free-text instruction ("translate into Japanese and Spanish"). */
export function languagesIn(text: string): string[] {
  const t = text.toLowerCase();
  return LANGUAGES.filter((l) => l.aliases.some((a) => new RegExp(`(^|[^a-z])${a}([^a-z]|$)`).test(t))).map((l) => l.name);
}

export function langCode(name: string): string {
  return LANGUAGES.find((l) => l.name === name)?.code ?? name.slice(0, 2).toLowerCase();
}
