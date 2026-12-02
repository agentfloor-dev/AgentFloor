// Deep research: Hana searches in two rounds (the second fills the gaps the first left), reads up to
// 16 sources, and writes a long, cited report with a source table and what she couldn't confirm.
// One step of a team task; searches are capped per task (DEEP_SEARCHES_PER_TASK) and cached like all
// searches, and every AI call is held against the daily budget like everywhere else.
import { Hono } from "hono";
import { z } from "zod";
import type { TextRes } from "../shared/docs";
import type { Env } from "./env";
import { parse, tokenError, useTaskStep } from "./http";
import { callLLM, DemoModeError } from "./llm";
import { NO_SEARCH_NOTE, staffSystemPrompt, webResultsBlock } from "./prompts";
import { currentMode } from "./quota";
import { DEEP_SEARCHES_PER_TASK, reserveSearches, searchAvailable, webSearch, type WebResult } from "./search";
import { isCryptoTopic, NEWS_CREDIT } from "../shared/news";
import { newsOn, topicNews } from "./news";

export const researchRoutes = new Hono<{ Bindings: Env }>();

export const deepResearchSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  context: z.string().max(12000).optional(),
});

const today = () => new Date().toISOString().slice(0, 10);

/** Pull {"queries": [...]} out of a model reply. */
export function queriesFrom(text: string, max: number): string[] {
  const m = text.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
  try {
    const parsed = m ? (JSON.parse(m[0]) as { queries?: unknown }) : {};
    if (!Array.isArray(parsed.queries)) return [];
    return [...new Set(parsed.queries.filter((q): q is string => typeof q === "string" && q.trim().length > 2).map((q) => q.trim().slice(0, 300)))].slice(0, max);
  } catch {
    return [];
  }
}

researchRoutes.post("/", async (c) => {
  const body = await parse(c, deepResearchSchema);
  if (body instanceof Response) return body;
  const taskId = await useTaskStep(c, body.token);
  if (!taskId) return tokenError(c, "research");
  const mode = await currentMode(c.env);
  const brief = `${body.context ? `<context>\n${body.context}\n</context>\n\n` : ""}<question>\n${body.task}\n</question>`;
  const system = staffSystemPrompt("hana");
  const sources: WebResult[] = [];
  const seen = new Set<string>();
  const search = async (queries: string[]) => {
    const allowed = await reserveSearches(c.env, taskId, queries.length, DEEP_SEARCHES_PER_TASK);
    const settled = await Promise.allSettled(queries.slice(0, allowed).map((q) => webSearch(c.env, q)));
    for (const s of settled) {
      if (s.status !== "fulfilled") continue;
      for (const r of s.value) {
        if (!r.url.startsWith("http") || seen.has(r.url) || sources.length >= 16) continue;
        seen.add(r.url);
        sources.push(r);
      }
    }
  };
  try {
    const canSearch = mode !== "demo" && (await searchAvailable(c.env));
    if (canSearch) {
      // round 1: the main questions
      const plan1 = await callLLM(c.env, {
        tier: "staff",
        mode,
        maxTokens: 1200,
        build: () => ({
          messages: [
            { role: "system", content: `${system}\n\nYou're doing deep research. Plan the first round of web searches: the main questions someone would need answered. Prefer official, primary and recent sources. Today's date: ${today()}.\nReply with ONLY JSON: {"queries": ["<search query>", ...]} with 3 or 4 short, specific queries (in the language that gives the best results, usually English).` },
            { role: "user", content: brief },
          ],
        }),
      });
      await search(queriesFrom(plan1.content, 4));
      // round 2: what the first round left open
      if (sources.length) {
        const plan2 = await callLLM(c.env, {
          tier: "staff",
          mode,
          maxTokens: 1200,
          build: () => ({
            messages: [
              { role: "system", content: `${system}\n\nYou're doing deep research. Below are the sources found so far. Plan a second round of searches for what is still missing, contradicted or only covered by weak sources (numbers to confirm, the other side of the argument, more recent data). Today's date: ${today()}.\nReply with ONLY JSON: {"queries": ["<search query>", ...]} with 0 to 4 short, specific queries.` },
              { role: "user", content: `${brief}\n\n<found_so_far>\n${sources.map((s, i) => `[${i + 1}] ${s.title} (${s.url})`).join("\n")}\n</found_so_far>` },
            ],
          }),
        });
        await search(queriesFrom(plan2.content, 4));
      }
    }
    // crypto, Robinhood and market questions: Paparazzi's verified stories join the sources (free, cached)
    if (mode !== "demo" && newsOn(c.env) && isCryptoTopic(`${body.task} ${body.context ?? ""}`)) {
      const papa = await topicNews(c.env, body.task, 4).catch(() => []);
      for (const s of papa) {
        if (seen.has(s.url) || sources.length >= 18) continue;
        seen.add(s.url);
        sources.push({ title: `${s.headline} (${NEWS_CREDIT}${s.trust != null ? `, trust ${s.trust}/100` : ""}, ${s.sources} source${s.sources === 1 ? "" : "s"})`, url: s.url, content: s.summary, published: s.publishedAt.slice(0, 10) });
      }
    }
    const report = await callLLM(c.env, {
      tier: "staff",
      mode,
      maxTokens: 7000,
      build: () => ({
        messages: [
          {
            role: "system",
            content: `${system}

Write a deep research report for the visitor from the web results below. Structure:
1. A level-1 heading with the topic.
2. **In short:** three to five bullets with the main findings.
3. The findings, organised under level-2 headings, every factual claim cited like [n] with the numbers of the web results. Give dates for numbers. When sources disagree, say so and show both.
4. ## Sources: a table | # | Source | What it supports | with one row per source you cited (title linked to its URL, and the claims it backs in a few words).
5. ## What we couldn't confirm: claims or questions the sources didn't settle, or say there were none.
Use only the web results for facts that change over time; don't invent sources or numbers. Results marked "via Paparazzi" are verified stories from our partner newsroom, with its trust score: cite them like any other source and keep "via Paparazzi" in the source table. Write in the language of the question. Up to about 1,500 words.`,
          },
          { role: "user", content: `${brief}\n\n${sources.length ? webResultsBlock(sources) : NO_SEARCH_NOTE}` },
        ],
      }),
    });
    return c.json<TextRes>({ markdown: report.content, mode: report.mode });
  } catch (err) {
    if (!(err instanceof DemoModeError)) throw err;
    return c.json<TextRes>({ markdown: `# Deep research (demo)\n\n> Demo mode: Hana's cited report on "${body.task.slice(0, 120)}" appears here.`, mode: "demo" });
  }
});
