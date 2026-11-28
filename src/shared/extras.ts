// Request shapes for the newer team features: reading an image, planning a project, speaking a reply.
import { z } from "zod";
import { LIMITS, visitorIdSchema } from "./api";

export const VISION_MAX_DATAURL = 1_400_000;
export const visionSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().max(LIMITS.taskChars).default(""),
  image: z.string().max(VISION_MAX_DATAURL).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
});
export interface VisionRes {
  description: string;
}

export const planSchema = z.object({
  visitorId: visitorIdSchema,
  goal: z.string().trim().min(10).max(1500),
});
export interface ProjectStepPlan {
  title: string;
  task: string;
}
export interface PlanRes {
  title: string;
  steps: ProjectStepPlan[];
}

export const SPEAK_MAX_CHARS = 1200;
export const speakSchema = z.object({
  visitorId: visitorIdSchema,
  text: z.string().trim().min(1).max(SPEAK_MAX_CHARS),
  voice: z.string().regex(/^[a-z]{2,12}$/),
});
