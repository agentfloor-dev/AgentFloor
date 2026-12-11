// Request/response shapes shared by the browser and the worker gateway.
import { z } from "zod";
import { CHATTABLE_IDS, DELEGATABLE_IDS, HIRE_IDS, HOLDER_ONLY_IDS, type EmployeeId } from "./team";
import { hireSchema, hiresField } from "./hires";
import { profileText } from "./profile";

export const LIMITS = {
  taskChars: 4000,
  instructionChars: 2000,
  reportChars: 12000,
  contextChars: 12000,
  chatMessageChars: 2000,
  chatHistory: 16,
  delegationsPerRound: 4,
  maxRounds: 3,
} as const;

export type AiMode = "normal" | "fallback" | "demo";

export interface QuotaInfo {
  day: string;
  resetsAt: string;
  used: { task: number; chat: number; meeting: number; image: number; site: number; app?: number; launch?: number; commerce?: number; creative?: number; onchain?: number; agent?: number; game?: number; support?: number; finance?: number; people?: number; legal?: number; podcast?: number; events?: number; datadesk?: number };
  limits: { task: number; chat: number; meeting: number; image: number; site: number; app?: number; launch?: number; commerce?: number; creative?: number; onchain?: number; agent?: number; game?: number; support?: number; finance?: number; people?: number; legal?: number; podcast?: number; events?: number; datadesk?: number };
  mode: AiMode;
  /** Longest meeting recording for this visitor (15, or more for verified holders). */
  meetingMinutes?: number;
  /** Owner mode: no daily limits. */
  owner?: boolean;
}

export const visitorIdSchema = z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/);

const delegatableId = z.enum([...DELEGATABLE_IDS, ...HOLDER_ONLY_IDS, ...HIRE_IDS] as unknown as [EmployeeId, ...EmployeeId[]]);
const chattableId = z.enum([...CHATTABLE_IDS, ...HIRE_IDS] as unknown as [EmployeeId, ...EmployeeId[]]);

export const taskStartSchema = z.object({
  visitorId: visitorIdSchema,
  task: z.string().trim().min(3).max(LIMITS.taskChars),
});

export const delegationSchema = z.object({
  employeeId: delegatableId,
  instruction: z.string().min(1).max(LIMITS.instructionChars),
  expectedOutput: z.string().max(600).default(""),
});

export const roundSchema = z.object({
  delegations: z
    .array(delegationSchema.extend({ report: z.string().max(LIMITS.reportChars) }))
    .max(LIMITS.delegationsPerRound),
});

export const managerStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(LIMITS.taskChars),
  rounds: z.array(roundSchema).max(LIMITS.maxRounds),
  context: z.string().max(LIMITS.contextChars).optional(),
  /** employees the visitor designed ("Hire your own"), so Jason can delegate to them */
  hires: hiresField,
});

export const triageSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(LIMITS.taskChars),
  profile: profileText,
});
export interface TriageRes {
  route: "quick" | "team";
  markdown?: string;
  mode: AiMode;
}

export const staffStepSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(LIMITS.taskChars),
  employeeId: delegatableId,
  instruction: z.string().min(1).max(LIMITS.instructionChars),
  expectedOutput: z.string().max(600).default(""),
  context: z.string().max(LIMITS.contextChars).optional(),
  /** when the employee is one the visitor hired: who they are */
  hire: hireSchema.optional(),
  /** what this employee remembers about the visitor (notes kept in their browser) */
  memory: z.string().max(2000).optional(),
});

export const chatSchema = z.object({
  visitorId: visitorIdSchema,
  employeeId: chattableId,
  hire: hireSchema.optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(LIMITS.chatMessageChars * 4),
      }),
    )
    .min(1)
    .max(LIMITS.chatHistory),
  /** The visitor's business profile (reference block), when they filled one in. */
  profile: profileText,
  /** what this employee remembers about the visitor (notes kept in their browser) */
  memory: z.string().max(2000).optional(),
  /** A document the visitor shared in the chat (extracted text, page markers for PDFs). */
  document: z.string().max(80_000).optional(),
  documentName: z.string().max(200).optional(),
  /** Lucia only: the visitor's task board, so she can recap and prioritise. */
  board: z.string().max(3000).optional(),
});

export type TaskStartReq = z.infer<typeof taskStartSchema>;
export type Delegation = z.infer<typeof delegationSchema>;
export type Round = z.infer<typeof roundSchema>;
export type ManagerStepReq = z.infer<typeof managerStepSchema>;
export type StaffStepReq = z.infer<typeof staffStepSchema>;
export type ChatReq = z.infer<typeof chatSchema>;

export interface TaskStartRes {
  token: string;
  quota: QuotaInfo;
}

export type ManagerStepRes =
  | { type: "delegate"; note: string; delegations: Delegation[]; mode: AiMode }
  | { type: "finish"; markdown: string; mode: AiMode };

export interface WebSource {
  title: string;
  url: string;
}

export interface StaffStepRes {
  markdown: string;
  mode: AiMode;
  /** Hana only: web pages she searched (empty when she worked from her own knowledge). */
  sources?: WebSource[];
}

export interface ChatRes {
  reply: string;
  mode: AiMode;
  quota: QuotaInfo;
  /** Lets the next chat messages skip the human check for a while. */
  chatPass?: string;
  /** Jason moved people around the office (meeting room, desks, break). */
  command?: import("./office").OfficeCommand;
}

export interface ApiError {
  error: string;
  code: "quota" | "invalid" | "token" | "upstream" | "internal" | "human" | "cap";
  quota?: QuotaInfo;
}
