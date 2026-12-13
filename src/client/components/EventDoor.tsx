// Events Desk level 2: the door. A phone's camera reads the QR on a guest's ticket (the browser's own barcode reader
// where there is one, jsQR in this browser otherwise; nothing leaves the phone but the ticket code), the server
// checks it against the guest list and checks the guest in. Codes can be typed too. It runs inside the office (the
// Guests tab) or on its own at /door, from a link the organizer sends to whoever is at the door.
import { useCallback, useEffect, useRef, useState } from "react";
import { ticketFrom, type ScanResult } from "../../shared/eventslive";
import { api, ApiFailure } from "../api";

type Shown = { tone: "in" | "again" | "wait" | "bad"; title: string; sub: string; at: number };

interface Detector {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
  }
}

export function DoorScanner({ id, eventKey, name, onClose }: { id: string; eventKey: string; name: string; onClose?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const loop = useRef<number>(0);
  const last = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const busy = useRef(false);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [tally, setTally] = useState<{ inside: number; going: number } | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    api
      .eventOwner({ id, key: eventKey })
      .then((o) => {
        const going = o.rsvps.filter((r) => r.status === "going");
        setTally({ going: going.length, inside: going.filter((r) => r.checkedIn).length });
      })
      .catch((e) => setErr(e instanceof ApiFailure ? e.message : "The guest list didn't load. Check the connection."));
  }, [id, eventKey]);

  const scan = useCallback(
    async (text: string) => {
      const t = ticketFrom(text);
      if (!t) {
        setShown({ tone: "bad", title: "That's not a ticket", sub: "Scan the QR code on the guest's ticket, or type its 8 letters.", at: Date.now() });
        return;
      }
      if (busy.current) return;
      busy.current = true;
      try {
        const r: ScanResult = await api.eventScan({ id, key: eventKey, ticket: t });
        setTally({ inside: r.inside, going: r.going });
        const s: Shown =
          r.result === "in"
            ? { tone: "in", title: `Welcome, ${r.name}`, sub: r.note ? `Note: ${r.note}` : "Checked in.", at: Date.now() }
            : r.result === "again"
              ? { tone: "again", title: `${r.name} is already in`, sub: `Checked in at ${new Date(r.at * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}. The same ticket twice?`, at: Date.now() }
              : r.result === "waitlist"
                ? { tone: "wait", title: `${r.name} is on the waitlist`, sub: "No place for them yet. Check with the organizer.", at: Date.now() }
                : { tone: "bad", title: "Not on the list", sub: "This ticket isn't for this event, or it was cancelled or replaced.", at: Date.now() };
        setShown(s);
        navigator.vibrate?.(s.tone === "in" ? 80 : [60, 60, 60]);
      } catch (e) {
        setShown({ tone: "bad", title: "That didn't go through", sub: e instanceof ApiFailure ? e.message : "Check the connection and scan again.", at: Date.now() });
      } finally {
        busy.current = false;
      }
    },
    [id, eventKey],
  );

  const stop = useCallback(() => {
    window.clearInterval(loop.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = async () => {
    setErr("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      stream.current = s;
      const v = video.current!;
      v.srcObject = s;
      await v.play();
      setOn(true);
      let detector: Detector | null = null;
      try {
        const fm = (await window.BarcodeDetector?.getSupportedFormats?.()) ?? [];
        if (window.BarcodeDetector && fm.includes("qr_code")) detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
      const jsQR = detector ? null : (await import("jsqr")).default;
      const cv = document.createElement("canvas");
      const g = cv.getContext("2d", { willReadFrequently: true })!;
      loop.current = window.setInterval(async () => {
        if (!v.videoWidth || busy.current) return;
        let text = "";
        if (detector) {
          const r = await detector.detect(v).catch(() => []);
          text = r[0]?.rawValue ?? "";
        } else if (jsQR) {
          const k = Math.min(1, 720 / v.videoWidth);
          cv.width = Math.round(v.videoWidth * k);
          cv.height = Math.round(v.videoHeight * k);
          g.drawImage(v, 0, 0, cv.width, cv.height);
          const img = g.getImageData(0, 0, cv.width, cv.height);
          text = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? "";
        }
        if (!text) return;
        // the same code held in front of the camera counts once
        if (text === last.current.text && Date.now() - last.current.at < 3000) return;
        last.current = { text, at: Date.now() };
        void scan(text);
      }, 220);
    } catch {
      setErr("The camera didn't start. Allow the camera for this page, or type the ticket codes below.");
      stop();
    }
  };

  return (
    <div className="door">
      <div className="door-head">
        <div>
          <small>AT THE DOOR</small>
          <b>{name}</b>
        </div>
        {tally && (
          <div className="door-tally">
            <b>{tally.inside}</b> of {tally.going} in
          </div>
        )}
        {onClose && (
          <button type="button" className="btn small ghost" onClick={() => { stop(); onClose(); }}>
            Close
          </button>
        )}
      </div>
      <div className={`door-cam${on ? " on" : ""}`}>
        <video ref={video} playsInline muted />
        {!on && (
          <button type="button" className="btn" onClick={() => void start()}>
            Start the camera
          </button>
        )}
        {on && <i className="door-frame" aria-hidden />}
      </div>
      {shown && (
        <div className={`door-res ${shown.tone}`} role="status" key={shown.at}>
          <b>{shown.title}</b>
          <span>{shown.sub}</span>
        </div>
      )}
      {err && <p className="small door-err">{err}</p>}
      <form
        className="door-code"
        onSubmit={(e) => {
          e.preventDefault();
          void scan(code);
          setCode("");
        }}
      >
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Or type the code: K7P4-QX2M" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12} />
        <button type="submit" className="btn small">Check in</button>
      </form>
      {on && (
        <button type="button" className="btn small ghost" onClick={stop}>
          Stop the camera
        </button>
      )}
    </div>
  );
}

const DOOR_KEY = "agentfloor.door";

/** /door#<id>.<key>: the door on its own, for a phone the organizer hands to whoever is at the door. */
export function DoorPage() {
  const [ev] = useState<{ id: string; key: string; name: string } | null>(() => {
    const m = /^#([a-z0-9]{10})\.([A-Za-z0-9]{24})(?:\.(.*))?$/.exec(location.hash);
    if (m) {
      const v = { id: m[1], key: m[2], name: decodeURIComponent(m[3] ?? "") || "Your event" };
      try {
        sessionStorage.setItem(DOOR_KEY, JSON.stringify(v));
      } catch {
        /* private mode */
      }
      // the key stays out of the address bar (and screenshots of it)
      history.replaceState(null, "", "/door");
      return v;
    }
    try {
      const v = JSON.parse(sessionStorage.getItem(DOOR_KEY) || "null");
      return v && /^[a-z0-9]{10}$/.test(v.id) && /^[A-Za-z0-9]{24}$/.test(v.key) ? v : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    document.title = "At the door · AgentFloor";
  }, []);
  return (
    <div className="door-page">
      {ev ? (
        <DoorScanner id={ev.id} eventKey={ev.key} name={ev.name} />
      ) : (
        <div className="door">
          <div className="door-head"><div><small>AT THE DOOR</small><b>No event here</b></div></div>
          <p className="small">Open the door link the organizer sent you. It's in their Events Desk kit, on the Guests tab.</p>
        </div>
      )}
      <p className="door-foot">Events Desk · AgentFloor. The camera stays on this phone; only the ticket code is checked.</p>
    </div>
  );
}
