// The guest booth: when the visitor is the guest, Nina and Max's questions open here and the visitor answers each
// one into the mic (or picks a recording). Each answer becomes an MP3 in the studio's format in this browser; the
// runner waits for the booth and sends the answers on. Nothing leaves the browser until the visitor sends it.
import { create } from "zustand";

export interface BoothAnswer {
  base64: string;
  seconds: number;
  /** a local link to hear it back */
  url: string;
}

interface BoothState {
  /** the visitor wants to be the guest on the next episode */
  wanted: boolean;
  open: boolean;
  questions: string[];
  name: string;
  answers: (BoothAnswer | null)[];
  at: number;
  consent: boolean;
}

export const useBooth = create<BoothState>(() => ({ wanted: false, open: false, questions: [], name: "", answers: [], at: 0, consent: false }));

let done: ((v: { name: string; answers: { q: string; base64: string; seconds: number }[] } | null) => void) | null = null;

const NAME = "agentfloor.podcast.guestName";

export const boothUi = {
  want(on: boolean) {
    useBooth.setState({ wanted: on });
  },
  /** Opens the booth with the questions; resolves with the answers given (in order), or null if the visitor leaves. */
  ask(questions: string[]): Promise<{ name: string; answers: { q: string; base64: string; seconds: number }[] } | null> {
    let name = "";
    try {
      name = localStorage.getItem(NAME) ?? "";
    } catch {
      /* no storage */
    }
    useBooth.setState({ open: true, questions, name, answers: questions.map(() => null), at: 0, consent: false });
    return new Promise((resolve) => (done = resolve));
  },
  set(p: Partial<Pick<BoothState, "name" | "at" | "consent">>) {
    useBooth.setState(p);
  },
  answer(i: number, a: BoothAnswer | null) {
    const answers = [...useBooth.getState().answers];
    const old = answers[i];
    if (old) URL.revokeObjectURL(old.url);
    answers[i] = a;
    useBooth.setState({ answers });
  },
  send() {
    const s = useBooth.getState();
    const name = s.name.trim().slice(0, 40) || "Guest";
    try {
      localStorage.setItem(NAME, name);
    } catch {
      /* no storage */
    }
    const answers = s.questions.flatMap((q, i) => (s.answers[i] ? [{ q, base64: s.answers[i]!.base64, seconds: s.answers[i]!.seconds }] : []));
    close();
    done?.({ name, answers });
    done = null;
  },
  leave() {
    close();
    done?.(null);
    done = null;
  },
};

function close() {
  for (const a of useBooth.getState().answers) if (a) URL.revokeObjectURL(a.url);
  useBooth.setState({ open: false, questions: [], answers: [], at: 0 });
}
