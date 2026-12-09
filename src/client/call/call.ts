// Call the office: hold to talk, and the one you name picks up (Rosa at the front desk otherwise). A question
// gets an answer in their own voice; a piece of work becomes a team task, and when it's done the phone rings
// back. The words go through the same voice input as the task box (the audio isn't kept); the answers are
// the employee's chat reply, read out with their voice.
import { create } from "zustand";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { isWork, namedIn } from "./route";
export { isWork, namedIn };
import { api, ApiFailure } from "../api";
import { sendChat } from "../chat";
import { runComposer } from "../docs/route";
import { services } from "../services";
import { speak, speakable, stopSpeaking, useSpeech } from "../speech";
import { actions, useStore, type Result } from "../store";
import { kindOf } from "../mywork/mywork";

export type CallStatus = "idle" | "ringing" | "line" | "listening" | "hearing" | "thinking" | "talking";
export interface CallLine {
  who: EmployeeId | "you";
  text: string;
}
export interface Incoming {
  who: EmployeeId;
  resultId: string;
  title: string;
  kind: string;
}

export const useCall = create<{
  open: boolean;
  status: CallStatus;
  /** who is on the line */
  who: EmployeeId | null;
  lines: CallLine[];
  /** a call back is owed for work asked for on a call */
  owed: { who: EmployeeId; since: number } | null;
  /** the phone is ringing with finished work */
  incoming: Incoming | null;
}>(() => ({ open: false, status: "idle", who: null, lines: [], owed: null, incoming: null }));

const set = (p: Partial<ReturnType<typeof useCall.getState>>) => useCall.setState(p);
const line = (who: CallLine["who"], text: string) => set({ lines: [...useCall.getState().lines, { who, text }].slice(-30) });

// ---- the ring (a soft two-tone, made in the browser) -------------------------------------------------
let ac: AudioContext | null = null;
function ring(times = 2): Promise<void> {
  try {
    ac ??= new AudioContext();
    const t0 = ac.currentTime + 0.05;
    for (let k = 0; k < times; k++) {
      for (const [f, d] of [[440, 0], [480, 0]] as const) {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.frequency.value = f;
        o.type = "sine";
        const s = t0 + k * 1.3 + d;
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.06, s + 0.03);
        g.gain.setValueAtTime(0.06, s + 0.75);
        g.gain.linearRampToValueAtTime(0, s + 0.8);
        o.connect(g).connect(ac.destination);
        o.start(s);
        o.stop(s + 0.85);
      }
    }
    return new Promise((r) => setTimeout(r, times * 1300));
  } catch {
    return Promise.resolve();
  }
}

/** Someone on the team says a line out loud (and it's written down). Resolves when they've started. */
async function say(who: EmployeeId, raw: string) {
  const text = speakable(raw, 600);
  line(who, text);
  set({ status: "talking", who });
  services.scene?.setStatus(who, "📞 On a call", "work", 6000);
  await speak(`call-${Date.now()}`, text, who, 420);
  // back to the line once they've finished
  const wait = () =>
    new Promise<void>((resolve) => {
      if (!useSpeech.getState().playing && !useSpeech.getState().loading) return resolve();
      const off = useSpeech.subscribe((s) => {
        if (!s.playing && !s.loading) {
          off();
          resolve();
        }
      });
    });
  await wait();
  if (useCall.getState().open && useCall.getState().status === "talking") set({ status: "line" });
}

/** Pick up: the phone on their desk rings, then they answer. */
async function pickUp(who: EmployeeId, greet = true) {
  set({ status: "ringing", who });
  services.scene?.setStatus(who, "📞 Ring ring…", "work", 2600);
  await ring(1);
  if (!useCall.getState().open) return;
  if (!greet) return set({ status: "line" });
  const e = TEAM_BY_ID[who];
  await say(who, who === "rosa" ? "AgentFloor, Rosa speaking. Who would you like, or what do you need?" : `${e.name} here. What can I do for you?`);
}

let rec: { mr: MediaRecorder; stream: MediaStream; begun: number; chunks: Blob[] } | null = null;

export const callUi = {
  /** Call someone (or the front desk). */
  async open(who?: EmployeeId) {
    if (useCall.getState().open && useCall.getState().status !== "idle") return;
    set({ open: true, status: "idle", who: null, lines: [] });
    await pickUp(who ?? "rosa");
  },
  hangUp() {
    stopSpeaking();
    callUi.stop(true);
    const who = useCall.getState().who;
    if (who) services.scene?.clearStatus(who);
    set({ open: false, status: "idle", who: null });
  },
  /** Start talking (hold the button, or press once). */
  async start() {
    const st = useCall.getState();
    if (rec || st.status === "thinking" || st.status === "hearing") return;
    stopSpeaking();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      actions.toast("Microphone access was blocked. Allow it in your browser to call the office.");
      return;
    }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const r = { mr, stream, begun: Date.now(), chunks: [] as Blob[] };
    mr.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if ((r as { cancelled?: boolean }).cancelled) return;
      void heard(new Blob(r.chunks, { type: mr.mimeType || type || "audio/webm" }), (Date.now() - r.begun) / 1000);
    };
    rec = r;
    set({ status: "listening" });
    mr.start(250);
    // a minute at most
    window.setTimeout(() => rec === r && callUi.stop(), 60_000);
  },
  /** Stop talking: what you said goes to whoever is on the line. */
  stop(cancel = false) {
    const r = rec;
    rec = null;
    if (!r || r.mr.state === "inactive") return;
    if (cancel) (r as { cancelled?: boolean }).cancelled = true;
    else set({ status: "hearing" });
    r.mr.stop();
  },
  /** Type instead of talking (no microphone, or a quiet room). */
  typed(text: string) {
    const t = text.trim();
    if (t) void respond(t);
  },
  /** Answer the call back: they say it's ready and the result opens. */
  async answer() {
    const inc = useCall.getState().incoming;
    if (!inc) return;
    set({ incoming: null, open: true, status: "line", who: inc.who, lines: [] });
    useStore.setState({ currentResultId: inc.resultId, tab: "result", sheetOpen: true });
    await say(inc.who, `Hi, it's ${TEAM_BY_ID[inc.who].name}. Your ${inc.kind.toLowerCase()} is ready: ${inc.title}. I've put it in your results.`);
  },
  later() {
    const inc = useCall.getState().incoming;
    set({ incoming: null });
    if (inc) actions.toast(`${TEAM_BY_ID[inc.who].name} left it in your results: ${inc.title}`);
  },
};

async function heard(blob: Blob, seconds: number) {
  if (seconds < 0.7 || blob.size < 200) {
    set({ status: "line" });
    actions.toast("That was too short. Hold the button while you talk.");
    return;
  }
  try {
    const { text } = await api.voice(useStore.getState().visitorId, blob);
    await respond(text);
  } catch (err) {
    set({ status: "line" });
    actions.toast(err instanceof ApiFailure ? err.message : "The line crackled. Please try again, or type it.");
  }
}

/** Whoever is on the line deals with what you said. */
async function respond(text: string) {
  const scene = services.scene;
  line("you", text);
  let who = useCall.getState().who ?? "rosa";
  const named = namedIn(text);
  // asking for someone else: they're put through
  if (named && named !== who) {
    if (who === "rosa") await say("rosa", `Putting you through to ${TEAM_BY_ID[named].name}.`);
    who = named;
    // just a name ("Jason, please"): they answer and wait for the request; otherwise straight to it
    const justName = text.replace(new RegExp(TEAM_BY_ID[named].name, "i"), "").replace(/[^\p{L}]/gu, "").length < 12;
    await pickUp(who, justName);
    if (!useCall.getState().open || justName) return;
  }

  if (isWork(text)) {
    if (useStore.getState().running) {
      await say(who, "The team's in the middle of something. Call me back in a few minutes and I'll get it started.");
      return;
    }
    if (who === "rosa") {
      await say("rosa", "That's one for Jason. Putting you through.");
      who = "jason";
      await pickUp("jason", false);
      if (!useCall.getState().open) return;
    }
    useStore.setState({ outputKind: "auto" });
    if (!runComposer(text)) {
      await say(who, "I couldn't start that one. Try typing it in the task box.");
      return;
    }
    set({ owed: { who, since: Date.now() } });
    await say(who, "On it. I'll get the team going and call you back when it's ready.");
    return;
  }

  // a question: their answer, out loud
  if (!scene) return;
  set({ status: "thinking", who });
  const before = (useStore.getState().chats[who] ?? []).length;
  await sendChat(scene, who, text, { voice: true });
  const msgs = useStore.getState().chats[who] ?? [];
  const reply = msgs.length > before ? msgs[msgs.length - 1] : null;
  if (!useCall.getState().open) return;
  if (!reply || reply.role !== "assistant") {
    set({ status: "line" });
    return;
  }
  await say(who, reply.content);
}

// When work asked for on a call is done, the phone rings back.
let lastTop = useStore.getState().results[0]?.id ?? null;
useStore.subscribe((s) => {
  const top = s.results[0];
  if (!top || top.id === lastTop) return;
  lastTop = top.id;
  const owed = useCall.getState().owed;
  if (!owed || top.createdAt < owed.since) return;
  set({ owed: null });
  callBack(owed.who, top);
});

function callBack(who: EmployeeId, r: Result) {
  set({ incoming: { who, resultId: r.id, title: r.title, kind: kindOf(r) } });
  services.scene?.setStatus(who, "📞 Calling you back", "work", 8000);
  // still on the line: they just tell you
  if (useCall.getState().open) {
    const wait = () => (["talking", "thinking", "hearing", "listening", "ringing"].includes(useCall.getState().status) ? window.setTimeout(wait, 500) : void callUi.answer());
    wait();
    return;
  }
  void ring(3);
}
