// The holidays in the office (December 1 to January 6, with the seasonal decor): an advent calendar in the
// lobby (a door a day, each a little scene on the floor), Secret Santa (from the 15th: the team makes real
// gifts for each other, revealed on the wall, the givers on the 25th) and the year-end party on December 19
// at 18:00 UTC. Pure rules and data here; the office plays the scenes, the server makes the gifts.
import { TEAM, type EmployeeId } from "./team";

export type AdventKind = "hats" | "windows" | "cocoa" | "carols" | "lounge" | "meeting" | "desks" | "scarf" | "tree" | "eve";

export interface AdventDoor {
  day: number;
  title: string;
  /** shown when the door opens */
  toast: string;
  kind: AdventKind;
  lines: string[];
  /** green elf hats instead of red Santa hats (hats and eve) */
  elf?: boolean;
}

export const ADVENT: AdventDoor[] = [
  { day: 1, title: "Santa hat day", toast: "Door 1: Santa hats on. It's December!", kind: "hats", lines: ["It's December!", "How do I look?", "This hat is itchy.", "Very festive, team."] },
  { day: 2, title: "The first snow", toast: "Door 2: the first snow. Everyone to the windows!", kind: "windows", lines: ["It's snowing!", "Look at it come down.", "Snowball fight later?", "So pretty."] },
  { day: 3, title: "The hot chocolate bar", toast: "Door 3: the hot chocolate bar is open.", kind: "cocoa", lines: ["Marshmallows, please.", "This beats coffee.", "Careful, it's hot.", "One more cup."] },
  { day: 4, title: "Carols in the lobby", toast: "Door 4: carols in the lobby.", kind: "carols", lines: ["♪ Fa la la la la ♪", "♪ Deck the halls ♪", "♪ La la la la ♪", "Who's on the low part?"] },
  { day: 5, title: "The cookie swap", toast: "Door 5: the cookie swap in the lounge.", kind: "lounge", lines: ["Who made the ginger ones?", "Trade you two for one.", "Don't give Biscuit any!", "These are amazing."] },
  { day: 6, title: "Biscuit's new scarf", toast: "Door 6: Biscuit got a scarf.", kind: "scarf", lines: ["Biscuit has a scarf!", "Look how proud he is.", "So festive.", "He won't keep it on."] },
  { day: 7, title: "Letters to Santa", toast: "Door 7: everyone writes a letter to Santa.", kind: "desks", lines: ["Dear Santa: a faster laptop.", "Dear Santa: fewer meetings.", "Dear Santa: a bigger monitor.", "Dear Santa: more coffee."] },
  { day: 8, title: "Gift wrapping", toast: "Door 8: gift wrapping in the meeting room.", kind: "meeting", lines: ["Who has the tape?", "That's a lot of paper.", "Don't peek!", "Is this a bow or a knot?"] },
  { day: 9, title: "The tree lights up", toast: "Door 9: the lobby tree lights up.", kind: "tree", lines: ["Ooooh!", "Best tree yet.", "Who did the lights?", "So pretty."] },
  { day: 10, title: "Elf hat day", toast: "Door 10: elf hats today.", kind: "hats", elf: true, lines: ["Elf mode on.", "Pointy!", "I'm the tallest elf.", "Back to the workshop."] },
  { day: 11, title: "A snowman outside", toast: "Door 11: someone built a snowman outside.", kind: "windows", lines: ["Who built the snowman?", "He needs a scarf.", "Is that Jason's tie?", "Ten out of ten."] },
  { day: 12, title: "Cinnamon buns", toast: "Door 12: warm cinnamon buns at the coffee bar.", kind: "cocoa", lines: ["They're still warm!", "The whole floor smells amazing.", "Just one. Okay, two.", "Who baked these?"] },
  { day: 13, title: "The holiday quiz", toast: "Door 13: Jason's holiday quiz.", kind: "meeting", lines: ["Question one!", "I know this one!", "Was it… snow?", "Point for the left table!"] },
  { day: 14, title: "Movie break", toast: "Door 14: a holiday movie on the lounge screen.", kind: "lounge", lines: ["Shh, it's starting.", "I've seen this ten times.", "Pass the popcorn.", "Best part coming up."] },
  { day: 15, title: "The Secret Santa draw", toast: "Door 15: names out of the hat. Secret Santa starts today.", kind: "meeting", lines: ["Names out of the hat!", "I got… not telling.", "Shh!", "Oh, this'll be fun."] },
  { day: 16, title: "Jingle bells, again", toast: "Door 16: the carol singers are back.", kind: "carols", lines: ["♪ Jingle bells ♪", "♪ Jingle all the way ♪", "One more time!", "♪ La la la ♪"] },
  { day: 17, title: "The holiday playlist", toast: "Door 17: the holiday playlist is on.", kind: "desks", lines: ["Who put this song on?", "Turn it up!", "My favourite one.", "Working to the beat."] },
  { day: 18, title: "A gingerbread office", toast: "Door 18: a gingerbread version of the office.", kind: "lounge", lines: ["It's our office!", "There's Biscuit in icing!", "Don't eat the lift.", "Who made the tiny desks?"] },
  { day: 19, title: "Party day", toast: "Door 19: it's party day! 18:00 UTC in the lounge.", kind: "hats", lines: ["Party tonight!", "What are you wearing?", "Is there cake?", "See you at six."] },
  { day: 20, title: "Board games", toast: "Door 20: board games in the lounge.", kind: "lounge", lines: ["Your turn.", "That's not a rule!", "I win again.", "One more round."] },
  { day: 21, title: "The longest night", toast: "Door 21: the longest night of the year.", kind: "windows", lines: ["Dark already?", "Shortest day of the year.", "Look at the lights outside.", "Cosy, though."] },
  { day: 22, title: "Spiced apple juice", toast: "Door 22: warm spiced apple juice at the coffee bar.", kind: "cocoa", lines: ["Smells like cinnamon.", "Warm and sweet.", "Another cup?", "Perfect for a cold day."] },
  { day: 23, title: "Thank-you cards", toast: "Door 23: everyone writes thank-you cards.", kind: "desks", lines: ["Thanks for the help this year!", "To the best team.", "This one's for Omar.", "Signed with a smiley."] },
  { day: 24, title: "Christmas Eve", toast: "Door 24: Christmas Eve. The whole team in the lounge.", kind: "eve", lines: ["Happy holidays, everyone!", "What a year.", "To the team!", "See you after the break."] },
];

/** The whole holiday season (the same days as the snow and the tree): December 1 to January 6. */
export function isHolidaySeason(now = Date.now()): boolean {
  const d = new Date(now);
  return d.getUTCMonth() === 11 || (d.getUTCMonth() === 0 && d.getUTCDate() <= 6);
}

/** How many advent doors are open now (UTC): 0 outside December, 1 to 24 in December, 24 after the 24th. */
export function openDoors(now = Date.now()): number {
  const d = new Date(now);
  if (d.getUTCMonth() === 0 && d.getUTCDate() <= 6) return 24;
  if (d.getUTCMonth() !== 11) return 0;
  return Math.min(24, d.getUTCDate());
}

/** Today's door opens for everyone at this time of day (UTC), on the same minute everywhere. */
export const DOOR_HOUR_UTC = 12;
/** When today's door opens for everyone (UTC ms), or null outside December 1 to 24. */
export function doorTime(now = Date.now()): { day: number; at: number } | null {
  const d = new Date(now);
  if (d.getUTCMonth() !== 11 || d.getUTCDate() > 24) return null;
  return { day: d.getUTCDate(), at: Date.UTC(d.getUTCFullYear(), 11, d.getUTCDate(), DOOR_HOUR_UTC) };
}
export const DOOR_SECONDS = 60;

// ---- the year-end party ------------------------------------------------------------------------

export const PARTY_SECONDS = 600;
/** The year-end party of the season `now` is in: December 19, 18:00 UTC. */
export function partyAt(now = Date.now()): number {
  const d = new Date(now);
  const year = d.getUTCMonth() === 0 ? d.getUTCFullYear() - 1 : d.getUTCFullYear();
  return Date.UTC(year, 11, 19, 18);
}
/** Is the party on right now? Seconds into it, or null. */
export function partyNow(now = Date.now()): number | null {
  const at = partyAt(now);
  return now >= at && now < at + PARTY_SECONDS * 1000 ? (now - at) / 1000 : null;
}
/** Show the countdown from December 1 until the party ends. */
export function partyCountdown(now = Date.now()): number | null {
  const d = new Date(now);
  const at = partyAt(now);
  if (d.getUTCMonth() !== 11 || now >= at + PARTY_SECONDS * 1000) return null;
  return Math.max(0, at - now);
}

export const PARTY_TALK = [
  "Welcome to the year-end party, everyone!",
  "What a year. Thank you all, and thanks to everyone watching.",
  "To the jobs board, the late nights and Biscuit.",
  "Enjoy the music. Cheers, team!",
  "And don't miss your 2026 Wrapped, up in the toolbar.",
];
export const PARTY_CHATTER = ["Great party!", "Is there more cake?", "Best year yet.", "Love this song!", "Who's dancing?", "Cheers!", "Happy holidays!", "One more photo!"];

// ---- Secret Santa ------------------------------------------------------------------------------

/** Gifts are made from this day of December (UTC), a few a day, so all are on the wall by the 24th. */
export const SANTA_FROM_DAY = 15;
export const SANTA_LAST_DAY = 24;
/** The givers are shown from December 25 (UTC). */
export function santaRevealed(now = Date.now()): boolean {
  const d = new Date(now);
  return (d.getUTCMonth() === 11 && d.getUTCDate() >= 25) || (d.getUTCMonth() === 0 && d.getUTCDate() <= 6);
}
export function santaStarted(now = Date.now()): boolean {
  const d = new Date(now);
  return (d.getUTCMonth() === 11 && d.getUTCDate() >= SANTA_FROM_DAY) || (d.getUTCMonth() === 0 && d.getUTCDate() <= 6);
}

/** A small seeded random (the same pairs on every computer and server for a given year). */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Who gives to whom this year: one big circle, so nobody draws themselves and everyone gets one gift. */
export function santaPairs(year: number, ids: EmployeeId[] = TEAM.map((e) => e.id)): { giver: EmployeeId; to: EmployeeId }[] {
  const rnd = seeded(year * 7919 + 17);
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.map((giver, i) => ({ giver, to: order[(i + 1) % order.length] }));
}

/** How many gifts should be on the wall by the end of `day` (December, UTC), spread over the 15th to the 24th. */
export function giftsDueBy(day: number, total: number): number {
  if (day < SANTA_FROM_DAY) return 0;
  const days = SANTA_LAST_DAY - SANTA_FROM_DAY + 1;
  return Math.min(total, Math.ceil(((Math.min(day, SANTA_LAST_DAY) - SANTA_FROM_DAY + 1) * total) / days));
}

export interface SantaGift {
  toId: string;
  to: string;
  toRole: string;
  /** the giver, from December 25; null before */
  fromId: string | null;
  from: string | null;
  fromRole: string | null;
  title: string;
  /** a short card note */
  note: string;
  /** the gift itself (Markdown) */
  gift: string;
  madeAt: number;
}
export interface SantaRes {
  year: number;
  started: boolean;
  revealed: boolean;
  total: number;
  gifts: SantaGift[];
}
