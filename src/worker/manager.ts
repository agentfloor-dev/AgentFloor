// Turns a model reply (tool calls or JSON text) into a manager decision.
import { LIMITS, type Delegation } from "../shared/api";
import { DELEGATABLE_IDS, TEAM_BY_ID, type EmployeeId } from "../shared/team";
import type { ToolCall } from "./llm";

export type ManagerDecision =
  | { type: "delegate"; note: string; delegations: Delegation[] }
  | { type: "finish"; markdown: string }
  | { type: "empty" };

function toDelegation(args: Record<string, unknown>, extra: readonly EmployeeId[] = []): Delegation | null {
  const id = args.employee_id;
  const instruction = typeof args.instruction === "string" ? args.instruction.trim() : "";
  if (typeof id !== "string" || !(DELEGATABLE_IDS.includes(id as EmployeeId) || extra.includes(id as EmployeeId)) || !instruction) return null;
  return {
    employeeId: id as EmployeeId,
    instruction: instruction.slice(0, LIMITS.instructionChars),
    expectedOutput: typeof args.expected_output === "string" ? args.expected_output.slice(0, 600) : "",
  };
}

function dedupe(delegations: Delegation[]): Delegation[] {
  const seen = new Set<string>();
  const out: Delegation[] = [];
  for (const d of delegations) {
    if (seen.has(d.employeeId)) continue;
    seen.add(d.employeeId);
    out.push(d);
  }
  return out.slice(0, LIMITS.delegationsPerRound);
}

function defaultNote(delegations: Delegation[]): string {
  const names = delegations.map((d) => TEAM_BY_ID[d.employeeId].name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `${list}, you're up on this one.`;
}

/** `extra`: employees available to this visitor only (Theo, for verified holders). */
export function decideFromToolCalls(toolCalls: ToolCall[], content: string, canDelegate: boolean, extra: readonly EmployeeId[] = []): ManagerDecision {
  const finish = toolCalls.find((t) => t.name === "finish");
  if (finish && typeof finish.args.final_markdown === "string" && finish.args.final_markdown.trim()) {
    return { type: "finish", markdown: finish.args.final_markdown.trim() };
  }
  if (canDelegate) {
    const delegations = dedupe(
      toolCalls.filter((t) => t.name === "delegate").map((t) => toDelegation(t.args, extra)).filter((d): d is Delegation => !!d),
    );
    if (delegations.length) {
      return { type: "delegate", note: content.trim().slice(0, 200) || defaultNote(delegations), delegations };
    }
  }
  if (content.trim()) return { type: "finish", markdown: content.trim() };
  return { type: "empty" };
}

/** Free fallback models answer with a JSON object (see managerJsonProtocol). */
export function decideFromJsonText(text: string, canDelegate: boolean, extra: readonly EmployeeId[] = []): ManagerDecision {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      if (obj.action === "finish" && typeof obj.final_markdown === "string" && obj.final_markdown.trim()) {
        return { type: "finish", markdown: obj.final_markdown.trim() };
      }
      if (canDelegate && obj.action === "delegate" && Array.isArray(obj.delegations)) {
        const delegations = dedupe(
          obj.delegations
            .map((d) => (d && typeof d === "object" ? toDelegation(d as Record<string, unknown>, extra) : null))
            .filter((d): d is Delegation => !!d),
        );
        if (delegations.length) {
          const note =
            typeof obj.note === "string" && obj.note.trim() ? obj.note.trim().slice(0, 200) : defaultNote(delegations);
          return { type: "delegate", note, delegations };
        }
      }
    } catch {
      // not valid JSON — fall through
    }
  }
  if (text.trim() && !text.trim().startsWith("{")) return { type: "finish", markdown: text.trim() };
  return { type: "empty" };
}
