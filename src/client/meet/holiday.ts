// The front page's holidays: snow over the stage from December 1 to January 6, and the year-end party (December 19,
// 18:00 UTC, ten minutes) when all thirteen leaders gather on the stage. ?party starts the party now, to try it.
import * as THREE from "three";
import { isHolidaySeason, partyAt, partyCountdown, partyNow } from "../../shared/holiday";

const demo = new URLSearchParams(location.search).has("party") ? partyAt(Date.now()) + 4000 - Date.now() : 0;
/** The front page's clock (moved on to the party with ?party). */
export const meetNow = () => Date.now() + demo;
export const holidays = () => isHolidaySeason(meetNow());
export const partyOn = () => partyNow(meetNow());
export const partyIn = () => partyCountdown(meetNow());

function flakeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.45, "rgba(255,255,255,.85)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Soft snow falling through the whole view, with a little drift. */
export function makeSnow(scene: THREE.Scene, count = 420) {
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    pos[k * 3] = (Math.random() - 0.5) * 12;
    pos[k * 3 + 1] = -1 + Math.random() * 5.5;
    pos[k * 3 + 2] = -6 + Math.random() * 9;
    speed[k] = 0.18 + Math.random() * 0.3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: flakeTexture(), size: 0.07, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return {
    update(t: number, dt: number) {
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < count; k++) {
        let y = p.getY(k) - speed[k] * dt;
        if (y < -1.2) y = 4.5;
        p.setY(k, y);
        p.setX(k, p.getX(k) + Math.sin(t * 0.7 + k) * 0.0016);
      }
      p.needsUpdate = true;
    },
  };
}

/** "8d 14h", "3h 05m", "12m" */
export function fmtLeft(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(mm).padStart(2, "0")}m`;
  return `${Math.max(1, mm)}m`;
}

/** A calendar file for the party, to add it in one tap. */
export function partyIcs(): string {
  const at = new Date(partyAt(meetNow()));
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(at.getTime() + 10 * 60000);
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AgentFloor//Front page//EN", "BEGIN:VEVENT",
    `UID:party-${at.getUTCFullYear()}@agentfloor.works`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(at)}`, `DTEND:${f(end)}`,
    "SUMMARY:AgentFloor year-end party", "DESCRIPTION:All thirteen leaders on the stage. Watch at https://agentfloor.works", "URL:https://agentfloor.works",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}
