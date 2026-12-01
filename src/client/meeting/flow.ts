// Runs the meeting recorder flow and animates Grace (and Jason) in the office.
import { BUILT_IN_TEMPLATES, MEETING_LIMITS, meetingSecondsFrom, meetingUploadBytes, transcriptText } from "../../shared/meeting";
import type { EmployeeId } from "../../shared/team";
import { api, ApiFailure } from "../api";
import type { OfficeScene } from "../office/scene";
import { actions, titleOf, useStore, type MeetingState } from "../store";
import { notify } from "../notices";
import { minutesToMarkdown } from "./outputs";
import { MeetingRecorder, mediaDuration } from "./recorder";
import { loadTemplates } from "./templates";
import { award } from "../progress/progress";

const ACCEPTED = /^(audio|video)\/(webm|ogg|mpeg|mp3|mp4|x-m4a|m4a|aac|wav|x-wav|wave|quicktime)$/;

/** Longest recording for this visitor: the server says so in the quota info (more for verified holders). */
export function meetingLimitSeconds(): number {
  return meetingSecondsFrom(useStore.getState().quota?.meetingMinutes);
}

function today(): string {
  return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export class MeetingRunner {
  private recorder: MeetingRecorder | null = null;
  private noteTimer = 0;
  private involved = new Set<EmployeeId>();

  constructor(private scene: OfficeScene) {}

  private get m() {
    return useStore.getState().meeting;
  }

  private patch(p: Partial<MeetingState>) {
    useStore.setState((s) => (s.meeting ? { meeting: { ...s.meeting, ...p } } : {}));
  }

  open() {
    const s = useStore.getState();
    if (s.running) {
      actions.toast("The team is busy with a task. Try again when it's done.");
      return;
    }
    if (s.meeting) return;
    useStore.setState({
      selected: null,
      meeting: {
        step: "setup",
        info: { title: "Team meeting", date: today(), attendees: "", agenda: "" },
        templateId: localStorage.getItem("agentfloor.lastTemplate") ?? "standard",
        source: "mic",
        language: "",
        elapsed: 0,
        level: 0,
        paused: false,
        names: {},
        minimized: false,
      },
    });
  }

  minimize(minimized: boolean) {
    this.patch({ minimized });
  }

  close() {
    this.recorder?.discard();
    this.recorder = null;
    this.release();
    useStore.setState({ meeting: null });
  }

  // ------------------------------------------------------------------------------------------
  // Office animation

  private gracePresent(status: string) {
    if (this.involved.has("grace")) {
      this.scene.setStatus("grace", status, "work");
      return;
    }
    this.involved.add("grace");
    this.scene.setBusy("grace", true);
    this.scene.setStatus("grace", "Heading to the meeting room", "walk");
    void this.scene.walkTo("grace", { kind: "meeting" }).then((ok) => {
      if (ok && this.involved.has("grace")) this.scene.setStatus("grace", status, "work");
    });
  }

  private startNotes() {
    window.clearInterval(this.noteTimer);
    let flip = false;
    this.noteTimer = window.setInterval(() => {
      if (this.m?.step !== "recording" || this.m.paused) return;
      flip = !flip;
      this.scene.setStatus("grace", flip ? "Taking notes…" : "Listening…", "work");
    }, 6000);
  }

  private release() {
    window.clearInterval(this.noteTimer);
    for (const id of this.involved) {
      this.scene.setStatus(id, "Back to desk", "walk");
      void this.scene.goHome(id).then(() => {
        this.scene.clearStatus(id);
        this.scene.setBusy(id, false);
      });
    }
    this.involved.clear();
  }

  // ------------------------------------------------------------------------------------------
  // Recording & upload

  async startRecording() {
    const m = this.m;
    if (!m) return;
    const maxSeconds = meetingLimitSeconds();
    const rec = new MeetingRecorder({
      maxSeconds,
      onTick: (elapsed) => this.patch({ elapsed }),
      onLevel: (level) => this.patch({ level }),
      onLimit: () => {
        actions.toast(`${maxSeconds / 60}-minute limit reached, so recording stopped.`);
        void this.stopRecording();
      },
      onTabEnded: () => actions.toast("Tab sharing stopped. Still recording your microphone."),
    });
    try {
      await rec.start(m.source);
    } catch (err) {
      this.patch({ error: (err as Error).message });
      return;
    }
    this.recorder = rec;
    this.patch({ step: "recording", error: undefined, elapsed: 0, maxSeconds, paused: false });
    this.gracePresent("Listening…");
    this.startNotes();
    actions.log("You started recording a meeting. Grace is taking notes.", "grace");
  }

  pause() {
    this.recorder?.pause();
    this.patch({ paused: true });
    this.scene.setStatus("grace", "Paused", "wait");
  }

  resume() {
    this.recorder?.resume();
    this.patch({ paused: false });
    this.scene.setStatus("grace", "Listening…", "work");
  }

  async stopRecording() {
    const rec = this.recorder;
    if (!rec) return;
    this.recorder = null;
    window.clearInterval(this.noteTimer);
    const audio = await rec.stop();
    this.patch({ step: "stopped", audio, audioName: "Your recording", level: 0 });
    this.scene.setStatus("grace", "Recording finished", "wait");
  }

  discardRecording() {
    this.recorder?.discard();
    this.recorder = null;
    this.release();
    this.patch({ step: "setup", audio: undefined, audioName: undefined, elapsed: 0, error: undefined });
  }

  async useUpload(file: File) {
    if (!ACCEPTED.test(file.type) && !/\.(mp3|m4a|wav|webm|ogg|mp4|mov|aac)$/i.test(file.name)) {
      this.patch({ error: "Please choose an audio or video file (MP3, M4A, WAV, WEBM, MP4)." });
      return;
    }
    const maxSeconds = meetingLimitSeconds();
    const maxBytes = meetingUploadBytes(maxSeconds);
    if (file.size > maxBytes) {
      this.patch({ error: `That file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB. Try a compressed MP3 or M4A.` });
      return;
    }
    const seconds = await mediaDuration(file).catch(() => 0);
    if (seconds > maxSeconds + 30) {
      this.patch({ error: `That recording is ${Math.round(seconds / 60)} minutes long. Your limit is ${maxSeconds / 60} minutes.` });
      return;
    }
    this.patch({ step: "stopped", audio: file, audioName: file.name, elapsed: seconds, error: undefined });
    this.gracePresent("Ready to transcribe");
  }

  // ------------------------------------------------------------------------------------------
  // Transcription, names, minutes

  async transcribe() {
    const m = this.m;
    if (!m?.audio) return;
    this.patch({ step: "transcribing", error: undefined });
    this.gracePresent("Transcribing…");
    const { visitorId } = useStore.getState();
    try {
      let token = m.token;
      if (!token) {
        token = (await api.meetingStart(visitorId)).token;
        this.patch({ token });
      }
      const { transcript } = await api.transcribe(token, m.audio);
      if (!transcript.segments.length) throw new ApiFailure("upstream", "We couldn't hear any speech in that recording.");
      localStorage.setItem("agentfloor.lastTemplate", m.templateId);
      // The audio is no longer needed once we have the transcript.
      this.patch({ step: "speakers", transcript, audio: undefined });
      this.scene.setStatus("grace", "Who said what?", "wait");
      if (this.m?.minimized) notify({ title: "Transcript ready", body: "Grace needs you to name the speakers.", openMeeting: true });
      actions.log(`Grace transcribed the meeting (${transcript.segments.length} turns).`, "grace");
    } catch (err) {
      const msg = err instanceof ApiFailure ? err.message : "Transcription failed. Please try again.";
      if (err instanceof ApiFailure) actions.setQuota(err.quota);
      // a failed transcript ends that meeting's token; trying again starts a fresh one
      this.patch({ step: "stopped", error: msg, token: undefined });
      this.scene.setStatus("grace", "Couldn't transcribe", "wait");
      if (this.m?.minimized) notify({ title: "Meeting needs attention", body: msg, openMeeting: true });
    } finally {
      api.quota(visitorId).then(actions.setQuota).catch(() => {});
    }
  }

  setName(speaker: number, name: string) {
    const m = this.m;
    if (m) this.patch({ names: { ...m.names, [speaker]: name.slice(0, 60) } });
  }

  async suggestNames() {
    const m = this.m;
    if (!m?.transcript || !m.token) return;
    try {
      const { names } = await api.suggestNames(m.token, transcriptText(m.transcript, {}), m.info.attendees);
      const merged = { ...m.names };
      let n = 0;
      for (const [k, v] of Object.entries(names)) {
        if (!merged[Number(k)]?.trim()) {
          merged[Number(k)] = v;
          n++;
        }
      }
      this.patch({ names: merged });
      actions.toast(n ? `Grace suggested ${n} name${n > 1 ? "s" : ""}. Please check them.` : "Grace couldn't tell who is who. Please name the speakers.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Couldn't get suggestions.");
    }
  }

  async writeMinutes() {
    const m = this.m;
    if (!m?.transcript || !m.token) return;
    const template = loadTemplates().find((t) => t.id === m.templateId) ?? BUILT_IN_TEMPLATES[0];
    this.patch({ step: "writing", error: undefined });
    this.gracePresent("Writing minutes…");
    if (!this.involved.has("jason") && !this.scene.isBusy("jason")) {
      this.involved.add("jason");
      this.scene.setBusy("jason", true);
      this.scene.setStatus("jason", "Heading to the meeting room", "walk");
      void this.scene.walkTo("jason", { kind: "meeting" }).then((ok) => {
        if (ok && this.involved.has("jason")) this.scene.setStatus("jason", "Reviewing minutes", "work");
      });
    }
    try {
      const transcript = transcriptText(m.transcript, m.names).slice(0, MEETING_LIMITS.transcriptChars);
      const res = await api.minutes({ token: m.token, transcript, info: m.info, template, language: m.language });
      actions.noteMode(res.mode);
      const markdown = minutesToMarkdown(res.minutes, template, m.info, res.reviewed);
      actions.addResult({
        title: titleOf(markdown, m.info.title),
        markdown,
        task: `Meeting: ${m.info.title}`,
        mode: res.mode,
        meeting: {
          minutes: res.minutes,
          template,
          info: m.info,
          transcript: m.transcript,
          names: m.names,
          token: m.token,
          reviewed: res.reviewed,
        },
      });
      useStore.setState((s) => ({ lastWork: { ...s.lastWork, grace: markdown } }));
      award("minutes", { employees: [...this.involved] });
      actions.log(res.reviewed ? "Grace wrote the minutes and Jason reviewed them." : "Grace wrote the minutes.", "grace");
      this.scene.cheer([...this.involved]);
      for (const id of this.involved) this.scene.setStatus(id, "Minutes ready!", "work");
      await this.scene.wait(1800);
      this.release();
      useStore.setState({ meeting: null });
    } catch (err) {
      const msg = err instanceof ApiFailure ? err.message : "Couldn't write the minutes. Please try again.";
      this.patch({ step: "speakers", error: msg });
      this.scene.setStatus("grace", "Something went wrong", "wait");
      if (this.m?.minimized) notify({ title: "Meeting needs attention", body: msg, openMeeting: true });
    }
  }
}
