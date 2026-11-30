// Presentation mode: a result becomes a few slides, and the people who made it present them in the
// meeting room, out loud, one slide each (their voice; text only if voices aren't available).
import { create } from "zustand";
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";
import { buildSlides, short, type Slide } from "./present-slides";
export { buildSlides, creditedPeople, type Slide } from "./present-slides";
import { api } from "./api";
import { services } from "./services";
import { actions, useStore, type Result } from "./store";

export const usePresent = create<{ open: boolean; slides: Slide[]; at: number; playing: boolean; voices: boolean; title: string; result: Result | null }>(() => ({
  open: false,
  slides: [],
  at: 0,
  playing: false,
  voices: true,
  title: "",
  result: null,
}));

let audio: HTMLAudioElement | null = null;
let timer = 0;
let token = 0;
let gathered: EmployeeId[] = [];

function stopAudio() {
  window.clearTimeout(timer);
  if (audio) {
    audio.pause();
    URL.revokeObjectURL(audio.src);
  }
  audio = null;
}

async function playSlide(i: number) {
  const my = ++token;
  stopAudio();
  const st = usePresent.getState();
  const s = st.slides[i];
  if (!s) return presentUi.close();
  usePresent.setState({ at: i, playing: true });
  services.scene?.say(s.speaker, short(s.title, 60), 5);
  const next = () => {
    if (my !== token || !usePresent.getState().playing) return;
    if (i + 1 < usePresent.getState().slides.length) void playSlide(i + 1);
    else usePresent.setState({ playing: false });
  };
  if (st.voices && /^[a-z]+$/.test(s.speaker)) {
    try {
      const blob = await api.speak({ visitorId: useStore.getState().visitorId, text: s.say, voice: s.speaker });
      if (my !== token) return;
      audio = new Audio(URL.createObjectURL(blob));
      audio.onended = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(next, 700);
      };
      await audio.play();
      // a safety net in case the browser never reports the end of the clip
      const est = (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : s.say.split(/\s+/).length * 420) + 2500;
      timer = window.setTimeout(next, est);
      return;
    } catch {
      usePresent.setState({ voices: false });
      actions.toast("The voices aren't available right now, so the slides move on their own.");
    }
  }
  timer = window.setTimeout(next, Math.min(14000, Math.max(4000, s.say.split(/\s+/).length * 380)));
  void i;
}

export const presentUi = {
  start(r: Result) {
    const slides = buildSlides(r);
    if (!slides.length) return;
    usePresent.setState({ open: true, slides, at: 0, playing: true, voices: true, title: r.title, result: r });
    // the presenters gather in the meeting room (unless the team is busy with a task)
    const scene = services.scene;
    gathered = [...new Set(["jason" as EmployeeId, ...slides.map((s) => s.speaker)])].filter((id) => TEAM_BY_ID[id] && !scene?.isBusy(id));
    if (scene && !useStore.getState().running && gathered.length) void scene.gatherInMeetingRoom(gathered);
    void playSlide(0);
  },
  go(i: number) {
    const n = usePresent.getState().slides.length;
    if (i < 0 || i >= n) return;
    void playSlide(i);
  },
  pause() {
    token++;
    stopAudio();
    usePresent.setState({ playing: false });
  },
  resume() {
    void playSlide(usePresent.getState().at);
  },
  close() {
    token++;
    stopAudio();
    usePresent.setState({ open: false, playing: false, result: null });
    if (gathered.length && services.scene && !useStore.getState().running) void services.scene.returnToDesks(gathered);
    gathered = [];
  },
};
