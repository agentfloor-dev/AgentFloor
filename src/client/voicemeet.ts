// Voice meetings: you talk to the team in the meeting room and they answer out loud, one by one, each in
// their own voice; Grace writes the minutes at the end. The runner does the work; this is its UI state.
import { create } from "zustand";
import type { EmployeeId } from "../shared/team";

export type VoiceStatus = "ready" | "listening" | "transcribing" | "gathering" | "thinking" | "talking" | "ending";

export interface VoiceLine {
  who: EmployeeId | "you";
  text: string;
}

export const useVoiceMeet = create<{
  open: boolean;
  status: VoiceStatus;
  title: string;
  people: EmployeeId[];
  lines: VoiceLine[];
  /** how many more times you can speak in this meeting */
  turnsLeft: number;
  /** replies show as text only (voices speak English; or today's read-alouds are used) */
  textOnly: boolean;
  /** who is speaking right now */
  speaking: EmployeeId | null;
}>(() => ({ open: false, status: "ready", title: "", people: [], lines: [], turnsLeft: 0, textOnly: false, speaking: null }));

export const voiceMeetUi = {
  open: () => useVoiceMeet.setState({ open: true, status: "ready", title: "", people: [], lines: [], turnsLeft: 0, textOnly: false, speaking: null }),
  set: (p: Partial<ReturnType<typeof useVoiceMeet.getState>>) => useVoiceMeet.setState(p),
  close: () => useVoiceMeet.setState({ open: false, speaking: null }),
};

/** Who answers next: anyone you named, otherwise the next two in turn. */
export function nextSpeakers(text: string, people: { id: EmployeeId; name: string }[], rr: number): { ids: EmployeeId[]; rr: number } {
  const t = text.toLowerCase();
  const named = people.filter((p) => new RegExp(`\\b${p.name.toLowerCase()}\\b`).test(t)).map((p) => p.id);
  if (named.length) return { ids: named.slice(0, 2), rr };
  const n = Math.min(2, people.length);
  const ids = Array.from({ length: n }, (_, k) => people[(rr + k) % people.length].id);
  return { ids, rr: (rr + n) % people.length };
}
