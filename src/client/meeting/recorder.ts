// Records the microphone, optionally mixed with a browser tab's audio (Google Meet / Zoom web).
// Audio stays in the browser until the visitor chooses to process it.

export type Source = "mic" | "mic+tab";

export class RecorderError extends Error {
  constructor(public reason: "mic-denied" | "tab-cancelled" | "tab-no-audio" | "unsupported", message: string) {
    super(message);
  }
}

interface Opts {
  maxSeconds: number;
  onTick: (seconds: number) => void;
  onLevel: (level: number) => void;
  onLimit: () => void;
  onTabEnded: () => void;
}

export class MeetingRecorder {
  state: "idle" | "recording" | "paused" | "stopped" = "idle";
  private ctx: AudioContext | null = null;
  private rec: MediaRecorder | null = null;
  private analyser: AnalyserNode | null = null;
  private streams: MediaStream[] = [];
  private chunks: Blob[] = [];
  private timer = 0;
  private startedAt = 0;
  private pausedAt = 0;
  private pausedTotal = 0;
  private mime = "";
  private limitFired = false;

  constructor(private opts: Opts) {}

  static supported(): boolean {
    return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  }

  /** Tab audio capture works in desktop Chrome and Edge. */
  static tabSupported(): boolean {
    const ua = navigator.userAgent;
    return !!navigator.mediaDevices?.getDisplayMedia && /(Chrome|Edg)\//.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua);
  }

  async start(source: Source) {
    if (!MeetingRecorder.supported()) throw new RecorderError("unsupported", "This browser can't record audio. Try Chrome, Edge or Safari.");
    // Create the AudioContext while we still have the click's user activation; otherwise Chrome may
    // start it suspended (silent) after the permission prompt.
    const ctx = new AudioContext();
    this.ctx = ctx;
    let mic: MediaStream;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      this.cleanup();
      throw new RecorderError("mic-denied", "Microphone access was blocked. Allow the microphone in your browser and try again.");
    }
    this.streams.push(mic);
    const dest = ctx.createMediaStreamDestination();
    const mix = ctx.createGain();
    mix.connect(dest);
    ctx.createMediaStreamSource(mic).connect(mix);

    if (source === "mic+tab") {
      let tab: MediaStream;
      try {
        tab = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } catch {
        this.cleanup();
        throw new RecorderError("tab-cancelled", "Tab sharing was cancelled.");
      }
      this.streams.push(tab);
      const audioTracks = tab.getAudioTracks();
      if (!audioTracks.length) {
        this.cleanup();
        throw new RecorderError("tab-no-audio", "That share has no sound. Choose the meeting tab and tick “Share tab audio”.");
      }
      ctx.createMediaStreamSource(new MediaStream(audioTracks)).connect(mix);
      audioTracks[0].addEventListener("ended", () => this.opts.onTabEnded());
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    mix.connect(analyser);
    this.analyser = analyser;
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});

    // Microphone only: record the mic directly, so the recording never depends on the AudioContext.
    // With a tab we must record the mixed stream (and the context is resumed above).
    const recordStream = source === "mic" ? mic : dest.stream;
    this.mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const rec = new MediaRecorder(recordStream, this.mime ? { mimeType: this.mime, audioBitsPerSecond: 48_000 } : undefined);
    rec.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    rec.start(1000);
    this.rec = rec;
    this.state = "recording";
    this.startedAt = performance.now();
    this.timer = window.setInterval(() => this.tick(), 200);
  }

  elapsed(): number {
    if (!this.startedAt) return 0;
    const now = performance.now();
    const paused = this.state === "paused" ? now - this.pausedAt : 0;
    return (now - this.startedAt - this.pausedTotal - paused) / 1000;
  }

  private tick() {
    const s = this.elapsed();
    this.opts.onTick(s);
    if (this.analyser && this.state === "recording") {
      const buf = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      this.opts.onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 3.2));
    } else this.opts.onLevel(0);
    if (s >= this.opts.maxSeconds && !this.limitFired) {
      this.limitFired = true;
      this.opts.onLimit();
    }
  }

  pause() {
    if (this.state !== "recording" || !this.rec) return;
    this.rec.pause();
    this.pausedAt = performance.now();
    this.state = "paused";
  }

  resume() {
    if (this.state !== "paused" || !this.rec) return;
    this.rec.resume();
    this.pausedTotal += performance.now() - this.pausedAt;
    this.state = "recording";
  }

  async stop(): Promise<Blob> {
    const rec = this.rec;
    if (rec && rec.state !== "inactive") {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        rec.stop();
      });
    }
    this.state = "stopped";
    this.cleanup();
    return new Blob(this.chunks, { type: (rec?.mimeType || this.mime || "audio/webm").split(";")[0] });
  }

  discard() {
    try {
      if (this.rec && this.rec.state !== "inactive") this.rec.stop();
    } catch {
      // already stopped
    }
    this.chunks = [];
    this.state = "stopped";
    this.cleanup();
  }

  private cleanup() {
    window.clearInterval(this.timer);
    for (const s of this.streams) for (const t of s.getTracks()) t.stop();
    this.streams = [];
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}

/** Duration (seconds) of an uploaded audio/video file, read in the browser. */
export function mediaDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith("video") ? "video" : "audio");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const d = el.duration;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) ? d : 0);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    el.src = url;
  });
}
