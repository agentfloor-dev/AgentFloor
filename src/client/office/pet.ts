// The second office pet (the community voted on what it is and its name): it wanders floor 1 like Biscuit,
// with its own favourite spots. Drawn in the 2D office; the 3D view builds its own model.
import type { PetKind } from "../../shared/weekly";
import { iso } from "./draw";
import { OfficeCat, type CatSpot } from "./cat";
import type { Tile } from "./layout";

// open floor (the corridors and the space between rooms), so the pet is easy to spot in 2D and 3D
const PET_SPOTS: CatSpot[] = [
  { x: 6, y: 4, mode: "sit" },
  { x: 19, y: 4, mode: "groom" },
  { x: 11, y: 9, mode: "sit" },
  { x: 17, y: 9, mode: "sleep" },
  { x: 22, y: 4, mode: "sit" },
  { x: 27, y: 9, mode: "groom" },
  { x: 2, y: 6, mode: "sleep" },
  { x: 14, y: 4, mode: "sit" },
];

export class OfficePet extends OfficeCat {
  constructor(
    readonly kind: PetKind,
    readonly name: string,
    findPath: (from: Tile, to: Tile) => Tile[] | null,
  ) {
    super(findPath, PET_SPOTS);
    this.x = 14.5;
    this.y = 4.5;
  }
}

/** Draw the pet at its spot; world space, already depth-sorted. */
export function drawPet(ctx: CanvasRenderingContext2D, pet: OfficePet, t: number) {
  const p = iso(pet.x, pet.y);
  const d = pet.dir;
  const walking = pet.mode === "walk";
  const sleeping = pet.mode === "sleep";
  const bob = walking ? Math.abs(Math.sin(pet.walkPhase)) * (pet.kind === "rabbit" || pet.kind === "bird" ? 2.2 : 0.8) : 0;
  const bx = p.x, by = p.y;
  ctx.save();
  ctx.fillStyle = "rgba(15,23,42,0.18)";
  ctx.beginPath();
  ctx.ellipse(bx, by, pet.kind === "dog" ? 10 : 7, pet.kind === "dog" ? 3.6 : 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  if (pet.kind === "dog") drawDog(ctx, bx, by - bob, d, walking, sleeping, pet.walkPhase, t);
  else if (pet.kind === "rabbit") drawRabbit(ctx, bx, by - bob, d, sleeping, t);
  else drawBird(ctx, bx, by - bob, d, sleeping, t, walking);
  ctx.restore();
}

function eye(ctx: CanvasRenderingContext2D, x: number, y: number, closed: boolean) {
  if (closed) {
    ctx.strokeStyle = "#3F2A12";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x - 0.9, y);
    ctx.lineTo(x + 0.9, y);
    ctx.stroke();
  } else {
    ctx.fillStyle = "#1F1A17";
    ctx.beginPath();
    ctx.arc(x, y, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A sandy dog with floppy ears and a wagging tail. */
function drawDog(ctx: CanvasRenderingContext2D, bx: number, by: number, d: number, walking: boolean, sleeping: boolean, phase: number, t: number) {
  const fur = "#D9A066", dark = "#A86B35", light = "#F5DEB8";
  if (sleeping) {
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(bx, by - 4.5, 10, 5.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx + 7 * d, by - 5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(bx + 5 * d, by - 6.5, 2, 3.4, d * 0.4, 0, Math.PI * 2);
    ctx.fill();
    eye(ctx, bx + 8.4 * d, by - 5.6, true);
    return;
  }
  const wag = Math.sin(t * (walking ? 14 : 8)) * 0.6;
  ctx.strokeStyle = fur;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(bx - 7 * d, by - 8);
  ctx.quadraticCurveTo(bx - 11 * d, by - 11 + wag * 3, bx - 10 * d + wag * 3 * d, by - 15);
  ctx.stroke();
  // legs
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2.2;
  for (const [k, ph] of [[-5, 0], [-2.5, Math.PI], [3, Math.PI], [5.5, 0]] as const) {
    const sw = walking ? Math.sin(phase + ph) * 1.6 : 0;
    ctx.beginPath();
    ctx.moveTo(bx + k * d, by - 5);
    ctx.lineTo(bx + (k + sw) * d, by - 0.4);
    ctx.stroke();
  }
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.ellipse(bx, by - 8, 9, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.ellipse(bx + 2 * d, by - 6.4, 4.6, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // head and snout
  const hx = bx + 9 * d, hy = by - 13;
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.arc(hx, hy, 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.ellipse(hx + 3.4 * d, hy + 1.4, 3, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1F1A17";
  ctx.beginPath();
  ctx.arc(hx + 5.6 * d, hy + 0.8, 1.1, 0, Math.PI * 2);
  ctx.fill();
  // floppy ear
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(hx - 2.4 * d, hy + 0.5, 2, 4, d * 0.3, 0, Math.PI * 2);
  ctx.fill();
  eye(ctx, hx + 1.6 * d, hy - 1.2, false);
  // a red collar with a tag
  ctx.fillStyle = "#DC2626";
  ctx.fillRect(hx - 3, hy + 3.8, 5, 1.4);
  ctx.fillStyle = "#FBBF24";
  ctx.beginPath();
  ctx.arc(hx - 0.4, hy + 6, 0.9, 0, Math.PI * 2);
  ctx.fill();
}

/** A grey-and-white rabbit with tall ears. */
function drawRabbit(ctx: CanvasRenderingContext2D, bx: number, by: number, d: number, sleeping: boolean, t: number) {
  const fur = "#C9C3BC", light = "#F8F5F1", pink = "#F4A7B9";
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.ellipse(bx, by - 5, 6.4, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(bx - 6 * d, by - 5.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  const hx = bx + 4.6 * d, hy = by - 9;
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.arc(hx, hy, 3.8, 0, Math.PI * 2);
  ctx.fill();
  // ears (lie flat while asleep, twitch now and then)
  const tw = Math.sin(t * 1.7) > 0.95 ? 0.25 : 0;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(hx + s * 1.2 - 0.6 * d, hy - 2.6);
    ctx.rotate(sleeping ? -d * 1.3 : s * 0.12 + tw * s);
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(0, -4.6, 1.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pink;
    ctx.beginPath();
    ctx.ellipse(0, -4.6, 0.7, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  eye(ctx, hx + 1.4 * d, hy - 0.4, sleeping);
  ctx.fillStyle = pink;
  ctx.beginPath();
  ctx.arc(hx + 3.4 * d, hy + 0.8, 0.7, 0, Math.PI * 2);
  ctx.fill();
}

/** A small blue-and-yellow bird that hops about (and flaps when it moves). */
function drawBird(ctx: CanvasRenderingContext2D, bx: number, by: number, d: number, sleeping: boolean, t: number, walking: boolean) {
  const body = "#3B82F6", belly = "#FDE68A", wing = "#1D4ED8";
  ctx.strokeStyle = "#F59E0B";
  ctx.lineWidth = 0.9;
  for (const k of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(bx + k * 1.2, by - 2.2);
    ctx.lineTo(bx + k * 1.4, by - 0.2);
    ctx.stroke();
  }
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(bx, by - 5.5, 4.4, 3.6, -d * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // tail
  ctx.beginPath();
  ctx.moveTo(bx - 3.4 * d, by - 5.5);
  ctx.lineTo(bx - 7.4 * d, by - 3.8);
  ctx.lineTo(bx - 6.6 * d, by - 6.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = belly;
  ctx.beginPath();
  ctx.ellipse(bx + 1.2 * d, by - 4.4, 2.4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // wing (flaps while it hops)
  const flap = walking ? Math.sin(t * 22) * 0.8 : 0;
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.ellipse(bx - 0.8 * d, by - 6.2 - flap, 2.6, 1.6, -d * (0.3 + flap * 0.4), 0, Math.PI * 2);
  ctx.fill();
  // head and beak
  const hx = bx + 3 * d, hy = by - 9.4;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(hx, hy, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#F59E0B";
  ctx.beginPath();
  ctx.moveTo(hx + 2.4 * d, hy - 0.6);
  ctx.lineTo(hx + 4.6 * d, hy + 0.2);
  ctx.lineTo(hx + 2.4 * d, hy + 1);
  ctx.closePath();
  ctx.fill();
  eye(ctx, hx + 0.9 * d, hy - 0.6, sleeping);
}
