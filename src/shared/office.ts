// Office commands Jason can give from chat ("everyone to the meeting room", "back to your desks",
// "take a break"). The model appends a tag; the worker strips it and returns the command.
import { TEAM, type EmployeeId } from "./team";

export const OFFICE_ACTIONS = ["meeting", "home", "break", "coffee", "lounge"] as const;
export type OfficeAction = (typeof OFFICE_ACTIONS)[number];

export interface OfficeCommand {
  action: OfficeAction;
  /** "all" = the whole team (Rosa stays at reception). */
  who: "all" | EmployeeId[];
}

const IDS = new Set<string>(TEAM.map((e) => e.id));
const TAG = /<office\b([^>]*?)\/?>(?:\s*<\/office>)?/gi;

/** Pull the first valid <office action=".." who=".."/> tag out of a reply. */
export function extractOfficeCommand(text: string): { reply: string; command: OfficeCommand | null } {
  let command: OfficeCommand | null = null;
  const reply = text
    .replace(TAG, (_all, attrs: string) => {
      if (command) return "";
      const get = (k: string) => new RegExp(`${k}\\s*=\\s*["']([^"']*)["']`, "i").exec(attrs)?.[1]?.trim().toLowerCase() ?? "";
      const action = get("action") as OfficeAction;
      if (!OFFICE_ACTIONS.includes(action)) return "";
      const whoRaw = get("who") || "all";
      if (whoRaw === "all" || whoRaw === "everyone") command = { action, who: "all" };
      else {
        const ids = whoRaw.split(/[\s,]+/).filter((x) => IDS.has(x)) as EmployeeId[];
        if (ids.length) command = { action, who: [...new Set(ids)] };
      }
      return "";
    })
    .replace(/```\s*```/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { reply, command };
}

/** Keyword fallback for demo mode (no AI): English and Indonesian. */
export function guessOfficeCommand(text: string): OfficeCommand | null {
  const t = text.toLowerCase();
  if (/\b(back to (your )?desks?|go back to work|balik|kembali)\b/.test(t)) return { action: "home", who: "all" };
  if (/\b(meeting room|meeting|gather|rapat|kumpul)\b/.test(t)) return { action: "meeting", who: "all" };
  if (/\b(take a break|break time|rest|istirahat|rehat)\b/.test(t)) return { action: "break", who: "all" };
  if (/\b(coffee|kopi)\b/.test(t)) return { action: "coffee", who: "all" };
  return null;
}
