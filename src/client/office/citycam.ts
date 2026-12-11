// City Cam: a security-camera view that drifts from room to room on its own and shows who's working
// on what. The cameras are the rooms of both floors, aimed at the middle of their desks; the next one
// is the room where most is happening that wasn't on screen lately.
import { create } from "zustand";
import { FLOOR2_Y, floorOf, floorY, type FloorId } from "../../shared/grid";
import { TEAM } from "../../shared/team";
import { HOME_SEATS, zoneAt, type ZoneId } from "./layout";

export interface CamShot {
  id: string;
  label: string;
  floor: FloorId;
  x: number;
  /** floor-local */
  y: number;
  zoom: number;
  /** who counts as "in" this camera's picture (absolute tile coordinates) */
  inRoom: (x: number, y: number) => boolean;
}

const LABEL: Partial<Record<ZoneId, string>> = {
  open: "Open floor",
  glass: "Glass room",
  boss: "Jason's office",
  wing: "Business wing",
  studio: "App Studio",
  upper: "Launch Studio",
  commerce: "Commerce Desk",
  creative: "Creative Studio",
  onchain: "Onchain Desk",
  agentstudio: "Agent Studio",
  creator: "Support Desk",
  gaming: "Game Studio",
  finance: "Finance Desk",
  people: "People Desk",
  legal: "Legal Desk",
  podcast: "Podcast Studio",
  events: "Events Desk",
  data: "Data Desk",
};

/** The cameras: one per room with desks (aimed at the middle of them), plus the meeting room and the terrace. */
export function camShots(): CamShot[] {
  const seats = new Map<string, { floor: FloorId; xs: number[]; ys: number[] }>();
  for (const e of TEAM) {
    const s = HOME_SEATS[e.id];
    if (!s || e.id === "rosa") continue;
    const zone = zoneAt(s.x, s.y);
    const floor: FloorId = floorOf(s.y);
    const key = `${floor}:${zone}`;
    const g = seats.get(key) ?? { floor, xs: [], ys: [] };
    g.xs.push(s.x);
    g.ys.push(s.y - floorY(floor));
    seats.set(key, g);
  }
  const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
  const shots: CamShot[] = [];
  const rosa = HOME_SEATS.rosa;
  if (rosa) shots.push({ id: "front", label: "Front desk", floor: 1, x: rosa.x, y: rosa.y, zoom: 2.6, inRoom: (x, y) => Math.abs(x - rosa.x) < 4 && Math.abs(y - rosa.y) < 4 });
  shots.push({ id: "meeting", label: "Meeting room", floor: 1, x: 3, y: 2.5, zoom: 2.4, inRoom: (x, y) => y < FLOOR2_Y && zoneAt(x, y) === "meeting" });
  for (const [key, g] of seats) {
    const zone = key.split(":")[1] as ZoneId;
    const label = LABEL[zone];
    if (!label) continue;
    const spread = Math.max(...g.xs) - Math.min(...g.xs);
    shots.push({
      id: key,
      label,
      floor: g.floor,
      x: mean(g.xs),
      y: mean(g.ys),
      zoom: spread > 10 ? 1.7 : 2.2,
      inRoom: (x, y) => floorOf(y) === g.floor && zoneAt(x, y) === zone,
    });
  }
  shots.push({ id: "terrace", label: "Roof terrace", floor: 2, x: 34.5, y: 6, zoom: 2.1, inRoom: (x, y) => floorOf(y) === 2 && zoneAt(x, y) === "terrace" });
  shots.push({ id: "loft", label: "The Loft", floor: 3, x: 15, y: 12, zoom: 2.0, inRoom: (x, y) => floorOf(y) === 3 && zoneAt(x, y) === "loft" });
  shots.push({ id: "atrium", label: "The atrium", floor: 4, x: 11, y: 11, zoom: 2.0, inRoom: (x, y) => floorOf(y) === 4 && zoneAt(x, y) === "atrium" });
  return shots;
}

/** Pick the next camera: the busiest room that hasn't been on screen in the last few cuts. */
export function nextShot(shots: CamShot[], recent: string[], score: (s: CamShot) => number): CamShot {
  const fresh = shots.filter((s) => !recent.includes(s.id));
  const pool = fresh.length ? fresh : shots;
  let best = pool[0], bestScore = -Infinity;
  for (const s of pool) {
    // a little chance, so a quiet office still tours every room
    const v = score(s) + Math.random() * 1.5;
    if (v > bestScore) (best = s), (bestScore = v);
  }
  return best;
}

export const useCityCam = create<{ on: boolean }>(() => ({ on: false }));
export const cityCam = {
  start: () => useCityCam.setState({ on: true }),
  stop: () => useCityCam.setState({ on: false }),
};
