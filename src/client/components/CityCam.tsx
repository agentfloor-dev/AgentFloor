// City Cam: the office as a wall of security cameras. Every few seconds it cuts to the room where
// most is happening, with who's there and what they're doing. Esc (or Exit) leaves it.
import { useEffect, useMemo, useRef, useState } from "react";
import type { OfficeScene } from "../office/scene";
import { camShots, cityCam, nextShot, type CamShot } from "../office/citycam";

const DWELL_MS = 9000;

const clock = () => new Date().toISOString().slice(11, 19);

export function CityCam({ scene }: { scene: OfficeScene }) {
  const shots = useMemo(() => camShots(), []);
  const [shot, setShot] = useState<CamShot>(shots[0]);
  const [now, setNow] = useState(clock());
  const [, tick] = useState(0);
  const recent = useRef<string[]>([]);

  // cut to a camera, then on to the next one every few seconds
  useEffect(() => {
    const busyness = (s: CamShot) => {
      const people = scene.camPeople(s.floor, s.inRoom);
      return people.filter((p) => p.working).length * 3 + people.length * 0.5;
    };
    const cut = (s: CamShot) => {
      scene.camLook(s.x, s.y, s.floor, s.zoom);
      setShot(s);
      recent.current = [s.id, ...recent.current].slice(0, Math.min(4, shots.length - 1));
    };
    cut(nextShot(shots, [], busyness));
    const t = window.setInterval(() => cut(nextShot(shots, recent.current, busyness)), DWELL_MS);
    return () => {
      window.clearInterval(t);
      scene.fit();
    };
  }, [scene, shots]);

  // the clock, and the caption (statuses change while the camera is on a room)
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow(clock());
      tick((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cityCam.stop();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const people = scene.camPeople(shot.floor, shot.inRoom);
  const working = people.filter((p) => p.working && p.status);
  const camNo = String(shots.indexOf(shot) + 1).padStart(2, "0");

  return (
    <div className="citycam" role="region" aria-label={`City Cam: ${shot.label}`}>
      <div className="citycam-scan" aria-hidden="true" />
      <div className="citycam-top">
        <span className="citycam-cam">
          CAM {camNo} · {shot.label.toUpperCase()} · FLOOR {shot.floor}
        </span>
        <span className="citycam-rec">
          <i aria-hidden="true" /> REC {now} UTC
        </span>
      </div>
      <div className="citycam-bottom">
        <div className="citycam-caption" aria-live="polite">
          {working.length ? (
            working.slice(0, 5).map((p) => (
              <span key={p.id}>
                <b>{p.name}</b> {p.status}
              </span>
            ))
          ) : people.length ? (
            <span>{people.length === 1 ? `${people[0].name} is here.` : `${people.length} people here.`} Quiet for now.</span>
          ) : (
            <span>Nobody here right now.</span>
          )}
        </div>
        <div className="citycam-actions">
          <button type="button" className="btn small" onClick={() => document.querySelector(".office")?.requestFullscreen?.().catch(() => {})}>
            Full screen
          </button>
          <button type="button" className="btn small" onClick={cityCam.stop}>
            Exit City Cam
          </button>
        </div>
      </div>
    </div>
  );
}
