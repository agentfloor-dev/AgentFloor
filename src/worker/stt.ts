// Speech-to-text with speaker diarization: Deepgram first, OpenRouter (ElevenLabs Scribe v2) as fallback.
// Audio is only passed through to the provider; it is never stored.
import { mergeSegments, wordsToSegments, type Segment, type Transcript } from "../shared/meeting";
import type { Env } from "./env";

export class SttError extends Error {}

interface DeepgramResponse {
  metadata?: { duration?: number };
  results?: {
    channels?: { detected_language?: string; alternatives?: { words?: { word: string; punctuated_word?: string; start: number; end: number; speaker?: number }[] }[] }[];
    utterances?: { start: number; end: number; transcript: string; speaker?: number }[];
  };
  err_msg?: string;
}

async function deepgram(env: Env, audio: ArrayBuffer, contentType: string): Promise<Transcript> {
  const params = new URLSearchParams({
    model: "nova-3",
    diarize: "true",
    smart_format: "true",
    utterances: "true",
    detect_language: "true",
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${env.DEEPGRAM_API_KEY}`, "Content-Type": contentType || "application/octet-stream" },
    body: audio,
    signal: AbortSignal.timeout(170_000),
  });
  const data = (await res.json().catch(() => ({}))) as DeepgramResponse;
  if (!res.ok || !data.results) throw new SttError(data.err_msg ?? `Deepgram HTTP ${res.status}`);
  const ch = data.results.channels?.[0];
  let segments: Segment[] = (data.results.utterances ?? []).map((u) => ({
    speaker: u.speaker ?? 0,
    start: u.start,
    end: u.end,
    text: u.transcript,
  }));
  if (!segments.length) {
    const words = ch?.alternatives?.[0]?.words ?? [];
    segments = wordsToSegments(words.map((w) => ({ word: w.punctuated_word ?? w.word, start: w.start, end: w.end, speaker: w.speaker })));
  }
  return {
    segments: mergeSegments(segments),
    language: ch?.detected_language ?? null,
    duration: data.metadata?.duration ?? segments[segments.length - 1]?.end ?? 0,
    provider: "deepgram",
  };
}

interface OpenRouterSttResponse {
  language?: string;
  duration?: number;
  text?: string;
  segments?: { start: number; end: number; text: string; speaker?: number | null }[];
  words?: { word: string; start: number; end: number; speaker?: number | null }[];
  usage?: { cost?: number };
  error?: { message?: string };
}

function extFor(contentType: string): string {
  if (contentType.includes("webm")) return "webm";
  if (contentType.includes("ogg")) return "ogg";
  if (contentType.includes("mpeg") || contentType.includes("mp3")) return "mp3";
  if (contentType.includes("wav")) return "wav";
  if (contentType.includes("mp4") || contentType.includes("m4a") || contentType.includes("aac")) return "m4a";
  return "webm";
}

async function openRouter(env: Env, audio: ArrayBuffer, contentType: string): Promise<{ transcript: Transcript; cost: number }> {
  const form = new FormData();
  form.append("file", new Blob([audio], { type: contentType || "audio/webm" }), `meeting.${extFor(contentType)}`);
  form.append("model", env.MODEL_STT_FALLBACK || "elevenlabs/scribe-v2");
  form.append("response_format", "verbose_json");
  form.append("diarize", "true");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  const res = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "HTTP-Referer": "https://agentfloor.app", "X-Title": "AgentFloor" },
    body: form,
    signal: AbortSignal.timeout(170_000),
  });
  const data = (await res.json().catch(() => ({}))) as OpenRouterSttResponse;
  if (!res.ok || data.error) throw new SttError(data.error?.message ?? `OpenRouter STT HTTP ${res.status}`);
  const segsWithSpeaker = (data.segments ?? []).filter((s) => typeof s.speaker === "number");
  let segments: Segment[];
  if (data.segments?.length && segsWithSpeaker.length === data.segments.length) {
    segments = data.segments.map((s) => ({ speaker: s.speaker as number, start: s.start, end: s.end, text: s.text }));
  } else if (data.words?.length) {
    segments = wordsToSegments(data.words);
  } else {
    segments = [{ speaker: 0, start: 0, end: data.duration ?? 0, text: data.text ?? "" }];
  }
  const lang = data.language && data.language.length === 3 ? data.language.slice(0, 2) : data.language;
  return {
    transcript: {
      segments: mergeSegments(segments),
      language: lang ?? null,
      duration: data.duration ?? segments[segments.length - 1]?.end ?? 0,
      provider: "openrouter",
    },
    cost: data.usage?.cost ?? 0,
  };
}

export function demoTranscript(): Transcript {
  const lines: [number, string][] = [
    [0, "Thanks for joining. Today we're planning the launch of our new product page."],
    [1, "I can draft the launch announcement. I'll have it ready by Friday."],
    [0, "Great. Let's keep the launch budget at five hundred dollars. That's decided."],
    [1, "Should we also run a small giveaway? I'm not sure it's worth it."],
    [0, "Let's decide on the giveaway next week. Can you also compare two email tools by Wednesday?"],
    [1, "Sure, I'll send a short comparison by Wednesday."],
  ];
  let t = 0;
  const segments = lines.map(([speaker, text]) => {
    const start = t;
    t += 5 + text.length / 20;
    return { speaker, start, end: t - 0.5, text };
  });
  return { segments, language: "en", duration: t, provider: "demo" };
}

/** Deepgram bills by audio minute (speech model plus speaker labels); counted in the daily budget. */
export const DEEPGRAM_USD_PER_MIN = 0.008;
export const deepgramCost = (seconds: number) => (Math.max(0, seconds) / 60) * DEEPGRAM_USD_PER_MIN;

/** Transcribe with the best available provider. Returns the transcript and any LLM-budget cost. */
export async function transcribe(env: Env, audio: ArrayBuffer, contentType: string): Promise<{ transcript: Transcript; cost: number }> {
  const errors: string[] = [];
  if (env.DEEPGRAM_API_KEY) {
    try {
      const transcript = await deepgram(env, audio, contentType);
      return { transcript, cost: deepgramCost(transcript.duration) };
    } catch (err) {
      errors.push(`deepgram: ${(err as Error).message}`);
    }
  }
  if (env.OPENROUTER_API_KEY) {
    try {
      return await openRouter(env, audio, contentType);
    } catch (err) {
      errors.push(`openrouter: ${(err as Error).message}`);
    }
  }
  throw new SttError(errors.join("; ") || "no speech-to-text provider configured");
}
