// Newer team features: the team reads an image (as part of a task), Jason plans a project, and the
// team reads answers out loud (Deepgram Aura voices, one per employee).
import { Hono } from "hono";
import type { ApiError } from "../shared/api";
import { planSchema, speakSchema, visionSchema, type PlanRes, type VisionRes } from "../shared/extras";
import { businessBriefSchema, parseBrief, type BusinessBrief } from "../shared/business";
import type { Env } from "./env";
import { keys, parse, tokenError, useTaskStep } from "./http";
import { humanError, verifyHuman } from "./human";
import { callLLM, DemoModeError } from "./llm";
import { demoDelay } from "./mock";
import { addSpend, consume, currentMode, quotaInfo, refund, utcDay } from "./quota";
import { sha256Hex } from "./token";

export const extraRoutes = new Hono<{ Bindings: Env }>();

// ---- the team looks at an image (one step of the visitor's task session) ------------------------
const VISION_PROMPT = `You are the eyes of an office team that cannot see this image. Describe it so they can work from your words alone.
- Transcribe ALL visible text exactly, keeping line breaks, headings and numbers (UI labels, error messages, code, signs, chart labels).
- Say what kind of image it is (screenshot of an app or website, photo, chart, design mockup, document, handwriting, etc.).
- Describe layout and visual design (sections, hierarchy, colors, fonts, spacing) when it is a design or screenshot.
- For charts and tables: the axes, units, series and the values you can read, plus the trend.
- For errors: the exact message, where it appears and what was going on.
- Be factual. Don't guess at people's identities. If something is unreadable, say so.
Write in English, as plain structured Markdown.`;

extraRoutes.post("/vision", async (c) => {
  const body = await parse(c, visionSchema);
  if (body instanceof Response) return body;
  if (!(await useTaskStep(c, body.token))) return tokenError(c);
  const mode = await currentMode(c.env);
  if (mode === "demo") {
    await demoDelay();
    return c.json<VisionRes>({ description: "*(Demo mode: the team can't look at images right now.)*" });
  }
  try {
    const r = await callLLM(c.env, {
      tier: "staff",
      mode,
      maxTokens: 2500,
      build: () => ({
        messages: [
          { role: "system", content: VISION_PROMPT },
          { role: "user", content: [{ type: "text", text: body.task ? `The visitor's task, for context: ${body.task}` : "Describe the image." }, { type: "image_url", image_url: { url: body.image } }] },
        ],
      }),
    });
    // free fallback models can't see: say so rather than invent
    if (r.mode !== "normal" || !r.content) return c.json<ApiError>({ error: "The team can't look at images in light mode. Try again after the daily reset.", code: "upstream" }, 503);
    return c.json<VisionRes>({ description: r.content.slice(0, 9000) });
  } catch (err) {
    if (err instanceof DemoModeError) return c.json<ApiError>({ error: "The team can't look at images right now.", code: "upstream" }, 503);
    throw err;
  }
});

// ---- Jason plans a project: 3-7 steps, each one a task --------------------------------------------
const PLAN_PROMPT = `You are Jason, the manager of AgentFloor, an office of AI employees (research, writing, design, images, data, finance, hiring, sales, legal and contracts, video scripts, web, code, translation, strategy). A visitor gives you a bigger goal. Break it into 3 to 7 steps that run one after another. Each step must be something the team can finish as ONE task in a single sitting (a document, plan, copy, analysis, image or one-page website), and later steps build on the results of earlier ones.
Reply with ONLY a JSON object, no other text:
{"title":"<short project name>","steps":[{"title":"<max 8 words>","task":"<a complete, self-contained instruction for the team: what to produce and the key details; refer to earlier steps' results where relevant>"}]}
Write in the visitor's language.`;

extraRoutes.post("/plan", async (c) => {
  const body = await parse(c, planSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "plan", visitorKey, ipKey))) {
    return c.json<ApiError>({ error: "You've planned today's maximum of projects. Try again tomorrow.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  }
  const mode = await currentMode(c.env);
  const demo = (): PlanRes => ({
    title: body.goal.slice(0, 60),
    steps: [
      { title: "Research and goals", task: `Research the market and set clear goals for: ${body.goal}` },
      { title: "The plan", task: "Write a step-by-step plan based on the research, with a timeline and owners." },
      { title: "Launch copy", task: "Write the launch announcement, an email and three social posts for the plan." },
    ],
  });
  try {
    const r = await callLLM(c.env, { tier: "manager", mode, maxTokens: 3000, build: () => ({ messages: [{ role: "system", content: PLAN_PROMPT }, { role: "user", content: `<goal>\n${body.goal}\n</goal>` }] }) });
    const m = r.content.replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/);
    const parsed = m ? (JSON.parse(m[0]) as { title?: unknown; steps?: unknown }) : {};
    const steps = Array.isArray(parsed.steps)
      ? parsed.steps
          .map((s) => (s && typeof s === "object" ? (s as Record<string, unknown>) : {}))
          .filter((s) => typeof s.title === "string" && typeof s.task === "string" && s.task.trim().length > 10)
          .slice(0, 7)
          .map((s) => ({ title: String(s.title).slice(0, 80), task: String(s.task).slice(0, 1800) }))
      : [];
    if (steps.length < 2) throw new Error("plan too short");
    return c.json<PlanRes>({ title: typeof parsed.title === "string" ? parsed.title.slice(0, 80) : body.goal.slice(0, 60), steps });
  } catch (err) {
    if (err instanceof DemoModeError) {
      await demoDelay();
      return c.json<PlanRes>(demo());
    }
    console.error("[plan] failed:", (err as Error).message);
    await refund(c.env, "plan", visitorKey, ipKey, utcDay());
    return c.json<ApiError>({ error: "Jason couldn't plan that one. Try describing the goal a little differently.", code: "upstream" }, 502);
  }
});

// ---- Start a business: Jason's brief that every desk works from ------------------------------------
const BRIEF_PROMPT = `You are Jason, the manager of AgentFloor, an office of AI employees. A visitor describes a business in a sentence. Write the short brief every desk of the office will build from (the website, the store, the launch, the help center, the money, the terms, the first hire).
Keep what the visitor said exactly. Where they didn't say something, choose something sensible and plain for a small new business, and never invent facts about real people, awards or press.
Reply with ONLY a JSON object, no other text:
{"name":"<the business name: theirs if they gave one, else a short fitting one>","line":"<one line: what it is and for whom>","what":"<2-3 sentences>","who":"<the customers>","where":"<city or 'online', as they said>","offer":[{"item":"<a product or service>","price":"<a price with currency, e.g. $24, or ''>"}],"voice":"<how it sounds, one sentence>","colors":["#RRGGBB","#RRGGBB"],"logo":"<the picture for the logo, a few words>","firstHire":"<the first role it would hire, or ''>","first30":["<step>", "... 4-6 steps for the first 30 days"],"risks":["<risk>", "... 2-3"]}
Use 2-5 offer items. Write in the visitor's language.`;

extraRoutes.post("/business/brief", async (c) => {
  const body = await parse(c, businessBriefSchema);
  if (body instanceof Response) return body;
  if (!(await verifyHuman(c))) return humanError(c);
  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "plan", visitorKey, ipKey))) {
    return c.json<ApiError>({ error: "You've used today's project plans from Jason. Try again tomorrow.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  }
  const mode = await currentMode(c.env);
  try {
    const r = await callLLM(c.env, { tier: "manager", mode, maxTokens: 1600, build: () => ({ messages: [{ role: "system", content: BRIEF_PROMPT }, { role: "user", content: `<business>\n${body.idea}\n</business>` }] }) });
    const brief = parseBrief(r.content, body.idea);
    if (!brief) throw new Error("brief unreadable");
    return c.json<{ brief: BusinessBrief }>({ brief });
  } catch (err) {
    if (err instanceof DemoModeError) {
      await demoDelay();
      const demo = parseBrief(JSON.stringify({ name: "Ember & Wick", line: "Hand-poured soy candles, sold online first", what: body.idea, who: "People who buy small gifts and treats for their home", where: "Online", offer: [{ item: "Classic candle, 8 oz", price: "$24" }, { item: "Gift set of three", price: "$60" }], voice: "Warm and plain.", colors: ["#3B2F2A", "#E8960C"], logo: "A small flame over a jar", firstHire: "A part-time packer", first30: ["Name and logo", "Website and store", "First 20 orders from friends", "Launch week posts"], risks: ["Shipping costs eat the margin"] }), body.idea);
      return c.json<{ brief: BusinessBrief }>({ brief: demo! });
    }
    console.error("[business] brief failed:", (err as Error).message);
    await refund(c.env, "plan", visitorKey, ipKey, utcDay());
    return c.json<ApiError>({ error: "Jason couldn't write the brief for that one. Try describing the business a little differently.", code: "upstream" }, 502);
  }
});

// ---- the team reads out loud ----------------------------------------------------------------------
/** Deepgram Aura-2 voices: six women's and six men's voices across the team. */
const VOICE: Record<string, string> = {
  jason: "zeus", lucia: "athena", hana: "thalia", ingrid: "helena", leo: "apollo", sofia: "helena", lukas: "orion",
  kenji: "arcas", pablo: "orpheus", ravi: "arcas", omar: "orion", chloe: "luna", diego: "odysseus", amara: "athena",
  yuna: "luna", elena: "iris", grace: "hera", viktor: "zeus", theo: "orpheus", rosa: "thalia",
  clara: "iris", henrik: "orion", aiko: "luna", mateo: "apollo", felix: "arcas", priya: "helena", zoe: "thalia", kofi: "odysseus", bruno: "zeus", ada: "hera",
  marcus: "orpheus", sienna: "athena", hugo: "arcas", freya: "luna", rafael: "odysseus", oscar: "orion", camille: "iris", jonas: "apollo",
  owen: "orion", margot: "hera", arjun: "arcas", elif: "thalia", sven: "zeus", beatriz: "helena",
  dante: "odysseus", hazel: "iris", soren: "apollo", valentina: "luna", kwame: "orpheus",
  nadia: "athena", felipe: "arcas", ines: "iris", tobias: "orion", mei: "luna",
  quinn: "hera", jude: "apollo", nina: "thalia", max: "orpheus", wren: "iris", bea: "luna",
};
const GLOBAL_TTS_PER_DAY = 600;

extraRoutes.post("/speak", async (c) => {
  const body = await parse(c, speakSchema);
  if (body instanceof Response) return body;
  if (!c.env.DEEPGRAM_API_KEY) return c.json<ApiError>({ error: "Voices aren't available right now.", code: "upstream" }, 503);
  const voice = VOICE[body.voice] ?? "thalia";
  const model = `aura-2-${voice}-en`;
  // the same words in the same voice come from the cache (free)
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(new URL(`/api/speak/cache/${await sha256Hex(`${model}:${body.text}`)}`, c.req.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;

  const { visitorKey, ipKey } = await keys(c, body.visitorId);
  if (!(await consume(c.env, "tts", visitorKey, ipKey))) {
    return c.json<ApiError>({ error: "You've used today's read-alouds. They reset at midnight UTC.", code: "quota" }, 429);
  }
  // a ceiling for the whole office per day (each read-aloud costs a little)
  const day = utcDay();
  const g = await c.env.DB.prepare("INSERT INTO usage_daily (key, day, kind, count) VALUES ('global', ?, 'tts', 1) ON CONFLICT(key, day, kind) DO UPDATE SET count = count + 1 RETURNING count").bind(day).first<{ count: number }>();
  if ((g?.count ?? 0) > GLOBAL_TTS_PER_DAY) {
    await refund(c.env, "tts", visitorKey, ipKey, day);
    return c.json<ApiError>({ error: "The team's voices are resting for today. Try again tomorrow.", code: "quota" }, 429);
  }
  const r = await fetch(`https://api.deepgram.com/v1/speak?model=${model}&encoding=mp3`, {
    method: "POST",
    headers: { Authorization: `Token ${c.env.DEEPGRAM_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: body.text }),
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!r || !r.ok) {
    console.error("[speak] deepgram failed:", r?.status);
    await refund(c.env, "tts", visitorKey, ipKey, day);
    return c.json<ApiError>({ error: "That didn't play. Please try again.", code: "upstream" }, 502);
  }
  // Deepgram Aura-2 bills per character; it counts in the day's AI budget like every other paid call
  await addSpend(c.env.DB, (body.text.length / 1000) * 0.03);
  const res = new Response(await r.arrayBuffer(), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" } });
  c.executionCtx.waitUntil(cache.put(key, res.clone()));
  return res;
});
