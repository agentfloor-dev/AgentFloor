// Who a call goes to, and whether it asks for work: plain text rules (no browser needed, so they can be tested).
import { TEAM, type EmployeeId } from "../../shared/team";

/** The name someone said ("Jason, can you…", "hi Pablo"), if it's one of the team. */
export function namedIn(text: string): EmployeeId | null {
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\s]/gu, " ")} `;
  let best: { id: EmployeeId; at: number } | null = null;
  for (const e of TEAM) {
    if (e.custom || !e.chattable || e.holderOnly) continue;
    const at = t.indexOf(` ${e.name.toLowerCase()} `);
    if (at >= 0 && (!best || at < best.at)) best = { id: e.id, at };
  }
  return best?.id ?? null;
}

/** Asking for work to be made (not a question about it). */
export function isWork(text: string): boolean {
  const t = text.toLowerCase();
  if (/^\s*(what|why|how|who|when|where|is|are|do|does|did|can you tell|could you tell|tell me)\b/.test(t.replace(/^\s*\w+,\s*/, ""))) return false;
  return /\b(make|build|create|write|draft|design|plan|research|paint|draw|prepare|put together|set up|launch|find me|come up with|generate|translate|analy[sz]e|turn .* into)\b/.test(t);
}

