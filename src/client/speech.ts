// The team reads out loud: one voice per employee (Deepgram Aura on the server), one clip at a time.
import { SPEAK_MAX_CHARS } from "../shared/extras";
import type { EmployeeId } from "../shared/team";
import { api, ApiFailure } from "./api";
import { markdownToPlainText } from "./markdown";
import { actions, useStore } from "./store";
import { create } from "zustand";

/** what is playing right now (a result id or a chat message key), for the play/stop buttons */
export const useSpeech = create<{ playing: string | null; loading: string | null }>(() => ({ playing: null, loading: null }));

let audio: HTMLAudioElement | null = null;
let url: string | null = null;

export function stopSpeaking() {
  audio?.pause();
  audio = null;
  if (url) URL.revokeObjectURL(url);
  url = null;
  useSpeech.setState({ playing: null, loading: null });
}

/** The first part of a text, cut at a sentence end, as plain words. */
export function speakable(markdown: string, max = SPEAK_MAX_CHARS): string {
  const plain = markdownToPlainText(markdown)
    .replace(/\*?Prepared by[^\n]*\*?/gi, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[|#>*_`~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** `max`: read only the start (shorter clips start playing sooner). */
export async function speak(key: string, markdown: string, who: EmployeeId | "jason", max = SPEAK_MAX_CHARS) {
  if (useSpeech.getState().playing === key || useSpeech.getState().loading === key) {
    stopSpeaking();
    return;
  }
  stopSpeaking();
  const text = speakable(markdown, max);
  if (!text) return;
  useSpeech.setState({ loading: key });
  try {
    const blob = await api.speak({ visitorId: useStore.getState().visitorId, text, voice: who });
    if (useSpeech.getState().loading !== key) return; // stopped meanwhile
    url = URL.createObjectURL(blob);
    audio = new Audio(url);
    audio.onended = () => stopSpeaking();
    useSpeech.setState({ playing: key, loading: null });
    await audio.play();
  } catch (err) {
    stopSpeaking();
    actions.toast(err instanceof ApiFailure ? err.message : "That didn't play. Please try again.");
  }
}
