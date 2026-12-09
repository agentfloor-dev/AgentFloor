// Your own desk: a visitor claims one of the free desk ends in App Studio (floor 1), names it, puts one thing
// on it and pins a piece of their work. Everyone who visits sees desks: yours where you put it, and other
// visitors' desks in the rest (the ones changed most recently). Names follow the leaderboard's nickname
// rules; a pin is a title (and a link when it's a published page). Three reports hide a desk.
import { z } from "zod";
import { visitorIdSchema } from "./api";

/** The free ends of App Studio's two shared desks: nobody sits there. */
export const DESK_SLOTS = [
  // labels as the desks look in the 2D view: each table runs from its top end down to its bottom end
  { x: 32, y: 2, seatSide: "-y", label: "Product desk, top end, left side" },
  { x: 36, y: 2, seatSide: "-y", label: "Product desk, bottom end, left side" },
  { x: 32, y: 3, seatSide: "+y", label: "Product desk, top end, right side" },
  { x: 36, y: 3, seatSide: "+y", label: "Product desk, bottom end, right side" },
  { x: 32, y: 7, seatSide: "-y", label: "Build desk, top end, left side" },
  { x: 36, y: 7, seatSide: "-y", label: "Build desk, bottom end, left side" },
  { x: 32, y: 8, seatSide: "+y", label: "Build desk, top end, right side" },
  { x: 36, y: 8, seatSide: "+y", label: "Build desk, bottom end, right side" },
] as const;
export type DeskSlot = (typeof DESK_SLOTS)[number];

/** What you can put on your desk (drawn with the same desk props the team uses). */
export const DESK_THINGS = ["plant", "cactus", "flowers", "mug", "duck", "globe", "clock", "figurine", "books", "photo"] as const;
export type DeskThing = (typeof DESK_THINGS)[number];
export const DESK_THING_LABEL: Record<DeskThing, string> = {
  plant: "A plant",
  cactus: "A cactus",
  flowers: "Flowers",
  mug: "A big mug",
  duck: "A rubber duck",
  globe: "A globe",
  clock: "A desk clock",
  figurine: "A figurine",
  books: "A stack of books",
  photo: "A framed photo",
};

/** Nameplate colours. */
export const DESK_COLORS = ["#2549C8", "#B45309", "#0F766E", "#BE185D", "#7C3AED", "#15803D"] as const;

export const PIN_KINDS = ["website", "app", "game", "poster", "doc", "kit"] as const;
export type PinKind = (typeof PIN_KINDS)[number];

export const DESK_LIMITS = {
  /** how many saves a visitor can make in a day */
  savesPerDay: 20,
  /** desks shown to everyone (yours plus the most recent others) */
  shown: DESK_SLOTS.length,
  /** a desk not touched for this long stops being shown to others */
  freshDays: 45,
  reportsToHide: 3,
  pinTitle: 60,
};

export interface DeskPin {
  title: string;
  kind: PinKind;
  /** a published page (website, app or game) */
  url?: string;
}
export interface DeskCard {
  id: string;
  name: string;
  thing: DeskThing;
  color: string;
  /** the slot the owner picked (others may be shown elsewhere) */
  slot: number;
  pin?: DeskPin;
  updatedAt: number;
  mine?: boolean;
}
export interface DesksRes {
  mine: DeskCard | null;
  others: DeskCard[];
}

export const deskSaveSchema = z.object({
  visitorId: visitorIdSchema,
  name: z.string().max(60),
  thing: z.enum(DESK_THINGS),
  color: z.enum(DESK_COLORS),
  slot: z.number().int().min(0).max(DESK_SLOTS.length - 1),
  pin: z
    .object({
      title: z.string().min(1).max(200),
      kind: z.enum(PIN_KINDS),
      /** the published page's slug, checked on the server */
      slug: z.string().max(40).optional(),
    })
    .nullable()
    .optional(),
});
export type DeskSave = z.infer<typeof deskSaveSchema>;
export const deskRefSchema = z.object({ visitorId: visitorIdSchema, id: z.string().min(6).max(40) });

export const cleanPinTitle = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, DESK_LIMITS.pinTitle);

/**
 * Where each desk goes: yours on the slot you picked, then the others on their own slot when it's free,
 * else on the next free one. At most one desk per slot.
 */
export function placeDesks(mine: DeskCard | null, others: DeskCard[], slots = DESK_SLOTS.length): (DeskCard | null)[] {
  const out: (DeskCard | null)[] = Array.from({ length: slots }, () => null);
  if (mine) out[Math.min(slots - 1, Math.max(0, mine.slot))] = mine;
  const rest: DeskCard[] = [];
  for (const d of others) {
    if (mine && d.id === mine.id) continue;
    const s = Math.min(slots - 1, Math.max(0, d.slot));
    if (!out[s]) out[s] = d;
    else rest.push(d);
  }
  for (const d of rest) {
    const free = out.findIndex((x) => !x);
    if (free < 0) break;
    out[free] = d;
  }
  return out;
}
