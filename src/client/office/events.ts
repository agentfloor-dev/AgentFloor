// Office events: once an hour something small happens on the floor (pizza arrives, the power cuts out,
// Biscuit gets the zoomies, Jason calls a pop-up all-hands…). The schedule comes from the clock alone, so
// everyone watching the office sees the same event at the same minute. Pure rules here; the scene plays them.

export type OfficeEventId = "pizza" | "powercut" | "zoomies" | "allhands" | "coffee" | "birthday" | "holiday";

export const OFFICE_EVENTS: Record<OfficeEventId, { title: string; toast: string; seconds: number }> = {
  pizza: { title: "Pizza's here", toast: "Pizza's here! Everyone to the lounge.", seconds: 70 },
  powercut: { title: "Power cut", toast: "The power just cut out on every floor.", seconds: 32 },
  zoomies: { title: "Biscuit's zoomies", toast: "Biscuit has the zoomies. Mind the coffee!", seconds: 26 },
  allhands: { title: "Pop-up all-hands", toast: "Jason called a pop-up all-hands in the meeting room.", seconds: 60 },
  coffee: { title: "The coffee machine broke", toast: "The coffee machine broke again. There's a queue.", seconds: 55 },
  birthday: { title: "A birthday", toast: "It's someone's birthday on the floor!", seconds: 50 },
  holiday: { title: "Holiday cheer", toast: "Holiday cheer in the lounge: cookies and hot chocolate.", seconds: 60 },
};

const EVERYDAY: OfficeEventId[] = ["pizza", "powercut", "zoomies", "allhands", "coffee", "birthday"];
const HOUR = 3600_000;

/** A small, stable hash of a whole number (the same on every computer). */
export function hash32(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** The event of one hour (hours since 1970, UTC): which one, and when it starts (minute 5 to 49). */
export function eventOfHour(hour: number, winter: boolean): { id: OfficeEventId; at: number } {
  const list = winter ? [...EVERYDAY, "holiday" as const] : EVERYDAY;
  const pick = (h: number) => list[hash32(h * 7 + 3) % list.length];
  let id = pick(hour);
  // never the same one twice in a row
  if (id === pick(hour - 1)) id = list[(list.indexOf(id) + 1 + (hash32(hour) % (list.length - 1))) % list.length];
  return { id, at: hour * HOUR + (5 + (hash32(hour) % 45)) * 60_000 };
}

/** The event happening at `now` (started at most `grace` ms ago), if any. */
export function eventAt(now: number, winter: boolean, grace = 20_000): { id: OfficeEventId; at: number } | null {
  const e = eventOfHour(Math.floor(now / HOUR), winter);
  return now >= e.at && now - e.at <= grace ? e : null;
}

/** The next event after `now`. */
export function nextEvent(now: number, winter: boolean): { id: OfficeEventId; at: number } {
  const h = Math.floor(now / HOUR);
  const e = eventOfHour(h, winter);
  return e.at > now ? e : eventOfHour(h + 1, winter);
}

export const PIZZA_LINES = ["Pineapple? Really?", "I call the corner slice!", "Best Friday ever.", "Who ordered extra cheese?", "One more slice…", "Save one for Biscuit!"];
export const DARK_LINES = ["Who turned off the lights?", "My work! Did it save?", "Was that you, Omar?", "I can't see my keyboard.", "Phone torch on!", "Nobody panic."];
export const ZOOMIES_LINES = ["Biscuit, no!", "Mind the coffee!", "There goes Biscuit!", "Not the cables!", "How is a cat this fast?"];
export const COFFEE_LINES = ["No coffee? I can't work like this.", "Is there tea at least?", "I'll wait.", "This happens every week."];
export const HOLIDAY_LINES = ["Happy holidays, everyone!", "Who's on cookie duty?", "The tree looks amazing.", "Gifts later, right?", "Hot chocolate, anyone?"];
export const ALLHANDS_LINES = ["Quick one, everyone: great work this week.", "The jobs board is busy. Keep it up!", "That's it. Back to it, team!"];
