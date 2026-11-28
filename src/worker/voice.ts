// Voice input: a short spoken request becomes text in the task box. The audio is transcribed and
// dropped; nothing is stored. Capped per visitor and IP per day, like every other paid call.
import { Hono } from "hono";
import { visitorIdSchema, type ApiError } from "../shared/api";
import type { Env } from "./env";
import { keys } from "./http";
import { humanError, verifyHuman } from "./human";
import { demoDelay } from "./mock";
import { addSpend, consume, quotaInfo, refund, utcDay } from "./quota";
import { transcribe } from "./stt";

export const VOICE_LIMITS = { maxBytes: 3 * 1024 * 1024, maxSeconds: 75 };

export const voiceRoutes = new Hono<{ Bindings: Env }>();

const isDemo = (env: Env) => env.MOCK_AI === "1" || (!env.DEEPGRAM_API_KEY && !env.OPENROUTER_API_KEY);

voiceRoutes.post("/transcribe", async (c) => {
  const visitor = visitorIdSchema.safeParse(c.req.query("v"));
  if (!visitor.success) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  if (Number(c.req.header("Content-Length") ?? "0") > VOICE_LIMITS.maxBytes) {
    return c.json<ApiError>({ error: "That recording is too long. Keep it under a minute.", code: "invalid" }, 413);
  }
  const contentType = (c.req.header("Content-Type") ?? "").split(";")[0].trim();
  if (!/^audio\//.test(contentType)) return c.json<ApiError>({ error: "Please send audio.", code: "invalid" }, 415);
  if (!(await verifyHuman(c))) return humanError(c);
  const audio = await c.req.arrayBuffer();
  if (audio.byteLength < 200 || audio.byteLength > VOICE_LIMITS.maxBytes) return c.json<ApiError>({ error: "The recording is empty or too long.", code: "invalid" }, 400);

  const { visitorKey, ipKey } = await keys(c, visitor.data);
  if (!(await consume(c.env, "voice", visitorKey, ipKey))) {
    return c.json<ApiError>({ error: "You've used today's voice messages. Type your request instead.", code: "quota", quota: await quotaInfo(c.env, visitorKey) }, 429);
  }
  const day = utcDay();
  try {
    if (isDemo(c.env)) {
      await demoDelay();
      return c.json({ text: "Write a short welcome email for new customers of my bakery." });
    }
    const { transcript, cost } = await transcribe(c.env, audio, contentType);
    await addSpend(c.env.DB, cost);
    if (transcript.duration > VOICE_LIMITS.maxSeconds) throw new Error("too long");
    const text = transcript.segments.map((s) => s.text.trim()).filter(Boolean).join(" ").trim();
    if (!text) throw new Error("no speech detected");
    return c.json({ text: text.slice(0, 2000) });
  } catch (err) {
    const msg = (err as Error).message;
    console.error("voice transcription failed:", msg);
    await refund(c.env, "voice", visitorKey, ipKey, day);
    const silent = msg === "no speech detected";
    return c.json<ApiError>(
      { error: silent ? "We couldn't hear anything. Check your microphone and try again." : msg === "too long" ? "Keep voice messages under a minute." : "We couldn't understand that recording. Please try again or type it.", code: "upstream" },
      silent ? 422 : 502,
    );
  }
});
