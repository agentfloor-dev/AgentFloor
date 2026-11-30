// Meetings you can watch: the visitor gives a topic, Jason picks who should be in the room and the
// angle each of them brings, they talk it through in turns in the meeting room, and Grace writes
// the minutes. Uses one team task.
import { z } from "zod";
import { isEmployeeId, type EmployeeId } from "./team";

export const DEBATE_LIMITS = { minPeople: 2, maxPeople: 4, rounds: 2, maxLine: 400, maxTranscript: 12000 } as const;

const token = z.string().min(10).max(300);
const topic = z.string().trim().min(3).max(1500);
const employee = z.string().refine(isEmployeeId) as unknown as z.ZodType<EmployeeId>;

export const debatePlanReqSchema = z.object({ token, topic, context: z.string().max(6000).optional() });
export const debateTurnReqSchema = z.object({
  token,
  topic,
  speaker: employee,
  /** the angle Jason gave this person (empty for Jason's own wrap-up) */
  stance: z.string().max(300).default(""),
  transcript: z.string().max(DEBATE_LIMITS.maxTranscript).default(""),
  /** "open" (first round), "reply" (later rounds), "answer" (the visitor spoke in a voice meeting) or "close" (Jason sums up) */
  phase: z.enum(["open", "reply", "answer", "close"]),
  /** the meeting's language (BCP 47, from the plan) */
  lang: z.string().max(12).default("en"),
});
export const debateMinutesReqSchema = z.object({ token, topic, transcript: z.string().min(10).max(DEBATE_LIMITS.maxTranscript), lang: z.string().max(12).default("en") });

export interface DebateSeat {
  id: EmployeeId;
  stance: string;
}
export interface DebatePlan {
  title: string;
  /** BCP 47 code of the topic's language */
  lang: string;
  people: DebateSeat[];
}
